// REC18: the platform's own date and time pickers. The native module is part of the app build: a build made before it was
// added, and the web preview, do not have it, and use the in-app calendar and time list instead (nothing crashes).
import { Platform, TurboModuleRegistry, UIManager } from "react-native";
import { getCalendars } from "expo-localization";

type Picker = typeof import("@react-native-community/datetimepicker");
let cached: Picker | null | undefined;

export function nativePicker(): Picker | null {
  if (cached !== undefined) return cached;
  cached = null;
  try {
    const available = Platform.OS === "android" ? !!TurboModuleRegistry.get("RNCDatePicker")
      : Platform.OS === "ios" ? !!UIManager.hasViewManagerConfig?.("RNDateTimePicker") : false;
    if (available) cached = require("@react-native-community/datetimepicker") as Picker;
  } catch { cached = null; }
  return cached;
}

/** The phone's own 12 or 24 hour setting. */
export function uses12Hour(): boolean {
  try { return getCalendars()[0]?.uses24hourClock === false; } catch { return false; }
}
