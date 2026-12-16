// REC-09C: the app-wide wearable controller, bound to the signed-in VeLora session (src/api/authApi) and to the
// encrypted, account-scoped offline queue. The first use loads the native pieces lazily, so web and tests never touch
// HealthKit or Health Connect.
import { Platform } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { apiBaseUrl, getAuthToken, getCurrentUser } from "../api/authApi";
import { createHealthSync } from "../../wearables/healthSync";

type HealthSync = ReturnType<typeof createHealthSync>;
let instance: HealthSync | null = null;

export function platformProviderName(): string | null {
  return Platform.OS === "android" ? "Health Connect" : Platform.OS === "ios" ? "Apple Health" : null;
}

/** REC-11: "expo_go" inside Expo Go (no HealthKit or Health Connect), "native" in a VeLora build, "unavailable" on web. */
export function healthCapability(): "expo_go" | "native" | "unavailable" {
  if (!platformProviderName()) return "unavailable";
  const { nativeHealthCapability } = require("../../wearables/native");
  return nativeHealthCapability();
}

export function healthSync(): HealthSync {
  if (instance) return instance;
  const { secureQueue } = require("../../wearables/secureQueue");
  const { nativeProvider } = require("../../wearables/native");
  const Crypto = require("expo-crypto");
  instance = createHealthSync({
    getToken: getAuthToken,
    getUser: getCurrentUser,
    baseUrl: apiBaseUrl,
    storage: secureQueue,
    uuid: Crypto.randomUUID,
    nativeProvider,
    platformProvider: platformProviderName(),
    // REC13B-W: survives app restarts (removed with the app), so a reinstall or a second phone never withdraws consent
    deviceMarks: {
      get: (k: string) => AsyncStorage.getItem(k),
      set: (k: string, v: string) => AsyncStorage.setItem(k, v),
      remove: (k: string) => AsyncStorage.removeItem(k),
    },
  });
  return instance;
}

/** Called when the VeLora session ends: the next account starts with no provider session or queue of the previous. */
export function signOutWearables(): void {
  instance?.signOut();
  void import("./backgroundSync").then(m => m.setBackgroundHealthSync(false)).catch(() => undefined);
}
