import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("react-native", () => ({ Platform: { OS: "web" } }));
vi.mock("@react-native-async-storage/async-storage", () => ({ default: { getItem: vi.fn(async () => null), setItem: vi.fn(), removeItem: vi.fn() } }));
import { readFileSync } from "node:fs";
import { i18n } from "../src/localization/core";
import { hasEnglishFallback, measurementDateLabel, missingInformationText, planHasEnglishFallback, planStatusText,
  presentationLabel, presentationResources } from "../src/localization/presentation";
import { setAuthToken } from "../src/api/authApi";
import { getPlanV3, getRecommendationsV3, type RecommendationItem, type RecommendationsResponse } from "../src/api/v3Api";
import { itemName, itemDescription, precautions, reasons, restrictionText } from "../src/v3/display";
import { categoryView, instructions, relevantMeasurements } from "../src/v3/experience";
import { exerciseWeek, foodDay, habitRows, mealRows, nutrientRows, todayRows, wellnessRows } from "../src/v3/plan";

beforeEach(async () => { await i18n.changeLanguage("en"); });
const freeze = <T>(x: T): T => { if (x && typeof x === "object") { Object.values(x).forEach(freeze); Object.freeze(x); } return x; };
const diseases = ["type_2_diabetes", "hypertension", "hypercholesterolemia", "insulin_resistance"];

// Synthetic transport fixtures test presentation invariance, not clinical correctness or a live server.
function fixture(mask: number) {
  const conditions = diseases.filter((_, bit) => mask & (1 << bit));
  const items = [0, 1].map(n => ({ id: `stable-${mask}-${n}`, candidate_id: `EXC-${n}`, category: "exercise",
    rank: n + 1, ranking_score: 0.8 - n * 0.1, eligibility_status: n ? "eligible_with_restrictions" : "eligible",
    review_status: "unchanged_server_status", test_only: false, name_en: "Walking", name_ar: "المشي",
    description_en: "Stored description", description_ar: "وصف محفوظ", targeted_conditions: conditions,
    personal_reasons: [{ en: "Stored reason", ar: "سبب محفوظ" }], restrictions: [{ code: "RULE-X", text_en: "Stored precaution", text_ar: "احتياط محفوظ" }],
    relevant_measurements: [{ name: "systolic_bp", value: 128, unit: "mmHg", measured_at: "2026-12-14T08:00:00Z" }],
    fitt_vp: { session_minutes: { value: 20 } }, medical_clearance: { required_by_rule: [] },
    missing_information: ["fasting_glucose: stale (Q16)"] } as unknown as RecommendationItem));
  const response = { run_id: `run-${mask}`, categories: { exercise: { status: "recommendations_available", items, eligible_total: 4 },
    food: { status: "withheld", items: [], withheld_because: [{ type: "specialist_signoff", specialist: "registered_dietitian" }] } },
    safety: { exercise_today: { status: "modified", allowed: true } }, clinical_rule_version: "internal-version" } as unknown as RecommendationsResponse;
  const plan = {
    food: { status: "generated", plans: [{ meals: [{ meal_id: `M-${mask}`, meal_type: "breakfast", name_en: "Oats", name_ar: "شوفان",
      ingredients: [{ food_id: "F-1", name_en: "Oats", name_ar: "شوفان", grams: 42.5 }], nutrients: { energy_kcal: 150 } }], daily_nutrients: { energy_kcal: 150, added_sugars_g: null } }] },
    exercise: { plans: [{ status: "incomplete", week: [{ day: "Mon", sessions: [{ candidate_id: "EXC-0", name_en: "Walking", name_ar: "المشي", type: "aerobic", duration_min: 20, intensity: "moderate", status: "modified" }] }] }] },
    daily_habits: { daily_schedule: [{ habit_id: "H-1", slot: "morning", time: "08:30", action_en: "Stored action", action_ar: "إجراء محفوظ" }] },
    wellness: { week: [{ day: "Tue", focus: { wellness_id: "W-1", title_en: "Rest", title_ar: "راحة", action_en: "Stored action", action_ar: "إجراء محفوظ" } }] },
    integrated: { daily_plan: { timeline: [{ slot: "after_meal", kind: "exercise", item_id: "EXC-0", title_en: "Walk", title_ar: "مشي" }] } }
  };
  return { response, plan };
}

