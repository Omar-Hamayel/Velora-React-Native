import { it, expect } from "vitest";
import { randomUUID } from "node:crypto";
import { syncClient, uploadRecord } from "../wearables/sync";
import { memoryQueueStore } from "../wearables/queueStorage";
import { fakeWearableApi, ROOT } from "./helpers/wearableApi";

// REC-09C: the sync client runs against the integrated Backend contract (/api/v1/wearables, VeLora session token).
// The REC-09B prototype host and its separate test token issuer are no longer used.
const api = fakeWearableApi();
const fetch = api.fetch;
const base = api.base;
const root = ROOT;
const token = api.token;

it("restores an uncertain committed upload after client recreation", async () => {
  const storage = memoryQueueStore();
  const owner = randomUUID();
  let drop = true;
  const first = client({
    storage,
    fetcher: async (url: string, init: RequestInit) => {
      const response = await fetch(url, init);
      if (url.endsWith("/batches") && drop) {
        drop = false;
        throw Error("lost acknowledgement");
      }
      return response;
    },
  });
  await first.signIn(token(owner));
  await allow(first);
  await expect(
    first.upload(snapshot([row()]), "Health Connect", ["steps"], "UTC"),
  ).rejects.toThrow();
  first.signOut();
  const restarted = client({ storage });
  await restarted.signIn(token(owner));
  expect(restarted.status().pending).toBe(1);
  await restarted.retry();
  expect((await restarted.refresh("UTC")).history).toHaveLength(1);
  expect(restarted.status().pending).toBe(0);
});

it("restores offline consent withdrawal after client recreation", async () => {
  const storage = memoryQueueStore();
  const owner = randomUUID();
  const first = client({
    storage,
    fetcher: async (url: string, init: RequestInit) => {
      if (init.method === "DELETE") throw Error("offline");
      return fetch(url, init);
    },
  });
  await first.signIn(token(owner));
  await allow(first);
  await first.upload(snapshot([row()]), "Health Connect", ["steps"], "UTC");
  await expect(first.disconnect("Health Connect")).rejects.toThrow();
  first.signOut();
  const restarted = client({ storage });
  await restarted.signIn(token(owner));
  expect(restarted.status().pendingRevocations).toBe(1);
  await restarted.retry({ withdrawalsOnly: true });
  expect((await restarted.refresh("UTC")).history).toEqual([]);
});

it("recovers a multi-client cursor conflict without dropping either pending operation", async () => {
  const owner = randomUUID();
  let advance = true;
  const other = client();
  await other.signIn(token(owner));
  await allow(other);
  const first = client({
    fetcher: async (url: string, init: RequestInit) => {
      if (url.endsWith("/batches") && advance) {
        advance = false;
        await other.upload(
          snapshot([row("other")]),
          "Health Connect",
          ["steps"],
          "UTC",
        );
      }
      return fetch(url, init);
    },
  });
  await first.signIn(token(owner));
  await first.upload(
    snapshot([row("first")]),
    "Health Connect",
    ["steps"],
    "UTC",
  );
  const result = await first.refresh("UTC");
  expect(result.history.map((item: any) => item.record.id).sort()).toEqual([
    "first",
    "other",
  ]);
  expect(first.status().pending).toBe(0);
  await first.upload(snapshot([]), "Health Connect", ["steps"], "UTC");
  expect(
    (await first.refresh("UTC")).history.map((item: any) => item.record.id),
  ).toEqual(["other"]);
});

it("preserves unresolved revision conflicts across restart", async () => {
  const storage = memoryQueueStore();
  const owner = randomUUID();
  const initial = row();
  const first = client({ storage });
  await first.signIn(token(owner));
  await allow(first);
  await first.upload(snapshot([initial]), "Health Connect", ["steps"], "UTC");
  await expect(
    first.upload(
      snapshot([{ ...initial, value: 200 }]),
      "Health Connect",
      ["steps"],
      "UTC",
    ),
  ).rejects.toThrow("record_revision_conflict");
  expect(first.status().phase).toBe("blocked");
  first.signOut();
  const restarted = client({ storage });
  await restarted.signIn(token(owner));
  expect(restarted.status().pending).toBe(1);
  expect(restarted.status().error).toBe("record_revision_conflict");
  expect((await restarted.refresh("UTC")).history[0].record.value).toBe(100);
});

