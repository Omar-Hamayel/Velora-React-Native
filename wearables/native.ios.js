import { appleProvider } from "./providers";
import { nativeHealthCapability } from "./capability";

export { nativeHealthCapability };

// Expo Go and builds without the HealthKit module report "expo_go" or "unavailable" instead of crashing (REC-11).
export function nativeProvider() {
  const capability = nativeHealthCapability();
  if (capability !== "native") throw Error(capability);
  let api;
  try {
    api = require("@kingstinct/react-native-healthkit");
  } catch {
    throw Error("unavailable");
  }
  return appleProvider(api);
}
