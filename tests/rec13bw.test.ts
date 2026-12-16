// REC13B-W: one normal application, working health-platform synchronisation and a clean My Health screen.
import { describe, expect, it, vi } from "vitest";
vi.mock("react-native", () => ({ Platform: { OS: "web" } }));
vi.mock("@react-native-async-storage/async-storage", () => ({ default: { getItem: vi.fn(async () => null), setItem: vi.fn(), removeItem: vi.fn() } }));
vi.mock("../src/v3/ui", () => ({ COLORS: new Proxy({}, { get: () => "#000000" }) }));
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { memoryQueueStore } from "../wearables/queueStorage";
import { createHealthSync, errorCode, RETRY_DELAYS_MS } from "../wearables/healthSync";
import { androidProvider } from "../wearables/providers";
import { fakeWearableApi } from "./helpers/wearableApi";
import { resources } from "../src/localization/core";
import { sleepStages } from "../src/wearables/sleepStages";
import { sourceAppKey } from "../src/wearables/sourceName";
import { metric } from "../src/home/metrics";
import { anyMeasurement, connectionView } from "../src/wearables/healthView";

function step(id: string, value: number, minutesAgo = 30) {
  const end = new Date(Date.now() - minutesAgo * 60000);
  return { id, externalId: id, source: "com.sec.android.app.shealth", type: "steps", value, unit: "count",
    start: new Date(+end - 600000).toISOString(), end: end.toISOString(), recordingMethod: "automatic", device: "watch-1" };
}

const fixed = [step("s1", 1200)];
function harness(rows: () => any[] = () => fixed, fetchWrap?: (f: any) => any) {
  const api = fakeWearableApi();
  const user = { userId: randomUUID() };
  let now = Date.now();
  let granted: string[] = [];
  const timers: { fn: () => void; ms: number }[] = [];
  const sync = createHealthSync({
    getToken: () => api.token(user.userId), getUser: () => user, baseUrl: () => api.base, storage: memoryQueueStore(),
    uuid: randomUUID, platformProvider: "Health Connect", fetcher: fetchWrap ? fetchWrap(api.fetch) : api.fetch,
    zone: () => "UTC", clock: () => now,
    nativeProvider: () => ({ name: "Health Connect", async connect() { granted = ["steps"]; return granted; },
      async resume() { return granted; }, async grants() { return granted; }, async read() { return rows(); } }),
    timers: { set: (fn: () => void, ms: number) => { timers.push({ fn, ms }); return timers.length; }, clear: () => undefined },
  });
  return { sync, api, timers, advance: (ms: number) => { now += ms; } };
}

describe("synchronisation", () => {
  it("runs the first synchronisation right after the permissions and reports what it stored", async () => {
    const { sync } = harness();
    const overview = await sync.connect();
    expect(overview.lastSuccessfulSync).toBeTruthy();
    expect(sync.state().lastResult).toMatchObject({ trigger: "initial", read: 1, inserted: 1, changed: true });
  });

  it("records a successful synchronisation that found nothing new (no more 'never synced')", async () => {
    const { sync } = harness(() => []);
    const overview = await sync.connect();
    expect(overview.lastSuccessfulSync).toBeTruthy();
    expect(overview.connections[0].cursor).toBe(1);
    expect(sync.state().lastResult).toMatchObject({ read: 0, inserted: 0, changed: false });
  });

  it("waits for a dashboard load instead of skipping the foreground synchronisation", async () => {
    const { sync, advance } = harness();
    await sync.connect();
    advance(16 * 60 * 1000);
    const load = sync.load();
    const auto = sync.autoSync();
    await load;
    expect(await auto).toBe(true);
    expect(sync.state().lastResult?.trigger).toBe("foreground");
  });

  it("retries a failed synchronisation automatically, but never a permission problem", async () => {
    let down = false;
    const { sync, timers, advance } = harness(undefined, (f: any) => async (url: string, init: RequestInit) => {
      if (down && url.endsWith("/batches")) throw Error("network down"); return f(url, init); });
    await sync.connect();
    down = true; advance(16 * 60 * 1000);
    expect(await sync.autoSync()).toBe(false);
    expect(sync.state().error).toBe("offline");
    expect(timers.map(x => x.ms)).toEqual([RETRY_DELAYS_MS[0]]);
    expect(sync.state().retryAt).toBeTruthy();
    down = false;
    timers[0].fn();
    await vi.waitFor(() => expect(sync.state().lastResult?.trigger).toBe("retry"));
    expect(sync.state().error).toBeNull();
    expect(errorCode(Error("permission"))).toBe("permission");
    expect(errorCode(Error("consent_scope_changed"))).toBe("consent");
    expect(errorCode(Object.assign(Error("server_error"), { status: 500 }))).toBe("server");
  });

  it("does not create duplicates when the same records are read again", async () => {
    const { sync } = harness();
    await sync.connect();
    const again = await sync.syncNow();
    expect(sync.state().lastResult).toMatchObject({ trigger: "manual", inserted: 0, updated: 0, changed: false });
    expect(again.steps.filter((d: any) => d.value !== null).length).toBeLessThanOrEqual(1);
  });
});

