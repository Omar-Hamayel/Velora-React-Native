import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("react-native", () => ({ Platform: { OS: "web" } }));
vi.mock("@react-native-async-storage/async-storage", () => ({ default: { getItem: vi.fn(async () => null), setItem: vi.fn(), removeItem: vi.fn() } }));
import * as api from "../src/api/authApi";
import * as v3 from "../src/api/v3Api";
import { parseMeasurement } from "../src/v3/display";
import { approvalBasis, educationText, exerciseWeek, foodDay, habitRows, mealRows, nutrientRows, planStatusKind, safetyMessages, stopCriteria,
  todayRows, wellnessRows, withheldComponent } from "../src/v3/plan";
import { resources } from "../src/localization/core";

const fetchMock = vi.fn();
const ok = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
beforeEach(() => { vi.stubGlobal("fetch", fetchMock); fetchMock.mockReset(); api.setAuthToken("synthetic-token"); });

// Shape of an Agent fixture-mode plan (fictional values; the app only displays what it receives).
const plan = {
  food: { status: "generated", reason: null, plans: [
    { meals: [{ meal_id: "M1", meal_type: "breakfast", name_en: "Oats + yogurt", name_ar: "شوفان + لبن",
      ingredients: [{ name_en: "Oats", name_ar: "شوفان", grams: 40, portion: "1/2 cup" }], nutrients: { energy_kcal: 300 } }],
      daily_nutrients: { energy_kcal: 1600, protein_g: 60, added_sugars_g: null }, missing_nutrients: ["added_sugars_g"] },
    { meals: [] }, { meals: [] }] },
  exercise: { status: "generated", plans: [{ status: "generated", explanations: [{ en: "5 sessions of 30 minutes", ar: "5 جلسات" }],
    week: [{ day: "Mon", day_ar: "الاثنين", sessions: [
      { name_en: "Walking", name_ar: "المشي", type: "aerobic", duration_min: 30, intensity: "moderate (source)" },
      { name_en: "Bands", type: "resistance", duration_min: "not_specified_pending_specialist_review",
        intensity: "not_specified_pending_specialist_review" }] }] }] },
  daily_habits: { daily_schedule: [{ slot: "morning", time: null, action_en: "Monitor glucose as your plan says.", action_ar: "راقب السكر." }] },
  wellness: { week: [{ day: "Mon", focus: { title_en: "Seven hours", action_en: "Aim for 7 h.", title_ar: "سبع ساعات", action_ar: "نم 7 ساعات." } },
                     { day: "Tue" }] },
  integrated: { daily_plan: { timeline: [{ slot: "breakfast", kind: "meal", title_en: "Oats + yogurt" }] } },
};
const response = (over: Partial<v3.PlanResponse>): v3.PlanResponse => ({ run_id: "r", requested_at: "", cached: false, mode: "production",
  test_only: false, approved_rule_count: 0, status: "withheld_pending_rule_approval", plan: null, ...over });

