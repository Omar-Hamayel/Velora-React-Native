// REC18: dates and times, laboratory results, medicines, reminders, missing information and startup. Pure logic; the screens
// themselves are exercised in the browser run (scripts/rec18-screens.mjs) and on the private stack.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("../src/api/authApi", () => ({ getAuthToken: () => "t", apiRequest: vi.fn(), apiBaseUrl: () => "", ApiError: class extends Error { constructor(m: string, public status: number) { super(m); } } }));
import { changeDate, dateText, isPlaceholderDate, localDateAndTime, measuredAtPayload, nowFields, timeKey, timeLabel, whenProblem } from "../src/v3/timing";
import { emptyValues, entryForm, formProblem, labEntries, latestValues, saveSteps } from "../src/labs/labEntries";
import { doseLabel, isCurrent, medicationForm, medicationOrder, medicationPayload, medicationProblems, newMedication, parseDoseText } from "../src/medications/dose";
import { plannedNotifications, readingDay } from "../src/reminders/planner";
import { decideStart, INTRO_FADE_MS, INTRO_MS, INTRO_REDUCED_MS, INTRO_SEEN_KEY, isFirstLaunch, markIntroSeen, rememberedStatus, rememberStatus } from "../src/startup";
import { missingTarget, planNotes, requestField, weekNotes } from "../src/v3/plan";
import { categoryView } from "../src/v3/experience";
import { addWords, hasWord, sectionFor, toggleWord, VOCABULARY, wordLabel } from "../src/profile/vocabulary";
import { i18n, resources } from "../src/localization/core";

const zone = process.env.TZ;
const inZone = (tz: string, fn: () => void) => { process.env.TZ = tz; try { fn(); } finally { if (zone === undefined) delete process.env.TZ; else process.env.TZ = zone; } };
beforeEach(async () => { await i18n.changeLanguage("en"); });
afterEach(() => { vi.useRealTimers(); });

describe("dates and times (UAT date defects)", () => {
  it("a new record holds the current local date and time in the form and in what is sent", () => {
    for (const tz of ["Asia/Hebron", "America/New_York", "UTC"]) inZone(tz, () => {
      vi.useFakeTimers(); vi.setSystemTime(new Date("2026-12-22T21:47:30Z"));
      const f = nowFields();
      expect(f.measuredAt).toBe(dateText(new Date())); expect(f.time).toMatch(/^\d\d:\d\d$/);
      expect(measuredAtPayload(f.measuredAt, f.time)).toBe("2026-12-22T21:47:00.000Z");
      vi.useRealTimers();
    });
  });
  it("keeps the local day around midnight and through a clock change", () => {
    inZone("Asia/Hebron", () => {
      const sent = measuredAtPayload("23/12/2026", "00:30")!;
      expect(sent).toBe("2026-12-22T22:30:00.000Z");
      expect(localDateAndTime(sent)).toEqual({ measuredAt: "23/12/2026", time: "00:30" });
    });
    inZone("America/New_York", () => {            // 8 March 2026: 02:00 to 03:00 does not exist
      for (const [d, t] of [["07/03/2026", "12:00"], ["08/03/2026", "12:00"], ["01/11/2026", "12:00"]]) expect(localDateAndTime(measuredAtPayload(d, t))).toEqual({ measuredAt: d, time: t });
      const seven = measuredAtPayload("22/12/2026", "19:00")!;   // exactly midnight UTC stays a time
      expect(localDateAndTime(seven).time).toBe("19:00");
    });
  });
  it("a date without a time stays that date in every zone", () => {
    for (const tz of ["Asia/Hebron", "America/New_York", "Pacific/Auckland"]) inZone(tz, () => {
      expect(measuredAtPayload("05/11/2026", "")).toBe("2026-11-05");
      for (const raw of ["2026-11-05", "2026-11-05T00:00:00", "2026-11-05T00:00:00Z"]) expect(localDateAndTime(raw)).toEqual({ measuredAt: "05/11/2026", time: "" });
    });
  });
  it("never shows or sends the year-1 placeholder and reports missing, impossible and future dates", () => {
    expect(localDateAndTime("0001-01-01T00:00:00").measuredAt).toBe(""); expect(isPlaceholderDate("0001-01-01T00:00:00")).toBe(true); expect(isPlaceholderDate(null)).toBe(true);
    expect(isPlaceholderDate("2026-11-05")).toBe(false);
    expect(measuredAtPayload("", "")).toBeUndefined(); expect(measuredAtPayload("31/02/2026", "")).toBeUndefined();
    expect(whenProblem("", "")).toBe("missing"); expect(whenProblem("31/02/2026", "")).toBe("invalid"); expect(whenProblem("01/01/2100", "")).toBe("future");
    const n = nowFields(); expect(whenProblem(n.measuredAt, n.time)).toBeNull();
  });
  it("an earlier day does not keep the automatic time of now, but keeps a time the user chose", () => {
    const now = nowFields();
    expect(changeDate(now, "01/11/2026", false)).toEqual({ measuredAt: "01/11/2026", time: "" });
    expect(changeDate({ ...now, time: "07:15" }, "01/11/2026", true).time).toBe("07:15");
  });
  it("shows the device's 12 or 24 hour clock in both languages", () => {
    expect(timeLabel("21:05", "en", false)).toMatch(/21:05/); expect(timeLabel("21:05", "en", true)).toMatch(/9:05/); expect(timeLabel("21:05", "ar", true)).toMatch(/[\u0600-\u06ff]/);
  });
});

