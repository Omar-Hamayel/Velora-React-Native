import { androidProvider } from "./providers";
export function nativeProvider() {
  return androidProvider(require("react-native-health-connect"));
}