describe("Health Connect reading", () => {
  const t = "2026-12-10T06:00:00Z", end = "2026-12-10T07:00:00Z";
  const base = { metadata: { id: "one", dataOrigin: "com.sec.android.app.shealth" }, startTime: t, endTime: end };
  const api = (records: Record<string, object[]>) => ({
    ExerciseType: { WALKING: 79, YOGA: 83 }, ExerciseSegmentType: { RUNNING: 5, PAUSE: 9 },
    readRecords: async (k: string) => ({ records: records[k] ?? [] }) });

  it("counts an aerobic session without segments as active minutes, less pauses", async () => {
    const p = androidProvider(api({ ExerciseSession: [{ ...base, exerciseType: 79,
      segments: [{ startTime: "2026-12-10T06:20:00Z", endTime: "2026-12-10T06:30:00Z", segmentType: 9 }] }] }));
    const out = await p.read(t, end, ["workout", "activity"]);
    expect(out.find(r => r.type === "activity")).toMatchObject({ value: 50, context: "aerobic exercise session without segments" });
  });

  it("does not turn a non-aerobic session into active minutes", async () => {
    const p = androidProvider(api({ ExerciseSession: [{ ...base, exerciseType: 83, segments: [] }] }));
    expect((await p.read(t, end, ["workout", "activity"])).some(r => r.type === "activity")).toBe(false);
  });

  it("counts a sleep session without stages as sleep and a staged one by its asleep stages only", async () => {
    const unstaged = androidProvider(api({ SleepSession: [{ ...base, stages: [] }] }));
    expect((await unstaged.read(t, end, ["sleep"])).find(r => r.type === "sleep")).toMatchObject({ value: 60,
      sleep: { stage: "unstaged" } });
    const staged = androidProvider(api({ SleepSession: [{ ...base, stages: [
      { stage: 1, startTime: t, endTime: "2026-12-10T06:10:00Z" }, { stage: 5, startTime: "2026-12-10T06:10:00Z", endTime: end }] }] }));
    const sleep = (await staged.read(t, end, ["sleep"])).filter(r => r.type === "sleep");
    expect(sleep.map(r => r.value)).toEqual([50]);
  });

  it("asks for background reading only when Health Connect supports it", async () => {
    const requested: any[] = [];
    const hc = (status: number) => ({ initialize: async () => true, getGrantedPermissions: async () => [{ accessType: "read", recordType: "Steps" }],
      requestPermission: async (p: any[]) => { requested.push(p); return p; }, getFeatureStatus: async () => status,
      HealthConnectFeature: { READ_HEALTH_DATA_IN_BACKGROUND: 1 }, FeatureStatus: { AVAILABLE: 2 } });
    await androidProvider(hc(2)).connect();
    await androidProvider(hc(1)).connect();
    expect(requested[0].some((p: any) => p.recordType === "BackgroundAccessPermission")).toBe(true);
    expect(requested[1].some((p: any) => p.recordType === "BackgroundAccessPermission")).toBe(false);
  });
});