const lab = (id: number, testDate: string | null, v: Record<string, unknown> = { hbA1c: 7 }) => ({ id, testDate, ...v }) as any;
const reading = (id: number, name: string, value: number, measured_at: string) => ({ id, name, value, unit: name === "egfr" ? "mL/min/1.73m2" : "mmol/L", measured_at, source: "lab_report" });
describe("laboratory results", () => {
  it("orders by measurement time, newest first, with undated entries first and the later entry first on a tie", () => {
    const list = labEntries([lab(1, "2026-05-01"), lab(9, "2025-01-01"), lab(3, "2026-11-05T08:00:00Z"), lab(4, "2026-11-05T08:00:00Z"), lab(5, "0001-01-01T00:00:00")], [reading(7, "serum_potassium", 4.4, "2026-10-01T09:00:00Z")]);
    expect(list.map(e => e.key)).toEqual(["lab-5", "lab-4", "lab-3", "reading-7", "lab-1", "lab-9"]);
    expect(list[0].dateMissing).toBe(true);
    expect(latestValues(list).find(v => v.field.key === "hbA1c")!.at).toContain("2026-11-05");
  });
  it("joins potassium and eGFR of the same time with the lab record and never merges two readings of one test", () => {
    const at = "2026-11-05T08:00:00Z";
    const list = labEntries([lab(1, at)], [reading(1, "serum_potassium", 5.6, at), reading(2, "egfr", 48, at), reading(3, "serum_potassium", 5.1, at)]);
    expect(list).toHaveLength(2); expect(list.flatMap(e => e.readings.map(r => r.id)).sort()).toEqual([1, 2, 3]);
  });
  it("saves only what changed and keeps the date of an unrelated edit", () => {
    const at = "2026-11-05T08:00:00Z", [e] = labEntries([lab(1, at, { hbA1c: 7, ldl: 100 })], [reading(2, "serum_potassium", 4.4, at)]);
    const f = entryForm(e); expect(saveSteps(f, e)).toEqual([]);
    const steps = saveSteps({ ...f, values: { ...f.values, serum_potassium: "5.6" } }, e);
    expect(steps).toHaveLength(1); expect(steps[0]).toMatchObject({ kind: "reading", id: 2, value: 5.6 }); expect(new Date((steps[0] as any).at).toISOString()).toBe("2026-11-05T08:00:00.000Z");
  });
  it("a new result with potassium only creates no empty lab record, and invalid values cannot be saved", () => {
    const form = { values: { ...emptyValues(), serum_potassium: "٤٫٨", egfr: "72" }, ...nowFields() };
    expect(formProblem(form)).toBeNull(); expect(saveSteps(form, null).map(x => x.kind)).toEqual(["reading", "reading"]);
    expect(formProblem({ ...form, values: { ...form.values, serum_potassium: "48" } })).toBeTruthy(); expect(formProblem({ ...form, values: emptyValues() })).toBeTruthy();
    expect(formProblem({ ...form, measuredAt: "" })).toBeTruthy();
  });
});

