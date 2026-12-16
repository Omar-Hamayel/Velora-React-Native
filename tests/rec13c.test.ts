// REC13C (signed decision Q17): the explicit NASEM 2023 physical activity question. It is a separate field from the
// five-option activity level, is never derived from it, is sent only when answered, and the meal plan asks for it.
import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("react-native", () => ({ Platform: { OS: "web" } }));
const storage = vi.hoisted(() => new Map<string, string>());
vi.mock("@react-native-async-storage/async-storage", () => ({ default: {
  getItem: vi.fn(async (key: string) => storage.get(key) ?? null),
  setItem: vi.fn(async (key: string, value: string) => { storage.set(key, value); }),
  removeItem: vi.fn(async (key: string) => { storage.delete(key); }) } }));
import * as api from "../src/api/authApi";
import { energyActivityUnknown } from "../src/v3/plan";
import { i18n, resources } from "../src/localization/core";

const fetchMock = vi.fn();
const ok = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
beforeEach(async () => { storage.clear(); await api.clearSession(); await i18n.changeLanguage("en");
  vi.stubGlobal("fetch", fetchMock); fetchMock.mockReset(); });

const body = { heightCm: 170, weightKg: 75, waistCircumferenceCm: 85, activityLevel: "Light" as const, sleepHours: 8,
  waterIntakeLitersPerDay: 2, isSmoker: false, stressLevel: "Low" as const };

describe("NASEM activity category in the API payloads", () => {
  it("is not sent, and not derived from the activity level, when the question was not answered", () => {
    const b = api.onboardingBody(body, []);
    expect(b.lifestyle).not.toHaveProperty("nasemActivityCategory");
    expect(b.lifestyle.activityLevel).toBe(2);
  });
  it.each([["Inactive", 1], ["LowActive", 2], ["Active", 3], ["VeryActive", 4]] as const)(
    "sends %s as the Backend enum value %d next to the unchanged activity level", (category, code) => {
      const b = api.onboardingBody({ ...body, nasemActivityCategory: category }, []);
      expect(b.lifestyle).toMatchObject({ nasemActivityCategory: code, activityLevel: 2 });
    });
  it("reads only the four stored category names", () => {
    expect(api.nasemCategoryFromLabel("LowActive")).toBe("LowActive");
    expect(api.nasemCategoryFromLabel(null)).toBeNull();
    expect(api.nasemCategoryFromLabel("ModeratelyActive")).toBeNull(); // a five-option label is never a NASEM category
  });
  it("saving the category sends the rest of the profile back unchanged", async () => {
    const stored = { id: 7, heightCm: 170, weightKg: 75, bmi: 26, waistCircumferenceCm: 85, activityLevel: "LightlyActive",
      sleepHours: 8, stressLevel: "Low", isSmoker: false, waterIntakeLitersPerDay: 2, nasemActivityCategory: null };
    fetchMock.mockResolvedValueOnce(ok([stored])).mockResolvedValueOnce(ok({}));
    await api.saveNasemActivityCategory("Active");
    const [url, options] = fetchMock.mock.calls[1];
    expect(new URL(url).pathname).toBe("/api/User/UserHealthProfile/7");
    expect(options.method).toBe("PUT");
    expect(JSON.parse(options.body)).toEqual({ heightCm: 170, weightKg: 75, waistCircumferenceCm: 85, sleepHours: 8,
      waterIntakeLitersPerDay: 2, IsSmoker: false, activityLevel: 2, stressLevel: 1, nasemActivityCategory: 3 });
  });
});

describe("meal plan asks for the missing category", () => {
  it("shows the notice only when the Agent reports ENERGY-PAL-UNKNOWN", () => {
    const unknown = { food: { plans: [{}], information_requests: [{ relationship: "ENERGY-PAL-UNKNOWN" }] } };
    const known = { food: { plans: [{ energy_target: { pal_recorded: true, pal_source: "recorded nasem_pal_category" } }],
      information_requests: [] } };
    expect(energyActivityUnknown(unknown)).toBe(true);
    expect(energyActivityUnknown(known)).toBe(false);
    expect(energyActivityUnknown({ food: { plans: [] } })).toBe(false);
  });
});

describe("Arabic and English descriptions", () => {
  const keys = ["question", "help", "required", "notAnswered", "source", "label",
    ...["inactive", "lowActive", "active", "veryActive"].flatMap(k => [`${k}.title`, `${k}.description`])];
  const get = (o: unknown, path: string) => path.split(".").reduce<any>((x, k) => x?.[k], o);
  it.each(["en", "ar"] as const)("%s has every NASEM string, and the plan prompt", (lang) => {
    const t = (resources as any)[lang].translation;
    for (const k of keys) expect(typeof get(t.nasemActivity, k), k).toBe("string");
    expect(typeof t.v3.plan.palUnknown).toBe("string");
    expect(typeof t.v3.plan.answerActivity).toBe("string");
  });
  it("Arabic descriptions are written in Arabic", () => {
    const t = (resources as any).ar.translation.nasemActivity;
    for (const k of ["inactive", "lowActive", "active", "veryActive"]) expect(t[k].description).toMatch(/[؀-ۿ]/);
  });
});