function snapshot(rows: any[]) {
  return {
    rows,
    windowStart: new Date(Date.now() - 8 * 86400000).toISOString(),
    syncedAt: new Date().toISOString(),
    grantedTypes: [...new Set(rows.map((row) => row.type))],
  };
}
function row(id = "sample", type = "steps", value = 100) {
  const now = Date.now();
  return {
    id,
    externalId: id,
    source: "isolated.test.sensor",
    type,
    value,
    unit: "count",
    start: new Date(now - 120000).toISOString(),
    end: new Date(now - 60000).toISOString(),
    syncedAt: new Date(now).toISOString(),
    recordingMethod: "automatic",
  };
}
function client(options = {}) {
  return syncClient(base, { uuid: randomUUID, fetcher: fetch as any, ...options });
}
async function login(owner = randomUUID(), options = {}) {
  const service = client(options);
  await service.signIn(token(owner));
  return { service, owner };
}
async function allow(service: any, grants = ["steps"]) {
  await service.authorize("Health Connect", grants);
}
it("upload reaches the integrated contract and the authenticated dashboard/history", async () => {
  const { service } = await login();
  await allow(service);
  const data = snapshot([row()]);
  await service.upload(data, "Health Connect", ["steps"], "UTC");
  const result = await service.refresh("UTC");
  expect(result.history).toHaveLength(1);
  expect(result.overview.steps).toHaveLength(7);
  expect(result.overview.connections[0].cursor).toBe(1);
  expect(service.status().pending).toBe(0);
  // REC13B-W: an unchanged read is still reported, as one empty checkpoint batch (no record added, cursor advances)
  const again = await service.upload(data, "Health Connect", ["steps"], "UTC");
  expect(again).toMatchObject({ batches: 1, inserted: 0, updated: 0, deleted: 0, read: 1 });
  const after = await service.refresh("UTC");
  expect(after.overview.connections[0].cursor).toBe(2);
  expect(after.history).toHaveLength(1);
});

it("lost response retries the exact already-committed batch safely", async () => {
  let loseResponse = true;
  const { service } = await login(randomUUID(), {
    fetcher: async (url: string, init: RequestInit) => {
      const response = await fetch(url, init);
      if (url.endsWith("/batches") && loseResponse) {
        loseResponse = false;
        throw Error("simulated connection loss after commit");
      }
      return response;
    },
  });
  await allow(service);
  await expect(
    service.upload(snapshot([row()]), "Health Connect", ["steps"], "UTC"),
  ).rejects.toThrow();
  expect(service.status().pending).toBe(1);
  await service.retry();
  expect(service.status().pending).toBe(0);
  const result = await service.refresh("UTC");
  expect(result.history).toHaveLength(1);
  expect(result.overview.connections[0].cursor).toBe(1);
});

it("clears sensitive pending batches on account switch and never attributes A data to B", async () => {
  let fail = true;
  const service = client({
    fetcher: async (url: string, init: RequestInit) => {
      if (url.endsWith("/batches") && fail) throw Error("offline");
      return fetch(url, init);
    },
  });
  await service.signIn(token("account-A-" + randomUUID()));
  await allow(service);
  await expect(
    service.upload(snapshot([row()]), "Health Connect", ["steps"], "UTC"),
  ).rejects.toThrow();
  expect(service.status().pending).toBe(1);
  fail = false;
  await service.signIn(token("account-B-" + randomUUID()));
  expect(service.status().pending).toBe(0);
  await service.retry();
  expect((await service.refresh("UTC")).history).toEqual([]);
});

it("rejects mock providers and strips account, UI and raw native fields", async () => {
  const { service } = await login();
  await expect(
    service.upload(snapshot([row()]), "Demo", ["steps"], "UTC"),
  ).rejects.toThrow("mock");
  expect(() => uploadRecord({ ...row(), source: "Demo" })).toThrow("mock");
  const wire = uploadRecord({
    ...row(),
    userId: "victim",
    raw: { secret: "not-for-upload" },
    provider: "Health Connect",
  });
  expect(wire).not.toHaveProperty("userId");
  expect(wire).not.toHaveProperty("raw");
  expect(wire).not.toHaveProperty("provider");
});

