// REC-12D: the Research profiles screen's request building, before-and-after comparison and Arabic coverage.
import { describe, expect, it, vi } from "vitest";
vi.mock("react-native", () => ({ Platform: { OS: "web" } }));
vi.mock("@react-native-async-storage/async-storage", () => ({ default: { getItem: vi.fn(async () => null), setItem: vi.fn(), removeItem: vi.fn() } }));
import type { ResearchResponse } from "../src/api/v3Api";
import { resources } from "../src/localization/core";
import { buildResearchBody, changed, compareRuns, scoreText, type ResearchState } from "../src/v3/researchModel";

function leaves(node: unknown, prefix = ""): string[] {
  if (node === null || typeof node !== "object") return [prefix];
  return Object.entries(node as Record<string, unknown>).flatMap(([k, v]) => leaves(v, prefix ? `${prefix}.${k}` : k));
}
const base: ResearchState = { profileId: "R13", top: "10", values: {}, preExercise: false, conditions: null, allergies: "",
  temperature: "", mscoff: "", paid5: "", includePlans: false };

describe("research request", () => {
  it("sends the profile alone when nothing was edited, never asks for the rule trace", () => {
    expect(buildResearchBody(base)).toEqual({ profile_id: "R13", top: "10", include_plans: false, include_trace: false });
  });
  it("sends edited measurements with units, pre-exercise context for blood pressure, '-' removes", () => {
    const b = buildResearchBody({ ...base, preExercise: true, values: { systolic_bp: "166", ldl: "135", hba1c: "-", weight: "x" } });
    expect(b.measurements).toEqual({ systolic_bp: { value: 166, unit: "mmHg", context: "pre-exercise", minutes_ago: 10 },
      ldl: { value: 135, unit: "mg/dL" }, hba1c: null });
  });
  it("sends questionnaire answers as whole numbers and profile sections only when given", () => {
    const b = buildResearchBody({ ...base, mscoff: "2", paid5: "12,4", allergies: "Wheat", temperature: "38",
      conditions: ["type_2_diabetes"], includePlans: true });
    expect(b.questionnaires).toEqual({ mscoff_yes: 2, paid5_total: 12 });
    expect(b.profile).toEqual({ medical_profile: { diagnosed_conditions: ["type_2_diabetes"], allergies: ["wheat"] },
      environment: { temperature_c: 38 } });
    expect(b.include_plans).toBe(true);
  });
});

function run(names: Record<string, string[]>, eligible: Record<string, number>): ResearchResponse {
  const categories: any = {}, counts: any = {};
  for (const [c, n] of Object.entries(names)) {
    categories[c] = { items: n.map(name_en => ({ name_en })) };
    counts[c] = { returned: n.length, eligible_total: eligible[c] ?? 0, withheld_total: 0, experimental: 0 };
  }
  return { categories, counts } as unknown as ResearchResponse;
}

describe("before and after", () => {
  it("reports counts and items that entered or left each category", () => {
    const before = run({ food: ["Oats", "Lentils"], exercise: ["Squat"], daily_habits: [], wellness: ["Sleep"] },
      { food: 100, exercise: 40, wellness: 5 });
    const after = run({ food: ["Lentils", "Apple"], exercise: [], daily_habits: [], wellness: ["Sleep"] },
      { food: 90, exercise: 30, wellness: 5 });
    const ch = compareRuns(before, after);
    expect(ch.map(c => c.category)).toEqual(["food", "exercise", "daily_habits", "wellness"]);
    expect(ch[0]).toMatchObject({ before: 2, after: 2, eligibleBefore: 100, eligibleAfter: 90, added: ["Apple"], removed: ["Oats"] });
    expect(ch[1]).toMatchObject({ before: 1, after: 0, removed: ["Squat"] });
    expect(ch.map(changed)).toEqual([true, true, false, false]);
    expect(compareRuns(null, after)).toEqual([]);
  });
  it("shows scores with two decimals and a dash when missing", () => {
    expect(scoreText(0.8765)).toBe("0.88");
    expect(scoreText(null)).toBe("-");
  });
});

describe("Arabic coverage", () => {
  it("every research string exists in Arabic with the same placeholders", () => {
    const en = (resources.en.translation as any).experience.research, ar = (resources.ar.translation as any).experience.research;
    const keys = leaves(en);
    expect(keys.length).toBeGreaterThan(25);
    expect(keys.filter(k => !leaves(ar).includes(k))).toEqual([]);
    const ph = (s: string) => (s.match(/{{\w+}}/g) ?? []).sort();
    for (const k of keys) expect(ph(ar[k]), k).toEqual(ph(en[k]));
  });
});