const med = (id: number, extra: Record<string, unknown> = {}) => ({ id, name: `M${id}`, dose: null, frequency: null, startDate: "2026-11-01", endDate: null, notes: null, relatedDisease: null, ...extra }) as any;
describe("medicines", () => {
  it("starts today, needs a unit with an amount and refuses an end before the start", () => {
    const f = { ...newMedication(), name: "Metformin" };
    expect(f.startDate).toBe(dateText(new Date())); expect(medicationProblems(f)).toEqual([]);
    expect(medicationProblems({ ...f, doseAmount: "2.5" })).toContain("doseUnit"); expect(medicationProblems({ ...f, doseAmount: "abc", doseUnit: "mg" })).toContain("dose");
    expect(medicationProblems({ ...f, doseAmount: "0", doseUnit: "mg" })).toContain("dose"); expect(medicationProblems({ ...f, endDate: "01/01/2020" })).toContain("end");
  });
  it("keeps decimals and Arabic digits, and sends amount, unit, strength and form", () => {
    const p = medicationPayload({ ...newMedication(), name: "X", doseAmount: "٢٫٥", doseUnit: "tablet", strengthAmount: "500", strengthUnit: "mg", formulation: "extended_release" }) as any;
    expect(p).toMatchObject({ doseAmount: 2.5, doseUnit: "tablet", strengthAmount: 500, strengthUnit: "mg", formulation: "extended_release" });
  });
  it("reads a clear old text, and keeps one it cannot read exactly as written", () => {
    expect(parseDoseText("500 mg")).toMatchObject({ amount: "500", unit: "mg" }); expect(parseDoseText("one in the morning")).toBeNull();
    const f = medicationForm(med(1, { dose: "one in the morning" }));
    expect(f.doseAmount).toBe(""); expect(f.legacyDose).toBe("one in the morning"); expect((medicationPayload(f) as any).dose).toBe("one in the morning");
    expect(doseLabel(med(1, { dose: "one in the morning" }), k => k)).toBe("one in the morning");
  });
  it("lists current medicines before finished ones", () => {
    const list = [med(1, { endDate: "2026-11-10" }), med(2), med(3, { endDate: "2027-01-01" })];
    expect(list.map(m => isCurrent(m, "2026-12-22"))).toEqual([false, true, true]); expect(medicationOrder(list, "2026-12-22").at(-1)!.id).toBe(1);
  });
});

describe("medicine reminders", () => {
  const rule = (id: number, medicationId: number, extra = {}) => ({ id, kind: "medication", medicationId, intervalDays: 1, startDate: "2026-12-01", localTime: "08:30", timeZoneId: "Asia/Hebron", enabled: true, ...extra }) as any;
  const now = new Date("2026-12-22T05:00:00Z"), none = { bloodPressure: [], glucose: [], labs: [] } as any;
  const ids = (rules: any[], meds: any[]) => plannedNotifications(rules, now, none, meds).map((p: any) => p.reminder.id);
  it("plans nothing for a deleted medicine and nothing after its last day, and leaves other medicines alone", () => {
    expect(new Set(ids([rule(1, 1), rule(2, 2)], [med(2)]))).toEqual(new Set([2]));
    const last = plannedNotifications([rule(1, 1)], now, none, [med(1, { endDate: "2026-12-24" })]) as any[];
    expect(last.length).toBeGreaterThan(0); expect(Math.max(...last.map(p => +p.at))).toBeLessThan(+new Date("2026-12-25T00:00:00Z"));
    expect(ids([rule(1, 1)], [med(1, { endDate: "2026-12-21" })])).toEqual([]);
  });
  it("two medicines with the same name are told apart by their id", () => {
    expect(new Set(ids([rule(1, 1), rule(2, 2)], [med(2, { name: "Same" })]))).toEqual(new Set([2]));
  });
  it("counts a reading on the local day of the reminder", () => {
    expect(readingDay("2026-12-22T22:30:00Z", "Asia/Hebron")).toBe("2026-12-23"); expect(readingDay("2026-12-22T22:30:00", "Asia/Hebron")).toBe("2026-12-23");
    expect(readingDay("2026-12-22", "America/New_York")).toBe("2026-12-22"); expect(readingDay("0001-01-01T00:00:00", "UTC")).toBeNull();
  });
});

