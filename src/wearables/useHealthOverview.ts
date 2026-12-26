// REC-12B: the server health dashboard (imported Apple Health or Health Connect observations of the signed-in account)
// shared by Home and My Health. Reads the server only; native sync stays an explicit action or the foreground sync.
import { useEffect, useState } from "react";
import { healthCapability, healthSync, platformProviderName } from "./appHealthSync";

export type Total = { day: string; value: number | null; unit: string; partial: boolean; skipped: number };
export type Latest = { provider: string; type: string; value: number | null; unit: string; end: string; source: string; device?: string | null;
  recordingMethod?: string | null; mealRelation?: string | null; pairId?: string | null; ageHours: number; stale: boolean };
/** REC19: one night after the server compared its sources: the value used, from which source, and each source's own record. */
export type Night = { night: string; minutes: number | null; sources: string[]; provider?: string | null; status?: string; stages?: Record<string, number> | null; awakeMinutes?: number | null };
export type Overview = {
  sourceChoices?: { metric: string; provider: string; source: string }[];
  today: string; connections: { provider: string; active: boolean; grantedTypes: string[]; lastSuccessfulSync: string | null }[];
  dailyTotals: { type: string; total: Total }[]; steps: Total[]; activity: Total[]; sleep: Night[];
  latestDetailed: Latest[]; bloodPressure: { systolic: number; diastolic: number; end: string; provider: string; source: string; device?: string | null } | null;
  unpairedBloodPressure: boolean; lastSuccessfulSync: string | null;
  verifications: { id: number; provider: string; source: string; device?: string | null; kind: string }[];
  sources: { provider: string; source: string; device?: string | null }[];
  recommendationUse: { allowed: boolean; blockedReason: string | null; metrics: { type: string; use: string; used: boolean; reason: string; readings: number }[] };
};
export type SyncResult = { at: string; trigger: string; read: number; inserted: number; updated: number; deleted: number; changed: boolean };
export type HealthState = { phase: string; error: string | null; overview: Overview | null; queue: { pending: number } | null;
  history?: unknown[]; lastResult?: SyncResult | null; retryAt?: string | null };

export const PROVIDER_CODE: Record<string, string> = { "Health Connect": "health_connect", "Apple Health": "healthkit" };

export function useHealthOverview(loadOnMount = true) {
  const providerName = platformProviderName();
  const [state, setState] = useState<HealthState>({ phase: "loading", error: null, overview: null, queue: null });
  useEffect(() => {
    const sync = healthSync();
    const stop = sync.subscribe((next: HealthState) => setState(next));
    if (loadOnMount) sync.load().catch(() => undefined);
    return () => { stop(); };
  }, [loadOnMount]);
  const code = providerName ? PROVIDER_CODE[providerName] : null;
  const connection = state.overview?.connections.find(c => c.provider === code) ?? null;
  return { state, providerName, code, connection, capability: healthCapability() };
}

export function latest(o: Overview | null | undefined, type: string): Latest | null {
  return o?.latestDetailed.find(x => x.type === type) ?? null;
}

export function dailyTotal(o: Overview | null | undefined, type: string): Total | null {
  return o?.dailyTotals.find(x => x.type === type)?.total ?? null;
}
