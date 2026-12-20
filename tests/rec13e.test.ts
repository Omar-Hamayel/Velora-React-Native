import { describe, expect, it } from "vitest";
import { exerciseWeek } from "../src/v3/plan";
import ar from "../src/localization/locales/ar.json";
import en from "../src/localization/locales/en.json";

const session = (name: string, minutes: number | string) => ({ name_en: name, name_ar: name, type: "aerobic", duration_min: minutes, intensity: "moderate", status: "planned" });
const plan = { exercise: { status: "incomplete", plans: [{ status: "incomplete", explanations: [], week: [
  { day: "Mon", day_ar: "الاثنين", total_min: 35, sessions: [session("Walking", 15), session("Balance", 10)] },
  { day: "Tue", day_ar: "الثلاثاء", total_min: 0, sessions: [] },
  { day: "Wed", day_ar: "الأربعاء", sessions: [session("Walking", 15)] }] }] } };

describe("REC13E weekly exercise display", () => {
  it.each(["en", "ar"] as const)("shows the whole daily time once per day (%s)", lang => {
    const rows = exerciseWeek(plan, lang).sessions;
    expect(rows.map(r => r.minutes)).toEqual([15, 10, 15]);
    expect(rows.map(r => r.dayTotal)).toEqual([undefined, 35, undefined]);      // older plans carry no total
  });
  it("has the text in both languages", () => {
    expect(en.v3.plan.dayTotal).toContain("{{n}}");
    expect(ar.v3.plan.dayTotal).toContain("{{n}}");
    expect(en.v3.plan.belowGoal).toContain("below the general goal");      // a gradual week is not "information missing"
    expect(ar.v3.plan.belowGoal).toMatch(/[\u0600-\u06FF]/);
  });
});