describe("missing information opens the right screen", () => {
  it("routes potassium and eGFR to lab results, pressure to blood pressure, the rest to the profile", () => {
    expect(missingTarget({ key: "kidney_labs", section: "kidney_labs" })).toBe("labs"); expect(missingTarget({ key: "blood_pressure_now", section: "blood_pressure" })).toBe("bp");
    expect(missingTarget({ key: "measurement_date", section: "lab_results" })).toBe("date"); expect(missingTarget({ key: "medication_list_status", section: "medications" })).toBe("profile");
    expect(requestField({ item: "serum_potassium", reason_en: "why" }, "en")).toMatchObject({ section: "lab_results", why: "why" }); expect(requestField({ item: "nutrient.x" }, "en")).toBeNull();
    expect(sectionFor("medications")).toBe("medications"); expect(sectionFor("activity")).toBe("activity"); expect(sectionFor("clearance")).toBe("conditions");
  });
  it("a category names what is missing and why, also when it already has items", () => {
    const missing_information = [{ key: "kidney_labs", field: "serum_potassium", section: "kidney_labs", en: "x", reason_en: "You take spironolactone.", reason_ar: "تتناول سبيرونولاكتون." }];
    const c = { status: "information_required", items: [], data_requests: [{ item: "serum_potassium" }], missing_information } as any;
    expect(categoryView(c, "en").missing).toMatchObject([{ key: "kidney_labs", why: "You take spironolactone." }]);
    expect(categoryView({ ...c, status: "recommendations_available", items: [{ id: "1" }] }, "ar").missing![0].why).toMatch(/[\u0600-\u06ff]/);
    expect(categoryView({ status: "recommendations_available", items: [{ id: "1" }], data_requests: [{ item: "ldl" }] } as any, "en").missing).toBeUndefined();
  });
  it("a section that failed the final check says so and shows nothing else", () => {
    const v = categoryView({ status: "withheld_failed_validation", items: [] } as any, "en"); expect(v.kind).toBe("withheld"); expect(v.headline).toContain("final safety check");
  });
  it("shows plan notes and today's decision in both languages", () => {
    const plan = { food: { alternatives: { reason_en: "one plan", reason_ar: "خطة واحدة" }, plans: [{ quality_notes: [{ en: "fat", ar: "دهون" }], nutrition_notes: [{ text_en: "carb", text_ar: "كارب" }] }] },
      integrated: { weekly_plan: { today: { allowed: false, en: "Do not start", ar: "لا تبدأ" }, preference_notes: [{ en: "swim", ar: "سباحة" }] } } };
    expect(planNotes(plan, "en")).toEqual(["fat", "carb", "one plan"]); expect(planNotes(plan, "ar")).toEqual(["دهون", "كارب", "خطة واحدة"]);
    expect(weekNotes(plan, "ar")).toEqual({ today: "لا تبدأ", allowed: false, preferences: ["سباحة"] }); expect(planNotes({}, "en")).toEqual([]);
  });
});

describe("choices instead of typing", () => {
  it("stores the catalog word, shows the user's language and keeps words typed earlier", async () => {
    expect(addWords("activity", ["سباحه"], "Football (soccer)، مشي")).toEqual(["سباحه", "football", "walking"]); expect(addWords("activity", ["كرة القدم"], "football")).toEqual(["كرة القدم"]);
    expect(toggleWord(["Swimming pool"], "swimming pool")).toEqual([]);
    for (const lang of ["en", "ar"]) { await i18n.changeLanguage(lang); for (const k of Object.keys(VOCABULARY) as (keyof typeof VOCABULARY)[]) for (const w of VOCABULARY[k]) expect(i18n.exists(`rec18.words.${k}.${w.replace(/[ _]+/g, "_")}`, { fallbackLng: false } as any), `${lang} ${w}`).toBe(true); }
    expect(wordLabel("activity", "football")).toBe("كرة القدم"); 
    // a word typed earlier is recognised in either language and spelling: its choice is selected, and tapping it removes it
    expect(wordLabel("activity", "سباحه")).toBe(wordLabel("activity", "swimming")); expect(hasWord(["سباحه", "كرة قدم"], "football", "activity")).toBe(true);
    expect(toggleWord(["سباحه", "كرة قدم"], "swimming", "activity")).toEqual(["كرة قدم"]); expect(wordLabel("activity", "chess boxing")).toBe("chess boxing");
  });
  it("has the same texts and placeholders in both languages", () => {
    const flat = (d: any, p = ""): [string, string][] => Object.entries(d).flatMap(([k, v]) => typeof v === "string" ? [[p + k, v] as [string, string]] : flat(v, `${p}${k}.`));
    const en = new Map(flat(resources.en.translation.rec18)), ar = new Map(flat(resources.ar.translation.rec18));
    expect([...ar.keys()].sort()).toEqual([...en.keys()].sort());
    for (const [k, v] of en) expect((ar.get(k)!.match(/{{\w+}}/g) ?? []).sort(), k).toEqual((v.match(/{{\w+}}/g) ?? []).sort());
  });
});

