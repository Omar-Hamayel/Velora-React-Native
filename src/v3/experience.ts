// REC-12B: pure presentation logic for the redesigned Home, Recommendations and Health screens (no React). Unit tested
// in tests/rec12b.test.ts. Nothing clinical is computed here: statuses, reasons, counts and values come from the
// Backend; this module only chooses which translated sentence and which stored value to show.
import { i18n, translate } from "../localization/core";
import type { CategoryResult, RecommendationItem, RecommendationsResponse } from "../api/v3Api";
import { pick, type Lang } from "./display";
import { measurementName, missingInformationText, presentationLabel } from "../localization/presentation";
import { arabicDisplayText } from "../localization/catalogArabic";
import { missingField, requestField, type MissingField } from "./plan";

export type WithheldReason = { type: string; specialist?: string; questions?: string[]; item?: string; reason?: string; reason_ar?: string; medication_class?: string; rule?: string };
export type CategoryKind = "available" | "withheld" | "safety" | "information" | "empty" | "unavailable";
export type CategoryView = {
  kind: CategoryKind;
  /** one short status line for the category card */
  headline: string;
  /** category-specific reasons, one per line, never the same generic sentence for every category */
  details: string[];
  /** the user can act on it (complete the medication list, add a measurement) */
  action: "profile" | null;
  /** REC18: the exact fields to fill in, each with its own screen */
  missing?: MissingField[];
  returned: number;
  eligible: number | null;
  notice: string | null;
};

const SAFETY = new Set(["emergency", "postponed_today", "medical_review_required"]);

function specialistName(role: string | undefined): string {
  if (!role) return "";
  return translate(`v3.specialists.${role}`, { defaultValue: role.replace(/_/g, " ") });
}

/** Category-specific reasons from ``withheld_because`` (specialist sign-off, missing information, rules, review). */
export function withheldDetails(reasons: WithheldReason[] | null | undefined, lang: Lang = i18n.language === "ar" ? "ar" : "en"): { details: string[]; action: "profile" | null } {
  const details: string[] = [];
  let action: "profile" | null = null;
  const specialists = [...new Set((reasons ?? []).filter(r => r.type === "specialist_signoff").map(r => specialistName(r.specialist)))]
    .filter(Boolean);
  if (specialists.length) details.push(translate("experience.reasons.specialist", { who: specialists.join(translate("experience.listSeparator")) }));
  for (const r of reasons ?? []) {
    if (r.type === "information_required") {
      const medication = (r.item ?? "").startsWith("complete medication list");
      // REC13B: a listed medicine without a type is unknown to the engine; the user is asked for the type
      const medicationType = r.item === "medication type";
      details.push(medication ? translate("experience.reasons.medicationList") : medicationType
        ? translate("v3.plan.missing.medication_class") : missingInformationText(r.item ?? "", lang));
      action = "profile";
    } else if (r.type === "rule_not_approved") details.push(translate("experience.reasons.ruleNotApproved"));
    else if (r.type === "reviewer_question") details.push(translate("experience.reasons.reviewQuestion"));
    else if (r.type === "arabic_validation") details.push(translate("experience.reasons.arabicValidation"));
    // REC13D-AM-F: a recognised medicine whose food interactions await pharmacist review (the Agent's own text)
    else if (r.type === "medication_food_review_pending") {
      const text = (lang === "ar" ? r.reason_ar : r.reason) || r.reason;
      if (text) details.push(String(text));
    }
  }
  return { details: [...new Set(details)], action };
}

