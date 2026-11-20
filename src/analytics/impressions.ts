// Recommendation impression logging (schema v1).
//
// IMPRESSION DEFINITION (what the app reports as "displayed"):
//   A recommendation card in the Home "Today" list counts as displayed once at least 50% of its area
//   has been inside the app window continuously for at least 1 second, while
//     - the app is in the foreground (and, on web, the page is visible),
//     - no splash or screen-transition overlay covers the screen,
//     - the plan on screen is current (not stale/pending), and
//     - the card is in the "Today" tab (Completed and History tabs are not ranking surfaces).
//   Receiving a recommendation from the API is NOT an impression (the server records that separately
//   as "delivery"). Each recommendation row (one item of one generated daily plan) is reported at most
//   once: re-renders, refreshes, tab switches, language switches, navigation and reloads do not create
//   new impressions (the app keeps a reported set and the server enforces one impression per row).
//
// Logging never blocks or alters the UI: reports are batched, sent in the background, retried with
// backoff on network/server errors, dropped silently on client errors, and carry only ids and display
// context (position, list size, time zone, UI language, client time) — no health data, no text.
import { ApiError, recordImpressions, recommendationTimeZone, type ImpressionBatch, type ImpressionItem } from "../api/authApi";
import { i18n, isLanguage, type Language } from "../localization/core";

export const IMPRESSION_RULE = { minVisibleFraction: 0.5, minDwellMs: 1000, sampleMs: 250 } as const;

export type Rect = { x: number; y: number; width: number; height: number };
export type Viewport = { width: number; height: number };

/** Share (0..1) of the card's area inside the window. */
export function visibleFraction(rect: Rect, viewport: Viewport): number {
  if (!(rect.width > 0 && rect.height > 0) || !(viewport.width > 0 && viewport.height > 0)) return 0;
  const w = Math.max(0, Math.min(rect.x + rect.width, viewport.width) - Math.max(rect.x, 0));
  const h = Math.max(0, Math.min(rect.y + rect.height, viewport.height) - Math.max(rect.y, 0));
  return (w * h) / (rect.width * rect.height);
}

/** Continuous-visibility timer: true once visible for minDwellMs without interruption. */
export class DwellTimer {
  private since: number | null = null;
  constructor(private readonly minDwellMs: number = IMPRESSION_RULE.minDwellMs) {}
  sample(visible: boolean, now: number): boolean {
    if (!visible) { this.since = null; return false; }
    if (this.since === null) this.since = now;
    return now - this.since >= this.minDwellMs;
  }
}

type Queued = ImpressionItem & { language?: Language; timeZoneId?: string; attempts: number };
type Dependencies = {
  send: (batch: ImpressionBatch) => Promise<unknown>;
  schedule?: (fn: () => void, ms: number) => unknown;
  now?: () => Date;
  timeZone?: () => string;
  language?: () => string;
};
const RETRY_DELAYS_MS = [1000, 2000, 4000, 8000, 16000, 30000];
const BATCH_DELAY_MS = 300;

/** Retry only what may succeed later: network failure, timeout, rate limit, server/gateway errors. */
export function isRetryable(error: unknown): boolean {
  if (!(error instanceof ApiError)) return true;
  return error.status === 0 || error.status === 408 || error.status === 429 || error.status >= 500;
}

export function createImpressionQueue(deps: Dependencies) {
  const schedule = deps.schedule ?? ((fn: () => void, ms: number) => setTimeout(fn, ms));
  const now = deps.now ?? (() => new Date());
  const reported = new Set<number>();     // reported, queued or in flight: never reported again
  let queue: Queued[] = [];
  let timerPending = false;
  let flushing = false;

  function scheduleFlush(ms: number) {
    if (timerPending) return;
    timerPending = true;
    schedule(() => { timerPending = false; void flush(); }, ms);
  }

  async function flush(): Promise<void> {
    if (flushing || queue.length === 0) return;
    flushing = true;
    const pending = queue; queue = [];
    // One request per display context (language/zone rarely differ within a session).
    const groups = new Map<string, Queued[]>();
    for (const item of pending) {
      const key = `${item.language ?? ""}|${item.timeZoneId ?? ""}`;
      groups.set(key, [...(groups.get(key) ?? []), item]);
    }
    let retryIn: number | null = null;
    for (const group of groups.values()) {
      for (let i = 0; i < group.length; i += 50) {
        const chunk = group.slice(i, i + 50);
        try {
          await deps.send({ surface: "today_plan", timeZoneId: chunk[0].timeZoneId, language: chunk[0].language,
            items: chunk.map(({ recommendationId, position, listSize, clientObservedAt }) => ({ recommendationId, position, listSize, clientObservedAt })) });
        } catch (error) {
          if (!isRetryable(error)) continue;                  // invalid/foreign/expired session: drop quietly
          for (const item of chunk) {
            if (item.attempts >= RETRY_DELAYS_MS.length) { reported.delete(item.recommendationId); continue; } // give up; a later display may report again
            const delay = RETRY_DELAYS_MS[item.attempts];
            queue.push({ ...item, attempts: item.attempts + 1 });
            retryIn = retryIn === null ? delay : Math.min(retryIn, delay);
          }
        }
      }
    }
    flushing = false;
    if (retryIn !== null) scheduleFlush(retryIn);
    else if (queue.length > 0) scheduleFlush(BATCH_DELAY_MS);
  }

  return {
    has: (recommendationId: number) => reported.has(recommendationId),
    /** Records a qualified display once; returns false when the item was already reported. */
    report(item: { recommendationId: number; position: number; listSize: number }): boolean {
      if (reported.has(item.recommendationId)) return false;
      reported.add(item.recommendationId);
      const language = deps.language?.();
      queue.push({ ...item, clientObservedAt: now().toISOString(), attempts: 0,
        language: isLanguage(language) ? language : undefined, timeZoneId: deps.timeZone?.() });
      scheduleFlush(BATCH_DELAY_MS);
      return true;
    },
    flush,
    pendingCount: () => queue.length,
  };
}

/** App-wide queue (one per JS runtime). */
export const impressions = createImpressionQueue({
  send: batch => recordImpressions(batch),
  timeZone: () => recommendationTimeZone(),
  language: () => i18n.language,
});
