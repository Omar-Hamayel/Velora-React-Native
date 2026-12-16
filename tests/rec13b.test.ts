// REC13B: plan availability (D1), seven-day wellness week (D7) and the Arabic/English status messages.
import { describe, expect, it, vi } from "vitest";
vi.mock("react-native", () => ({ Platform: { OS: "web" } }));
vi.mock("@react-native-async-storage/async-storage", () => ({ default: { getItem: vi.fn(async () => null), setItem: vi.fn(), removeItem: vi.fn() } }));
import { componentAvailability, pendingSpecialists, wellnessRows } from "../src/v3/plan";
import { i18n, resources } from "../src/localization/core";

const SPECIALISTS = [{ type: "specialist_signoff", specialist: "exercise_physiologist", questions: ["Q03"] },
                     { type: "arabic_validation", question: "Q20" }];
// The REC13A observed shape: exercise information_required for missing minutes, with the old pending-specialist list
const stored = { release: { components: {
  exercise: { status: "information_required", released: true, withheld_because: [], pending_specialist: SPECIALISTS } } },
  exercise: { status: "information_required", plans: [], reason: "available minutes per day are needed to fit the weekly volume" } };
// The REC13B shape
const rec13b = { release: { components: {
  exercise: { status: "information_required", released: true, withheld_because: [], pending_specialist: [],
    review_metadata: { specialist_signoff_pending: ["exercise_physiologist"], withholds: false },
    availability: { state: "information_required", missing_information: [{ key: "available_minutes_per_day",
      field: "available_minutes_per_day", section: "exercise", en: "How many minutes a day you can spend on exercise",
      ar: "عدد الدقائق التي يمكنك تخصيصها للتمارين يوميًا" }] } },
  food: { status: "withheld", released: false, withheld_because: [SPECIALISTS[0]],
    availability: { state: "specialist_review", missing_information: [], specialists: ["exercise_physiologist"] } },
  daily_habits: { status: "medical_review", released: true, withheld_because: [],
    availability: { state: "clinical_restriction", status: "medical_review", missing_information: [] } },
  wellness: { status: "released", released: true, availability: { state: "generated", missing_information: [] } } } },
  exercise: { status: "information_required", plans: [], reason: "available minutes per day are needed to fit the weekly volume" },
  wellness: { week: [
    { day: "Mon", day_status: "scheduled", focus: { title_en: "Sleep", action_en: "Sleep 7 h", title_ar: "النوم", action_ar: "نم 7 ساعات" } },
    { day: "Tue", day_status: "rest_day", focus: { title_en: "Recover", action_en: "Rest", placed_on_rest_day: true } },
    { day: "Wed", day_status: "scheduled", focus: { title_en: "Breathe", action_en: "Breathe slowly" } },
    { day: "Thu", day_status: "scheduled", focus: { title_en: "Walk with a friend", action_en: "Call a friend" } },
    { day: "Fri", focus: null, day_status: "unavailable", unavailable_reason: { code: "evidence_not_verified", en: "x", ar: "y" } },
    { day: "Sat", day_status: "scheduled", focus: { title_en: "Gratitude", action_en: "Write one line" } },
    { day: "Sun", focus: null, day_status: "unavailable", unavailable_reason: { code: "evidence_not_verified", en: "x", ar: "y" } }] } };

describe("REC13B plan availability (D1)", () => {
  it("shows missing available minutes as missing information, not specialist review, in both languages", async () => {
    for (const plan of [stored, rec13b]) {
      const en = componentAvailability(plan, "exercise", "en")!;
      expect(en.state).toBe("information_required");
      expect(en.missing.map(m => [m.key, m.section])).toEqual([["available_minutes_per_day", "exercise"]]);
      expect(en.specialists).toEqual([]);
      expect(pendingSpecialists(plan, "exercise")).toEqual([]);
    }
    await i18n.changeLanguage("ar");
    const ar = componentAvailability(rec13b, "exercise", "ar")!;
    expect(ar.missing[0].text).toBe("عدد الدقائق التي يمكنك تخصيصها للتمارين يوميًا");
    await i18n.changeLanguage("en");
    expect(componentAvailability(rec13b, "exercise", "en")!.missing[0].text).toBe("How many minutes a day you can spend on exercise");
  });
  it("names specialists only when a sign-off is the reason and keeps safety statuses as clinical restrictions", () => {
    expect(componentAvailability(rec13b, "food", "en")).toMatchObject({ state: "specialist_review", specialists: ["exercise_physiologist"] });
    expect(componentAvailability(rec13b, "daily_habits", "en")).toMatchObject({ state: "clinical_restriction", status: "medical_review" });
    expect(componentAvailability(rec13b, "wellness", "en")).toBeNull();
  });
  it("has every status and missing-field message in Arabic and English", () => {
    const en = (resources.en.translation as any).v3.plan, ar = (resources.ar.translation as any).v3.plan;
    for (const k of ["information_required", "clinical_restriction", "infeasible", "specialist_review", "withheld", "missingTitle", "addInProfile"]) {
      expect(en.availability[k]).toBeTruthy(); expect(ar.availability[k]).toBeTruthy(); expect(ar.availability[k]).not.toBe(en.availability[k]);
    }
    for (const k of ["available_minutes_per_day", "current_activity", "medication_list_status", "medication_class", "medical_clearance", "kidney_labs"]) {
      expect(en.missing[k]).toBeTruthy(); expect(ar.missing[k]).toMatch(/[؀-ۿ]/);
    }
  });
});

describe("REC13B seven-day wellness week (D7)", () => {
  it("keeps all seven days and separates scheduled, rest and unavailable days", () => {
    const rows = wellnessRows(rec13b, "en");
    expect(rows).toHaveLength(7);
    expect(rows.map(r => r.kind)).toEqual(["scheduled", "rest_day", "scheduled", "scheduled", "unavailable", "scheduled", "unavailable"]);
    expect(rows[4].title).toBe("Not available yet");
    expect(rows[4].text).toContain("still being checked");
    expect(rows.filter(r => r.kind === "rest_day").map(r => r.day)).toEqual(["Tue"]);       // withheld days are not rest days
  });
});

describe("REC13B medicine type request", () => {
  it("asks for the type of an unclassified medicine in the category message", async () => {
    const { withheldDetails } = await import("../src/v3/experience");
    const w = withheldDetails([{ type: "information_required", item: "medication type", reason: "x" } as any], "en");
    expect(w.action).toBe("profile");
    expect(w.details).toEqual(["The type of each medicine you take"]);
  });
});