describe("plan display", () => {
  it("never shows a plan unless it is a test-only generated plan", () => {
    expect(planStatusKind(response({}))).toBe("withheld");
    expect(planStatusKind(response({ status: "withheld_test_only", test_only: true }))).toBe("withheld_test");
    expect(planStatusKind(response({ status: "generated_test_only", test_only: true, plan }))).toBe("generated_test");
    expect(planStatusKind(response({ status: "generated_test_only", test_only: false, plan }))).toBe("other");
  });
  it("REC-07: shows a released production plan and says why each withheld part is not shown", () => {
    const release = { approval_basis: { decision_bases: ["verbal_reported_by_owner"], written_confirmation: false },
      safety: { medical_review: [{ status: "medical_review", restriction: "Triglycerides are very high: see your doctor soon." }] },
      components: { food: { status: "withheld", released: false }, exercise: { status: "released", released: true },
                    daily_habits: { status: "released", released: true }, wellness: { status: "released", released: true } } };
    const prod = { ...plan, food: { status: "withheld", plans: [], reason: "waiting for Q14, Q17" }, release };
    expect(planStatusKind(response({ status: "partially_released", test_only: false, plan: prod }))).toBe("production");
    expect(planStatusKind(response({ status: "partially_released", test_only: true, plan: prod }))).toBe("other");
    expect(planStatusKind(response({ status: "generated", test_only: false, plan }))).toBe("other");   // no release block
    expect(withheldComponent(prod, "food")).toEqual({ status: "withheld", reason: "waiting for Q14, Q17" });
    expect(withheldComponent(prod, "exercise")).toBeNull();
    expect(approvalBasis(prod)).toEqual({ verbal: true, written: false });
    expect(safetyMessages(prod)).toEqual([{ status: "medical_review", text: "Triglycerides are very high: see your doctor soon." }]);
    const withStops = { ...prod, exercise: { plans: [{ week: [{ day: "Mon", sessions: [{ stop_criteria: { criteria: [
      { id: "emergency", en: "Stop and call", ar: "توقّف واتصل" }] } }] }] }] } };
    expect(stopCriteria(withStops, "ar")).toEqual(["توقّف واتصل"]);
    for (const lang of ["en", "ar"] as const)
      for (const k of ["withheld", "referral", "medical_review", "information_required", "withheld_failed_validation"])
        expect((resources as any)[lang].translation.v3.plan.withheldStatus[k]).toBeTruthy();
  });
  it("shows meals, grams and nutrients as received and keeps unknown nutrients unknown", () => {
    const m = mealRows(plan, "ar");
    expect(m[0].name).toBe("شوفان + لبن");
    expect(m[0].ingredients[0]).toBe("شوفان · 40 غ (1/2 cup)");
    const day = foodDay(plan);
    expect(day.alternatives).toBe(2);
    expect(day.unknown).toEqual(["added_sugars_g"]);
    const rows = nutrientRows(day.totals);
    expect(rows.find(r => r.key === "added_sugars_g")!.value).toBeNull();
    expect(rows.find(r => r.key === "potassium_mg")!.value).toBeNull();
    expect(rows.find(r => r.key === "energy_kcal")!.value).toBe(1600);
  });
  it("does not turn pending exercise values into numbers", () => {
    const w = exerciseWeek(plan, "en");
    expect(w.sessions[0]).toEqual({ day: "Mon", name: "Walking", type: "aerobic", minutes: 30, intensity: "moderate (source)" });
    expect(w.sessions[1].minutes).toBeNull();
    expect(w.sessions[1].intensity).toBeNull();
    expect(w.explanations).toEqual(["5 sessions of 30 minutes"]);
  });
  it("lists routine, wellness and today's timeline", () => {
    expect(habitRows(plan, "ar")[0].text).toBe("راقب السكر.");
    // REC13B (D7): a day without a focus is shown as not available, never dropped
    expect(wellnessRows(plan, "en")).toEqual([{ day: "Mon", kind: "scheduled", title: "Seven hours", text: "Aim for 7 h." },
      { day: "Tue", kind: "unavailable", title: "Not available yet", text: "No suitable wellness suggestion was available for this day." }]);
    expect(todayRows(plan, "en")[0]).toEqual({ slot: "Breakfast", kind: "meal", title: "Oats + yogurt" });
  });
});

