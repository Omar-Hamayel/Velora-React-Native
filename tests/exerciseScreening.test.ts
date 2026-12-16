import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("react-native", () => ({ Platform: { OS: "web" } }));
const storage = vi.hoisted(() => new Map<string, string>());
vi.mock("@react-native-async-storage/async-storage", () => ({ default: {
  getItem: vi.fn(async (key: string) => storage.get(key) ?? null),
  setItem: vi.fn(async (key: string, value: string) => { storage.set(key, value); }),
  removeItem: vi.fn(async (key: string) => { storage.delete(key); }) } }));
import * as api from "../src/api/authApi";
import { i18n, resources } from "../src/localization/core";
import {
  buildSubmitRequest, canSubmit, emptyDraft, draftForConditions, hasConcerningSymptom, makeIdempotencyKey, sectionsFor, SYMPTOM_KEYS, unanswered, type Draft,
} from "../src/screening/exerciseScreening";
import { EXERCISE_SAFETY_CHECK_ENABLED, EXERCISE_SAFETY_URGENT_CARE_LINE_ENABLED } from "../src/config/featureFlags";

const fetchMock = vi.fn();
const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
beforeEach(async () => { storage.clear(); await api.clearSession(); await i18n.changeLanguage("en"); vi.stubGlobal("fetch", fetchMock); fetchMock.mockReset(); });

function complete(over: Partial<Draft> = {}): Draft {
  const d = emptyDraft();
  for (const k of SYMPTOM_KEYS) d.symptoms[k] = "no";
  d.history = { knownCardiovascularDisease: "no", knownRenalDisease: "no", knownMetabolicDisease: "unknown" };
  return { ...d, currentlyExercising: "no", jointOrMobilityLimitations: "no", exerciseRestrictionsReported: "no",
    selfReportedClearance: "unknown", ...over };
}

describe("release gates", () => {
  it("shows the questionnaire in the normal app (REC13B-W) and keeps the urgent-care line off (clinical decision D-10)", () => {
    expect(EXERCISE_SAFETY_CHECK_ENABLED).toBe(true);
    expect(EXERCISE_SAFETY_URGENT_CARE_LINE_ENABLED).toBe(false);
  });
});

describe("draft model", () => {
  it("uses only a recorded canonical diabetes fact and never preselects symptoms or medicines",()=>{
    const d=draftForConditions(["type_2_diabetes"]);
    expect(d.history.knownMetabolicDisease).toBe("yes");
    expect(d.insulinOrInsulinSecretagogue).toBeNull();
    expect(Object.values(d.symptoms).every(x=>x===null)).toBe(true);
    expect(draftForConditions(["diabetes","hypertension"]).history.knownMetabolicDisease).toBeNull();
  });
  it.each(["yes","no","unknown"] as const)("requires an explicit diabetes medication answer and preserves %s",answer=>{
    const d=complete({history:{knownCardiovascularDisease:"no",knownRenalDisease:"no",knownMetabolicDisease:"yes"}});
    expect(canSubmit(d,"male")).toBe(false);
    expect(unanswered(d,"history")).toContain("insulinOrInsulinSecretagogue");
    d.insulinOrInsulinSecretagogue=answer;
    expect(buildSubmitRequest(d,"male",null).insulinOrInsulinSecretagogue).toBe(answer);
  });
  it("pre-selects nothing and never treats a blank as 'no'", () => {
    const d = emptyDraft();
    expect(Object.values(d.symptoms).every(v => v === null)).toBe(true);
    expect(canSubmit(d, "male")).toBe(false);
    expect(() => buildSubmitRequest(d, "male", null)).toThrow();
    expect(unanswered(d, "symptoms")).toHaveLength(10);
  });
  it("accepts 'Not sure' as an explicit answer and sends it as unknown", () => {
    const d = complete({ symptoms: { ...complete().symptoms, palpitations: "unknown" } });
    const body = buildSubmitRequest(d, "male", null);
    expect(body.symptoms.palpitations).toBe("unknown");
    expect(body.knownMetabolicDisease).toBe("unknown");
  });
  it("asks pregnancy only for female accounts and sends not_asked otherwise", () => {
    expect(sectionsFor("male")).not.toContain("pregnancy");
    expect(sectionsFor("female")).toContain("pregnancy");
    expect(buildSubmitRequest(complete(), "male", null).pregnancyStatus).toBe("not_asked");
    expect(canSubmit(complete(), "female")).toBe(false);
    expect(buildSubmitRequest(complete({ pregnancyStatus: "unknown" }), "female", null).pregnancyStatus).toBe("unknown");
  });
  it("requires exercise follow-ups only when currently exercising and clears them otherwise", () => {
    const exercising = complete({ currentlyExercising: "yes" });
    expect(unanswered(exercising, "exercise")).toEqual(["exerciseDaysPerWeek", "exerciseMinutesPerSession", "usualExerciseIntensity", "regularForAtLeast3Months"]);
    const body = buildSubmitRequest(complete({ currentlyExercising: "yes", exerciseDaysPerWeek: "unknown", exerciseMinutesPerSession: 40,
      usualExerciseIntensity: "moderate", regularForAtLeast3Months: "yes" }), "male", "a");
    expect([body.exerciseDaysPerWeek, body.exerciseMinutesPerSession, body.basedOnScreeningId]).toEqual([null, 40, "a"]);
    const notExercising = buildSubmitRequest(complete(), "male", null);
    expect([notExercising.exerciseDaysPerWeek, notExercising.usualExerciseIntensity, notExercising.regularForAtLeast3Months]).toEqual([null, "unknown", "unknown"]);
  });
  it("sends limitation sites only with limitations = yes and never sends free text", () => {
    expect(buildSubmitRequest(complete({ mobilityLimitationSites: ["back"] }), "male", null).mobilityLimitationSites).toEqual([]);
    const body = buildSubmitRequest(complete({ jointOrMobilityLimitations: "yes", mobilityLimitationSites: ["back", "back"] }), "male", null);
    expect(body.mobilityLimitationSites).toEqual(["back"]);
    expect(JSON.stringify(body)).not.toMatch(/notes|comment/i);
  });
  it("records self-reported clearance only as a claim (no date or scope collected)", () => {
    const body = buildSubmitRequest(complete({ selfReportedClearance: "reported_cleared" }), "male", null);
    expect(body.selfReportedClearance).toEqual({ status: "reported_cleared", date: null, scope: null });
  });
  it("flags concerning symptoms", () => {
    expect(hasConcerningSymptom(complete())).toBe(false);
    expect(hasConcerningSymptom(complete({ symptoms: { ...complete().symptoms, chestPain: "yes" } }))).toBe(true);
  });
  it("creates server-acceptable idempotency keys even without crypto.randomUUID", () => {
    const fallback = makeIdempotencyKey(() => 0.5);
    expect(fallback).toMatch(/^[A-Za-z0-9-]{16,64}$/);
    expect(makeIdempotencyKey()).toMatch(/^[A-Za-z0-9-]{16,64}$/);
  });
});

