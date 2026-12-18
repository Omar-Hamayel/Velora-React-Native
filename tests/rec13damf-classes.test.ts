// REC13D-AM-F: the eleven added medication classes have labels in both languages, and a recognised medicine whose
// food interactions await pharmacist review (aliskiren) shows the Agent's own reason in the chosen language.
import { describe, expect, it, vi } from "vitest";
vi.mock("react-native", () => ({ Platform: { OS: "web" } }));
vi.mock("@react-native-async-storage/async-storage", () => ({ default: { getItem: vi.fn(async () => null), setItem: vi.fn(), removeItem: vi.fn() } }));
import { componentAvailability } from "../src/v3/plan";
import { withheldDetails } from "../src/v3/experience";
import { resources } from "../src/localization/core";

const NEW = ["thiazolidinedione", "alpha_glucosidase_inhibitor", "renin_inhibitor", "alpha_blocker", "central_alpha_agonist",
  "cholesterol_absorption_inhibitor", "fibrate", "bile_acid_sequestrant", "pcsk9_inhibitor", "acl_inhibitor", "pcsk9_sirna"];
const EN = "Aliskiren is recognised; its food interactions await pharmacist review.";
const AR = "تم التعرف على أليسكيرين؛ تفاعلاته مع الطعام بانتظار مراجعة الصيدلي.";
const pending = { type: "medication_food_review_pending", medication_class: "renin_inhibitor", reason: EN, reason_ar: AR };

describe("REC13D-AM-F medication classes", () => {
  it("label every added class in Arabic and English", () => {
    const en = (resources.en.translation as any).v3.medClass, ar = (resources.ar.translation as any).v3.medClass;
    for (const k of NEW) {
      expect(en[k]).toBeTruthy();
      expect(ar[k]).toMatch(/[؀-ۿ]/);
      expect(ar[k]).not.toBe(en[k]);
    }
    expect(en.other).toBeTruthy();                // the existing classes are kept
    expect(en.statin).toBeTruthy();
  });
  it("show the review-pending reason in the chosen language", () => {
    expect(withheldDetails([pending], "en").details).toEqual([EN]);
    expect(withheldDetails([pending], "ar").details).toEqual([AR]);
    expect(withheldDetails([{ ...pending, reason_ar: undefined }], "ar").details).toEqual([EN]);
    expect(withheldDetails([pending], "en").action).toBeNull();
  });
  it("use the Agent's own reason for a withheld meal plan", () => {
    const plan = { release: { components: { food: { status: "withheld", released: false, withheld_because: [pending],
      availability: { state: "withheld", reason_en: EN, reason_ar: AR, review_pending: ["renin_inhibitor"], missing_information: [] } } } } };
    expect(componentAvailability(plan, "food", "en")).toMatchObject({ state: "withheld", reason: EN, missing: [] });
    expect(componentAvailability(plan, "food", "ar")).toMatchObject({ state: "withheld", reason: AR });
    const other = { release: { components: { food: { status: "withheld", reason: "x", availability: { state: "withheld", missing_information: [] } } } } };
    expect(componentAvailability(other, "food", "en")!.reason).toBe("x");
  });
});