describe("REC-12E presentation vocabulary", () => {
  const keys = (o: any, prefix = ""): string[] => Object.entries(o).flatMap(([k, v]) => typeof v === "object" ? keys(v, `${prefix}${k}.`) : [`${prefix}${k}`]);
  it("provides matching nonempty Arabic and English resources", () => {
    expect(keys(presentationResources.ar)).toEqual(keys(presentationResources.en));
    const visit = (o: any) => Object.values(o).forEach(v => typeof v === "object" ? visit(v) : expect(v).toMatch(/[\u0600-\u06ff]/));
    visit(presentationResources.ar);
  });
  it("uses the requested language independently of the global language", () => {
    expect(presentationLabel("slot", "breakfast", "ar")).toBe("الفطور");
    expect(presentationLabel("intensity", "moderate", "ar")).toBe("متوسطة");
    expect(presentationLabel("day", "Tue", "ar")).toBe("الثلاثاء");
    expect(missingInformationText("fasting_glucose: stale (Q16)", "ar")).toMatch(/[\u0600-\u06ff]/);
    expect(presentationLabel("unit", "unusual-unit", "ar")).toBe("unusual-unit");
  });
  it("does not expose unknown request codes, restriction IDs or status tokens", () => {
    expect(missingInformationText("internal_future_metric: Q99", "ar")).not.toMatch(/internal|Q99/);
    expect(restrictionText({ code: "RULE_SECRET" }, "ar")).not.toContain("RULE_SECRET");
    expect(planStatusText("incomplete", "missing_internal_data Q16", "ar")).toMatch(/الخطة/);
    expect(planStatusText("future_internal_status", null, "en")).toBe("Status unavailable");
    expect(planStatusText("medical_review", "Contact your care team.", "ar")).toBe("Contact your care team.");
  });
  it("keeps missing translation fallback explicit and the server wording intact", () => {
    const x = { name_en: "English title", name_ar: null, restrictions: [{ text_en: "Exact caution" }] };
    expect(hasEnglishFallback(x)).toBe(true);
    expect(restrictionText(x.restrictions[0], "ar")).toBe("Exact caution");
    expect(planHasEnglishFallback(fixture(1).plan)).toBe(false);
    expect(planHasEnglishFallback({ food: { plans: [{ meals: [{ name_en: "English meal" }] }] } })).toBe(true);
  });
  it("retains actual measurement timestamps as well as values", () => {
    expect(relevantMeasurements(fixture(1).response.categories.exercise!.items[0], "ar")[0].date).toBe("2026-12-14T08:00:00Z");
  });
  it("formats dates without changing the payload or assuming ambiguous timezones", () => {
    expect(measurementDateLabel("2026-12-14", "ar")).not.toContain("2026-12-14");
    expect(measurementDateLabel("2026-12-14T08:00:00Z", "ar")).not.toContain("T08");
    expect(measurementDateLabel("2026-12-14T08:00:00", "ar")).toBe("2026-12-14T08:00:00");
    expect(measurementDateLabel("not a timestamp", "ar")).toBe("not a timestamp");
  });
  it("uses a supplied Arabic portion description without changing grams", () => {
    const plan = fixture(1).plan;
    Object.assign(plan.food.plans[0].meals[0].ingredients[0], { portion: "half cup", portion_ar: "نصف كوب" });
    expect(mealRows(plan, "ar")[0].ingredients[0]).toBe("شوفان · 42.5 غ (نصف كوب)");
  });
});

describe.each(Array.from({ length: 16 }, (_, mask) => [mask]))("REC-12E language invariance: disease mask %i", mask => {
  it("preserves IDs, ranking, eligibility, safety, plan quantities and unknowns", async () => {
    const data = freeze(fixture(mask)); const before = JSON.stringify(data); const rendered: any[] = [];
    for (const lang of ["en", "ar"] as const) {
      await i18n.changeLanguage(lang);
      for (const item of data.response.categories.exercise!.items) {
        itemName(item, lang); itemDescription(item, lang); precautions(item, lang); reasons(item, lang);
        instructions(item, lang); relevantMeasurements(item, lang);
      }
      const cat = categoryView(data.response.categories.exercise, lang);
      categoryView(data.response.categories.food, lang);
      const meals = mealRows(data.plan, lang), sessions = exerciseWeek(data.plan, lang);
      habitRows(data.plan, lang); wellnessRows(data.plan, lang); todayRows(data.plan, lang);
      rendered.push({ returned: cat.returned, eligible: cat.eligible, kind: cat.kind,
        mealIDs: meals.map(m => m.id), nutrients: meals.map(m => m.nutrients),
        // Compare numbers, never the translated labels.
        grams: meals.map(m => m.ingredients.map(text => Number(text.split(" · ")[1].split(" ")[0]))),
        sessions: sessions.sessions.map(s => ({ type: s.type, minutes: s.minutes })),
        nutrientsKnownAndUnknown: nutrientRows(foodDay(data.plan).totals) });
    }
    expect(rendered[1]).toEqual(rendered[0]);
    expect(JSON.stringify(data)).toBe(before); // Includes all source IDs/ranks/scores/eligibility and quantities.
  });
  it("uses identical authenticated recommendation and plan requests in both languages", async () => {
    const data = fixture(mask), calls: unknown[] = [];
    setAuthToken("synthetic-rec12e-token");
    const fetchMock = vi.fn(async (url, init) => {
      const { signal, ...request } = init;
      expect(signal).toBeInstanceOf(AbortSignal); // Each request owns its timeout signal; it is not language data.
      calls.push([url, request]);
      return new Response(JSON.stringify(String(url).includes("/plans") ? { plan: data.plan } : data.response));
    });
    vi.stubGlobal("fetch", fetchMock);
    const results = [];
    for (const lang of ["en", "ar"] as const) {
      await i18n.changeLanguage(lang);
      results.push([await getRecommendationsV3(), await getPlanV3()]);
    }
    expect(calls[0]).toEqual(calls[2]); expect(calls[1]).toEqual(calls[3]);
    expect(results[0]).toEqual(results[1]);
  });
});

it("keeps technical rule/plan versions and score wording out of ordinary recommendation views", () => {
  expect(readFileSync("src/screens/RecommendationsV3Screen.tsx", "utf8")).not.toContain('translate("v3.versions"');
  expect(readFileSync("src/v3/PlanView.tsx", "utf8")).not.toContain('translate("v3.plan.version"');
  expect(readFileSync("src/v3/RecommendationCard.tsx", "utf8")).not.toContain('translate("v3.scoreMeaning"');
});