describe("My Health presentation", () => {
  it("distinguishes connected from synchronised and names the next action", () => {
    const v = (x: Partial<Parameters<typeof connectionView>[0]>) => connectionView({ connected: true, busy: false, phase: "ready",
      error: null, lastSync: "2026-12-16T03:17:26Z", anyData: true, ...x });
    expect(v({ connected: false, lastSync: null })).toMatchObject({ label: "status.notConnected", action: "connect" });
    expect(v({ lastSync: null })).toMatchObject({ label: "status.connectedNotSynced", action: "sync" });
    expect(v({})).toMatchObject({ label: "status.synced", notice: null });
    expect(v({ anyData: false })).toMatchObject({ notice: "noRecords" });
    expect(v({ error: "offline" })).toMatchObject({ label: "status.needsAttention", action: "retry", notice: "status.offline" });
    expect(v({ error: "consent" })).toMatchObject({ action: "permissions" });
  });

  it("shows the latest recorded day when today has nothing yet, never 0, and no source", () => {
    const o: any = { latestDetailed: [], sleep: [], dailyTotals: [{ type: "steps", total: { day: "2026-12-16", value: null, unit: "count", partial: false } }],
      steps: [{ day: "2026-12-15", value: 4321, unit: "count", partial: true }, { day: "2026-12-16", value: null, unit: "count", partial: true }] };
    const m = metric("steps", o, "en");
    expect(m.value).toBe("4,321");
    expect(m.note).toBeNull();                                  // a finished day is not labelled "partial day"
    expect(m.source).toBeNull();
    expect(metric("activity", o, "en").value).toBeNull();
    expect(anyMeasurement(o)).toBe(true);
  });

  it("gives sleep stages from one source and nothing when the night has no stages", () => {
    const row = (stage: string, start: string, end: string, source = "watch") =>
      ({ provider: "health_connect", record: { type: "sleep", start, end, value: 0, source, sleep: { stage } } });
    const h = [row("5", "2026-12-15T23:00:00Z", "2026-12-16T00:30:00Z"), row("6", "2026-12-16T00:30:00Z", "2026-12-16T01:30:00Z"),
      row("4", "2026-12-16T01:30:00Z", "2026-12-16T05:00:00Z"), row("4", "2026-12-15T23:00:00Z", "2026-12-16T05:00:00Z", "phone")];
    expect(sleepStages(h, "2026-12-16", 0)).toEqual({ deep: 90, rem: 60, light: 210 });
    expect(sleepStages([row("unstaged", "2026-12-15T23:00:00Z", "2026-12-16T05:00:00Z")], "2026-12-16", 0)).toBeNull();
  });

  it("names source apps without package names", () => {
    expect(sourceAppKey("com.sec.android.app.shealth")).toBe("samsung");
    expect(sourceAppKey("com.android.healthconnect.phone.j95f8762ad6f7379bb01236294686d6f2")).toBe("phone");
    expect(sourceAppKey("com.unknown.app")).toBe("other");
  });

  it("has no technical sections, identifiers or development messages", () => {
    const screen = readFileSync("src/screens/MyHealthScreen.tsx", "utf8");
    for (const banned of ["recommendationUse\")", "t(\"sources\")", "blocked.", ".device}", "src.source", "{src.", "reasonText"])
      expect(screen).not.toContain(banned);
    const en = JSON.stringify((resources.en.translation as any).wearables);
    expect(en).not.toMatch(/development|pilot policy|fictional/i);
  });

  it("has every new My Health string in Arabic", () => {
    const en = (resources.en.translation as any).wearables, ar = (resources.ar.translation as any).wearables;
    for (const k of ["retry", "retryAt", "openSettings", "noRecords", "activityWindow", "stagesLine", "bpFrom", "glucoseFrom"])
      expect(ar[k]).toMatch(/[؀-ۿ]/);
    for (const k of Object.keys(en.status)) expect(ar.status[k]).toBeTruthy();
    for (const k of Object.keys(en.apps)) expect(ar.apps[k]).toBeTruthy();
  });
});

describe("one normal application", () => {
  it("has no developer, research, evaluation, pilot or testing screens or switches", () => {
    const app = readFileSync("App.tsx", "utf8");
    expect(app).not.toMatch(/DeveloperScreen|ResearchProfilesScreen|EvaluationInputScreen|tokenHasRole|evaluationSession/);
    for (const f of ["src/screens/HomeScreen.tsx", "src/screens/ProfileScreen.tsx", "src/home/RecommendationsSummary.tsx",
      "src/screens/RecommendationsV3Screen.tsx", "src/v3/PlanView.tsx", "src/v3/RecommendationBoard.tsx", "src/screens/HealthProfileV3Screen.tsx"]) {
      const text = readFileSync(f, "utf8");
      expect(text, f).not.toMatch(/onGoToDeveloper|evaluation_available|testing_deployment|pilotBanner|testBanner|pilotLabel|useEvaluation/);
    }
  });
});
