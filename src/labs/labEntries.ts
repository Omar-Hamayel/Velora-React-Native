// REC18: laboratory results as the user sees them. HbA1c, glucose, lipids and insulin are stored as one lab record;
// potassium, eGFR and urine albumin are stored as separate readings. Both are shown and edited here as one result of one
// date. Pure (no React): grouping, ordering, form values and validation. No reference range is shown or implied: ranges
// differ between laboratories and the app has none that is validated for every user.
import type { LabResultRecord, LabResultRequest } from "../api/authApi";
import { medicalNumber } from "../localization/core";
import { isPlaceholderDate, localDateAndTime, measuredAtPayload, timeKey, whenProblem } from "../v3/timing";

export type LabGroup = "glucose" | "lipids" | "kidney";
export type LabKey = "hbA1c" | "fastingGlucose" | "randomGlucose" | "ogtt" | "fastingInsulin" | "totalCholesterol" | "ldl" | "hdl" | "triglycerides"
  | "serum_potassium" | "egfr" | "uacr";
/** min and max are the limits the server accepts (typing errors), not a normal range. */
export type LabField = { key: LabKey; group: LabGroup; unit: string; min: number; max: number; reading?: true };
export const LAB_FIELDS: LabField[] = [
  { key: "hbA1c", group: "glucose", unit: "%", min: 3, max: 20 },
  { key: "fastingGlucose", group: "glucose", unit: "mg/dL", min: 10, max: 1000 },
  { key: "randomGlucose", group: "glucose", unit: "mg/dL", min: 10, max: 1000 },
  { key: "ogtt", group: "glucose", unit: "mg/dL", min: 10, max: 1000 },
  { key: "fastingInsulin", group: "glucose", unit: "uU/mL", min: 0.1, max: 1000 },
  { key: "totalCholesterol", group: "lipids", unit: "mg/dL", min: 20, max: 1000 },
  { key: "ldl", group: "lipids", unit: "mg/dL", min: 5, max: 1000 },
  { key: "hdl", group: "lipids", unit: "mg/dL", min: 5, max: 300 },
  { key: "triglycerides", group: "lipids", unit: "mg/dL", min: 10, max: 2000 },
  { key: "serum_potassium", group: "kidney", unit: "mmol/L", min: 1, max: 10, reading: true },
  { key: "egfr", group: "kidney", unit: "mL/min/1.73m2", min: 1, max: 200, reading: true },
  { key: "uacr", group: "kidney", unit: "mg/g", min: 0, max: 20000, reading: true },
];
export const LAB_GROUPS: LabGroup[] = ["glucose", "lipids", "kidney"];
export const KIDNEY_NAMES = LAB_FIELDS.filter(f => f.reading).map(f => f.key) as string[];
export const labField = (key: string) => LAB_FIELDS.find(f => f.key === key);

export type Reading = { id: number; name: string; value: number; unit: string; measured_at: string; source: string };
export type LabValue = { field: LabField; value: number; readingId?: number };
export type LabEntry = { key: string; at: string; dateMissing: boolean; lab: LabResultRecord | null; readings: Reading[]; values: LabValue[]; homaIr: number | null };

const stamp = (raw: string) => { const w = localDateAndTime(raw); return `${w.measuredAt} ${w.time}`; };

/** One entry per lab record, with the kidney readings of exactly the same date and time joined to it; other kidney
 * readings are grouped by their time. Newest measurement first; at the same time the later entry first. */
