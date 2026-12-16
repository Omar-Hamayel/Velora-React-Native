// REC-08: reading times (Q16), kidney labs (Q15), today's safety, pilot and specialist labels, new statuses.
import { describe, expect, it, vi } from "vitest";
vi.mock("react-native", () => ({ Platform: { OS: "web" } }));
vi.mock("@react-native-async-storage/async-storage", () => ({ default: { getItem: vi.fn(async () => null), setItem: vi.fn(), removeItem: vi.fn() } }));
import { MEASUREMENT_UNITS } from "../src/api/v3Api";
import { categoryMessageKey } from "../src/v3/display";
import { approvalBasis, pendingSpecialists, pilotComponents, todaySafety, withheldComponent } from "../src/v3/plan";
import { isValidTime, labDateIso, localDateAndTime, measuredAtPayload, nowFields } from "../src/v3/timing";
import { resources } from "../src/localization/core";

describe("reading times", () => {
  it("sends a timed reading as a UTC instant and a date-only reading as a date", () => {
    const iso = measuredAtPayload("12/12/2026", "07:40")!;
    expect(iso.endsWith("Z")).toBe(true);
    const back = new Date(iso);
    expect([back.getFullYear(), back.getMonth(), back.getDate(), back.getHours(), back.getMinutes()]).toEqual([2026, 11, 12, 7, 40]);
    expect(measuredAtPayload("12/12/2026", "")).toBe("2026-12-12");
    expect(measuredAtPayload("31/02/2026", "07:40")).toBeUndefined();
    expect(isValidTime("24:00")).toBe(false);
    expect(isValidTime("")).toBe(true);
  });
  it("round-trips a stored instant and keeps a stored date without a time", () => {
    const iso = measuredAtPayload("12/12/2026", "07:40")!;
    expect(localDateAndTime(iso.replace("Z", ""))).toEqual({ measuredAt: "12/12/2026", time: "07:40" });
    expect(localDateAndTime("2026-12-12T00:00:00")).toEqual({ measuredAt: "12/12/2026", time: "" });
    expect(localDateAndTime("0001-01-01T00:00:00")).toEqual({ measuredAt: "", time: "" });
    expect(nowFields(new Date(2026, 11, 12, 9, 5))).toEqual({ measuredAt: "12/12/2026", time: "09:05" });
  });
  it("dates lab results by their test date and refuses future dates", () => {
    const now = new Date(2026, 11, 12).getTime();
    expect(labDateIso("20/11/2026", now)).toBe("2026-11-20");
    expect(labDateIso("20/01/2027", now)).toBeNull();
    expect(MEASUREMENT_UNITS.serum_potassium).toBe("mmol/L");
    expect(MEASUREMENT_UNITS.egfr).toBe("mL/min/1.73m2");
    expect(MEASUREMENT_UNITS.uacr).toBe("mg/g");
  });
});

const plan = { release: {
  approval_basis: { decision_bases: ["verbal_reported_by_owner", "written_signed"], written_confirmation: false },
  safety: { exercise_today: { status: "no_exercise_today", allowed: false, messages: [{ en: "BP 185/100: no exercise today.", ar: "لا رياضة اليوم." }] } },
  components: {
    food: { status: "withheld", released: false, withheld_because: [{ type: "specialist_signoff", specialist: "registered_dietitian", questions: ["Q11"] }] },
    exercise: { status: "released", released: true, release_label: "pilot_signed_specialist_pending",
                pending_specialist: [{ type: "specialist_signoff", specialist: "exercise_physiologist" }] },
    daily_habits: { status: "released", released: true }, wellness: { status: "emergency", released: true } } },
  food: { status: "withheld", reason: "waiting for specialist sign-off" } };

describe("REC-08 plan release", () => {
  it("reads the signed basis, pilot components and pending specialists", () => {
    expect(approvalBasis(plan)).toEqual({ verbal: true, written: true });
    expect(pilotComponents(plan)).toEqual(["exercise"]);
    expect(pendingSpecialists(plan, "food")).toEqual(["registered_dietitian"]);
    // REC13B (D1): a released pilot component keeps its pilot label; its specialist list is not a withholding reason
    expect(pendingSpecialists(plan, "exercise")).toEqual([]);
    expect(withheldComponent(plan, "food")).toEqual({ status: "withheld", reason: "waiting for specialist sign-off" });
  });
  it("delivers today's safety decision in the selected language", () => {
    expect(todaySafety(plan, "ar")).toEqual({ status: "no_exercise_today", allowed: false, messages: ["لا رياضة اليوم."], before: [] });
    expect(todaySafety({}, "en")).toBeNull();
  });
  it("names the new direct-recommendation statuses in both languages", () => {
    const cat = (status: string) => ({ status, items: [] }) as never;
    expect(categoryMessageKey(cat("emergency"))).toBe("v3.status.emergency");
    expect(categoryMessageKey(cat("postponed_today"))).toBe("v3.status.postponedToday");
    expect(categoryMessageKey(cat("withheld"))).toBe("v3.status.specialistPending");
    for (const lang of ["en", "ar"] as const) {
      const t = (resources as any)[lang].translation;
      for (const k of ["emergency", "postponedToday", "specialistPending"]) expect(t.v3.status[k]).toBeTruthy();
      for (const k of ["pilotBanner", "basisSigned", "specialistsPending", "todaySafetyTitle"]) expect(t.v3.plan[k]).toBeTruthy();
      for (const k of ["serum_potassium", "egfr", "uacr"]) expect(t.v3.measurement[k]).toBeTruthy();
      for (const k of ["timeMeasured", "measuredNow", "timeHint"]) expect(t.screens.BloodPressure[k]).toBeTruthy();
    }
  });
});

describe("REC-08 direct recommendations", () => {
  it("lists stop criteria emergency first and reads today's decision", async () => {
    const { stopCriteria, directTodaySafety, reasons } = await import("../src/v3/display");
    const item = { id: "1", candidate_id: "x", category: "exercise", name_en: "Walk", eligibility_status: "eligible", rank: 1,
      ranking_score: 1, ranking_score_meaning: "", review_status: "pilot_signed_specialist_pending", test_only: false,
      status_note: [{ en: "Selected because it passed every safety rule that applies to you", ar: "اختير" }],
      exercise_safety: { stop_criteria: { criteria: [{ id: "stop_and_contact", tier: 2, en: "Stop and call your doctor" },
                                                     { id: "emergency", tier: 1, en: "Stop. Call 101 now" }] } } } as never;
    expect(stopCriteria(item, "en")).toEqual(["Stop. Call 101 now", "Stop and call your doctor"]);
    expect(reasons(item, "en")).toContain("Selected because it passed every safety rule that applies to you");
    expect(directTodaySafety({ safety: { exercise_today: { status: "no_exercise_today", allowed: false,
      messages: [{ en: "BP 185/100", ar: "لا" }] } } }, "en")).toEqual({ status: "no_exercise_today", allowed: false, messages: ["BP 185/100"], before: [] });
    expect(directTodaySafety({}, "en")).toBeNull();
  });
});
