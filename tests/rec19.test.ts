// REC19: the Today section's logic, availability, conflicts and translations. Pure logic; the screens are exercised in the browser run.
import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("react-native", () => ({ Platform: { OS: "web" }, View: "View", TouchableOpacity: "T", StyleSheet: { create: (x: unknown) => x, hairlineWidth: 1 }, StatusBar: {}, ActivityIndicator: "A" }));
import { becauseLines, dayRows, DAYS, exerciseView, expired, importOffer, nextLoadDelay, openTarget, say, scheduleProblem, schedulePayload, SYMPTOMS, UPDATING_RETRY_MS } from "../src/daily/view";
import type { DailyView, Priority } from "../src/api/dailyApi";
import { i18n, resources } from "../src/localization/core";
import { missingTarget } from "../src/v3/plan";
import { sectionFor } from "../src/profile/vocabulary";

beforeEach(async () => { await i18n.changeLanguage("en"); });
const NOW = Date.parse("2026-12-26T15:10:00Z");
const both = (en: string, ar = en) => ({ en, ar });
const view = (over: Record<string, unknown> = {}): DailyView => ({
  date: "2026-12-26", local_time: "", next_change_at: "2026-12-26T16:00:00Z", plan_state: "current", lists_state: "current", priorities: [],
  exercise: { state: "later", safety: { status: "per_plan", max_intensity: null }, reasons: [], minutes: 20, slot: { start: "", end: "", start_local: "18:00", end_local: "18:30", place: "outdoor_or_indoor", minutes: 30 },
    alternatives: [], sessions: [{ candidate_id: "EXE-1", name: both("Walking", "المشي"), minutes: 30, remaining_minutes: 20 }] },
  week: { timed: false, days: [] }, sleep: { last_night: { minutes: 372 }, last_night_state: "recorded", usual_hours: 7.1 },
  heart: { recent: null, usual_low: null, usual_high: null, trend: null, latest: null, text: null, medicine_note: null, session: null, baseline_days: 0 },
  activity: { steps_today: 3100, active_minutes_today: 12, week_minutes: 95, week_goal_minutes: 150 },
  nutrition: { next_planned_meal: { label: both("Dinner", "العشاء"), name: both("Lentil soup", "شوربة عدس"), usual_time: "19:00" }, planned_meals: [], focus: [], energy_note: both("") },
  measurements_to_update: [], effective_values: [], conflicts: [], check_in: null, stop_criteria: { criteria: [] }, precautions: [], sources: [], limits: both(""), wearables_connected: true, weather_shared: false, ...over } as DailyView);

describe("today's view", () => {
  it("shows the time, what is left and the place, and nothing about now once the answer is out of date", () => {
    const x = exerciseView(view(), "en", false, NOW);
    expect(x).toMatchObject({ state: "later", time: "18:00 to 18:30", place: "indoors or outdoors", sessions: ["Walking · 20 min"] });
    const old = exerciseView(view(), "en", false, Date.parse("2026-12-26T16:06:00Z"));
    expect(old).toMatchObject({ state: "outdated", time: null, sessions: [] });
    expect(expired(view(), Date.parse("2026-12-26T16:04:00Z"))).toBe(false);
  });
  it("distinguishes no plan, a plan being prepared and a withheld plan", () => {
    const e = { ...view().exercise, state: "no_plan", slot: null, sessions: [] };
    const title = (plan_state: string) => exerciseView(view({ exercise: e, plan_state }), "en", false, NOW).title;
    expect(new Set([title("none"), title("updating"), title("withheld")]).size).toBe(3);
  });
  it("asks again soon while updating, a limited number of times, and otherwise when time changes the answer", () => {
    const u = view({ plan_state: "updating" });
    expect([0, 1, 2].map(n => nextLoadDelay(u, n, NOW))).toEqual(UPDATING_RETRY_MS);
    expect(nextLoadDelay(u, 3, NOW)).toBe(50 * 60000 + 1000);
    expect(nextLoadDelay(view({ next_change_at: "2026-12-26T15:09:00Z" }), 0, NOW)).toBe(60000);
  });
  it("a missing night, a disputed night and missing heart rate are never shown as a value", () => {
    const row = (o: Record<string, unknown>, k: string) => dayRows(view(o), "en", false).find(r => r.key === k);
    expect(row({}, "sleep")!.value).toBe("Last night 6 h 12 min");
    expect(row({ sleep: { last_night: null, last_night_state: "conflict", usual_hours: null } }, "sleep")!.value).toMatch(/disagree/);
    expect(row({ sleep: { last_night: null, last_night_state: "not_recorded", usual_hours: 7 } }, "sleep")!.value).toMatch(/not recorded/);
    expect(row({ sleep: { last_night: null, last_night_state: "not_recorded", usual_hours: null } }, "sleep")).toBeUndefined();
    expect(row({}, "heart")).toBeUndefined();
    expect(row({ activity: { steps_today: null, active_minutes_today: null, week_minutes: null, week_goal_minutes: 150 } }, "movement")).toBeUndefined();
  });
  it("explains an item with its real inputs and leaves out what has no words", () => {
    const l = becauseLines([{ input: "last_night_minutes", value: 372 }, { input: "free_time", value: "18:00-18:30", source: "windows" }, { input: "bedtime", value: "23:00" },
      { input: "Q01_severe_bp", value: "185/121", source: "reading_or_symptom" }, { input: "internal_code", value: 1, source: "x" }], false, "en");
    expect(l).toEqual(["You slept 6 h 12 min last night", "It fits a time you said you are free", "Your bedtime is 23:00", "A reading or symptom you recorded"]);
  });
  it("a missing value opens the screen that holds it", () => {
    const p = (target: string, field: string) => openTarget({ code: "x", action: { type: "open_profile", target, field } } as unknown as Priority)!;
    expect(missingTarget(p("blood_pressure", "systolic_bp"))).toBe("bp"); expect(missingTarget(p("lab_results", "hba1c"))).toBe("labs");
    expect(sectionFor("glucose")).toBe("measurements"); expect(sectionFor("sleep")).toBe("lifestyle"); expect(sectionFor("measurements", "weight")).toBe("personal");
    expect(openTarget({ action: { type: "open_plan" } } as unknown as Priority)).toBeNull();
  });
});

