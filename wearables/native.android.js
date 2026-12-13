import { androidProvider } from "./providers";
// Expo Go and builds without the Health Connect module report "unavailable" instead of crashing.
export function nativeProvider() {
  let api;
  try {
    api = require("react-native-health-connect");
  } catch {
    throw Error("unavailable");
  }
  return androidProvider(api);
}
