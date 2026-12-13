import { expect, it, vi } from "vitest";
import { androidProvider, appleProvider } from "../wearables/providers";
import { session } from "../wearables/core";
const t = "2026-12-10T06:00:00Z",
  end = "2026-12-10T07:00:00Z";
it("reads walking distance only inside same-origin walking sessions and filters awake time", async () => {
  const base = {
    metadata: { id: "one", dataOrigin: "watch" },
    startTime: t,
    endTime: end,
  };
  const records: Record<string, object[]> = {
    Distance: [{ ...base, distance: { inKilometers: 1 } }],
    ExerciseSession: [
      {
        ...base,
        exerciseType: 79,
        segments: [{ startTime: t, endTime: end, segmentType: 5 }],
      },
    ],
    SleepSession: [
      { ...base, stages: [{ stage: 1, startTime: t, endTime: end }] },
    ],
  };
  const p = androidProvider({
    ExerciseSegmentType: { RUNNING: 5 },
    readRecords: async (k: string) => ({ records: records[k] ?? [] }),
  });
  const out = await p.read(t, end, ["distance", "workout", "sleep"]);
  expect(out.map((r) => r.type).sort()).toEqual([
    "activity",
    "distance",
    "sleepSession",
    "walking",
    "workout",
  ]);
});
it("old source corrections and deletions cause a full retained-window rescan", async () => {
  const api = {
    getChanges: vi
      .fn()
      .mockResolvedValueOnce({
        nextChangesToken: "two",
        hasMore: true,
        deletionChanges: [{ recordId: "old" }],
        upsertionChanges: [],
      })
      .mockResolvedValueOnce({
        nextChangesToken: "three",
        deletionChanges: [],
        upsertionChanges: [],
      }),
  };
  expect(await androidProvider(api).changes("one", ["steps"], t)).toEqual({
    rescan: true,
    token: "three",
  });
  expect(api.getChanges.mock.calls[1][0]).toEqual({ changesToken: "two" });
});
it("failed read keeps the previous committed change token for retry", async () => {
  const changes = vi.fn(async () => ({ token: "a", rescan: false })),
    read = vi.fn(async () => []);
  const s = session("A", {
    name: "Android",
    grants: async () => ["steps"],
    read,
    changes,
  });
  await s.sync("A", new Date(end));
  changes.mockResolvedValue({ token: "b", rescan: false });
  read.mockRejectedValueOnce(Error("offline"));
  await expect(s.sync("A", new Date(end))).rejects.toThrow();
  await s.sync("A", new Date(end));
  expect(changes.mock.calls.map((c) => (c as unknown[])[0])).toEqual([
    null,
    "a",
    "a",
  ]);
});
it("imports HealthKit exercise duration, walking distance, asleep stages and paired source metadata", async () => {
  const s = {
    uuid: "sample",
    sourceRevision: { source: { bundleIdentifier: "test.watch" } },
    startDate: new Date(t),
    endDate: new Date(end),
  };
  const p = appleProvider({
    queryQuantitySamples: async (id: string) =>
      id.endsWith("StepCount") ? [{ ...s, quantity: 32 }] : [],
    queryCategorySamples: async () => [{ ...s, value: 3 }],
    queryWorkoutSamples: async () => [
      {
        ...s,
        workoutActivityType: 52,
        duration: { quantity: 3600 },
        totalDistance: { unit: "meters", quantity: 2000 },
      },
    ],
  });
  const out = await p.read(t, end);
  expect(out.map((r) => [r.type, r.value])).toEqual([
    ["steps", 32],
    ["sleep", 60],
    ["workout", 60],
    ["walking", 2000],
  ]);
  expect(out.every((r) => r.source === "test.watch")).toBe(true);
});
