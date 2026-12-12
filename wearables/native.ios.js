import { appleProvider } from "./providers";
export function nativeProvider() {
  return appleProvider(require("@kingstinct/react-native-healthkit"));
}