describe("API client", () => {
  it("posts to the owner endpoint with the Idempotency-Key header and no user id", async () => {
    fetchMock.mockResolvedValueOnce(reply({ screeningId: "s1", answeredAtUtc: "2026-11-18T10:00:00Z" }, 201));
    const key = makeIdempotencyKey();
    await api.submitExerciseScreening(buildSubmitRequest(complete(), "male", null), key);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("http://unit-test.invalid/api/User/ExerciseSafetyScreening");
    expect(init.method).toBe("POST");
    expect(init.headers["Idempotency-Key"]).toBe(key);
    expect(init.body).not.toMatch(/userId/);
  });
  it("maps 404 on current to null and surfaces 409 as a status the screen handles", async () => {
    fetchMock.mockResolvedValueOnce(reply({ code: "SCREENING_NOT_FOUND" }, 404));
    expect(await api.getCurrentExerciseScreening()).toBeNull();
    fetchMock.mockResolvedValueOnce(reply({ code: "SCREENING_STALE_BASE" }, 409));
    await expect(api.submitExerciseScreening(buildSubmitRequest(complete(), "male", "old"), makeIdempotencyKey()))
      .rejects.toMatchObject({ status: 409 });
  });
  it("reads status without exposing exercise eligibility", async () => {
    fetchMock.mockResolvedValueOnce(reply({ hasScreening: false, completeness: "not_collected", exerciseRecommendationsAvailable: false }));
    const s = await api.getExerciseScreeningStatus();
    expect(s.exerciseRecommendationsAvailable).toBe(false);
    expect(fetchMock.mock.calls[0][0]).toBe("http://unit-test.invalid/api/User/ExerciseSafetyScreening/status");
  });
});

describe("localization", () => {
  const flat = (o: Record<string, unknown>, p = ""): string[] =>
    Object.entries(o).flatMap(([k, v]) => (v && typeof v === "object" ? flat(v as Record<string, unknown>, `${p}${k}.`) : [`${p}${k}`]));
  it("has identical ExerciseSafety keys in English and Arabic, with Arabic text", () => {
    const en = (resources.en.translation as any).screens.ExerciseSafety;
    const ar = (resources.ar.translation as any).screens.ExerciseSafety;
    expect(flat(ar).sort()).toEqual(flat(en).sort());
    expect(ar.symptoms.chestPain).toMatch(/[؀-ۿ]/);
    for (const key of SYMPTOM_KEYS) expect(en.symptoms[key]).toBeTruthy();
  });
  it("never claims clearance or safety in user-facing confirmation text", () => {
    const en = (resources.en.translation as any).screens.ExerciseSafety;
    for (const key of ["confirmTitle", "confirmBody", "notAvailable", "warningSymptom"]) expect(en[key]).not.toMatch(/\b(cleared|safe to)\b/i);
  });
});
