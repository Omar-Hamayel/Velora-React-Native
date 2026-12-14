// REC-11: runtime capability of the phone's health app integration, checked before any native health module loads.
//   "expo_go"     the bundle runs inside Expo Go, which has neither HealthKit nor Health Connect: sync is disabled and
//                 explained; the server dashboard and every other feature keep working.
//   "native"      a VeLora development or release build: the platform adapter (HealthKit or Health Connect) is used.
// A native build that lacks the module still reports "unavailable" from nativeProvider() when it is loaded.
let cached = null;

/** @param {() => boolean} [isExpoGo] for tests */
export function detectCapability(isExpoGo) {
  try {
    const check = isExpoGo ?? (() => require("expo").isRunningInExpoGo());
    return check() ? "expo_go" : "native";
  } catch {
    return "native";
  }
}

export function nativeHealthCapability() {
  if (cached === null) cached = detectCapability();
  return cached;
}