/** REC18: fields the category is waiting for: the Agent's own list first, then its data requests; one row per screen field. */
export function missingFields(c: CategoryResult | undefined, lang: Lang): MissingField[] {
  const x = c as any;
  const rows: MissingField[] = (x?.missing_information ?? []).filter((m: any) => m?.key).map((m: any) => missingField(m, lang));
  if (!rows.length) for (const d of x?.data_requests ?? []) { const f = requestField(d, lang); if (f && !rows.some(r => r.text === f.text)) rows.push(f); }
  return rows;
}
/** REC19-A: what each saved result does in a list (``result_uses`` of the Agent). Values and sentences are shown as they came. */
export type ResultUse = { name: string; label: string; value: string; text: string; used: boolean; code: string };
export function resultUses(c: CategoryResult | undefined, lang: Lang): ResultUse[] {
  return (c?.result_uses ?? []).filter(r => r?.measurement && typeof r.value === "number").map(r => ({ name: String(r.measurement), used: r.changes_order === true, code: String(r.code ?? ""),
    label: translate(`rec19a.uses.name.${r.measurement}`, { defaultValue: measurementName(String(r.measurement), lang) }),
    value: `${Math.round(r.value! * 10) / 10}${r.unit ? ` ${presentationLabel("unit", r.unit, lang)}` : ""}`, text: String((lang === "ar" ? r.text_ar : r.text_en) || r.text_en || "") }));
}
export function categoryView(c: CategoryResult | undefined, lang: Lang = "en"): CategoryView {
  const v = baseView(c, lang), missing = missingFields(c, lang);
  if (!missing.length) return v;
  // an available list only asks for what the Agent marks as missing (not for every measurement that could refine it)
  if (v.kind === "available" && !((c as any).missing_information ?? []).length) return v;
  const said = new Set(missing.map(m => m.text));
  return { ...v, missing, details: v.details.filter(d => !said.has(d)) };
}
function baseView(c: CategoryResult | undefined, lang: Lang): CategoryView {
  const base = { returned: 0, eligible: null as number | null, notice: null as string | null };
  if (!c) return { ...base, kind: "unavailable", headline: translate("v3.status.unavailable"), details: [], action: null };
  const items = c.items ?? [];
  const eligible = typeof (c as any).eligible_total === "number" ? (c as any).eligible_total as number : null;
  const notice = (c as any).language_notice?.type === "arabic_validation_pending" ? translate("experience.englishOnly") : null;
  if (items.length) {
    return { kind: "available", returned: items.length, eligible, notice, action: null,
      headline: eligible !== null && eligible > items.length
        ? translate("experience.countOfEligible", { count: items.length, eligible })
        : translate("experience.count", { count: items.length }),
      // REC13D-AM Part 2: medication-food notes for the whole list (what was left out and why, timing advice)
      // REC18: what became of the activities the user asked for, and a result a clinician must look at first
      details: [...new Set([...((c as any).clinical_review ? [{ en: (c as any).clinical_review.reason_en, ar: (c as any).clinical_review.reason_ar }] : []),
        ...((c as any).preference_notes ?? []), ...((c as any).medication_food_notes ?? [])].map((n: any) => String((lang === "ar" ? n?.ar : n?.en) || n?.en || "")).filter(Boolean))] as string[] };
  }
  if (c.status === "withheld") {
    const w = withheldDetails(c.withheld_because as WithheldReason[] | null | undefined, lang);
    return { ...base, notice, kind: "withheld", headline: translate("experience.status.withheld"), details: w.details, action: w.action };
  }
  if (SAFETY.has(c.status)) {
    const msgs = (c.safety_today?.messages ?? []).map(m => pick(m, lang)).filter(Boolean);
    return { ...base, notice, kind: "safety", action: null,
      headline: translate(c.status === "emergency" ? "v3.status.emergency" : c.status === "postponed_today" ? "v3.status.postponedToday" : "v3.status.medicalReview"),
      details: [...new Set(msgs)].slice(0, 3) };
  }
  if (c.status === "information_required") {
    return { ...base, notice, kind: "information", headline: translate("v3.status.informationRequired"),
      details: (c.data_requests ?? []).map(d => missingInformationText(d.item, lang)), action: "profile" };
  }
  // REC18: the independent final check found a violation; the category is not shown
  if (c.status === "withheld_failed_validation") return { ...base, kind: "withheld", headline: translate("rec18.notes.failedCheck"), details: [], action: null };
  if (c.status === "withheld_test_only") return { ...base, kind: "withheld", headline: translate("v3.status.withheld"), details: [], action: null };
  if (c.status === "no_approved_recommendation" || c.status === "recommendations_available")
    return { ...base, notice, kind: "empty", headline: translate("experience.status.noneEligible"), details: [], action: null };
  return { ...base, notice, kind: "empty", headline: translate("v3.status.none"), details: [], action: null };
}

/** Practical instructions of an item: FITT values set by rules, effort, portion, timing. Only stored values. */
export function instructions(item: RecommendationItem, lang: Lang): string[] {
  const out: string[] = [];
  const x = item as any;
  if (item.category === "exercise") {
    const ex = x.exercise_safety;
    if (ex?.intensity_band) out.push(translate("experience.instr.intensity", { band: translate(`experience.intensity.${ex.intensity_band}`, { defaultValue: ex.intensity_band }) }));
    if (ex?.perceived_exertion?.borg) out.push(translate("experience.instr.effort", { borg: ex.perceived_exertion.borg }));
    const f = x.fitt_vp ?? {};
    if (f.session_minutes?.value != null) out.push(translate("experience.instr.minutes", { value: String(f.session_minutes.value) }));
    if (f.frequency_per_week?.value != null) out.push(translate("experience.instr.frequency", { value: String(f.frequency_per_week.value) }));
    // Warm-up and cool-down only when the reviewed FITT-VP gives them (doses are specialist-entered, never filled here).
    if (f.warm_up?.value != null && !/pending/i.test(String(f.warm_up.value))) out.push(translate("experience.instr.warmup", { value: String(f.warm_up.value) }));
    if (f.cool_down?.value != null && !/pending/i.test(String(f.cool_down.value))) out.push(translate("experience.instr.cooldown", { value: String(f.cool_down.value) }));
  }
  if (item.category === "food") {
    const food = x.food ?? {};
    const portion = (food.portions ?? []).find((p: any) => p.kind !== "quantity_not_specified") ?? (food.portions ?? [])[0];
    if (portion) out.push(translate("experience.instr.portion", { portion: (lang === "ar" && portion.description_ar) || portion.description,
      grams: Math.round(portion.gram_weight) }));
    else if (food.portion?.grams) out.push(translate("experience.instr.grams", { grams: Math.round(food.portion.grams) }));
    if (food.portion?.sodium_mg != null) out.push(translate("experience.instr.sodium", { mg: Math.round(food.portion.sodium_mg) }));
  }
  if ((item.category === "daily_habits" || item.category === "wellness") && x.guidance?.timing) {
    out.push(translate("experience.instr.timing", { timing: String(x.guidance.timing) }));
  }
  return lang === "ar" ? out.map(arabicDisplayText) : out;
}

