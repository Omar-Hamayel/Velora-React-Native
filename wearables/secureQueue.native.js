import * as SecureStore from "expo-secure-store";
import * as Crypto from "expo-crypto";
import { Directory, File, Paths } from "expo-file-system";
import { encryptedQueueStore } from "./queueStorage";

const directory = new Directory(Paths.document, "velora-wearable-queue");
const options = {
  keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
};
async function bucket(scope) {
  return Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, scope);
}
const store = encryptedQueueStore({
  random: (length) => Crypto.getRandomBytes(length),
  async readManifest(scope) {
    const value = await SecureStore.getItemAsync(
      "velora.queue." + (await bucket(scope)),
      options,
    );
    return value ? JSON.parse(value) : null;
  },
  async writeManifest(scope, value) {
    await SecureStore.setItemAsync(
      "velora.queue." + (await bucket(scope)),
      JSON.stringify(value),
      options,
    );
  },
  async hasBlob(scope) {
    const name = await bucket(scope);
    return (
      new File(directory, name + ".0").exists ||
      new File(directory, name + ".1").exists
    );
  },
  async readBlob(scope, slot) {
    return new File(directory, (await bucket(scope)) + "." + slot).text();
  },
  async writeBlob(scope, slot, content) {
    directory.create({ intermediates: true, idempotent: true });
    const file = new File(directory, (await bucket(scope)) + "." + slot);
    file.create({ overwrite: true, intermediates: true });
    await file.write(content);
  },
});
export const secureQueue = store;
