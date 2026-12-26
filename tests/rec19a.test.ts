// REC19-A: weight goal and safety answers, energy target, weekly structure, what results do, and where missing answers are entered.
import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("../src/api/authApi", () => ({ getAuthToken: () => "t", apiRequest: vi.fn(), apiBaseUrl: () => "", ApiError: class extends Error {} }));
import { i18n, resources } from "../src/localization/core";
import { ageOn, screenFromServer, screenPayload, screenQuestions } from "../src/profile/weight";
import { sectionFor } from "../src/profile/vocabulary";
import { resultUses } from "../src/v3/experience";
import { energyView, improvingFields, tradeOffs, weekStructure } from "../src/v3/plan";

beforeEach(async () => { await i18n.changeLanguage("en"); });

describe("weight goal and safety questions", () => {
  it("an unanswered question is never sent or read as an answer", () => {
    expect(screenPayload({})).toEqual({ pregnantOrBreastfeeding: null, activeCancerTreatment: null, frailty: null, weightLossIntentional: null, eatingDisorderScreen: null });
    expect(screenPayload({ active_cancer_treatment: null, eating_disorder_screen: null }).activeCancerTreatment).toBeNull();
    expect(screenFromServer(null)).toEqual({}); expect(screenFromServer({ frailty: "no" })).toEqual({});
  });
  it("answers survive a round trip, and unplanned loss is the opposite of intentional loss", () => {
    const s = { active_cancer_treatment: false, unplanned_loss: true, eating_disorder_screen: "negative" as const };
    expect(screenPayload(s)).toMatchObject({ activeCancerTreatment: false, weightLossIntentional: false, eatingDisorderScreen: "negative" });
    expect(screenFromServer({ active_cancer_treatment: false, weight_loss_intentional: false, eating_disorder_screen: "negative" })).toEqual(s);
  });
  it("asks only the questions that apply, and asks when sex or age is unknown", () => {
    expect(screenQuestions("male", 54)).toEqual(["active_cancer_treatment", "unplanned_loss", "eating_disorder_screen"]);
    expect(screenQuestions("female", 70)).toHaveLength(5); expect(screenQuestions(null, null)).toHaveLength(5);
    expect(ageOn("1972-12-27", new Date(2026, 11, 26))).toBe(53); expect(ageOn("1972-12-26", new Date(2026, 11, 26))).toBe(54);
    expect(ageOn("0001-01-01")).toBeNull(); expect(ageOn(undefined)).toBeNull();
  });
  it("each missing answer opens the section that holds it", () => {
    expect(sectionFor("complications", "complication_status")).toBe("conditions");
    expect(sectionFor("weight_goal", "weight_screen")).toBe("personal");
    expect(sectionFor("activity", "weekly_activity_minutes")).toBe("activity");
  });
});

const energy = { decision: "deficit_applied", maintenance_kcal: 2759, adjustment_kcal: -625, target_kcal: 2134, activity_category: "low_active", text_en: "why", text_ar: "السبب",
  uncertainty_en: "about 339", uncertainty_ar: "نحو 339", maintenance_range_kcal: [2420, 3098], plan_range_kcal: [1670, 2598] };
const plan = (e: object = energy) => ({ food: { plans: [{}], energy_decision: e }, exercise: { plans: [{ week_structure: { later_days: { en: "planned, not cleared", ar: "مخططة" }, parts: [
  { part: "aerobic", this_week: 105, long_term_target: 150, status: "gradual", text_en: "grows", text_ar: "يزيد" }, { part: "strength", this_week: 1, long_term_target: 2, status: "information_required", text_en: "waits", text_ar: "ينتظر" }] } }] },
  release: { final_validation: { cross_consistency: { trade_offs: [{ text_en: "salt", text_ar: "ملح" }] } }, components: {
    exercise: { availability: { state: "generated", improving_information: [{ key: "complication_status", field: "complication_status", section: "complications", en: "Checked?", ar: "هل فُحصت؟", reason_en: "36 wait", reason_ar: "36 تنتظر" }] } },
    food: { availability: { state: "information_required", improving_information: [{ key: "x" }] } } } } });

