// REC13D-AM Part 2: medication-food notes from the Agent's knowledge base are shown in the chosen language, once each,
// in the food list and in the daily meal plan; nothing is shown when the Agent sends none.
import { describe, expect, it, vi } from "vitest";
vi.mock("react-native", () => ({ Platform: { OS: "web" } }));
import { medicationFoodNotes } from "../src/v3/plan";
import { categoryView } from "../src/v3/experience";
import { resources } from "../src/localization/core";

const note = { kind: "exclusion", en: "Grapefruit is left out.", ar: "استُبعد الجريب فروت." };
const plan = { food: { plans: [{ meals: [], medication_food: { notes: [note, note, { kind: "timing", en: "Take with food.", ar: "" }] } }] } };

describe("medication-food notes", () => {
  it("are deduplicated and use the chosen language, falling back to English", () => {
    expect(medicationFoodNotes(plan, "en")).toEqual(["Grapefruit is left out.", "Take with food."]);
    expect(medicationFoodNotes(plan, "ar")).toEqual(["استُبعد الجريب فروت.", "Take with food."]);
  });
  it("are empty when the plan has none", () => {
    expect(medicationFoodNotes({ food: { plans: [{ meals: [] }] } }, "en")).toEqual([]);
    expect(medicationFoodNotes(null, "ar")).toEqual([]);
  });
  it("appear as details of an available food list", () => {
    const c: any = { status: "recommendations_available", items: [{ id: "1" }], medication_food_notes: [note] };
    expect(categoryView(c, "ar").details).toEqual(["استُبعد الجريب فروت."]);
    expect(categoryView({ ...c, medication_food_notes: undefined }, "en").details).toEqual([]);
  });
  it("have a title in both languages", () => {
    expect((resources as any).en.translation.v3.plan.medicationFoodTitle).toBeTruthy();
    expect((resources as any).ar.translation.v3.plan.medicationFoodTitle).toBeTruthy();
  });
});
