// REC13B-W: sleep-stage breakdown of one night from the synchronised history (Health Connect and Apple Health stage
// codes). Only recorded asleep intervals count; awake, out-of-bed and in-bed time never do. Returns null when the night
// has no staged record, so the screen shows nothing rather than an invented split.
export type StageKey = "deep" | "rem" | "light" | "asleep";
export type HistoryRow = { provider: string; record: { type: string; start: string; end: string; value: number | null; source?: string;
  sleep?: { stage?: string | null } | null } };

// Health Connect: 2 sleeping, 4 light, 5 deep, 6 REM; "unstaged" a session without stages.
// Apple Health: 1 asleep (unspecified), 3 core (light), 4 deep, 5 REM.
const STAGE: Record<string, Record<string, StageKey>> = {
  health_connect: { "2": "asleep", "4": "light", "5": "deep", "6": "rem", unstaged: "asleep" },
  healthkit: { "1": "asleep", "3": "light", "4": "deep", "5": "rem" },
};

/** Night ending on `night` (yyyy-mm-dd, local): asleep intervals ending between 18:00 the evening before and 12:00. */
export function sleepStages(history: HistoryRow[] | null | undefined, night: string, zoneOffsetMinutes = new Date().getTimezoneOffset()):
  Partial<Record<StageKey, number>> | null {
  const noon = Date.parse(night + "T12:00:00Z") + zoneOffsetMinutes * 60000;
  const evening = noon - 18 * 3600000;
  // One source per night (the one that recorded the most staged sleep), so a watch and a phone are not added up.
  const bySource = new Map<string, Partial<Record<StageKey, number>>>();
  for (const row of history ?? []) {
    const r = row.record;
    if (r.type !== "sleep" || !r.sleep?.stage) continue;
    const key = STAGE[row.provider]?.[r.sleep.stage];
    const start = Date.parse(r.start), end = Date.parse(r.end);
    if (!key || !(end > start) || end > noon || start < evening) continue;
    const id = row.provider + "|" + (r.source ?? "");
    const out = bySource.get(id) ?? {};
    out[key] = (out[key] ?? 0) + (end - start) / 60000;
    bySource.set(id, out);
  }
  const total = (x: Partial<Record<StageKey, number>>) => (x.deep ?? 0) + (x.rem ?? 0) + (x.light ?? 0);
  const best = [...bySource.values()].filter(x => total(x) > 0).sort((a, b) => total(b) - total(a))[0];
  return best ?? null;
}
