// Pure presentation helpers for v3 recommendations (no React): language choice, FITT-VP summary, precautions,
// missing information and category status messages. Unit tested in tests/v3.test.ts.
import type { Bilingual, CategoryResult, RecommendationItem, Restriction } from "../api/v3Api";
import { presentationText, presentationLabel } from "../localization/presentation";
import { arabicDisplayText } from "../localization/catalogArabic";
import { rec13fCatalogText } from "../localization/rec13fCatalog";
import { userFacingText } from "../localization/technicalText";

export type Lang = "en" | "ar";

export function pick(text: Bilingual | undefined | null, lang: Lang): string {
  if (!text) return "";
  const value = (lang === "ar" ? rec13fCatalogText(text.en || undefined, text.ar || undefined, lang) : text.en || text.ar) ?? "";
  return userFacingText(lang === "ar" ? arabicDisplayText(value) : value);
}

export function itemName(item: RecommendationItem, lang: Lang): string {
  return lang === "ar" ? arabicDisplayText(rec13fCatalogText(item.name_en, item.name_ar, lang) ?? "") : item.name_en;
}

export function itemDescription(item: RecommendationItem, lang: Lang): string {
  const text = (lang === "ar" ? rec13fCatalogText(item.description_en || undefined, item.description_ar || undefined, lang)
    : item.description_en || item.description_ar) ?? "";
  return lang === "ar" ? arabicDisplayText(text) : text;
}

export function restrictionText(r: Restriction, lang: Lang): string {
  const text = (lang === "ar" ? r.text_ar || r.text_en : r.text_en || r.text_ar) || presentationText("restrictionUnavailable", lang);
  return lang === "ar" ? arabicDisplayText(text) : text;
}

/** Reasons shown under "why this suits you": preferences first, then measurements, then rules. */
export function reasons(item: RecommendationItem, lang: Lang): string[] {
  return [...(item.personal_reasons ?? []), ...(item.measurement_explanations ?? []), ...(item.rule_explanations ?? []),
          ...(item.status_note ?? [])]
    .map(r => pick(r, lang)).filter(Boolean);
}

/** REC-08: when to stop and whom to call, for exercise items (Q07); emergency first. */
export function stopCriteria(item: RecommendationItem, lang: Lang): string[] {
  return [...(item.exercise_safety?.stop_criteria?.criteria ?? [])].sort((a, b) => (a.tier ?? 9) - (b.tier ?? 9))
    .map(c => pick(c, lang)).filter(Boolean);
}

/** REC-08: today's exercise decision from a recommendations response (null when there is none). */
export type BeforeStartingCheck = Bilingual & { question?: string; check?: string; satisfied?: boolean };

/** REC-11: the checks a session needs first (signed Q05 glucose within 30 minutes for insulin or secretagogue users,
 *  blood pressure before moderate activity, ...). Only the unmet ones are shown: they are a request, not a status. */
export function beforeStarting(checks: BeforeStartingCheck[] | null | undefined, lang: Lang): string[] {
  return [...new Set((checks ?? []).filter(c => c && c.satisfied !== true).map(c => pick(c, lang)).filter(Boolean))];
}

export function directTodaySafety(data: { safety?: { exercise_today?: { status: string; allowed: boolean;
    messages?: Bilingual[]; before_starting?: BeforeStartingCheck[] | null } | null } | null } | null | undefined, lang: Lang) {
  const t = data?.safety?.exercise_today;
  if (!t) return null;
  return { status: t.status, allowed: t.allowed, messages: (t.messages ?? []).map(m => pick(m, lang)).filter(Boolean),
           before: beforeStarting(t.before_starting, lang) };
}

/** Precautions: restrictions, contraindication notes and a medical-clearance requirement (only what rules state). */
export function precautions(item: RecommendationItem, lang: Lang): string[] {
  const out = (item.restrictions ?? []).map(r => restrictionText(r, lang));
  for (const c of item.contraindications ?? []) for (const r of c.restrictions ?? []) out.push(restrictionText(r, lang));
  if ((item.medical_clearance?.required_by_rule ?? []).length) out.push(lang === "ar" ? "يتطلب إذناً طبياً قبل البدء." : "Requires medical clearance before starting.");
  return [...new Set(out.filter(Boolean))];
}

