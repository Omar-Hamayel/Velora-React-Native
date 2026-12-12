import { expect, it } from "vitest";
import { randomBytes } from "node:crypto";
import { encryptedQueueStore } from "../wearables/queueStorage";

function driver() {
  const manifests = new Map<string, any>();
  const blobs = new Map<string, string>();
  let failManifest = false;
  return {
    manifests,
    blobs,
    failCommit() {
      failManifest = true;
    },
    random: (length: number) => new Uint8Array(randomBytes(length)),
    async readManifest(scope: string) {
      return manifests.get(scope) ?? null;
    },
    async writeManifest(scope: string, value: unknown) {
      if (failManifest) {
        failManifest = false;
        throw Error("keychain_locked");
      }
      manifests.set(scope, value);
    },
    async hasBlob(scope: string) {
      return blobs.has(scope + ".0") || blobs.has(scope + ".1");
    },
    async readBlob(scope: string, slot: number) {
      return blobs.get(scope + "." + slot)!;
    },
    async writeBlob(scope: string, slot: number, value: string) {
      blobs.set(scope + "." + slot, value);
    },
  };
}
it("encrypts health queues and recovers across fresh store instances", async () => {
  const disk = driver();
  const state = {
    version: 1,
    pending: [{ description: "private-health-record", value: 123 }],
  };
  await encryptedQueueStore(disk).save("account-A", state);
  expect([...disk.blobs.values()].join("")).not.toContain(
    "private-health-record",
  );
  expect(await encryptedQueueStore(disk).load("account-A")).toEqual(state);
  expect(await encryptedQueueStore(disk).load("account-B")).toBeNull();
});
it("detects authenticated ciphertext corruption without deleting saved data", async () => {
  const disk = driver();
  const store = encryptedQueueStore(disk);
  await store.save("A", { pending: ["private"] });
  const envelope = JSON.parse(disk.blobs.get("A.0")!);
  envelope.ciphertext =
    (envelope.ciphertext[0] === "0" ? "1" : "0") + envelope.ciphertext.slice(1);
  disk.blobs.set("A.0", JSON.stringify(envelope));
  await expect(store.load("A")).rejects.toThrow("queue_corrupt");
  expect(disk.blobs.has("A.0")).toBe(true);
});
it("binds encrypted data to the exact server/account even if files and keys are copied", async () => {
  const disk = driver();
  const store = encryptedQueueStore(disk);
  await store.save("origin-A/user-A", { pending: ["private"] });
  disk.manifests.set("origin-B/user-A", disk.manifests.get("origin-A/user-A"));
  disk.blobs.set("origin-B/user-A.0", disk.blobs.get("origin-A/user-A.0")!);
  await expect(store.load("origin-B/user-A")).rejects.toThrow("queue_corrupt");
});
it("interrupted manifest commit leaves the prior committed slot recoverable", async () => {
  const disk = driver();
  const store = encryptedQueueStore(disk);
  await store.save("A", { pending: ["old"] });
  disk.failCommit();
  await expect(store.save("A", { pending: ["uncommitted"] })).rejects.toThrow(
    "keychain_locked",
  );
  expect(await encryptedQueueStore(disk).load("A")).toEqual({
    pending: ["old"],
  });
});
it("missing secure-store key fails closed and never replaces orphaned encrypted records", async () => {
  const disk = driver();
  const store = encryptedQueueStore(disk);
  await store.save("A", { pending: ["private"] });
  disk.manifests.delete("A");
  await expect(store.load("A")).rejects.toThrow("queue_key_unavailable");
  await expect(store.save("A", { pending: [] })).rejects.toThrow(
    "queue_key_unavailable",
  );
  expect(disk.blobs.size).toBe(1);
});
