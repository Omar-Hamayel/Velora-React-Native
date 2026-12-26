// REC19: loads today's view, keeps it current (return to the app, a synchronisation that stored something, the moment the
// answer can change by time, and while new recommendations are being prepared), and keeps the last view when offline.
import { useCallback, useEffect, useRef, useState } from "react";
import { AppState } from "react-native";
import { getDaily, type DailyView } from "../api/dailyApi";
import { ApiError } from "../api/authApi";
import { useMeasurementsChanged } from "../wearables/useMeasurementsChanged";
import { isUpdating, nextLoadDelay } from "./view";

export type DailyState = { view: DailyView | null; loading: boolean; error: string | null; unsupported: boolean; loadedAt: number | null };

export function useDaily(onUpdated?: () => void) {
  const [state, setState] = useState<DailyState>({ view: null, loading: true, error: null, unsupported: false, loadedAt: null });
  const mounted = useRef(true), timer = useRef<ReturnType<typeof setTimeout> | null>(null), tries = useRef(0), wasUpdating = useRef(false), request = useRef(0);
  const updated = useRef(onUpdated); updated.current = onUpdated;

  const load = useCallback(async () => {
    const mine = ++request.current;
    if (timer.current) clearTimeout(timer.current);
    let delay = 5 * 60 * 1000;
    try {
      const view = await getDaily();
      if (!mounted.current || mine !== request.current) return;
      const updating = isUpdating(view);
      if (wasUpdating.current && !updating) updated.current?.();
      delay = nextLoadDelay(view, tries.current);
      tries.current = updating ? tries.current + 1 : 0;
      wasUpdating.current = updating;
      setState({ view, loading: false, error: null, unsupported: false, loadedAt: Date.now() });
    } catch (e) {
      if (!mounted.current || mine !== request.current) return;
      const unsupported = e instanceof ApiError && e.status === 404;        // the server has the daily view switched off
      setState(p => ({ ...p, loading: false, unsupported, error: unsupported ? null : (e as Error).message }));
      if (unsupported) return;
    }
    timer.current = setTimeout(() => void load(), delay);
  }, []);

  useEffect(() => {
    mounted.current = true;
    void load();
    const sub = AppState.addEventListener("change", s => { if (s === "active") { tries.current = 0; void load(); } else if (timer.current) clearTimeout(timer.current); });
    return () => { mounted.current = false; sub.remove(); if (timer.current) clearTimeout(timer.current); };
  }, [load]);
  useMeasurementsChanged(() => { tries.current = 0; void load(); });
  return { ...state, reload: load };
}