it("native full-window correction and deletion reconciliation reaches the server", async () => {
  const { service } = await login();
  await allow(service);
  const initial = row();
  await service.upload(snapshot([initial]), "Health Connect", ["steps"], "UTC");
  const corrected = {
    ...initial,
    value: 200,
    // one second before the deletion reconciliation below (an in-memory round trip can take less than a millisecond)
    sourceModifiedAt: new Date(Date.now() - 1000).toISOString(),
  };
  await service.upload(
    snapshot([corrected]),
    "Health Connect",
    ["steps"],
    "UTC",
  );
  expect((await service.refresh("UTC")).history[0].record.value).toBe(200);
  await service.upload(snapshot([]), "Health Connect", ["steps"], "UTC");
  expect((await service.refresh("UTC")).history).toEqual([]);
});

it("consent withdrawal retries offline, purges records and requires new explicit consent", async () => {
  let offline = false;
  const { service } = await login(randomUUID(), {
    fetcher: async (url: string, init: RequestInit) => {
      if (offline && init.method === "DELETE") throw Error("offline");
      return fetch(url, init);
    },
  });
  await allow(service);
  await service.upload(snapshot([row()]), "Health Connect", ["steps"], "UTC");
  offline = true;
  await expect(service.disconnect("Health Connect")).rejects.toThrow();
  expect(service.status().pendingRevocations).toBe(1);
  offline = false;
  await service.retry();
  const result = await service.refresh("UTC");
  expect(result.history).toEqual([]);
  expect(result.overview.connections[0].active).toBe(false);
  await expect(
    service.upload(snapshot([row()]), "Health Connect", ["steps"], "UTC"),
  ).rejects.toThrow("consent_required");
});

it("paired blood pressure stays atomic across a 500-operation batch boundary", async () => {
  const { service } = await login();
  await allow(service, ["steps", "systolic", "diastolic"]);
  const rows: any[] = Array.from({ length: 499 }, (_, index) =>
    row("step-" + index),
  );
  const systolic = {
    ...row("bp", "systolic", 120),
    unit: "mmHg",
    pairId: "pair",
  };
  rows.push(systolic, { ...systolic, type: "diastolic", value: 80 });
  await service.upload(
    snapshot(rows),
    "Health Connect",
    ["steps", "systolic", "diastolic"],
    "UTC",
  );
  const result = await service.refresh("UTC");
  expect(result.history).toHaveLength(501);
  expect(result.overview.connections[0].cursor).toBe(2);
});

it("old-session asynchronous responses cannot repopulate the switched account", async () => {
  let unblock: (() => void) | undefined;
  let delayed = false;
  const { service } = await login(randomUUID(), {
    fetcher: async (url: string, init: RequestInit) => {
      const response = await fetch(url, init);
      if (delayed && url.includes("/dashboard"))
        await new Promise<void>((resolve) => {
          unblock = resolve;
        });
      return response;
    },
  });
  delayed = true;
  const old = service.refresh("UTC").catch((error: Error) => error);
  for (let attempt = 0; !unblock && attempt < 100; attempt++)
    await new Promise((done) => setTimeout(done, 10));
  service.signOut();
  unblock?.();
  expect(await old).toMatchObject({ message: "account_changed" });
  expect(service.status().owner).toBeNull();
});

it("malformed JSON, invalid identity and payload limits produce bounded errors", async () => {
  expect(
    (
      await fetch(base + root + "/session", {
        headers: { Authorization: "Bearer invalid" },
      })
    ).status,
  ).toBe(401);
  const headers = {
    Authorization: "Bearer " + token(randomUUID()),
    "Content-Type": "application/json",
  };
  expect(
    (
      await fetch(base + root + "/batches", {
        method: "POST",
        headers,
        body: "{",
      })
    ).status,
  ).toBe(400);
  expect(
    (
      await fetch(base + root + "/batches", {
        method: "POST",
        headers,
        body: JSON.stringify({ large: "x".repeat(1024 * 1024) }),
      })
    ).status,
  ).toBe(413);
});
