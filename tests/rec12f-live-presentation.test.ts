// Optional replay of actual normal-account API responses created by rec12f_acceptance.py on the isolated database.
// Raw evidence remains outside Git. Enable REC12F_EVIDENCE_PATH after running that acceptance command.
import { beforeAll, describe, expect, it } from "vitest";
import { readFileSync, existsSync, writeFileSync, mkdirSync } from "node:fs";
import { i18n } from "../src/localization/core";
import { itemName, itemDescription, reasons, precautions, stopCriteria } from "../src/v3/display";
import { instructions, relevantMeasurements } from "../src/v3/experience";
import { exerciseWeek, habitRows, mealRows, todayRows, wellnessRows } from "../src/v3/plan";
const file = process.env.REC12F_EVIDENCE_PATH;
const evidence: any[] = file && existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : [];
beforeAll(async () => { await i18n.changeLanguage("ar"); });
describe.skipIf(!file)("REC-12F actual normal-account Arabic presentation", () => {
  it("has all 16 combinations from the actual acceptance run", () => {
    expect(evidence).toHaveLength(16);
    expect(evidence.map(x => x.mask).sort((a,b) => a-b)).toEqual(Array.from({length:16},(_,i)=>i));
  });
  for (const record of evidence) it(`has no unintended English in visible recommendation/plan text: mask ${record.mask}`, () => {
    const strings: string[] = [];
    const original = JSON.stringify(record);
    for (const cat of Object.values(record.ar.categories) as any[]) for (const item of cat.items) {
      strings.push(itemName(item,"ar"), itemDescription(item,"ar"), ...reasons(item,"ar"), ...precautions(item,"ar"),
        ...stopCriteria(item,"ar"), ...instructions(item,"ar"));
      strings.push(...relevantMeasurements(item,"ar").flatMap(x=>[x.label,x.value]));
    }
    const plan = record.ar_plan.plan;
    strings.push(...mealRows(plan,"ar").flatMap(x=>[x.slot,x.name,...x.ingredients]),
      ...exerciseWeek(plan,"ar").sessions.flatMap(x=>[x.day,x.name,x.intensity??""]),
      ...habitRows(plan,"ar").flatMap(x=>[x.slot,x.text]),
      ...wellnessRows(plan,"ar").flatMap(x=>[x.day,x.title,x.text]),
      ...todayRows(plan,"ar").flatMap(x=>[x.slot,x.title]));
    const gaps = [...new Set(strings.filter(x=>/[A-Za-z]/.test(x)))];
    if(gaps.length) { mkdirSync(".qa",{recursive:true});writeFileSync(`.qa/rec12f-locale-gaps-${record.mask}.json`,JSON.stringify(gaps,null,2)); }
    expect(gaps).toEqual([]);
    expect(JSON.stringify(record)).toBe(original);
  });
});
