// Mi Fitness (Xiaomi) through the existing Health Connect / Apple Health path: reading, source name, status of each
// measurement, synchronisation next to Samsung Health and the phone, and the My Health texts in both languages.
// Every record here is synthetic; nothing in this file proves what a real band writes.
import { describe, expect, it, vi } from "vitest";
vi.mock("react-native", () => ({ Platform: { OS: "web" } }));
vi.mock("@react-native-async-storage/async-storage", () => ({ default: { getItem: vi.fn(async () => null), setItem: vi.fn(), removeItem: vi.fn() } }));
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { androidProvider } from "../wearables/providers";
import { normalize, session, total, nightSleep } from "../wearables/core";
import { uploadRecord } from "../wearables/sync";
import { createHealthSync } from "../wearables/healthSync";
import { memoryQueueStore } from "../wearables/queueStorage";
import { fakeWearableApi } from "./helpers/wearableApi";
import { resources } from "../src/localization/core";
import { sourceAppKey } from "../src/wearables/sourceName";
import { MI_FITNESS_TYPES, miFitnessStatuses, sourceSummary } from "../src/wearables/miFitness";

const MI = "com.xiaomi.wearable", SAMSUNG = "com.sec.android.app.shealth", PHONE = "com.android.healthconnect.phone.j0";
const day = "2026-12-20", at = (time: string) => `${day}T${time}:00Z`;
const GRANTS = ["steps", "distance", "energy", "workout", "activity", "pulse", "resting", "sleepSession", "sleep", "weight", "oxygen", "walking"];
let n = 0;
const rec = (source: string, from: string, to: string, extra: object) => ({ startTime: at(from), endTime: at(to),
  metadata: { id: "r" + ++n, dataOrigin: source, lastModifiedTime: at("20:00"), recordingMethod: 2, device: { model: "" } }, ...extra });
const point = (source: string, time: string, extra: object) => ({ time: at(time),
  metadata: { id: "r" + ++n, dataOrigin: source, lastModifiedTime: at("20:00") }, ...extra });

function healthConnect(records: Record<string, object[]>) {
  const types = ["Steps", "Distance", "ActiveCaloriesBurned", "ExerciseSession", "HeartRate", "RestingHeartRate", "SleepSession", "Weight", "OxygenSaturation"];
  return { ExerciseType: { RUNNING: 56, WALKING: 79 }, ExerciseSegmentType: {}, initialize: async () => true,
    getGrantedPermissions: async () => types.map(recordType => ({ accessType: "read", recordType })),
    requestPermission: async () => [], getChanges: async () => ({ nextChangesToken: "t", hasMore: false, deletionChanges: [], upsertionChanges: [] }),
    readRecords: async (kind: string) => ({ records: records[kind] ?? [] }) };
}
const miRecords = () => ({
  Steps: [rec(MI, "09:00", "10:00", { count: 3000 })],
  Distance: [rec(MI, "09:00", "10:00", { distance: { inKilometers: 2.1 } })],
  ActiveCaloriesBurned: [rec(MI, "09:00", "10:00", { energy: { inKilocalories: 150 } })],
  ExerciseSession: [rec(MI, "17:00", "17:40", { exerciseType: 79 })],
  HeartRate: [rec(MI, "09:00", "09:02", { samples: [{ time: at("09:00"), beatsPerMinute: 90 }, { time: at("09:01"), beatsPerMinute: 95 }] })],
  RestingHeartRate: [point(MI, "07:00", { beatsPerMinute: 58 })],
  SleepSession: [rec(MI, "00:00", "07:00", { stages: [{ stage: 4, startTime: at("00:00"), endTime: at("05:00") },
    { stage: 1, startTime: at("05:00"), endTime: at("05:30") }, { stage: 5, startTime: at("05:30"), endTime: at("07:00") }] })],
  Weight: [point(MI, "08:00", { weight: { inKilograms: 80 } })],
  OxygenSaturation: [point(MI, "03:00", { percentage: 97 })],
});