describe("general education and measurements", () => {
  const item = { education_id: "EDU-X", category: "exercise", recommendation_type: "general_education", individualized: false,
    statement_en: "Adults should do 150 minutes a week.", conditions: [], relevance_reasons: [], verification_status: "verified",
    source: { source_id: "SRC" }, presentation: { en: "General education", ar: "تثقيف عام" } } as v3.EducationItem;
  it("shows verified English wording to Arabic users with a note instead of a machine translation", () => {
    expect(educationText(item, "ar")).toMatchObject({ text: "Adults should do 150 minutes a week.", englishOnly: true });
    expect(educationText(item, "en").englishOnly).toBe(false);
    const ar = { ...item, statement_ar: "ينبغي للبالغين 150 دقيقة أسبوعيًا.", applicable_population_ar: "البالغون",
      translation_status: "ai_translation_pending_clinical_language_review" } as v3.EducationItem;
    expect(educationText(ar, "ar")).toMatchObject({ text: "ينبغي للبالغين 150 دقيقة أسبوعيًا.", englishOnly: false,
      population: "البالغون", translationPending: true });
    expect(educationText(ar, "en").text).toBe("Adults should do 150 minutes a week.");
  });
  it("keeps 0 as a real measurement and rejects text", () => {
    expect(parseMeasurement("0")).toBe(0);
    expect(parseMeasurement("١٢٠٠٠")).toBe(12000);
    expect(parseMeasurement("6.5")).toBe(6.5);
    expect(parseMeasurement("abc")).toBeNull();
    expect(parseMeasurement("")).toBeNull();
  });
  it("calls the Backend education and plan routes with the JWT", async () => {
    fetchMock.mockResolvedValueOnce(ok({ categories: {}, individualized: false, note: "" }));
    await v3.getEducationV3();
    expect(String(fetchMock.mock.calls[0][0])).toContain("/api/v3/education?categories=food%2Cexercise%2Cdaily_habits%2Cwellness");
    expect(fetchMock.mock.calls[0][1].headers.Authorization).toBe("Bearer synthetic-token");
    fetchMock.mockResolvedValueOnce(ok(response({})));
    await v3.getPlanV3(true);
    expect(String(fetchMock.mock.calls[1][0])).toContain("/api/v3/plans?refresh=true");
  });
  it("has the new strings in English and Arabic", () => {
    const en = (resources.en.translation as any).v3, ar = (resources.ar.translation as any).v3;
    for (const k of Object.keys(en.plan)) expect(ar.plan[k]).toBeDefined();
    for (const k of Object.keys(en.education)) expect(ar.education[k]).toBeDefined();
    expect(ar.measurement.random_glucose).toBeTruthy();
    expect(ar.nutrients.potassium_mg).toBeTruthy();
  });
});

describe("developer research inspection client", () => {
  const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  const jwt = (claims: object) => `x.${b64(claims)}.y`;
  it("reads the role claim for display only", () => {
    expect(v3.tokenHasRole("Developer", jwt({ "http://schemas.microsoft.com/ws/2008/06/identity/claims/role": ["User", "Developer"] }))).toBe(true);
    expect(v3.tokenHasRole("Developer", jwt({ role: "User" }))).toBe(false);
    expect(v3.tokenHasRole("Developer", "not-a-jwt")).toBe(false);
    expect(v3.tokenHasRole("Developer", null)).toBe(false);
  });
  it("always sends the fictional-data confirmation and pages all candidates with topK=0", async () => {
    fetchMock.mockResolvedValueOnce(ok({ categories: {}, research_only: true }));
    await v3.getResearchInspection(["food"], null, 200);
    const url = String(fetchMock.mock.calls[0][0]);
    expect(url).toContain("/api/v3/research/inspect?");
    expect(url).toContain("topK=0"); expect(url).toContain("offset=200"); expect(url).toContain("fictionalDataConfirmed=true");
  });
  it("has research strings in both languages", () => {
    const en = (resources.en.translation as any).v3.research, ar = (resources.ar.translation as any).v3.research;
    for (const k of Object.keys(en)) expect(ar[k]).toBeTruthy();
  });
});

describe("Home today on Agent v3", () => {
  it("describes the local situation that was actually used, and nothing when none was sent", async () => {
    const { situationLine } = await import("../src/v3/plan");
    expect(situationLine(null)).toBeNull();
    expect(situationLine({})).toBeNull();
    const t = situationLine({ time_of_day: "night", weather: "rain", temperature_c: 17.6, outdoor_available: false })!;
    expect(t).toContain("18°C");
  });
});

