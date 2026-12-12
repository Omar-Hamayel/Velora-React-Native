import { it, expect, vi } from "vitest";
import {
  normalize,
  session,
  total,
  nightSleep,
  localDay,
  daysEnding,
} from "../wearables/core";
import { appleProvider, androidProvider } from "../wearables/providers";
const t = "2026-12-10T06:00:00Z",
  end = "2026-12-10T07:00:00Z";
const row = {
  type: "steps",
  unit: "count",
  value: 400,
  start: t,
  end,
  id: "one",
  source: "watch",
};
it("normalizes known unit and offset and preserves absent records", () => {
  expect(
    normalize(
      {
        ...row,
        type: "weight",
        unit: "lb",
        value: 100,
        start: "2026-12-10T08:00:00+02:00",
      },
      "ios",
      t,
    ),
  ).toMatchObject({ value: 45.359237, start: "2026-12-10T06:00:00.000Z" });
  expect(() => normalize({ ...row, value: null }, "ios", t)).toThrow();
  expect(() => normalize({ ...row, unit: "?" }, "ios", t)).toThrow();
  expect(() => normalize({ ...row, start: "2026-12-10" }, "ios", t)).toThrow();
  expect(total([], "steps", "2026-12-10", "UTC").value).toBeNull();
});
it("deduplicates overlapping sources deterministically and keeps timezone boundaries", () => {
  const records = [
    row,
    { ...row, source: "phone", id: "b" },
    { ...row, id: "c", start: end, end: "2026-12-10T07:30:00Z" },
  ].map((r) => normalize(r, "android", end));
  expect(total(records, "steps", "2026-12-09", "America/Los_Angeles")).toEqual({
    value: 800,
    skipped: 1,
  });
  expect(localDay(t, "Asia/Hebron")).toBe("2026-12-10");
  expect(daysEnding("2026-01-01")[0]).toBe("2025-12-26");
});
it("uses elapsed sleep time through fall DST and unions stages", () => {
  const r = {
    ...row,
    type: "sleep",
    start: "2026-11-01T04:30:00.000Z",
    end: "2026-11-01T07:30:00.000Z",
  };
  expect(nightSleep([r, r], "2026-11-01", "America/New_York")).toBe(180);
});
it("isolates accounts, retries a failed window and clears revoked access", async () => {
  const p = {
    name: "p",
    grants: vi.fn(async () => ["steps"]),
    read: vi.fn(async () => [row, row]),
  };
  const a = session("A", p),
    b = session("B", p);
  expect(b.snapshot().rows).toEqual([]);
  await expect(a.sync("B")).rejects.toThrow("session");
  expect((await a.sync("A", new Date(end))).rows.length).toBe(1);
  p.read.mockRejectedValueOnce(Error("offline"));
  await expect(a.sync("A")).rejects.toThrow("offline");
  expect(a.snapshot().syncedAt).toBe(new Date(end).toISOString());
  p.grants.mockResolvedValue([]);
  await expect(a.sync("A")).rejects.toThrow("permission");
  expect(a.snapshot().rows).toEqual([]);
});
it("Android requests read-only permissions and drains pages only for granted types", async () => {
  const api = {
    initialize: () => true,
    requestPermission: vi.fn(),
    getGrantedPermissions: () => [{ recordType: "Steps", accessType: "read" }],
    readRecords: vi
      .fn()
      .mockResolvedValueOnce({ pageToken: "next", records: [] })
      .mockResolvedValueOnce({
        records: [
          {
            count: 32,
            startTime: t,
            endTime: end,
            metadata: { id: "hc", dataOrigin: "watch" },
          },
        ],
      }),
  };
  const p = androidProvider(api);
  expect(await p.connect()).toEqual(["steps"]);
  expect(
    api.requestPermission.mock.calls[0][0].every(
      (p: { accessType: string }) => p.accessType === "read",
    ),
  ).toBe(true);
  expect(await p.read(t, end, ["steps"])).toMatchObject([
    { value: 32, externalId: "hc" },
  ]);
  expect(api.readRecords.mock.calls[1][1].pageToken).toBe("next");
});
it("Apple request completion with no accessible samples leaves the dashboard empty", async () => {
  const api = {
    isHealthDataAvailable: () => true,
    requestAuthorization: vi.fn(),
    queryQuantitySamples: () => [],
    queryCategorySamples: () => [],
    queryWorkoutSamples: () => [],
  };
  const p = appleProvider(api);
  await p.connect();
  expect(await p.read(t, end)).toEqual([]);
  expect(api.requestAuthorization.mock.calls[0][0].toShare).toBeUndefined();
});
