import { describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { syncClient, CONSENT_VERSION } from "../wearables/sync";
import { memoryQueueStore } from "../wearables/queueStorage";
import { createHealthSync, errorCode } from "../wearables/healthSync";
import { fakeWearableApi, ROOT } from "./helpers/wearableApi";

// REC-09C: the integrated app controller (VeLora session, server-confirmed account, explicit consent, manual and
// foreground sync, withdrawal, account purge, source confirmation) against the integrated wearable contract.

function phone(name = "Health Connect", rows: () => any[] = () => [step("s1", 1200)]) {
  let granted: string[] = [];
  return {
    provider: {
      name,
      async connect() { granted = ["steps", "systolic", "diastolic"]; return granted; },
      async resume() { return granted; },
      async grants() { return granted; },
      async read() { return rows(); },
    },
    revoke() { granted = []; },
  };
}

function step(id: string, value: number, minutesAgo = 30) {
  const end = new Date(Date.now() - minutesAgo * 60000);
  return { id, externalId: id, source: "com.example.watch", type: "steps", value, unit: "count",
    start: new Date(+end - 600000).toISOString(), end: end.toISOString(), recordingMethod: "automatic", device: "watch-1" };
}

function app(api = fakeWearableApi(), native = phone(), user = { current: { userId: randomUUID() } as { userId: string } | null }) {
  let now = Date.now();
  const sync = createHealthSync({
    getToken: () => (user.current ? api.token(user.current.userId) : null),
    getUser: () => user.current,
    baseUrl: () => api.base,
    storage: memoryQueueStore(),
    uuid: randomUUID,
    nativeProvider: () => native.provider,
    platformProvider: "Health Connect",
    fetcher: api.fetch,
    zone: () => "UTC",
    clock: () => now,
  });
  return { sync, api, native, user, advance: (ms: number) => { now += ms; }, restore: () => undefined };
}

describe("sync client on the integrated contract", () => {
  it("uses /api/v1/wearables and the REC-09C consent version", async () => {
    const api = fakeWearableApi();
    const seen: { url: string; body?: string }[] = [];
    const client = syncClient(api.base, { uuid: randomUUID, fetcher: ((url: string, init: RequestInit) => {
      seen.push({ url, body: init.body as string | undefined }); return api.fetch(url, init); }) as any });
    const owner = randomUUID();
    await client.signIn(api.token(owner), { expectedOwner: owner });
    await client.authorize("Health Connect", ["steps"]);
    expect(seen.every(x => x.url.startsWith(api.base + ROOT + "/"))).toBe(true);
    expect(JSON.parse(seen.find(x => x.url.endsWith("/connections/health_connect"))!.body!).consentVersion).toBe(CONSENT_VERSION);
  });

  it("opens the queue only when the server confirms the signed-in account", async () => {
    const api = fakeWearableApi();
    const client = syncClient(api.base, { uuid: randomUUID, fetcher: api.fetch as any });
    await expect(client.signIn(api.token("account-a"), { expectedOwner: "account-b" })).rejects.toThrow("account_mismatch");
    expect(client.status().owner).toBeNull();
  });

  it("purge drops the unsent queue and deletes the account's imported data", async () => {
    const api = fakeWearableApi();
    let offline = false;
    const client = syncClient(api.base, { uuid: randomUUID, fetcher: (async (url: string, init: RequestInit) => {
      if (offline && url.endsWith("/batches")) throw Error("offline"); return api.fetch(url, init); }) as any });
    const owner = randomUUID();
    await client.signIn(api.token(owner), { expectedOwner: owner });
    await client.authorize("Health Connect", ["steps"]);
    const snapshot = (rows: any[]) => ({ rows, windowStart: new Date(Date.now() - 8 * 86400000).toISOString(),
      syncedAt: new Date().toISOString(), grantedTypes: ["steps"] });
    await client.upload(snapshot([{ ...step("a", 10), syncedAt: new Date().toISOString() }]), "Health Connect", ["steps"], "UTC");
    offline = true;
    await expect(client.upload(snapshot([{ ...step("b", 20), syncedAt: new Date().toISOString() }]), "Health Connect", ["steps"], "UTC")).rejects.toThrow();
    expect(client.status().pending).toBe(1);
    offline = false;
    await client.purge();
    expect(client.status().pending).toBe(0);
    const { overview, history } = await client.refresh("UTC");
    expect(history).toEqual([]);
    expect(overview.connections).toEqual([]);
  });

  it("confirms and removes a blood pressure cuff source", async () => {
    const api = fakeWearableApi();
    const client = syncClient(api.base, { uuid: randomUUID, fetcher: api.fetch as any });
    const owner = randomUUID();
    await client.signIn(api.token(owner), { expectedOwner: owner });
    await client.authorize("Health Connect", ["systolic", "diastolic"]);
    const v = await client.verifySource("Health Connect", "com.example.cuff", "cuff-1", "bp_upper_arm_cuff");
    expect(v.attestationVersion).toBe("rec09c-source-v1");
    expect(await client.verifications()).toHaveLength(1);
    await client.unverify(v.id);
    expect(await client.verifications()).toEqual([]);
  });
});

describe("app health sync controller", () => {
  it("connects with explicit consent, uploads and shows server data", async () => {
    const t = app();
    try {
      const overview = await t.sync.connect();
      expect(overview.connections[0]).toMatchObject({ provider: "health_connect", active: true });
      expect(t.sync.state().history).toHaveLength(1);
      expect(t.sync.state().phase).toBe("ready");
    } finally { t.restore(); }
  });

  it("an account switch on the same phone never carries the previous account's data or session", async () => {
    const t = app();
    try {
      await t.sync.connect();
      const a = t.user.current!.userId;
      t.user.current = { userId: randomUUID() };
      await t.sync.load();
      expect(t.sync.state().history).toEqual([]);
      expect(t.sync.state().overview.connections).toEqual([]);
      expect(t.sync.state().queue.owner).toBe(t.user.current.userId);
      expect(t.sync.state().queue.owner).not.toBe(a);
    } finally { t.restore(); }
  });

  it("foreground sync runs only with an active consent and at most every 15 minutes", async () => {
    let value = 100;
    const native = phone("Health Connect", () => [step("s1", value)]);
    const t = app(fakeWearableApi(), native);
    try {
      expect(await t.sync.autoSync()).toBe(true);                 // nothing connected: no read, no upload
      expect(t.sync.state().history).toEqual([]);
      await t.sync.connect();
      value = 150;
      expect(await t.sync.autoSync()).toBe(false);                // within 15 minutes of the previous attempt
      t.advance(16 * 60000);
      const changed = { ...step("s1", 150), sourceModifiedAt: new Date(Date.now() - 1000).toISOString() };
      native.provider.read = async () => [changed];
      expect(await t.sync.autoSync()).toBe(true);
      expect(t.sync.state().history[0].record.value).toBe(150);
    } finally { t.restore(); }
  });

  it("a permission removed in the phone's settings withdraws consent and deletes the imported records", async () => {
    const t = app();
    try {
      await t.sync.connect();
      t.native.revoke();
      t.advance(16 * 60000);
      expect(await t.sync.autoSync()).toBe(false);
      expect(t.sync.state().error).toBe("permission");
      await t.sync.load();
      expect(t.sync.state().history).toEqual([]);
      expect(t.sync.state().overview.connections[0].active).toBe(false);
    } finally { t.restore(); }
  });

  it("a phone that never connected (second phone, reinstall) keeps the records another phone imported", async () => {
    const first = app();
    try {
      await first.sync.connect();
      expect(first.sync.state().history).toHaveLength(1);
      // the same account on a new phone whose health platform has not granted anything yet
      const second = app(first.api, phone(), first.user);
      expect(await second.sync.autoSync()).toBe(true);
      expect(second.sync.state().error).toBeNull();
      expect(second.sync.state().history).toHaveLength(1);
      expect(second.sync.state().overview.connections[0].active).toBe(true);
      // the user taps Sync there: the permission is asked for, nothing is deleted
      await expect(second.sync.syncNow()).rejects.toThrow("permission");
      await first.sync.load();
      expect(first.sync.state().history).toHaveLength(1);
    } finally { first.restore(); }
  });

  it("a development provider can never be connected to the server", async () => {
    const demo = phone("Demo", () => [{ ...step("d", 5), source: "Demo" }]);
    const t = app(fakeWearableApi(), demo);
    try {
      await expect(t.sync.connect()).rejects.toThrow();
      await t.sync.load();
      expect(t.sync.state().history).toEqual([]);
      expect(t.sync.state().overview.connections).toEqual([]);
    } finally { t.restore(); }
  });

  it("reports a missing native module as unavailable and sign-out clears everything", async () => {
    const api = fakeWearableApi();
    const user = { current: { userId: randomUUID() } as { userId: string } | null };
    const sync = createHealthSync({ getToken: () => api.token(user.current!.userId), getUser: () => user.current, baseUrl: () => api.base,
      storage: memoryQueueStore(), uuid: randomUUID, nativeProvider: () => { throw Error("unavailable"); }, platformProvider: "Health Connect",
      fetcher: api.fetch });
    {
      await expect(sync.connect()).rejects.toThrow("unavailable");
      expect(sync.state().error).toBe("unavailable");
      sync.signOut();
      expect(sync.state()).toMatchObject({ phase: "idle", error: null, overview: null });
    }
  });

  it("maps errors to user-safe codes", () => {
    expect(errorCode(Error("queue_invalid_data"))).toBe("storage");
    expect(errorCode(Object.assign(Error("x"), { status: 401 }))).toBe("auth");
    expect(errorCode(Error("cursor_conflict"))).toBe("blocked");
    expect(errorCode(Error("whatever"))).toBe("offline");
  });
});