describe("reading Mi Fitness records from Health Connect", () => {
  it("accepts and maps every supported record type with its source and unit", async () => {
    const out = await androidProvider(healthConnect(miRecords())).read(at("00:00"), at("23:00"), GRANTS);
    const by = (type: string) => out.filter(r => r.type === type).map(r => [r.value, r.unit]);
    expect(by("steps")).toEqual([[3000, "count"]]);
    expect(by("distance")).toEqual([[2.1, "km"]]);
    expect(by("energy")).toEqual([[150, "kcal"]]);
    expect(by("workout")).toEqual([[40, "min"]]);
    expect(by("activity")).toEqual([[40, "min"]]);
    expect(by("pulse").map(x => x[0])).toEqual([90, 95]);
    expect(by("resting")).toEqual([[58, "bpm"]]);
    expect(by("sleep").map(x => x[0])).toEqual([300, 90]);           // awake time left out
    expect(by("weight")).toEqual([[80, "kg"]]);
    expect(by("oxygen")).toEqual([[97, "%"]]);
    expect(out.every(r => r.source === MI)).toBe(true);
    for (const r of out) expect(uploadRecord(normalize(r, "Health Connect", at("23:00")))).toMatchObject({ source: MI });
  });

  it("sends an empty device name as not given, and keeps a real one unchanged", async () => {
    const steps = [rec(MI, "09:00", "10:00", { count: 1 }), rec(SAMSUNG, "11:00", "12:00", { count: 1 })];
    (steps[1] as any).metadata.device = { model: "SM-R960" };
    const out = await androidProvider(healthConnect({ Steps: steps })).read(at("00:00"), at("23:00"), ["steps"]);
    expect(out.map(r => r.device)).toEqual([null, "SM-R960"]);
  });

  it("does not add up Xiaomi, Samsung and phone records of the same time", async () => {
    const provider = androidProvider(healthConnect({
      Steps: [rec(MI, "09:00", "10:00", { count: 3000 }), rec(SAMSUNG, "09:06", "09:54", { count: 2900 }), rec(PHONE, "09:12", "09:48", { count: 2500 }),
        rec(PHONE, "12:00", "12:30", { count: 400 })],
      SleepSession: [rec(MI, "00:00", "07:00", { stages: [] }), rec(SAMSUNG, "00:30", "07:30", { stages: [] })],
    }));
    const { rows } = await session("A", provider).sync("A", new Date(at("23:00")));
    expect(total(rows, "steps", day, "UTC")).toEqual({ value: 3400, skipped: 2 });
    expect(nightSleep(rows, day, "UTC")).toBe(450);
  });
});

describe("source identification", () => {
  it("names the Xiaomi apps exactly and never guesses", () => {
    expect(sourceAppKey(MI)).toBe("miFitness");
    expect(sourceAppKey("com.xiaomi.miwatch.pro")).toBe("miFitness");
    expect(sourceAppKey("com.xiaomi.hm.health")).toBe("zeppLife");
    expect(sourceAppKey("HM.wristband")).toBe("zeppLife");
    expect(sourceAppKey("com.xiaomi.mihome")).toBe("xiaomiHome");
    for (const x of ["com.xiaomi.wearable.fake", "x.com.xiaomi.wearable", "com.xiaomi.other", "android.fake"]) expect(sourceAppKey(x)).toBe("other");
  });
  it("keeps the names of the existing sources", () => {
    expect([SAMSUNG, PHONE, "android", "com.apple.health.1A2B", "com.google.android.apps.fitness"].map(sourceAppKey))
      .toEqual(["samsung", "phone", "phone", "appleHealth", "googleFit"]);
  });
  it("lists each app once with its measurements and no package name", () => {
    const row = (source: string, type: string) => ({ provider: "health_connect", record: { source, type, start: at("09:00"), end: at("10:00"), value: 1 } });
    const list = sourceSummary([row(SAMSUNG, "steps"), row(MI, "steps"), row(MI, "sleepSession"), row(MI, "sleep"), row(MI, "activity"), row(PHONE, "steps")]);
    expect(list[0].types).toEqual(["steps", "sleep"]);
    expect(list.map(x => x.app).sort()).toEqual(["Mi Fitness (Xiaomi)", "Samsung Health", "this phone"].sort());
    expect(sourceSummary(undefined)).toEqual([]);
  });
});

