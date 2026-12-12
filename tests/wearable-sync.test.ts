import { beforeAll, afterAll, it, expect } from "vitest";
import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { createServer } from "node:net";
import { randomUUID, randomBytes, createHmac } from "node:crypto";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { resolve, join } from "node:path";
import { syncClient, uploadRecord } from "../wearables/sync";
import { memoryQueueStore } from "../wearables/queueStorage";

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

let processHandle: ChildProcess;
let base: string;
const secret = randomBytes(48).toString("hex");
const root = "/api/prototype/v1/wearables";
const project = resolve(
  "../backend/prototypes/Velora.Wearables/Velora.Wearables.csproj",
);

function token(owner: string) {
  const header = Buffer.from(
    JSON.stringify({ alg: "HS256", typ: "JWT" }),
  ).toString("base64url");
  const body = Buffer.from(
    JSON.stringify({
      sub: owner,
      iss: "velora-wearables-local",
      aud: "velora-wearables-preview",
      nbf: Math.floor(Date.now() / 1000) - 1,
      exp: Math.floor(Date.now() / 1000) + 300,
    }),
  ).toString("base64url");
  const text = header + "." + body;
  return (
    text + "." + createHmac("sha256", secret).update(text).digest("base64url")
  );
}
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
  return syncClient(base, { uuid: randomUUID, ...options });
}
async function login(owner = randomUUID(), options = {}) {
  const service = client(options);
  await service.signIn(token(owner));
  return { service, owner };
}
async function allow(service: any, grants = ["steps"]) {
  await service.authorize("Health Connect", grants);
}
beforeAll(async () => {
  const build = spawnSync(
    "dotnet",
    ["build", project, "--nologo", "-v", "quiet"],
    { encoding: "utf8" },
  );
  if (build.status !== 0) throw Error(build.stdout + build.stderr);
  const socket = createServer();
  await new Promise<void>((done) => socket.listen(0, "127.0.0.1", done));
  const port = (socket.address() as { port: number }).port;
  await new Promise<void>((done) => socket.close(() => done()));
  base = "http://127.0.0.1:" + port;
  const database = join(
    mkdtempSync(join(tmpdir(), "velora-rec09b-http-")),
    "staging.db",
  );
  processHandle = spawn(
    "dotnet",
    [
      resolve(
        "../backend/prototypes/Velora.Wearables/bin/Debug/net9.0/Velora.Wearables.dll",
      ),
      "--urls",
      base,
    ],
    {
      env: {
        ...process.env,
        Wearables__JwtKey: secret,
        Wearables__DatabasePath: database,
        Logging__LogLevel__Default: "Warning",
      },
      stdio: "ignore",
    },
  );
  for (let attempt = 0; attempt < 100; attempt++) {
    try {
      if ((await fetch(base + "/health")).ok) return;
    } catch {}
    if (processHandle.exitCode !== null)
      throw Error("isolated host exited " + processHandle.exitCode);
    await new Promise((done) => setTimeout(done, 100));
  }
  throw Error("isolated host startup timeout");
}, 60_000);
afterAll(async () => {
  if (processHandle && processHandle.exitCode === null) {
    await new Promise<void>((done) => {
      processHandle.once("exit", () => done());
      processHandle.kill();
    });
  }
});

it("real HTTP upload reaches SQLite and authenticated dashboard/history", async () => {
  const { service } = await login();
  await allow(service);
  const data = snapshot([row()]);
  await service.upload(data, "Health Connect", ["steps"], "UTC");
  const result = await service.refresh("UTC");
  expect(result.history).toHaveLength(1);
  expect(result.overview.steps).toHaveLength(7);
  expect(result.overview.connections[0].cursor).toBe(1);
  expect(service.status().pending).toBe(0);
  await service.upload(data, "Health Connect", ["steps"], "UTC");
  expect((await service.refresh("UTC")).overview.connections[0].cursor).toBe(1);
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
    sourceModifiedAt: new Date().toISOString(),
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