export function labEntries(labs: LabResultRecord[], readings: Reading[]): LabEntry[] {
  const rest = readings.filter(r => KIDNEY_NAMES.includes(r.name));
  const taken = new Set<number>();
  const make = (lab: LabResultRecord | null, at: string, own: Reading[]): LabEntry => ({
    key: lab ? `lab-${lab.id}` : `reading-${own[0].id}`, at, dateMissing: isPlaceholderDate(at), lab, readings: own, homaIr: lab?.homair ?? null,
    values: LAB_FIELDS.flatMap<LabValue>(field => {
      if (field.reading) { const r = own.find(x => x.name === field.key); return r ? [{ field, value: r.value, readingId: r.id }] : []; }
      const value = (lab as Record<string, unknown> | null)?.[field.key];
      return typeof value === "number" ? [{ field, value }] : [];
    }) });
  // one reading per test and time: a second potassium of the same minute stays an entry of its own
  const take = (at: string) => {
    const own: Reading[] = [];
    for (const r of rest) if (!taken.has(r.id) && stamp(r.measured_at) === stamp(at) && !own.some(x => x.name === r.name)) { own.push(r); taken.add(r.id); }
    return own;
  };
  const byNewest = [...labs].sort((a, b) => timeKey(b.testDate) - timeKey(a.testDate) || b.id - a.id);
  const out = byNewest.map(l => make(l, l.testDate ?? "", isPlaceholderDate(l.testDate) ? [] : take(l.testDate!)));
  for (const r of rest) if (!taken.has(r.id)) out.push(make(null, r.measured_at, take(r.measured_at)));
  const id = (e: LabEntry) => e.lab?.id ?? e.readings[0].id;
  const at = (e: LabEntry) => timeKey(e.at);
  // entries without a real date come first: they need a correction and are not used by the app
  return out.sort((a, b) => Number(b.dateMissing) - Number(a.dateMissing) || (at(b) > at(a) ? 1 : at(b) < at(a) ? -1 : 0)
    || Number(!!b.lab) - Number(!!a.lab) || id(b) - id(a));
}

/** The newest dated value of each test. */
export function latestValues(entries: LabEntry[]): (LabValue & { at: string })[] {
  return LAB_FIELDS.flatMap(field => {
    for (const e of entries) if (!e.dateMissing) { const v = e.values.find(x => x.field.key === field.key); if (v) return [{ ...v, at: e.at }]; }
    return [];
  });
}

export type LabForm = { values: Record<LabKey, string>; measuredAt: string; time: string };
export const emptyValues = () => Object.fromEntries(LAB_FIELDS.map(f => [f.key, ""])) as Record<LabKey, string>;
export function entryForm(e: LabEntry): LabForm {
  const values = emptyValues();
  for (const v of e.values) values[v.field.key] = String(v.value);
  return { values, ...localDateAndTime(e.at) };
}
export type FieldProblem = "number" | "range" | null;
export function fieldProblem(field: LabField, text: string): FieldProblem {
  if (!text.trim()) return null;
  const v = medicalNumber(text);
  return !Number.isFinite(v) ? "number" : v < field.min || v > field.max ? "range" : null;
}
export function formProblem(f: LabForm, now = Date.now()): "empty" | "values" | "date" | null {
  if (LAB_FIELDS.some(x => fieldProblem(x, f.values[x.key]))) return "values";
  if (LAB_FIELDS.every(x => !f.values[x.key].trim())) return "empty";
  return whenProblem(f.measuredAt, f.time, now) ? "date" : null;
}

export type LabStep = { kind: "lab"; id: number | null; payload: LabResultRequest } | { kind: "lab_delete"; id: number }
  | { kind: "reading"; id: number | null; name: LabKey; value: number; at: string } | { kind: "reading_delete"; id: number };
/** What saving the form has to do: only the parts that changed, so nothing is written twice or overwritten. */
export function saveSteps(form: LabForm, original: LabEntry | null): LabStep[] {
  const at = measuredAtPayload(form.measuredAt, form.time)!;
  const before = original ? entryForm(original) : null;
  const moved = !before || before.measuredAt !== form.measuredAt || before.time !== form.time;
  const steps: LabStep[] = [];
  const labFields = LAB_FIELDS.filter(f => !f.reading);
  const filled = labFields.some(f => form.values[f.key].trim());
  const changed = labFields.some(f => (before?.values[f.key] ?? "") !== form.values[f.key]);
  if (original?.lab && !filled) steps.push({ kind: "lab_delete", id: original.lab.id });
  else if (filled && (changed || moved)) {
    const payload: Record<string, unknown> = { testDate: at };
    for (const f of labFields) payload[f.key] = form.values[f.key].trim() ? medicalNumber(form.values[f.key]) : undefined;
    steps.push({ kind: "lab", id: original?.lab?.id ?? null, payload: payload as LabResultRequest });
  }
  for (const f of LAB_FIELDS.filter(x => x.reading)) {
    const text = form.values[f.key].trim(), id = original?.readings.find(r => r.name === f.key)?.id ?? null;
    if (!text && id !== null) steps.push({ kind: "reading_delete", id });
    else if (text && (moved || (before?.values[f.key] ?? "") !== text)) steps.push({ kind: "reading", id, name: f.key, value: medicalNumber(text), at });
  }
  return steps;
}
