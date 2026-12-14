// REC-12C: the Developer rule inspector's request building, trace grouping and Arabic coverage.
import { describe, expect, it, vi } from "vitest";
vi.mock("react-native", () => ({ Platform: { OS: "web" } }));
vi.mock("@react-native-async-storage/async-storage", () => ({ default: { getItem: vi.fn(async () => null), setItem: vi.fn(), removeItem: vi.fn() } }));
import { TOP_CHOICES, type InspectResponse } from "../src/api/v3Api";
import { resources } from "../src/localization/core";
import { buildInspectBody, formatThreshold, MEASUREMENT_FIELDS, traceGroups, withheldByReason } from "../src/v3/inspectorModel";

function leaves(node: unknown, prefix = ""): string[] {
  if (node === null || typeof node !== "object") return [prefix];
  return Object.entries(node as Record<string, unknown>).flatMap(([k, v]) => leaves(v, prefix ? `${prefix}.${k}` : k));
}
const base = { scenario: 2, top: "10" as const, values: {}, preExercise: false, conditions: null, allergies: "", temperature: "" };

describe("rule inspector request", () => {
  it("sends only changed values and keeps the profile otherwise", () => {
    expect(buildInspectBody(base)).toEqual({ scenario: 2, top: "10", include_rules: true });
  });
  it("marks blood pressure and glucose as pre-exercise readings when asked, other values stay plain", () => {
    const b = buildInspectBody({ ...base, preExercise: true, values: { systolic_bp: "172", diastolic_bp: "95", ldl: "131,5" } });
    expect(b.measurements!.systolic_bp).toEqual({ value: 172, unit: "mmHg", context: "pre-exercise", minutes_ago: 10 });
    expect(b.measurements!.ldl).toEqual({ value: 131.5, unit: "mg/dL" });
  });
  it("removes a measurement with '-', ignores text that is not a number", () => {
    const b = buildInspectBody({ ...base, values: { hba1c: "-", weight: "abc" } });
    expect(b.measurements).toEqual({ hba1c: null });
  });
  it("sends conditions, allergies and temperature as profile sections, and the chosen list size", () => {
    const b = buildInspectBody({ ...base, top: "all", conditions: ["hypertension", "type_2_diabetes"], allergies: "Wheat, milk ",
      temperature: "41" });
    expect(b.top).toBe("all");
    expect(b.profile).toEqual({ medical_profile: { diagnosed_conditions: ["hypertension", "type_2_diabetes"],
      allergies: ["wheat", "milk"] }, environment: { temperature_c: 41 } });
  });
  it("offers exactly the documented list sizes and every requested health variable", () => {
    expect([...TOP_CHOICES]).toEqual(["5", "10", "20", "50", "100", "all"]);
    for (const v of ["systolic_bp", "diastolic_bp", "hba1c", "fasting_glucose", "premeal_glucose", "postmeal_glucose", "random_glucose",
      "fasting_insulin", "homa_ir", "ldl", "hdl", "non_hdl", "total_cholesterol", "triglycerides", "height", "weight", "bmi",
      "daily_steps", "weekly_activity_minutes", "resting_heart_rate", "sleep_duration"])
      expect(MEASUREMENT_FIELDS.some(f => f.name === v)).toBe(true);
  });
});

describe("rule trace display", () => {
  it("groups triggered rules by effect and drops empty groups", () => {
    const r = { rule_trace: { safety: ["XS-bp_160_100"], excluding: [], ranking: ["LE8-bp", "RK-FOOD-CRITERIA"], plan: [],
      information: ["FR-weight"], release: [] } } as unknown as InspectResponse;
    expect(traceGroups(r)).toEqual([{ key: "safety", ids: ["XS-bp_160_100"] }, { key: "ranking", ids: ["LE8-bp", "RK-FOOD-CRITERIA"] },
      { key: "information", ids: ["FR-weight"] }]);
  });
  it("counts withheld candidates by reason, largest first", () => {
    expect(withheldByReason([{ reason: "evidence not verified" }, { reason: "movement habit while exercise is withheld" },
      { reason: "evidence not verified" }])).toEqual([{ reason: "evidence not verified", count: 2 },
      { reason: "movement habit while exercise is withheld", count: 1 }]);
    expect(withheldByReason(undefined)).toEqual([]);
  });
  it("formats thresholds with units", () => {
    expect(formatThreshold({ name: "light_only_sbp_at_or_above", value: 160, unit: "mmHg" })).toBe("light only sbp at or above: 160 mmHg");
  });
});

describe("Arabic coverage", () => {
  it("every inspector string exists in Arabic", () => {
    const en = leaves((resources.en.translation as any).experience.inspector);
    const ar = new Set(leaves((resources.ar.translation as any).experience.inspector));
    expect(en.length).toBeGreaterThan(40);
    expect(en.filter(k => !ar.has(k))).toEqual([]);
    expect((resources.ar.translation as any).experience.developer.inspector).toBeTruthy();
  });
});