describe("plan screen", () => {
  it("shows need, change and target, and no change line when nothing was taken away", () => {
    const v = energyView(plan(), "en")!;
    expect(v.rows.map(r => r.key)).toEqual(["maintenance", "less", "target", "activity"]);
    expect(v.rows[0].text).toContain("2,759"); expect(v.rows[1].text).toContain("625"); expect(v.rows[2].text).toContain("2,134"); expect(v.rows[3].text).toContain("Low active");
    expect(energyView(plan({ ...energy, adjustment_kcal: 0, target_kcal: 2759 }), "en")!.rows.map(r => r.key)).toEqual(["maintenance", "target", "activity"]);
  });
  it("shows a range when the usual day is not answered, and nothing for plans stored before REC19-A", () => {
    const v = energyView(plan({ ...energy, maintenance_kcal: null, target_kcal: null, adjustment_kcal: null, activity_category: null }), "en")!;
    expect(v.rows.map(r => r.key)).toEqual(["maintenance", "target"]); expect(v.rows[0].text).toMatch(/2,420 to 3,098/);
    expect(energyView({ food: { plans: [{}] } }, "en")).toBeNull(); expect(weekStructure({}, "en")).toEqual({ later: null, parts: [] });
  });
  it("says for each part of the week what is reached and why not", () => {
    const w = weekStructure(plan(), "en");
    expect(w.parts.map(p => p.line)).toEqual(["Activity that raises your pulse: 105 of 150 minutes", "Muscle strengthening: 1 of 2 days"]);
    expect(w.parts[1].text).toBe("waits"); expect(w.later).toBe("planned, not cleared");
  });
  it("offers questions only for a part that is shown", () => {
    expect(improvingFields(plan(), "exercise", "en")).toMatchObject([{ field: "complication_status", section: "complications", why: "36 wait" }]);
    expect(improvingFields(plan(), "food", "en")).toEqual([]); expect(tradeOffs(plan(), "en")).toEqual(["salt"]); expect(tradeOffs({}, "en")).toEqual([]);
  });
  it("uses the Arabic sentences in Arabic", async () => {
    await i18n.changeLanguage("ar");
    expect(energyView(plan(), "ar")!.reason).toBe("السبب"); expect(weekStructure(plan(), "ar").parts[1].text).toBe("ينتظر");
    expect(weekStructure(plan(), "ar").parts[0].line).toMatch(/[\u0600-\u06ff].*105.*150/);
  });
});

describe("what results do", () => {
  const c = { status: "x", items: [], result_uses: [{ measurement: "hba1c", value: 9.5, unit: "%", changes_order: true, code: "used", text_en: "long term", text_ar: "طويل" },
    { measurement: "fasting_glucose", value: 195, unit: "mg/dL", changes_order: false, code: "not_used_for_order", text_en: "one morning", text_ar: "صباح" }, { measurement: "ldl", value: null }] };
  it("keeps used and not used apart and leaves out results without a value", () => {
    expect(resultUses(c as never, "en").map(r => [r.label, r.used, r.text])).toEqual([["HbA1c", true, "long term"], ["Fasting glucose", false, "one morning"]]);
    expect(resultUses(c as never, "en")[0].value).toMatch(/^9.5/); expect(resultUses(undefined, "en")).toEqual([]);
  });
});

it("every new text exists in both languages with the same placeholders", () => {
  const flat = (o: object, p = ""): [string, string][] => Object.entries(o).flatMap(([k, v]) => (typeof v === "string" ? [[p + k, v]] : flat(v, `${p}${k}.`)) as [string, string][]);
  const get = (l: "en" | "ar") => Object.fromEntries(flat((resources as any)[l].translation.rec19a));
  const en = get("en"), ar = get("ar"), holes = (t: string) => (t.match(/{{\w+}}/g) ?? []).sort().join();
  expect(Object.keys(ar).sort()).toEqual(Object.keys(en).sort());
  for (const k of Object.keys(en)) { expect(holes(ar[k]), k).toBe(holes(en[k])); expect(/[\u0600-\u06ff]/.test(ar[k]), k).toBe(true); }
});