export type MeasurementLine = { name: string; label: string; value: string; date: string | null };

/** The stored measurements the Agent named as relevant to an item (value, unit, date). */
export function relevantMeasurements(item: RecommendationItem, lang: Lang): MeasurementLine[] {
  const rows = ((item as any).relevant_measurements ?? []) as { name: string; value: number; unit: string; date?: string | null }[];
  const fmt = new Intl.NumberFormat(lang === "ar" ? "ar" : "en", { maximumFractionDigits: 1 });
  return rows.filter(r => r && r.value !== null && r.value !== undefined).map(r => ({
    name: r.name, label: measurementName(r.name, lang),
    value: `${fmt.format(r.value)} ${presentationLabel("unit", r.unit, lang)}`, date: r.date ?? (r as typeof r & { measured_at?: string | null }).measured_at ?? null }));
}

export function conditionLabels(item: RecommendationItem): string[] {
  return (((item as any).targeted_conditions ?? []) as string[]).map(c => translate(`experience.conditions.${c}`, { defaultValue: c.replace(/_/g, " ") }));
}

/** "Updated 14:05" or "Updated 12 Dec, 09:10" from the run time (the server's time of computation). */
export function updatedLine(requestedAt: string | null | undefined, lang: Lang, now = new Date()): string | null {
  if (!requestedAt) return null;
  const t = new Date(requestedAt.endsWith("Z") || /[+-]\d\d:\d\d$/.test(requestedAt) ? requestedAt : requestedAt + "Z");
  if (Number.isNaN(t.getTime())) return null;
  const sameDay = t.toDateString() === now.toDateString();
  const loc = lang === "ar" ? "ar" : "en";
  const text = sameDay ? t.toLocaleTimeString(loc, { hour: "2-digit", minute: "2-digit" })
    : t.toLocaleString(loc, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
  return translate("experience.updated", { time: text });
}

export function categoryCounts(recs: RecommendationsResponse | null | undefined): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(recs?.categories ?? {})) out[k] = (v?.items ?? []).length;
  return out;
}

/** Every available category gets a Home preview; only already-released items are used, in their existing order. */
export function homePicks(recs: RecommendationsResponse | null | undefined): RecommendationItem[] {
  return (["food", "exercise", "daily_habits", "wellness"] as const).flatMap(c => (recs?.categories[c]?.items ?? []).slice(0, 1));
}

/** Bilingual safety message list for today's exercise decision. */
export function todayMessages(recs: RecommendationsResponse | null | undefined, lang: Lang): string[] {
  const t = (recs as any)?.safety?.exercise_today;
  return ((t?.messages ?? []) as any[]).map(m => pick(m, lang)).filter(Boolean);
}

// ------------------------------------------------------------------------------------------------ weather
export function weatherIcon(condition: string | null | undefined, daytime: boolean | null | undefined): string {
  const c = (condition ?? "").toLowerCase();
  if (/thunder|storm/.test(c)) return "thunderstorm-outline";
  if (/snow|sleet/.test(c)) return "snow-outline";
  if (/rain|drizzle|shower/.test(c)) return "rainy-outline";
  if (/fog|mist|haze/.test(c)) return "cloud-outline";
  if (/cloud|overcast/.test(c)) return daytime === false ? "cloudy-night-outline" : "partly-sunny-outline";
  if (/clear|sun/.test(c)) return daytime === false ? "moon-outline" : "sunny-outline";
  return "partly-sunny-outline";
}

/** City part of an IANA zone ("Asia/Hebron" -> "Hebron"), used as the place label (the exact location is not stored). */
export function zoneCity(zone: string | null | undefined): string | null {
  if (!zone || !zone.includes("/")) return null;
  return zone.split("/").pop()!.replace(/_/g, " ");
}

// ------------------------------------------------------------------------------------------------ health dashboard
export type DayValue = { day: string; value: number | null };

/** Bars for a seven-day chart: height share of the largest recorded value; missing days stay missing (never 0). */
export function chartBars(days: DayValue[]): { day: string; value: number | null; share: number | null }[] {
  const max = Math.max(0, ...days.map(d => d.value ?? 0));
  return days.map(d => ({ day: d.day, value: d.value, share: d.value == null ? null : max > 0 ? d.value / max : 0 }));
}

export type MetricState = "value" | "zero" | "missing";
export function metricState(value: number | null | undefined): MetricState {
  return value === null || value === undefined ? "missing" : value === 0 ? "zero" : "value";
}
