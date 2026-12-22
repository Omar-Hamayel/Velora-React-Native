// REC-12E: display-only vocabulary. Never use these labels as API values, IDs, decisions or quantities.
import en from "./locales/rec12e.en.json";
import ar from "./locales/rec12e.ar.json";
import { i18n, type Language } from "./core";
import { arabicDisplayText } from "./catalogArabic";
import { rec13fHasCatalogLabel } from "./rec13fCatalog";
import { userFacingText } from "./technicalText";

export const presentationResources = { en, ar };
type Group = "slot" | "day" | "intensity" | "status" | "unit";
export function measurementName(name: string, lang: Language): string {
  for (const key of [`v3.measurement.${name}`, `experience.inspector.var.${name}`])
    if (i18n.exists(key, { lng: lang })) return String(i18n.getFixedT(lang)(key));
  return presentationResources[lang].unknownLabel;
}
export function presentationText(key: "fallbackNotice" | "restrictionUnavailable" | "missingInformation" | "unknownLabel", lang: Language): string {
  return presentationResources[lang][key];
}
export function presentationLabel(group: Group, value: string, lang: Language): string {
  value = userFacingText(value);
  if (group === "unit" && lang === "ar") {
    const extra: Record<string,string> = { "kg/m2":"كغ/م²", "index":"مؤشر", "uU/mL":"ميكرووحدة/مل", "count":"إجابة", "score":"درجة", "mg/g":"ملغ/غ", "mL/min/1.73m2":"مل/دقيقة/1.73م²" };
    if (Object.hasOwn(extra,value)) return extra[value];
  }
  if (lang === "ar") {
    const localized = arabicDisplayText(value);
    if (localized !== value) return localized;
  }
  const values = presentationResources[lang][group] as Record<string, string>;
  if (Object.hasOwn(values, value)) return values[value];
  if (group === "unit") return value === "mL/min/1.73m2" ? "mL/min/1.73 m²" : value; // Never replace an unrecognised medical unit or imply conversion.
  // A server-authored sentence (e.g. an intensity with its source) retains its exact meaning.
  // Unrecognised machine tokens get a neutral display label; the response retains the original token.
  if (/\s/.test(value) || /[\u0600-\u06ff]/.test(value)) return value;
  return group === "status" ? presentationResources[lang].status.unknown : presentationResources[lang].unknownLabel;
}

/** Known data-request labels; raw identifiers, rule IDs and diagnostic suffixes stay in the payload. */
export function missingInformationText(request: string, lang: Language): string {
  const t = i18n.getFixedT(lang);
  const name = request.split(":")[0].trim();
  let key = `v3.measurement.${name}`;
  if (/^(complete )?medication list/i.test(name)) key = "v3.missing.medicationList";
  else if (/^complication assessment/i.test(name)) key = "v3.missing.complications";
  else if (/^verified ingredient/i.test(name)) key = "v3.missing.allergen";
  else if (name.startsWith("nutrient.")) key = "v3.missing.nutrient";
  return i18n.exists(key, { lng: lang }) ? String(t(key)) : presentationText("missingInformation", lang);
}

/** Missing Arabic clinical text is identified, never machine-translated into a new clinical instruction. */
export function hasEnglishFallback(item: {
  name_en?: string | null; name_ar?: string | null; description_en?: string | null; description_ar?: string | null;
  personal_reasons?: { en?: string | null; ar?: string | null }[];
  measurement_explanations?: { en?: string | null; ar?: string | null }[];
  rule_explanations?: { en?: string | null; ar?: string | null }[];
  status_note?: { en?: string | null; ar?: string | null }[];
  restrictions?: { text_en?: string; text_ar?: string }[] | null;
  guidance?: { timing?: string | null } | null;
  contraindications?: { restrictions?: { text_en?: string; text_ar?: string }[] }[] | null;
  exercise_safety?: { stop_criteria?: { criteria?: { en?: string | null; ar?: string | null }[] } | null } | null;
}): boolean {
  const missing = (en?: string | null, ar?: string | null) => !!(en && !ar && !rec13fHasCatalogLabel(en) && /[A-Za-z]/.test(arabicDisplayText(en)));
  return !!(missing(item.name_en, item.name_ar) || missing(item.description_en, item.description_ar) ||
    [...item.personal_reasons ?? [], ...item.measurement_explanations ?? [], ...item.rule_explanations ?? [],
      ...item.status_note ?? [], ...item.exercise_safety?.stop_criteria?.criteria ?? []].some(x => missing(x.en, x.ar)) ||
    [...item.restrictions ?? [], ...(item.contraindications ?? []).flatMap(x => x.restrictions ?? [])].some(x => missing(x.text_en, x.text_ar)) ||
    /[A-Za-z]/.test(arabicDisplayText(item.guidance?.timing ?? "")) && !/[\u0600-\u06ff]/.test(item.guidance?.timing ?? ""));
}

export function planStatusText(status: string | null | undefined, reason: string | null | undefined, lang: Language): string {
  // Preserve human-readable server reasons; replace technical-only reasons with the existing status label.
  return reason && /\s/.test(reason) && !/\bQ\d+\b|\b[A-Za-z]+_[A-Za-z_]+\b/.test(reason)
    ? reason : presentationLabel("status", status ?? "unknown", lang);
}

/** Inspect only content fields that plan rows display, not internal metadata or withheld content. */
export function planHasEnglishFallback(plan: Record<string, any>): boolean {
  const missing = (x: Record<string, any>, field: string) => !!(x[`${field}_en`] && !x[`${field}_ar`] && !rec13fHasCatalogLabel(x[`${field}_en`]) && /[A-Za-z]/.test(arabicDisplayText(x[`${field}_en`])));
  const food = (plan.food?.plans?.[0]?.meals ?? []).some((m: Record<string, any>) => missing(m, "name") ||
      (m.ingredients ?? []).some((x: Record<string, any>) => missing(x, "name") || /[A-Za-z]/.test(arabicDisplayText(x.portion_ar || x.portion || ""))));
  const exercise = (plan.exercise?.plans?.[0]?.week ?? []).some((d: Record<string, any>) =>
    (d.sessions ?? []).some((x: Record<string, any>) => missing(x, "name") ||
      typeof x.intensity === "string" && /\s/.test(x.intensity) && /[A-Za-z]/.test(presentationLabel("intensity",x.intensity,"ar"))));
  return food || exercise || (plan.daily_habits?.daily_schedule ?? []).some((x: Record<string, any>) => missing(x, "action")) ||
    (plan.wellness?.week ?? []).some((x: Record<string, any>) => x.focus && (missing(x.focus, "title") || missing(x.focus, "action"))) ||
    (plan.integrated?.daily_plan?.timeline ?? []).some((x: Record<string, any>) => missing(x, "title"));
}

/** Localize a known date/instant for display only. Do not assign a timezone to an ambiguous timestamp. */
export function measurementDateLabel(value: string, lang: Language): string {
  const dateOnly = /^\d{4}-\d{2}-\d{2}$/.test(value);
  if (!dateOnly && !/T.*(?:Z|[+-]\d{2}:\d{2})$/i.test(value)) return value;
  const date = new Date(dateOnly ? value + "T12:00:00Z" : value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat(lang, dateOnly ? { dateStyle: "medium", timeZone: "UTC" }
    : { dateStyle: "medium", timeStyle: "short" }).format(date);
}
