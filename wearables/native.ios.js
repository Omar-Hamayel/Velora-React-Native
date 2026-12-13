import { appleProvider } from "./providers";
// Expo Go and builds without the HealthKit module report "unavailable" instead of crashing.
export function nativeProvider() {
  let api;
  try {
    api = require("@kingstinct/react-native-healthkit");
  } catch {
    throw Error("unavailable");
  }
  return appleProvider(api);
}