describe("startup and intro", () => {
  const store = (init: Record<string, string> = {}) => { const m = new Map(Object.entries(init)); return { m, getItem: async (k: string) => m.get(k) ?? null, setItem: async (k: string, v: string) => { m.set(k, v); }, getAllKeys: async () => [...m.keys()] }; };
  const done = { requiresProfileCompletion: false }, never = () => new Promise<never>(() => undefined);
  it("shows the intro once per installation, never after an update, a sign-out or another account", async () => {
    const s = store(); expect(await isFirstLaunch(s)).toBe(true); await markIntroSeen(s); expect(s.m.has(INTRO_SEEN_KEY)).toBe(true); expect(await isFirstLaunch(s)).toBe(false);
    s.m.delete("velora_session"); expect(await isFirstLaunch(s)).toBe(false);
    expect(await isFirstLaunch(store({ "velora.language.v1": "ar" }))).toBe(false);              // used before REC18
    expect(await isFirstLaunch({ ...store(), getItem: async () => { throw new Error("storage"); } })).toBe(false);
  });
  it("is about one second long and shorter without motion", () => {
    expect(INTRO_MS + INTRO_FADE_MS).toBeGreaterThanOrEqual(800); expect(INTRO_MS + INTRO_FADE_MS).toBeLessThanOrEqual(1500); expect(INTRO_REDUCED_MS).toBeLessThanOrEqual(INTRO_MS);
  });
  it("opens the right place at once", async () => {
    const at = (o: any) => decideStart({ firstLaunch: false, signedIn: true, remembered: null, fetchStatus: async () => done, ...o });
    expect(await at({ firstLaunch: true, signedIn: false })).toEqual({ screen: "onboarding", intro: true, recheck: false });
    expect(await at({ signedIn: false })).toMatchObject({ screen: "welcome", intro: false });
    const slow = vi.fn(never); expect(await at({ remembered: done, fetchStatus: slow })).toEqual({ screen: "home", intro: false, recheck: true }); expect(slow).not.toHaveBeenCalled();
    expect(await at({})).toMatchObject({ screen: "home", recheck: false });
    expect(await at({ fetchStatus: async () => ({ requiresProfileCompletion: true, nextStep: "Diseases" }) })).toMatchObject({ screen: "healthInfo", nextStep: "Diseases" });
    expect(await at({ fetchStatus: async () => { throw { status: 401 }; } })).toMatchObject({ screen: "welcome" });
    expect(await at({ fetchStatus: async () => { throw { status: 0 }; } })).toMatchObject({ screen: "home", recheck: true });
    expect(await at({ fetchStatus: never, waitMs: 20 })).toMatchObject({ screen: "home", recheck: true });
    expect(await at({ fetchStatus: never, waitMs: 20, remembered: { requiresProfileCompletion: true, nextStep: "Lifestyle" } })).toMatchObject({ screen: "healthInfo", nextStep: "Lifestyle", recheck: true });
  });
  it("remembers the registration state per account", async () => {
    const s = store(); await rememberStatus(s, "a", done); expect(await rememberedStatus(s, "a")).toMatchObject(done); expect(await rememberedStatus(s, "b")).toBeNull(); expect(await rememberedStatus(s, null)).toBeNull();
  });
});
