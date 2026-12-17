// REC13D-AM (owner authorization A): the optional regional food preference. It is sent only when the user answered,
// never derived from the app language, kept when an older screen omits it, and named in Arabic and English.
import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("react-native", () => ({ Platform: { OS: "web" } }));
const storage = vi.hoisted(() => new Map<string, string>());
vi.mock("@react-native-async-storage/async-storage", () => ({ default: {
  getItem: vi.fn(async (key: string) => storage.get(key) ?? null),
  setItem: vi.fn(async (key: string, value: string) => { storage.set(key, value); }),
  removeItem: vi.fn(async (key: string) => { storage.delete(key); }) } }));
import * as api from "../src/api/authApi";
import { i18n, resources } from "../src/localization/core";

const fetchMock = vi.fn();
const ok = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
beforeEach(async () => { storage.clear(); await api.clearSession(); await i18n.changeLanguage("en");
  vi.stubGlobal("fetch", fetchMock); fetchMock.mockReset(); });

const body = { heightCm: 170, weightKg: 75, waistCircumferenceCm: 85, activityLevel: "Light" as const, sleepHours: 8,
  waterIntakeLitersPerDay: 2, isSmoker: false, stressLevel: "Low" as const };

describe("regional food preference in the API payloads", () => {
  it.each(["en", "ar"])("is not sent when unanswered, whatever the app language (%s)", async (lang) => {
    await i18n.changeLanguage(lang);
    expect(api.onboardingBody(body, []).lifestyle).not.toHaveProperty("regionalFoodPreference");
  });
  it.each([["NoPreference", 1], ["Palestinian", 2], ["Levantine", 3], ["Jordanian", 4], ["Lebanese", 5], ["Syrian", 6],
    ["MiddleEastern", 7]] as const)("sends %s as the Backend enum value %d", (preference, code) => {
    expect(api.onboardingBody({ ...body, regionalFoodPreference: preference }, []).lifestyle)
      .toMatchObject({ regionalFoodPreference: code });
  });
  it("reads only the stored preference names", () => {
    expect(api.regionalPreferenceFromLabel("Palestinian")).toBe("Palestinian");
    expect(api.regionalPreferenceFromLabel(null)).toBeNull();
    expect(api.regionalPreferenceFromLabel("Arabic")).toBeNull();
  });
  it("saving the preference sends the rest of the profile back unchanged and leaves the NASEM answer to the Backend", async () => {
    const stored = { id: 7, heightCm: 170, weightKg: 75, bmi: 26, waistCircumferenceCm: 85, activityLevel: "LightlyActive",
      sleepHours: 8, stressLevel: "Low", isSmoker: false, waterIntakeLitersPerDay: 2, nasemActivityCategory: "Active",
      regionalFoodPreference: null };
    fetchMock.mockResolvedValueOnce(ok([stored])).mockResolvedValueOnce(ok({}));
    await api.saveRegionalFoodPreference("Palestinian");
    const [url, options] = fetchMock.mock.calls[1];
    expect(new URL(url).pathname).toBe("/api/User/UserHealthProfile/7");
    expect(options.method).toBe("PUT");
    expect(JSON.parse(options.body)).toEqual({ heightCm: 170, weightKg: 75, waistCircumferenceCm: 85, sleepHours: 8,
      waterIntakeLitersPerDay: 2, IsSmoker: false, activityLevel: 2, stressLevel: 1, regionalFoodPreference: 2 });
  });
});

describe("Arabic and English names", () => {
  const keys = ["question", "help", "note", "label", "notAnswered", "noPreference", "palestinian", "levantine",
    "jordanian", "lebanese", "syrian", "middleEastern"];
  it.each(["en", "ar"] as const)("%s has every regional preference string", (lang) => {
    const t = (resources as any)[lang].translation.regionalPreference;
    for (const k of keys) expect(typeof t[k], k).toBe("string");
  });
  it("Arabic names are written in Arabic", () => {
    const t = (resources as any).ar.translation.regionalPreference;
    for (const k of keys) expect(t[k]).toMatch(/[؀-ۿ]/);
  });
});
