// REC-09C: foreground automatic sync. When the app becomes active on a signed-in screen, a connected health app is
// synced (the controller allows one run every 15 minutes and does nothing without an active consent on the server).
import { useEffect } from "react";
import { AppState, Platform } from "react-native";

export function useWearableForegroundSync(enabled: boolean): void {
  useEffect(() => {
    if (!enabled || Platform.OS === "web") return;
    let cancelled = false;
    const run = () => {
      void import("./appHealthSync").then(m => { if (!cancelled && m.healthCapability() === "native") return m.healthSync().autoSync(); }).catch(() => undefined);
    };
    run();
    const subscription = AppState.addEventListener("change", state => { if (state === "active") run(); });
    return () => { cancelled = true; subscription.remove(); };
  }, [enabled]);
}
