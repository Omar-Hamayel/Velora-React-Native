import { beforeEach, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { i18n } from "../src/localization/core";
import { categoryView, chartBars, conditionLabels, instructions, metricState, relevantMeasurements, todayMessages, updatedLine,
  weatherIcon, withheldDetails, zoneCity } from "../src/v3/experience";
import { upcomingRows } from "../src/home/upcoming";
import type { CategoryResult, RecommendationItem } from "../src/api/v3Api";
import type { ReminderRecord } from "../src/api/authApi";

// REC-12B: presentation logic of the redesigned Home, Recommendations and Health screens. Statuses, reasons, counts and
// values come from the Backend; these tests check that each category explains itself in its own words, that counts
// are what was returned (not the catalogue size), and that a missing value is never shown as zero.

beforeEach(async () => { await i18n.changeLanguage("en"); });

const cat = (x: Partial<CategoryResult>) => ({ status: "recommendations_available", items: [], ...x }) as CategoryResult;
const item = (x: Partial<RecommendationItem>) => ({ id: "i1", category: "exercise", name_en: "Walk", name_ar: "مشي", ...x }) as RecommendationItem;

describe("category status", () => {
  it("counts returned recommendations against the eligible total, never the catalogue", () => {
    const v = categoryView(cat({ items: [item({}), item({ id: "i2" })], eligible_total: 9, catalog_size: 120 } as any));
    expect(v.kind).toBe("available");
    expect(v.returned).toBe(2);
    expect(v.eligible).toBe(9);
    expect(v.headline).toBe("Top 2 of 9 that suit you");
    expect(v.headline).not.toMatch(/120/);
  });

  it("gives each withheld category its own reasons", () => {
    const food = categoryView(cat({ status: "withheld", withheld_because: [
      { type: "specialist_signoff", specialist: "project_team_and_registered_dietitian", questions: ["Q11"] },
      { type: "information_required", item: "complete medication list (diuretic, SGLT2)" }] } as any));
    const exercise = categoryView(cat({ status: "withheld", withheld_because: [
      { type: "specialist_signoff", specialist: "exercise_physiologist", questions: ["Q03"] }] } as any));
    expect(food.kind).toBe("withheld");
    expect(food.details.join(" ")).toMatch(/dietitian/);
    expect(food.details.join(" ")).toMatch(/medication list/);
    expect(food.action).toBe("profile");
    expect(exercise.details.join(" ")).toMatch(/exercise physiologist/);
    expect(exercise.details).not.toEqual(food.details);
    expect(exercise.action).toBeNull();
  });

  it("separates today's safety decision from sign-off", () => {
    const v = categoryView(cat({ status: "postponed_today", safety_today: { messages: [{ en: "Your glucose is low.", ar: "السكر منخفض." }] } } as any));
    expect(v.kind).toBe("safety");
    expect(v.details).toEqual(["Your glucose is low."]);
  });

  it("marks English-only categories for Arabic users", () => {
    const v = categoryView(cat({ items: [item({})], language_notice: { type: "arabic_validation_pending" } } as any));
    expect(v.notice).toMatch(/English/);
  });

  it("explains reasons it does not know without inventing a specialist", () => {
    expect(withheldDetails([{ type: "rule_not_approved" }]).details).toEqual(["A clinical rule for this is not approved yet."]);
    expect(withheldDetails(null)).toEqual({ details: [], action: null });
  });
});

describe("recommendation details", () => {
  it("shows stored measurements and targeted conditions only", () => {
    const i = item({ relevant_measurements: [{ name: "hba1c", value: 7.4, unit: "%", measured_at: "2026-12-01" }],
      targeted_conditions: ["type_2_diabetes"] } as any);
    expect(relevantMeasurements(i, "en").map(m => m.value)).toEqual([expect.stringContaining("7.4")]);
    expect(conditionLabels(i)).toEqual(["Type 2 diabetes"]);
    expect(relevantMeasurements(item({}), "en")).toEqual([]);
  });

  it("turns exercise FITT values into practical instructions", () => {
    const i = item({ exercise_safety: { intensity_band: "moderate" }, fitt_vp: { session_minutes: { value: 30 }, frequency_per_week: { value: 5 },
      warm_up: { value: "pending specialist review" } } } as any);
    const lines = instructions(i, "en").join(" | ");
    expect(lines).not.toMatch(/Warm-up/);
    expect(lines).toMatch(/moderate/);
    expect(lines).toMatch(/30 minutes/);
    expect(lines).toMatch(/5 times a week/);
  });
});

describe("health dashboard", () => {
  it("keeps missing days missing and recorded zero as zero", () => {
    const bars = chartBars([{ day: "a", value: null }, { day: "b", value: 0 }, { day: "c", value: 4000 }, { day: "d", value: 8000 }]);
    expect(bars.map(b => b.share)).toEqual([null, 0, 0.5, 1]);
    expect(metricState(null)).toBe("missing");
    expect(metricState(0)).toBe("zero");
    expect(metricState(12)).toBe("value");
  });
  it("an all-missing week has no bars at all", () => {
    expect(chartBars([{ day: "a", value: null }]).every(b => b.share === null)).toBe(true);
  });
});

describe("weather and time", () => {
  it("maps Backend weather conditions to icons", () => {
    expect(weatherIcon("sunny", true)).toBe("sunny-outline");
    expect(weatherIcon("sunny", false)).toBe("moon-outline");
    expect(weatherIcon("storm", true)).toBe("thunderstorm-outline");
    expect(weatherIcon("rain", true)).toBe("rainy-outline");
    expect(zoneCity("Asia/Hebron")).toBe("Hebron");
    expect(zoneCity(null)).toBeNull();
  });
  it("says when recommendations were computed", () => {
    const now = new Date("2026-12-14T10:00:00Z");
    expect(updatedLine("2026-12-14T09:15:00Z", "en", now)).toMatch(/^Updated /);
    expect(updatedLine(null, "en", now)).toBeNull();
    expect(todayMessages({ safety: { exercise_today: { messages: [{ en: "a", ar: "ب" }] } } } as any, "ar")).toEqual(["ب"]);
  });
});

describe("Home reminders", () => {
  const zone = "UTC";
  const rows: ReminderRecord[] = [
    { id: 1, kind: "blood_pressure", intervalDays: 1, startDate: "2026-12-01", localTime: "08:00", timeZoneId: zone, enabled: true },
    { id: 2, kind: "medication", medicationId: 7, intervalDays: 1, startDate: "2026-12-01", localTime: "20:00", timeZoneId: zone, enabled: true },
    { id: 3, kind: "lab", intervalDays: 1, startDate: "2026-12-01", localTime: "09:00", timeZoneId: zone, enabled: false },
  ];
  const meds = [{ id: 7, name: "Metformin", createdAt: "2026-12-01", updatedAt: null }];
  it("lists due measurements, then the next doses within 24 hours, by name", () => {
    const out = upcomingRows(rows, { labs: [], pressure: [] }, meds as any, new Date("2026-12-14T10:00:00Z"), "en");
    expect(out[0]).toMatchObject({ kind: "blood_pressure", due: true });
    expect(out.find(r => r.kind === "medication")?.title).toBe("Metformin");
    expect(out.some(r => r.kind === "lab")).toBe(false);
  });
  it("a measurement recorded today is no longer due", () => {
    const out = upcomingRows(rows, { labs: [], pressure: [{ measuredAt: "2026-12-14T07:00:00Z" } as any] }, meds as any,
      new Date("2026-12-14T10:00:00Z"), "en");
    expect(out.filter(r => r.due)).toEqual([]);
  });
});

describe("translations", () => {
  const flat = (o: any, p = ""): string[] => Object.entries(o).flatMap(([k, v]) =>
    v && typeof v === "object" ? flat(v, `${p}${k}.`) : [`${p}${k}`.replace(/_(zero|one|two|few|many|other)$/, "")]);
  const en = JSON.parse(readFileSync("src/localization/locales/en.json", "utf8"));
  const ar = JSON.parse(readFileSync("src/localization/locales/ar.json", "utf8"));
  it("every new English key has an Arabic translation and the reverse", () => {
    expect(new Set(flat(ar.experience))).toEqual(new Set(flat(en.experience)));
    expect(ar.screens.BottomNav.health).toBeTruthy();
  });
  it("Arabic labels stay short enough for tiles and the navigation bar", () => {
    for (const v of [...Object.values(ar.experience.quick), ...Object.values(ar.experience.home.short), ...Object.values(ar.screens.BottomNav)])
      expect(String(v).length).toBeLessThanOrEqual(16);
  });
  it("Arabic count wording follows Arabic plural forms", async () => {
    await i18n.changeLanguage("ar");
    const v = categoryView(cat({ items: [item({}), item({ id: "i2" })] }), "ar");
    expect(v.headline).toBe("توصيتان لك");
  });
});