describe("availability", () => {
  const w = (day: number, start: string, end: string) => ({ day, start, end });
  it("finds impossible times before saving", () => {
    expect(scheduleProblem({})).toBeNull();
    expect(scheduleProblem({ available_windows: [w(0, "18:00", "19:00"), w(0, "19:00", "20:00"), w(1, "22:00", "24:00")] })).toBeNull();
    expect(scheduleProblem({ available_windows: [w(0, "", "19:00")] })).toBe("windowTimes");
    expect(scheduleProblem({ available_windows: [w(0, "18:00", "18:05")] })).toBe("windowOrder");
    expect(scheduleProblem({ available_windows: [w(0, "18:00", "19:00"), w(0, "18:30", "20:00")] })).toBe("windowOverlap");
    expect(scheduleProblem({ bedtime: "23:00", wake_time: "23:00" })).toBe("sleepTimes");
    expect(scheduleProblem({ work_start: "09:00" })).toBe("workBoth");
    expect(scheduleProblem({ work_start: "17:00", work_end: "09:00" })).toBe("workOrder");
  });
  it("sends only what was answered; an empty form clears the stored answers", () => {
    expect(schedulePayload({})).toEqual({});
    expect(schedulePayload({ available_windows: [w(0, "18:00", "19:00")], bedtime: "23:00", work_days: [1], meal_times: { lunch: "13:00", dinner: "" } }))
      .toEqual({ availableWindows: [w(0, "18:00", "19:00")], bedtime: "23:00", mealTimes: { lunch: "13:00" } });
    expect([...DAYS].sort()).toEqual([0, 1, 2, 3, 4, 5, 6]);
  });
});

describe("translations", () => {
  const flat = (o: object, p = ""): string[] => Object.entries(o).flatMap(([k, v]) => (typeof v === "object" ? flat(v, p + k + ".") : [p + k]));
  const base = (l: "en" | "ar") => new Set(flat(resources[l].translation.rec19).map(k => k.replace(/_(zero|one|two|few|many|other)$/, "")));
  it("Arabic and English have the same keys and the same variables", () => {
    expect([...base("ar")].sort()).toEqual([...base("en")].sort());
    const get = (l: "en" | "ar", k: string) => k.split(".").reduce((o: any, x) => o?.[x], resources[l].translation.rec19) as string;
    for (const k of flat(resources.en.translation.rec19).filter(k => !/_(one|other)$/.test(k)))
      expect((get("ar", k).match(/{{\w+}}/g) ?? []).sort(), k).toEqual((get("en", k).match(/{{\w+}}/g) ?? []).sort());
  });
  it("every symptom, state and day has words in both languages", async () => {
    for (const l of ["en", "ar"]) {
      await i18n.changeLanguage(l);
      for (const k of [...SYMPTOMS.map(x => `checkIn.symptom.${x}`), ...["not_today", "needs_reading", "needs_information", "done", "now", "later", "no_time_left", "rest_day", "no_plan"].map(x => `exercise.${x}`),
        ...DAYS.map(d => `day${d}`), "more_other"]) expect(i18n.exists("rec19." + k.replace("more_other", "more"), { count: 3 }), k).toBe(true);
    }
  });
});

describe("weight offered from a connected app", () => {
  const w = { value: 79.62, end: "2026-12-25T07:00:00Z", provider: "health_connect", ageHours: 30 };
  it("asks only for a recent, plausible and different weight, once", () => {
    const offer = importOffer(w, 82, null)!;
    expect(offer.value).toBe(79.6);
    expect(importOffer(w, 82, offer.id)).toBeNull();
    expect(importOffer({ ...w, value: 78 }, 82, offer.id)).not.toBeNull();
    expect(importOffer(w, 79.4, null)).toBeNull();
    expect(importOffer({ ...w, ageHours: 721 }, 82, null)).toBeNull();
    expect(importOffer({ ...w, ageHours: -1 }, 82, null)).toBeNull();
    for (const value of [null, 0, 19, 351]) expect(importOffer({ ...w, value }, 82, null)).toBeNull();
    expect(importOffer(w, null, null)).toBeNull();
    expect(importOffer(null, 82, null)).toBeNull();
  });
});

describe("Arabic text with readings", () => {
  it("keeps a reading and a date together and changes no character of the text", () => {
    const ar = "آخر قراءة (186/122 mmHg، 2026-12-26) عند 180/120";
    const shown = say({ en: "x 186/122 mmHg", ar }, "ar");
    expect(shown).toContain("\u2066186/122\u00a0mmHg\u2069،");
    expect(shown).toContain("\u20662026\u2060-\u206012\u2060-\u206026\u2069");
    expect(shown.replace(/[\u2066\u2069\u2060]/g, "").replace(/\u00a0/g, " ")).toBe(ar);
    expect(say({ en: "x 186/122 mmHg", ar }, "en")).toBe("x 186/122 mmHg");
  });
});
