// REC13B-W: calls `onChanged` after a health-platform synchronisation that stored new, changed or deleted
// measurements (not after a synchronisation that found nothing new), so screens can reload recommendations.
import { useEffect, useRef } from "react";
import { Platform } from "react-native";

export function useMeasurementsChanged(onChanged: () => void): void {
  const callback = useRef(onChanged);
  callback.current = onChanged;
  useEffect(() => {
    if (Platform.OS === "web") return;
    let stop: (() => void) | null = null;
    let seen: string | null | undefined;
    let cancelled = false;
    void import("./appHealthSync").then(m => {
      if (cancelled || m.healthCapability() !== "native") return;
      stop = m.healthSync().subscribe((state: { lastResult?: { at: string; changed: boolean } | null }) => {
        const r = state.lastResult ?? null;
        if (seen === undefined) { seen = r?.at ?? null; return; }   // the result already known when the screen opened
        if (r && r.at !== seen) { seen = r.at; if (r.changed) callback.current(); }
      });
    }).catch(() => undefined);
    return () => { cancelled = true; stop?.(); };
  }, []);
}
