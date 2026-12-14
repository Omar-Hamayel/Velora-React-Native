import { useSyncExternalStore } from "react";
import { getAuthToken } from "./authApi";
import type { PlanResponse, RecommendationsResponse, RuleTrace } from "./v3Api";

export type EvaluationResult = { app_recommendations: RecommendationsResponse; app_plan: PlanResponse; rule_trace: RuleTrace;
  transient: true; clinical_use: false; persistence: "none" };
let session: (EvaluationResult & { token: string }) | null = null;
const listeners = new Set<() => void>();
export function currentEvaluation() { return session?.token === getAuthToken() ? session : null; }
export function setEvaluation(result: EvaluationResult) {
  const token = getAuthToken();
  if (!token || !result.transient || result.clinical_use !== false || result.persistence !== "none") throw Error("Invalid transient result");
  session = { ...result, token }; listeners.forEach(fn => fn());
}
export function clearEvaluation() { session = null; listeners.forEach(fn => fn()); }
export function useEvaluation() {
  return useSyncExternalStore(fn => { listeners.add(fn); return () => listeners.delete(fn); }, currentEvaluation, () => null);
}
