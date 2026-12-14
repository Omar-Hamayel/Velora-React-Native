// REC-12C: pure helpers of the Developer rule inspector (no React Native imports, so they are unit-tested).
import type { InspectRequest, InspectResponse, TopChoice } from "../api/v3Api";

/** The editable health variables, with their units as the Agent stores them. */
export const MEASUREMENT_FIELDS: { name: string; unit: string; group: "bp" | "glucose" | "lipids" | "body" | "activity" }[] = [
  { name: "systolic_bp", unit: "mmHg", group: "bp" }, { name: "diastolic_bp", unit: "mmHg", group: "bp" },
  { name: "hba1c", unit: "%", group: "glucose" }, { name: "fasting_glucose", unit: "mg/dL", group: "glucose" },
  { name: "premeal_glucose", unit: "mg/dL", group: "glucose" }, { name: "postmeal_glucose", unit: "mg/dL", group: "glucose" },
  { name: "random_glucose", unit: "mg/dL", group: "glucose" }, { name: "fasting_insulin", unit: "uU/mL", group: "glucose" },
  { name: "homa_ir", unit: "", group: "glucose" },
  { name: "ldl", unit: "mg/dL", group: "lipids" }, { name: "hdl", unit: "mg/dL", group: "lipids" },
  { name: "non_hdl", unit: "mg/dL", group: "lipids" }, { name: "total_cholesterol", unit: "mg/dL", group: "lipids" },
  { name: "triglycerides", unit: "mg/dL", group: "lipids" },
  { name: "height", unit: "cm", group: "body" }, { name: "weight", unit: "kg", group: "body" }, { name: "bmi", unit: "kg/m2", group: "body" },
  { name: "daily_steps", unit: "steps/day", group: "activity" }, { name: "weekly_activity_minutes", unit: "min/week", group: "activity" },
  { name: "resting_heart_rate", unit: "bpm", group: "activity" }, { name: "sleep_duration", unit: "h/night", group: "activity" },
];
export const CONDITIONS = ["type_2_diabetes", "hypertension", "hypercholesterolemia", "insulin_resistance"] as const;
/** Measurements that can be marked as taken just before exercise (Q01 blood pressure, Q05 glucose). */
export const PRE_EXERCISE = new Set(["systolic_bp", "diastolic_bp", "premeal_glucose", "random_glucose"]);

export type InspectorState = {
  scenario: number; top: TopChoice; values: Record<string, string>; preExercise: boolean;
  conditions: string[] | null; allergies: string; temperature: string; includeRules?: boolean;
};

/** Builds the request: only changed values are sent; an empty field keeps the profile's value; "-" removes it. */
export function buildInspectBody(st: InspectorState): InspectRequest {
  const measurements: NonNullable<InspectRequest["measurements"]> = {};
  for (const f of MEASUREMENT_FIELDS) {
    const raw = (st.values[f.name] ?? "").trim();
    if (!raw) continue;
    if (raw === "-") { measurements[f.name] = null; continue; }
    const v = Number(raw.replace(",", "."));
    if (!Number.isFinite(v)) continue;
    measurements[f.name] = st.preExercise && PRE_EXERCISE.has(f.name)
      ? { value: v, unit: f.unit, context: "pre-exercise", minutes_ago: 10 }
      : { value: v, ...(f.unit ? { unit: f.unit } : {}) };
  }
  const medical: Record<string, unknown> = {};
  if (st.conditions) medical.diagnosed_conditions = st.conditions;
  const allergies = st.allergies.split(",").map(a => a.trim().toLowerCase()).filter(Boolean);
  if (allergies.length) medical.allergies = allergies;
  const profile: NonNullable<InspectRequest["profile"]> = {};
  if (Object.keys(medical).length) profile.medical_profile = medical;
  const t = Number(st.temperature.replace(",", "."));
  if (st.temperature.trim() && Number.isFinite(t)) profile.environment = { temperature_c: t };
  return { scenario: st.scenario, top: st.top, include_rules: st.includeRules ?? true,
    ...(Object.keys(measurements).length ? { measurements } : {}), ...(Object.keys(profile).length ? { profile } : {}) };
}

export type TraceGroup = { key: "safety" | "excluding" | "ranking" | "plan" | "information" | "release"; ids: string[] };
/** Triggered rules grouped by what they changed, in the order a reviewer reads them. */
export function traceGroups(r: InspectResponse): TraceGroup[] {
  const t = r.rule_trace;
  return (["safety", "excluding", "ranking", "plan", "information", "release"] as const)
    .map(key => ({ key, ids: (t[key] ?? []) as string[] })).filter(g => g.ids.length > 0);
}

/** Withheld candidates counted by reason, largest first (every reason is shown, none is hidden). */
export function withheldByReason(list: { reason: string }[] | undefined): { reason: string; count: number }[] {
  const m = new Map<string, number>();
  for (const w of list ?? []) m.set(w.reason, (m.get(w.reason) ?? 0) + 1);
  return [...m.entries()].map(([reason, count]) => ({ reason, count })).sort((a, b) => b.count - a.count);
}

export function formatThreshold(t: { name: string; value: unknown; unit?: string | null }): string {
  const v = typeof t.value === "object" && t.value !== null ? JSON.stringify(t.value) : String(t.value);
  return `${t.name.replace(/_/g, " ")}: ${v}${t.unit ? " " + t.unit : ""}`;
}
