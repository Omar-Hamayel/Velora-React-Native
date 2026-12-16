// REC13B-W: what the My Health connection card says and offers (pure, shared by the screen and the tests).
import type { Overview } from "./useHealthOverview";

/** What the connection card says and offers, from the controller state and the server dashboard. */
export function connectionView(input: { connected: boolean; busy: boolean; phase: string; error: string | null;
  lastSync: string | null | undefined; anyData: boolean }) {
  const { connected, busy, phase, error, lastSync, anyData } = input;
  if (busy) return { tone: "gray" as const, label: phase === "loading" ? "status.loading" : "status.syncing", action: null, notice: null };
  if (error && error !== "expo_go") {
    const action = ["permission", "consent"].includes(error) ? "permissions" : error === "unavailable" ? "settings"
      : ["auth", "account_mismatch"].includes(error) ? null : "retry";
    return { tone: "amber" as const, label: "status.needsAttention", action, notice: "status." + error };
  }
  if (!connected) return { tone: "gray" as const, label: "status.notConnected", action: "connect", notice: null };
  if (!lastSync) return { tone: "gray" as const, label: "status.connectedNotSynced", action: "sync", notice: null };
  return { tone: "green" as const, label: "status.synced", action: null, notice: anyData ? null : "noRecords" };
}

export function anyMeasurement(o: Overview | null | undefined): boolean {
  if (!o) return false;
  const series = ["steps", "activity", "energy", "walking", "distance"].flatMap(k => ((o as Record<string, unknown>)[k] as { value: number | null }[] | undefined) ?? []);
  return o.latestDetailed.length > 0 || series.some(d => d.value !== null) || o.sleep.some(n => n.minutes !== null);
}
