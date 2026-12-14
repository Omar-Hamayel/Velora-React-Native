import { androidProvider } from "./providers";
import { nativeHealthCapability } from "./capability";

export { nativeHealthCapability };

// Expo Go and builds without the Health Connect module report "expo_go" or "unavailable" instead of crashing (REC-11).
export function nativeProvider() {
  const capability = nativeHealthCapability();
  if (capability !== "native") throw Error(capability);
  let api;
  try {
    api = require("react-native-health-connect");
  } catch {
    throw Error("unavailable");
  }
  return androidProvider(api);
}