describe("supported, unavailable and unverified measurements", () => {
  const row = (source: string, type: string) => ({ provider: "health_connect", record: { source, type, start: at("09:00"), end: at("10:00"), value: 1 } });
  it("says only what Xiaomi documents before any record arrived", () => {
    const android = miFitnessStatuses([], "health_connect"), apple = miFitnessStatuses([], "healthkit");
    expect(android.received).toEqual([]);
    expect(android.supported).toEqual(["workout"]);
    expect(android.unverified).toEqual(["steps", "distance", "energy", "sleep", "pulse", "resting", "oxygen", "weight"]);
    expect(android.unavailable).toEqual(["bloodPressure", "glucose"]);
    expect(apple.supported).toEqual(["sleep", "pulse", "oxygen"]);
    expect(Object.values(android).flat().sort()).toEqual([...MI_FITNESS_TYPES].sort());
  });
  it("becomes received only for a type that Mi Fitness itself recorded", () => {
    const s = miFitnessStatuses([row(MI, "steps"), row(MI, "sleep"), row(SAMSUNG, "pulse")], "health_connect");
    expect(s.received).toEqual(["steps", "sleep"]);
    expect(s.unverified).toContain("pulse");
  });
});

describe("synchronisation", () => {
  it("uploads Mi Fitness records with the others, repeats nothing and tells the screens to reload", async () => {
    const api = fakeWearableApi(), user = { userId: randomUUID() };
    const now = Date.now(), iso = (minutes: number) => new Date(now - minutes * 60000).toISOString();
    const steps = (source: string, id: string, count: number) => ({ startTime: iso(60), endTime: iso(30), count,
      metadata: { id, dataOrigin: source, lastModifiedTime: iso(20), device: { model: "" } } });
    const records = [steps(MI, "mi", 900), steps(SAMSUNG, "sh", 880)];
    const native = androidProvider(healthConnect({ Steps: records }));
    const sync = createHealthSync({ getToken: () => api.token(user.userId), getUser: () => user, baseUrl: () => api.base, storage: memoryQueueStore(),
      uuid: randomUUID, platformProvider: "Health Connect", fetcher: api.fetch, zone: () => "UTC", nativeProvider: () => native });
    await sync.connect();
    expect(sync.state().lastResult).toMatchObject({ read: 2, inserted: 2, changed: true });
    expect(sync.state().history.map((r: any) => r.record.source).sort()).toEqual([SAMSUNG, MI].sort());
    expect(miFitnessStatuses(sync.state().history, "health_connect").received).toEqual(["steps"]);
    await sync.syncNow();
    expect(sync.state().lastResult).toMatchObject({ inserted: 0, updated: 0, changed: false });
    await sync.disconnect();                                          // consent withdrawn: Xiaomi records leave as well
    expect(sync.state().history).toEqual([]);
  });
});

describe("My Health texts", () => {
  const w = (l: "en" | "ar") => (resources as any)[l].translation.wearables;
  const flat = (x: any, p = ""): [string, string][] => typeof x === "string" ? [[p, x]] : Object.entries(x).flatMap(([k, v]) => flat(v, p + "." + k));
  it("has every Mi Fitness text in English and Arabic with the same placeholders", () => {
    for (const section of ["miFitness", "sourceApps", "apps"]) {
      const en = flat(w("en")[section]), ar = new Map(flat(w("ar")[section]));
      expect([...ar.keys()].sort()).toEqual(en.map(x => x[0]).sort());
      for (const [k, v] of en) expect(ar.get(k)!.match(/{{\w+}}/g)).toEqual(v.match(/{{\w+}}/g));
      if (section !== "apps") for (const v of ar.values()) expect(v).toMatch(/[؀-ۿ]/);
    }
    for (const l of ["en", "ar"] as const) expect(w(l).noRecords).toContain("Mi Fitness");
  });
  it("adds no Xiaomi permission, service or package to the app", () => {
    for (const f of ["package.json", "app.config.js", "app.json", "wearables/providers.js", "wearables/sync.js"]) expect(readFileSync(f, "utf8")).not.toMatch(/xiaomi|huami/i);
  });
});
