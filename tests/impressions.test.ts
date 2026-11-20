import { describe, expect, it, vi } from "vitest";
vi.mock("react-native", () => ({ Platform: { OS: "web" } }));
vi.mock("@react-native-async-storage/async-storage", () => ({ default: { getItem: vi.fn(async () => null), setItem: vi.fn(), removeItem: vi.fn() } }));
import { ApiError, type ImpressionBatch } from "../src/api/authApi";
import { createImpressionQueue, DwellTimer, IMPRESSION_RULE, isRetryable, visibleFraction } from "../src/analytics/impressions";

const window = { width: 430, height: 932 };

describe("impression definition", () => {
  it("measures the share of the card inside the window", () => {
    expect(visibleFraction({ x: 0, y: 100, width: 400, height: 200 }, window)).toBe(1);
    expect(visibleFraction({ x: 0, y: 832, width: 400, height: 200 }, window)).toBe(0.5);   // half below the fold
    expect(visibleFraction({ x: 0, y: 1000, width: 400, height: 200 }, window)).toBe(0);    // off-screen
    expect(visibleFraction({ x: 0, y: -150, width: 400, height: 200 }, window)).toBe(0.25); // scrolled mostly away
    expect(visibleFraction({ x: 0, y: 0, width: 0, height: 0 }, window)).toBe(0);            // not laid out
    expect(IMPRESSION_RULE).toEqual({ minVisibleFraction: 0.5, minDwellMs: 1000, sampleMs: 250 });
  });
  it("requires one continuous second of visibility", () => {
    const dwell = new DwellTimer();
    expect(dwell.sample(true, 0)).toBe(false);
    expect(dwell.sample(true, 999)).toBe(false);
    expect(dwell.sample(false, 1000)).toBe(false);   // interrupted: starts over
    expect(dwell.sample(true, 1200)).toBe(false);
    expect(dwell.sample(true, 2199)).toBe(false);
    expect(dwell.sample(true, 2200)).toBe(true);
  });
});

function harness(send: (batch: ImpressionBatch) => Promise<unknown>) {
  const timers: { fn: () => void; ms: number }[] = [];
  const queue = createImpressionQueue({ send, schedule: (fn, ms) => { timers.push({ fn, ms }); }, now: () => new Date("2026-11-09T08:00:00Z"),
    timeZone: () => "Asia/Hebron", language: () => "ar" });
  const tick = async () => { const due = timers.splice(0); for (const t of due) t.fn(); await new Promise(r => setTimeout(r, 0)); await new Promise(r => setTimeout(r, 0)); };
  return { queue, timers, tick };
}

describe("impression queue", () => {
  it("reports each recommendation once and batches with display context only", async () => {
    const send = vi.fn(async (_batch: ImpressionBatch) => ({}));
    const { queue, tick, timers } = harness(send);
    expect(queue.report({ recommendationId: 7, position: 1, listSize: 3 })).toBe(true);
    expect(queue.report({ recommendationId: 7, position: 1, listSize: 3 })).toBe(false);   // rerender
    expect(queue.report({ recommendationId: 8, position: 2, listSize: 3 })).toBe(true);
    expect(timers[0].ms).toBe(300);
    await tick();
    expect(send).toHaveBeenCalledTimes(1);
    const batch = send.mock.calls[0][0] as ImpressionBatch;
    expect(batch).toEqual({ surface: "today_plan", timeZoneId: "Asia/Hebron", language: "ar", items: [
      { recommendationId: 7, position: 1, listSize: 3, clientObservedAt: "2026-11-09T08:00:00.000Z" },
      { recommendationId: 8, position: 2, listSize: 3, clientObservedAt: "2026-11-09T08:00:00.000Z" }] });
    expect(Object.keys(batch.items[0]).sort()).toEqual(["clientObservedAt", "listSize", "position", "recommendationId"]);
    expect(queue.report({ recommendationId: 8, position: 1, listSize: 2 })).toBe(false);   // after navigation/language switch
    await tick();
    expect(send).toHaveBeenCalledTimes(1);
  });

  it("retries network failures with backoff and then delivers exactly once", async () => {
    let fail = 2;
    const send = vi.fn(async (_batch: ImpressionBatch) => { if (fail-- > 0) throw new ApiError("offline", 0); return {}; });
    const { queue, tick, timers } = harness(send);
    queue.report({ recommendationId: 11, position: 1, listSize: 1 });
    await tick();                                  // attempt 1 fails
    expect(timers[0].ms).toBe(1000);
    await tick();                                  // attempt 2 fails
    expect(timers[0].ms).toBe(2000);
    await tick();                                  // attempt 3 succeeds
    expect(send).toHaveBeenCalledTimes(3);
    expect(send.mock.calls.map(c => (c[0] as ImpressionBatch).items.map(i => i.recommendationId))).toEqual([[11], [11], [11]]);
    expect(timers).toHaveLength(0);
    expect(queue.pendingCount()).toBe(0);
  });

  it("drops client errors without retrying and gives up after the retry budget", async () => {
    const rejected = vi.fn(async (_batch: ImpressionBatch) => { throw new ApiError("not found", 404); });
    const a = harness(rejected);
    a.queue.report({ recommendationId: 5, position: 1, listSize: 1 });
    await a.tick();
    expect(rejected).toHaveBeenCalledTimes(1);
    expect(a.timers).toHaveLength(0);
    expect(a.queue.has(5)).toBe(true);             // never re-sent for this row

    const down = vi.fn(async (_batch: ImpressionBatch) => { throw new ApiError("unavailable", 503); });
    const b = harness(down);
    b.queue.report({ recommendationId: 6, position: 1, listSize: 1 });
    for (let i = 0; i < 10; i++) await b.tick();
    expect(down).toHaveBeenCalledTimes(7);         // first try + 6 retries
    expect(b.queue.has(6)).toBe(false);            // a later display may report it again
  });

  it("classifies retryable errors", () => {
    expect(isRetryable(new ApiError("x", 0))).toBe(true);
    expect(isRetryable(new ApiError("x", 503))).toBe(true);
    expect(isRetryable(new ApiError("x", 429))).toBe(true);
    expect(isRetryable(new ApiError("x", 400))).toBe(false);
    expect(isRetryable(new ApiError("x", 401))).toBe(false);
    expect(isRetryable(new ApiError("x", 404))).toBe(false);
  });
});