describe("food photo checks and statuses", () => {
  it("refuses HEIC and files over 8 MB before upload, and names JPEG/PNG uploads correctly", async () => {
    const { checkPhoto, MAX_UPLOAD_BYTES } = await import("../src/v3/foodUpload");
    expect(checkPhoto({ uri: "file:///x/IMG_1.HEIC", mimeType: "image/heic", fileSize: 2e6 })).toEqual({ ok: false, code: "format" });
    expect(checkPhoto({ uri: "file:///x/a.jpg", mimeType: "image/jpeg", fileSize: MAX_UPLOAD_BYTES + 1 })).toEqual({ ok: false, code: "size" });
    expect(checkPhoto({ uri: "file:///x/a.jpg", mimeType: "image/jpeg", fileSize: 2e6 })).toEqual({ ok: true, mimeType: "image/jpeg", name: "meal.jpg" });
    expect(checkPhoto({ uri: "file:///x/a.png", mimeType: null })).toEqual({ ok: true, mimeType: "image/png", name: "meal.png" });
    expect(checkPhoto({ uri: "file:///x/a.heif", mimeType: null }).ok).toBe(false);
  });
  it("explains incomplete items in the selected language, never with raw English reasons", async () => {
    const { i18n } = await import("../src/localization/core");
    const { itemStatusText, originLabel } = await import("../src/v3/foodUpload");
    await i18n.changeLanguage("ar");
    const t = itemStatusText("ingredients_not_confirmed", ["this dish has no reviewed nutrient profile: confirm each ingredient and its grams"]);
    expect(t).not.toMatch(/[A-Za-z]{4,}/);
    expect(itemStatusText("incomplete", ["ingredient without USDA data: jameed"])).toContain("USDA");
    expect(originLabel("confirmed_ingredient_calculation")).toContain("USDA");
    await i18n.changeLanguage("en");
    expect(itemStatusText("portion_not_confirmed")).toMatch(/grams/);
  });
  it("sends the confirmed ingredients and grams to the Backend", async () => {
    fetchMock.mockResolvedValueOnce(ok({ status: "complete", items: [], totals: {} }));
    await v3.confirmMeal([{ confirmedFoodId: "FD-maqluba", identityConfirmed: true, grams: 210, gramsConfirmed: true, identityOrigin: "user_search",
      ingredientsConfirmed: true, confirmedIngredients: [{ component: "rice", fdcId: 2710788, grams: 150 }, { component: "eggplant", fdcId: 2709930, grams: 60 }] }]);
    const body = JSON.parse(fetchMock.mock.calls[0][1].body);
    expect(body.items[0].ingredientsConfirmed).toBe(true);
    expect(body.items[0].confirmedIngredients[1]).toEqual({ component: "eggplant", fdcId: 2709930, grams: 60 });
  });
});

describe("developer research display", () => {
  it("names a research candidate in the selected language and shows the factors that ranked it", async () => {
    const { researchCandidateLine, situationLine } = await import("../src/v3/plan");
    const { i18n } = await import("../src/localization/core");
    await i18n.changeLanguage("en");
    const food = { candidate_id: "FDC-1", name_en: "Lentils, boiled", food_class: "legume_dish", health_relevance: 0.83,
      nutritional_criteria: { fiber_g: 0.9, sodium_mg: 0.8 } };
    const l = researchCandidateLine(food, "en");
    expect(l.title).toBe("Lentils, boiled");
    // REC-01 (B13): a ranking score, not a percentage that reads like a probability
    expect(l.why).toContain("ranking score 0.83");
    expect(l.why).not.toContain("%");
    // REC-01 (B13): the item-specific explanation replaces the user's generic criterion names
    const explained = { ...food, explanation: { summary_en: "Fibre 7.9 g/100 g: higher than about 90% of legume dishes",
      summary_ar: "الألياف 7.9 غ/100 غ: أعلى من نحو 90% من أطباق البقوليات" } };
    expect(researchCandidateLine(explained, "en").why).toContain("Fibre 7.9 g/100 g");
    expect(researchCandidateLine(explained, "en").why).not.toContain("fiber_g");
    await i18n.changeLanguage("ar");
    expect(researchCandidateLine(explained, "ar").why).toContain("أعلى من نحو 90%");
    expect(situationLine({ time_of_day: "afternoon", outdoor_available: false, outdoor_reason: "snow" })).toContain("ثلج");
    await i18n.changeLanguage("en");
    const habit = { candidate_id: "HAB-1", name_en: "Sleep", name_ar: "النوم", action_en: "Aim for 7 h.", action_ar: "نم 7 ساعات." };
    await i18n.changeLanguage("ar");
    expect(researchCandidateLine(habit, "ar")).toMatchObject({ title: "النوم" });
    expect(researchCandidateLine(habit, "ar").why).toContain("نم 7 ساعات.");
    expect(situationLine({ time_of_day: "night", outdoor_available: false, outdoor_reason: "night" })).toContain("ليل");
    await i18n.changeLanguage("en");
  });
});
