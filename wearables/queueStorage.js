import { gcm } from "@noble/ciphers/aes.js";
import { bytesToHex, hexToBytes } from "@noble/ciphers/utils.js";

const locks = new Map();
// The driver stores only the small key/slot manifest in the OS credential store.
// Two encrypted slots preserve the last committed queue across interrupted writes.
export function encryptedQueueStore(driver) {
  async function locked(scope, action) {
    const previous = locks.get(scope) ?? Promise.resolve();
    const next = previous.catch(() => {}).then(action);
    locks.set(scope, next);
    try {
      return await next;
    } finally {
      if (locks.get(scope) === next) locks.delete(scope);
    }
  }
  async function manifest(scope) {
    const saved = await driver.readManifest(scope);
    if (
      saved &&
      (saved.version !== 1 ||
        !/^[0-9a-f]{64}$/i.test(saved.key) ||
        ![0, 1].includes(saved.slot))
    )
      throw Error("queue_manifest_invalid");
    if (!saved && (await driver.hasBlob(scope)))
      throw Error("queue_key_unavailable");
    return saved;
  }
  return {
    persistent: true,
    load(scope) {
      return locked(scope, async () => {
        const saved = await manifest(scope);
        if (!saved) return null;
        try {
          const envelope = JSON.parse(await driver.readBlob(scope, saved.slot));
          const aad = new TextEncoder().encode("velora-sync-v1:" + scope);
          const plain = gcm(
            hexToBytes(saved.key),
            hexToBytes(envelope.nonce),
            aad,
          ).decrypt(hexToBytes(envelope.ciphertext));
          return JSON.parse(new TextDecoder().decode(plain));
        } catch {
          throw Error("queue_corrupt");
        }
      });
    },
    save(scope, value) {
      return locked(scope, async () => {
        const saved = await manifest(scope);
        const key = saved?.key ?? bytesToHex(driver.random(32));
        const slot = saved ? 1 - saved.slot : 0;
        const nonce = driver.random(12);
        const plain = new TextEncoder().encode(JSON.stringify(value));
        if (plain.length > 32 * 1024 * 1024)
          throw Error("queue_capacity_exceeded");
        const aad = new TextEncoder().encode("velora-sync-v1:" + scope);
        const ciphertext = gcm(hexToBytes(key), nonce, aad).encrypt(plain);
        await driver.writeBlob(
          scope,
          slot,
          JSON.stringify({
            version: 1,
            nonce: bytesToHex(nonce),
            ciphertext: bytesToHex(ciphertext),
          }),
        );
        await driver.writeManifest(scope, { version: 1, key, slot });
      });
    },
  };
}

// Web preview has no OS credential store. Its lifetime is explicitly memory-only.
export function memoryQueueStore() {
  const states = new Map();
  return {
    persistent: false,
    async load(scope) {
      return states.has(scope) ? structuredClone(states.get(scope)) : null;
    },
    async save(scope, state) {
      states.set(scope, structuredClone(state));
    },
  };
}
