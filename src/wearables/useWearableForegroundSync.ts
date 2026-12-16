// REC-09C / REC13B-W: automatic synchronisation. When the app opens or comes back to the foreground on a signed-in
// screen, a connected health platform is synchronised (at most every 15 minutes; a failed run is retried by the
// controller). The background task is registered while this phone's provider is connected and removed otherwise.
import { useEffect } from "react";
import { AppState, Platform } from "react-native";

export function useWearableForegroundSync(enabled: boolean): void {
  useEffect(() => {
    if (!enabled || Platform.OS === "web") return;
    let cancelled = false;
    const run = () => {
      void import("./appHealthSync").then(async m => {
        if (cancelled || m.healthCapability() !== "native") return;
        const sync = m.healthSync();
        await sync.autoSync();
        const s = sync.state();
        const code = m.platformProviderName() === "Apple Health" ? "healthkit" : "health_connect";
        const connected = !!s.overview?.connections?.some((c: { provider: string; active: boolean }) => c.provider === code && c.active);
        if (s.overview) await (await import("./backgroundSync")).setBackgroundHealthSync(connected);
      }).catch(() => undefined);
    };
    run();
    const subscription = AppState.addEventListener("change", state => { if (state === "active") run(); });
    return () => { cancelled = true; subscription.remove(); };
  }, [enabled]);
}