const FITT_ORDER = ["frequency_per_week", "intensity", "session_minutes", "type", "weekly_volume_minutes", "progression"] as const;
export type FittRow = { key: (typeof FITT_ORDER)[number]; value: string | null; pending: boolean };

/** FITT-VP rows: values only where an applied rule set them; everything else is "pending specialist review". */
export function fittRows(item: RecommendationItem): FittRow[] {
  if (!item.fitt_vp) return [];
  return FITT_ORDER.map(key => {
    const f = item.fitt_vp![key];
    if (!f || f.value === null || f.value === undefined) return { key, value: null, pending: true };
    const v = String(f.value);
    return { key, value: f.bound === "maximum" ? `≤ ${v}` : v, pending: false };
  });
}

export function missingInformation(item: RecommendationItem | null, category?: CategoryResult): string[] {
  const fromItem = item?.missing_information ?? [];
  const fromCat = (category?.data_requests ?? []).map(d => d.item);
  return [...new Set([...fromItem, ...fromCat])];
}

/** Localized message key for a category without items. */
export function categoryMessageKey(c: CategoryResult | undefined): string | null {
  if (!c) return "v3.status.unavailable";
  if (c.items.length) return null;
  switch (c.status) {
    case "information_required": return "v3.status.informationRequired";
    case "medical_review_required": return "v3.status.medicalReview";
    case "withheld_test_only": return "v3.status.withheld";
    case "withheld_failed_validation": return "rec18.notes.failedCheck";
    // REC-08: today's safety decision and the specialist sign-off gate
    case "emergency": return "v3.status.emergency";
    case "postponed_today": return "v3.status.postponedToday";
    case "withheld": return "v3.status.specialistPending";
    case "no_approved_recommendation": return "v3.status.pendingReview";
    default: return "v3.status.none";
  }
}

/** Human readable data request: "fasting_glucose: last value is 180 days old ..." -> label key + raw detail. */
export function dataRequestLabel(item: string): { key: string; detail: string } {
  const name = item.split(":")[0].trim();
  if (name.startsWith("medication list")) return { key: "v3.missing.medicationList", detail: item };
  if (name.startsWith("complication assessment")) return { key: "v3.missing.complications", detail: item };
  if (name.startsWith("verified ingredient")) return { key: "v3.missing.allergen", detail: item };
  if (name.startsWith("nutrient.")) return { key: "v3.missing.nutrient", detail: item };
  return { key: `v3.measurement.${name}`, detail: item };
}

export function nutrientLine(value: number | null | undefined, unit: string, lang: Lang): string {
  if (value === null || value === undefined) return lang === "ar" ? "غير متوفر" : "not available";
  return `${Math.round(value * 10) / 10} ${presentationLabel("unit", unit, lang)}`;
}

/** Parses a grams entry (Arabic-Indic digits allowed); invalid or non-positive -> null (never guessed). */
export function parseGrams(text: string): number | null {
  const western = text.replace(/[٠-٩]/g, d => String("٠١٢٣٤٥٦٧٨٩".indexOf(d))).replace(/[۰-۹]/g, d => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d)))
    .replace("٫", ".").trim();
  if (!/^\d{1,4}(\.\d{1,2})?$/.test(western)) return null;
  const g = Number(western);
  return g > 0 && g <= 3000 ? g : null;
}

/** Parses a typed measurement (Arabic-Indic digits allowed). 0 is a real value (e.g. 0 activity minutes); anything that
 * is not a plain non-negative number -> null (never guessed). Plausibility ranges are checked by the Backend. */
export function parseMeasurement(text: string): number | null {
  const western = text.replace(/[٠-٩]/g, d => String("٠١٢٣٤٥٦٧٨٩".indexOf(d))).replace(/[۰-۹]/g, d => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d)))
    .replace("٫", ".").trim();
  if (!/^\d{1,6}(\.\d{1,2})?$/.test(western)) return null;
  return Number(western);
}
