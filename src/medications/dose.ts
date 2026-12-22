// REC18: a medicine's dose as an amount and a unit, its strength, and its form. A dose saved earlier as free text is kept
// exactly as written until the user replaces it; nothing is converted between units and no form is guessed from a name.
import type { MedicationRecord, MedicationRequest } from "../api/authApi";
import { medicalNumber, normalizeDigits } from "../localization/core";
import { ddmmyyyyToIso, isoToDdmmyyyy, isValidOrEmptyDate } from "../components/dateText";
import { dateText, dateValue } from "../v3/timing";

export const DOSE_UNITS = ["mg", "mcg", "g", "ml", "iu", "unit", "tablet", "capsule", "drop", "puff", "sachet", "patch", "suppository", "other"] as const;
/** The units people choose most; the rest open with "more". */
export const COMMON_UNITS: readonly string[] = ["mg", "mcg", "ml", "unit", "tablet", "capsule"];
export const STRENGTH_UNITS = ["mg", "mcg", "g", "iu", "unit", "mg_per_ml", "unit_per_ml"] as const;
export const FORMULATIONS = ["tablet", "capsule", "liquid", "injection", "inhaler", "immediate_release", "extended_release", "other", "unknown"] as const;
/** A dose counted in pieces has a strength of its own ("1 tablet of 500 mg"). */
export const COUNTED: readonly string[] = ["tablet", "capsule", "drop", "puff", "sachet", "patch", "suppository", "ml", "unit", "other"];

export type MedicationForm = { name: string; doseAmount: string; doseUnit: string; strengthAmount: string; strengthUnit: string; formulation: string;
  legacyDose: string; frequency: string; relatedDisease: string; startDate: string; endDate: string; notes: string };

export const newMedication = (now = new Date()): MedicationForm => ({ name: "", doseAmount: "", doseUnit: "", strengthAmount: "", strengthUnit: "mg",
  formulation: "", legacyDose: "", frequency: "", relatedDisease: "", startDate: dateText(now), endDate: "", notes: "" });

const WORDS: Record<string, string> = { mg: "mg", mcg: "mcg", "µg": "mcg", "μg": "mcg", ug: "mcg", g: "g", ml: "ml", iu: "iu", unit: "unit", units: "unit",
  tablet: "tablet", tablets: "tablet", tab: "tablet", tabs: "tablet", capsule: "capsule", capsules: "capsule", drop: "drop", drops: "drop", puff: "puff", puffs: "puff",
  "ملغ": "mg", "ملغم": "mg", "مجم": "mg", "حبة": "tablet", "قرص": "tablet", "كبسولة": "capsule", "وحدة": "unit", "وحدات": "unit" };
/** "500mg" or "2 tablets" -> amount and unit; anything else (a range, two numbers, words) -> null and stays text. */
export function parseDoseText(text: string | null | undefined): { amount: string; unit: string } | null {
  const m = /^(\d{1,6}(?:\.\d{1,4})?)\s*([^\d\s]+)$/.exec(normalizeDigits(text ?? "").trim());
  const unit = m && WORDS[m[2].toLowerCase()];
  return m && unit && Number(m[1]) > 0 ? { amount: m[1], unit } : null;
}

export function medicationForm(r: MedicationRecord): MedicationForm {
  const parsed = r.doseAmount == null ? parseDoseText(r.dose) : null;
  return { name: r.name, doseAmount: r.doseAmount != null ? String(r.doseAmount) : parsed?.amount ?? "", doseUnit: r.doseUnit ?? parsed?.unit ?? "",
    strengthAmount: r.strengthAmount != null ? String(r.strengthAmount) : "", strengthUnit: r.strengthUnit ?? "mg", formulation: r.formulation ?? "",
    legacyDose: r.doseAmount == null && !parsed ? r.dose ?? "" : "", frequency: r.frequency ?? "", relatedDisease: r.relatedDisease ?? "",
    startDate: isoToDdmmyyyy(r.startDate), endDate: isoToDdmmyyyy(r.endDate), notes: r.notes ?? "" };
}

export type MedicationProblem = "name" | "dose" | "doseUnit" | "strength" | "start" | "end";
const amount = (t: string) => { const v = medicalNumber(t); return Number.isFinite(v) && v > 0 && v <= 1_000_000 && /^\d+(\.\d{1,4})?$/.test(normalizeDigits(t).trim()); };
export function medicationProblems(f: MedicationForm): MedicationProblem[] {
  const out: MedicationProblem[] = [];
  if (!f.name.trim()) out.push("name");
  if (f.doseAmount.trim() && !amount(f.doseAmount)) out.push("dose");
  if (f.doseAmount.trim() && !f.doseUnit) out.push("doseUnit");
  if (f.strengthAmount.trim() && !amount(f.strengthAmount)) out.push("strength");
  if (!f.startDate || !isValidOrEmptyDate(f.startDate)) out.push("start");
  const [a, b] = [dateValue(f.startDate), dateValue(f.endDate)];
  if (f.endDate && (!b || (a && b < a))) out.push("end");
  return out;
}

const text = (s: string) => s.trim() || undefined;
export function medicationPayload(f: MedicationForm): MedicationRequest {
  const dosed = !!f.doseAmount.trim(), strength = dosed && !!f.strengthAmount.trim();
  return { name: f.name.trim(), dose: dosed ? undefined : text(f.legacyDose),
    doseAmount: dosed ? medicalNumber(f.doseAmount) : undefined, doseUnit: dosed ? f.doseUnit : undefined,
    strengthAmount: strength ? medicalNumber(f.strengthAmount) : undefined, strengthUnit: strength ? f.strengthUnit : undefined,
    formulation: f.formulation || undefined, frequency: text(f.frequency), relatedDisease: text(f.relatedDisease),
    startDate: ddmmyyyyToIso(f.startDate), endDate: ddmmyyyyToIso(f.endDate), notes: text(f.notes) };
}

/** Whether a medicine is taken on the given local day ("YYYY-MM-DD"). */
export const isCurrent = (m: Pick<MedicationRecord, "endDate">, today: string) => !m.endDate || m.endDate.slice(0, 10) >= today;
/** Current medicines first, then by name; the order never changes between visits. */
export const medicationOrder = (list: MedicationRecord[], today: string) => [...list].sort((a, b) =>
  Number(isCurrent(b, today)) - Number(isCurrent(a, today)) || a.name.localeCompare(b.name) || a.id - b.id);

type Translate = (key: string, options?: Record<string, unknown>) => string;
/** The saved dose in the user's language; text that was typed is shown as typed. */
export function doseLabel(m: Pick<MedicationRecord, "dose" | "doseAmount" | "doseUnit" | "strengthAmount" | "strengthUnit">, t: Translate): string {
  if (m.doseAmount == null || !m.doseUnit) return m.dose ?? "";
  const main = `${m.doseAmount} ${t(`rec18.doseUnit.${m.doseUnit}`)}`;
  return m.strengthAmount != null && m.strengthUnit ? `${main} (${m.strengthAmount} ${t(`rec18.strengthUnit.${m.strengthUnit}`)})` : main;
}
