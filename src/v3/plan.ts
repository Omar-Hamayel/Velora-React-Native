// Pure helpers that turn the Backend's generated lifestyle plan (Agent generators: MILP meals, FITT-VP exercise,
// daily routine, wellness week, integrated day) and the verified general education into display rows. Nothing clinical
// is computed here: every name, gram amount, minute value and nutrient comes from the response; a value the response
// marks as pending or unknown stays pending or unknown.
import type { EducationItem, PlanResponse } from "../api/v3Api";
import { translate } from "../localization/core";
import { presentationLabel } from "../localization/presentation";
import { arabicDisplayText } from "../localization/catalogArabic";
import { userFacingText } from "../localization/technicalText";

export type Lang = "en" | "ar";
type AnyObj = Record<string, any>;

const pick = (o: AnyObj | null | undefined, lang: Lang, base: string): string => {
  const text = String((lang === "ar" ? o?.[`${base}_ar`] : null) || o?.[`${base}_en`] || o?.[base] || "");
  return userFacingText(lang === "ar" ? arabicDisplayText(text) : text);
};

export type PlanStatusKind = "withheld" | "withheld_test" | "generated_test" | "production" | "other";
export function planStatusKind(r: PlanResponse | null | undefined): PlanStatusKind {
  if (!r) return "other";
  if (r.status === "withheld_pending_rule_approval") return "withheld";
  if (r.status === "withheld_test_only") return "withheld_test";
  if (r.status === "generated_test_only" && r.test_only && r.plan) return "generated_test";
  // REC-07: a production plan released by the Agent's release gate (only the released components carry content)
  if ((r.status === "generated" || r.status === "partially_released") && !r.test_only && r.plan?.release) return "production";
  return "other";
}

export type PlanComponent = "food" | "exercise" | "daily_habits" | "wellness";
/** REC-07: why a production component is not shown (null when it is released or the plan is a test plan). The status
 * names the kind (withheld, referral, medical_review, information_required); the reason is the Agent's English text. */
export function withheldComponent(plan: AnyObj | null | undefined, c: PlanComponent): { status: string; reason: string | null } | null {
  const r = plan?.release?.components?.[c];
  if (!r || r.released && r.status === "released") return null;
  return { status: String(r.status ?? "withheld"), reason: (plan?.[c]?.reason ?? null) as string | null };
}

/** REC-07: the review basis the Agent reports with a production plan. REC-08: the signed written review counts as
 * written confirmation. */
export function approvalBasis(plan: AnyObj | null | undefined): { verbal: boolean; written: boolean } | null {
  const b = plan?.release?.approval_basis;
  if (!b) return null;
  const bases: string[] = b.decision_bases ?? [];
  return { verbal: bases.includes("verbal_reported_by_owner"),
           written: b.written_confirmation === true || bases.includes("written_signed") };
}

/** REC-08: components released under the development pilot policy (physician-signed, specialist sign-off pending). */
export function pilotComponents(plan: AnyObj | null | undefined): PlanComponent[] {
  const comps = plan?.release?.components ?? {};
  return (["food", "exercise", "daily_habits", "wellness"] as PlanComponent[])
    .filter(c => comps[c]?.release_label === "pilot_signed_specialist_pending");
}

/** REC-08: specialists whose sign-off still withholds a component (Q20), from the Agent's reasons. REC13B (D1): only
 * the actual withholding reasons count; the administrative list that travels with released, missing-information or
 * safety components (``pending_specialist``, ``review_metadata``) is never shown as the reason. */
export function pendingSpecialists(plan: AnyObj | null | undefined, c: PlanComponent): string[] {
  const r = plan?.release?.components?.[c];
  return [...new Set<string>((r?.withheld_because ?? []).filter((x: AnyObj) => x?.type === "specialist_signoff").map((x: AnyObj) => String(x.specialist)))];
}

export type AvailabilityState = "generated" | "information_required" | "clinical_restriction" | "infeasible" | "specialist_review" | "withheld";
export type MissingField = { key: string; field: string; section: string; text: string };
/** REC13B (D1): why a plan component has no content, separated into missing information (with the exact fields and the
 * health-profile section that holds them), a clinical safety restriction, an infeasible plan, a specialist sign-off
 * that withholds it, or another release reason. Uses the Agent's ``availability``; plans stored before REC13B are
 * classified from their status (missing available minutes is recognised from the Agent's reason). */
export function componentAvailability(plan: AnyObj | null | undefined, c: PlanComponent, lang: Lang):
  { state: AvailabilityState; status: string; missing: MissingField[]; reason: string | null; specialists: string[] } | null {
  const r = plan?.release?.components?.[c];
  if (!r) return null;
  const reason = (plan?.[c]?.reason ?? r.reason ?? null) as string | null;
  const field = (m: AnyObj): MissingField => ({ key: String(m.key), field: String(m.field ?? m.key), section: String(m.section ?? ""),
    text: translate(`v3.plan.missing.${m.key}`, { defaultValue: String((lang === "ar" ? m.ar : m.en) || m.en || m.key) }) });
  const a = r.availability as AnyObj | undefined;
  if (a?.state) {
    if (a.state === "generated") return null;
    return { state: a.state as AvailabilityState, status: String(r.status ?? a.state), missing: (a.missing_information ?? []).map(field),
             reason, specialists: pendingSpecialists(plan, c) };
  }
  if (r.released && r.status === "released") return null;
  const status = String(r.status ?? "withheld");
  if (["emergency", "referral", "medical_review"].includes(status))
    return { state: "clinical_restriction", status, missing: [], reason, specialists: [] };
  if (status === "information_required") {
    const minutes = /available minutes/i.test(reason ?? "");
    return { state: "information_required", status, reason, specialists: [],
             missing: minutes ? [field({ key: "available_minutes_per_day", field: "available_minutes_per_day", section: "exercise" })] : [] };
  }
  const sp = pendingSpecialists(plan, c);
  return { state: sp.length ? "specialist_review" : "withheld", status, missing: [], reason, specialists: sp };
}

/** REC-08: today's exercise safety decision (always delivered, whatever the release status). */
export function todaySafety(plan: AnyObj | null | undefined, lang: Lang): { status: string; allowed: boolean; messages: string[]; before: string[] } | null {
  const t = plan?.release?.safety?.exercise_today;
  if (!t) return null;
  const text = (m: AnyObj) => String((lang === "ar" ? m.ar : m.en) || m.en || "");
  return { status: String(t.status), allowed: t.allowed !== false, messages: (t.messages ?? []).map(text),
           // REC-11: unmet checks a session needs first (e.g. signed Q05: glucose within 30 minutes on insulin)
           before: [...new Set<string>((t.before_starting ?? []).filter((c: AnyObj) => c && c.satisfied !== true).map(text).filter(Boolean))] };
}

/** REC-07: the stop criteria every session carries (the same list on every session), in the selected language. */
export function stopCriteria(plan: AnyObj | null | undefined, lang: Lang): string[] {
  for (const d of plan?.exercise?.plans?.[0]?.week ?? [])
    for (const x of d.sessions ?? [])
      if (x.stop_criteria?.criteria) return x.stop_criteria.criteria.map((c: AnyObj) => String((lang === "ar" ? c.ar : c.en) || c.en || ""));
  return [];
}

/** REC-07: medical-review and referral messages the assessment raised (English text from the Agent). */
export function safetyMessages(plan: AnyObj | null | undefined): { status: string; text: string }[] {
  return (plan?.release?.safety?.medical_review ?? []).map((m: AnyObj) => ({ status: String(m.status ?? ""), text: String(m.restriction ?? "") }));
}

const NUTRIENTS: [string, string][] = [
  ["energy_kcal", "kcal"], ["protein_g", "g"], ["carbohydrate_g", "g"], ["total_fat_g", "g"], ["saturated_fat_g", "g"],
  ["fiber_g", "g"], ["total_sugars_g", "g"], ["added_sugars_g", "g"], ["sodium_mg", "mg"], ["potassium_mg", "mg"]];

/** Nutrient rows in a fixed order; null stays null (shown as unknown), nothing is filled in. */
export function nutrientRows(n: AnyObj | null | undefined): { key: string; value: number | null; unit: string }[] {
  return NUTRIENTS.map(([key, unit]) => ({ key, unit, value: typeof n?.[key] === "number" ? n[key] : null }));
}

export type MealRow = { id: string; slot: string; name: string; ingredients: string[]; nutrients: AnyObj | null };
export function mealRows(plan: AnyObj | null | undefined, lang: Lang, index = 0): MealRow[] {
  const day = plan?.food?.plans?.[index];
  return (day?.meals ?? []).map((m: AnyObj) => ({
    id: String(m.meal_id), slot: presentationLabel("slot", String(m.meal_type ?? ""), lang), name: pick(m, lang, "name"),
    ingredients: (m.ingredients ?? []).map((i: AnyObj) =>
      `${pick(i, lang, "name")} · ${i.grams} ${presentationLabel("unit", "g", lang)}${i.portion ? ` (${lang === "ar" ? arabicDisplayText(i.portion_ar || i.portion) : i.portion})` : ""}`),
    nutrients: m.nutrients ?? null }));
}

export function foodDay(plan: AnyObj | null | undefined, index = 0) {
  const day = plan?.food?.plans?.[index];
  return { totals: day?.daily_nutrients ?? null, unknown: (day?.missing_nutrients ?? []) as string[],
           alternatives: Math.max(0, (plan?.food?.plans?.length ?? 0) - 1), status: plan?.food?.status as string | undefined,
           reason: plan?.food?.reason as string | null | undefined };
}

const PENDING = /not_specified_pending_specialist_review/;
export const isPending = (v: unknown) => typeof v === "string" && PENDING.test(v);

export type SessionRow = { day: string; name: string; type: string; minutes: number | null; intensity: string | null; status?: string };
export function exerciseWeek(plan: AnyObj | null | undefined, lang: Lang): { status: string; reason: string | null;
  sessions: SessionRow[]; explanations: string[] } {
  const ex = plan?.exercise ?? {};
  const p = ex.plans?.[0];
  const sessions: SessionRow[] = [];
  for (const d of p?.week ?? [])
    for (const x of d.sessions ?? [])
      sessions.push({ day: lang === "ar" ? (d.day_ar || presentationLabel("day", d.day, lang)) : d.day, name: pick(x, lang, "name"), type: String(x.type ?? ""), ...(x.status ? {status:String(x.status)} : {}),
        minutes: typeof x.duration_min === "number" ? x.duration_min : null,
        intensity: typeof x.intensity === "string" && !isPending(x.intensity) ? presentationLabel("intensity", x.intensity, lang) : null });
  return { status: String(p?.status ?? ex.status ?? "unknown"), reason: (p?.reason ?? ex.reason ?? null) as string | null, sessions,
           explanations: (p?.explanations ?? []).map((e: AnyObj) => lang === "ar" ? arabicDisplayText(String(e.ar || e.en || "")) : userFacingText(String(e.en || ""))) };
}

export function habitRows(plan: AnyObj | null | undefined, lang: Lang): { slot: string; time: string | null; text: string }[] {
  return (plan?.daily_habits?.daily_schedule ?? []).map((h: AnyObj) => ({ slot: presentationLabel("slot", String(h.slot ?? ""), lang), time: h.time ?? null,
    text: pick(h, lang, "action") }));
}

export type WellnessDayKind = "scheduled" | "rest_day" | "unavailable";
/** REC13B (D7): all seven days of the wellness week, each saying what it is: a scheduled focus, a rest and recovery
 * day, or a day whose suggestion is not available (with the reason). A withheld focus is never shown as a rest day and
 * no day is dropped. */
export function wellnessRows(plan: AnyObj | null | undefined, lang: Lang): { day: string; kind: WellnessDayKind; title: string; text: string }[] {
  return (plan?.wellness?.week ?? []).map((d: AnyObj) => {
    const day = lang === "ar" ? (d.day_ar || presentationLabel("day", d.day, lang)) : String(d.day);
    if (d.focus) return { day, kind: (d.day_status === "rest_day" ? "rest_day" : "scheduled") as WellnessDayKind,
      title: pick(d.focus, lang, "title"), text: pick(d.focus, lang, "action") };
    const code = String(d.unavailable_reason?.code ?? "no_eligible_focus");
    return { day, kind: "unavailable" as WellnessDayKind, title: translate("v3.plan.wellnessDay.unavailable"),
      text: translate(`v3.plan.wellnessDay.${code}`, { defaultValue: String((lang === "ar" ? d.unavailable_reason?.ar : d.unavailable_reason?.en) ?? "") }) };
  });
}

export function todayRows(plan: AnyObj | null | undefined, lang: Lang): { slot: string; kind: string; title: string }[] {
  return (plan?.integrated?.daily_plan?.timeline ?? []).filter((t:AnyObj)=>t.kind!=='exercise'||
    (!['postponed_today','withheld','withheld_today'].includes(String(t.status))&&plan?.release?.safety?.exercise_today?.allowed!==false))
    .map((t: AnyObj) => ({ slot: presentationLabel("slot", String(t.slot ?? ""), lang), kind: String(t.kind ?? ""),
    title: pick(t, lang, "title") }));
}

/** The verified wording is English; Arabic users get the Arabic translation (marked pending clinical-language review)
 * with the population and limits in Arabic, or the English wording with a note when no translation exists. */
export function educationText(item: EducationItem, lang: Lang): { text: string; englishOnly: boolean; population: string | null;
  limitations: string | null; translationPending: boolean } {
  if (lang === "ar" && item.statement_ar)
    return { text: item.statement_ar, englishOnly: false, population: item.applicable_population_ar ?? item.applicable_population ?? null,
             limitations: item.limitations_ar ?? null, translationPending: !!item.translation_status };
  return { text: item.statement_en, englishOnly: lang === "ar", population: item.applicable_population ?? null,
           limitations: item.limitations ?? null, translationPending: false };
}

/** The local situation the v3 context actually carried (time period, consented weather, outdoor availability). */
export function situationLine(sit: Record<string, unknown> | null | undefined): string | null {
  if (!sit) return null;
  const parts: string[] = [];
  if (typeof sit.time_of_day === "string") parts.push(translate(`v3.today.time.${sit.time_of_day}`, { defaultValue: sit.time_of_day }));
  if (typeof sit.weather === "string") parts.push(translate(`v3.today.weather.${sit.weather}`, { defaultValue: sit.weather }));
  if (typeof sit.temperature_c === "number") parts.push(`${Math.round(sit.temperature_c)}°C`);
  if (sit.outdoor_available === false) parts.push(translate("v3.today.outdoorNo") + (typeof sit.outdoor_reason === "string"
    ? ` (${translate(`v3.today.outdoorWhy.${sit.outdoor_reason}`, { defaultValue: sit.outdoor_reason })})` : ""));
  if (sit.outdoor_available === true) parts.push(translate("v3.today.outdoorYes") + (sit.daylight === false ? ` (${translate("v3.today.afterDark")})` : ""));
  return parts.length ? parts.join(" · ") : null;
}

/** One research candidate as a short title and explanation in the selected language (names and actions come from the
 * catalog; the explanation names the factors that ranked it: health relevance, nutrient criteria, setting, class). */
export function researchCandidateLine(x: Record<string, any>, lang: Lang): { title: string; why: string } {
  const title = String((lang === "ar" && (x.name_ar || x.action_ar)) || x.name_en || x.action_en || x.candidate_id);
  const parts: string[] = [];
  if (lang === "ar" && x.food_class_ar) parts.push(String(x.food_class_ar));
  else if (x.food_class) parts.push(String(x.food_class).replace(/_/g, " "));
  // REC-01 (B13): a ranking score, never a percentage that could read as a probability of safety or benefit
  if (typeof x.health_relevance === "number") parts.push(`${translate("v3.research.rankScore")} ${x.health_relevance.toFixed(2)}`);
  // REC-01 (B13): what distinguishes this food (its own values within its class), not the user's criterion names
  const ex = x.explanation && typeof x.explanation === "object" ? x.explanation : null;
  const summary = ex ? String((lang === "ar" ? ex.summary_ar : ex.summary_en) || "") : "";
  const crit = x.nutritional_criteria && typeof x.nutritional_criteria === "object" ? Object.keys(x.nutritional_criteria) : [];
  if (summary) parts.push(summary);
  else if (crit.length) parts.push(crit.slice(0, 3).map(k => translate(`v3.nutrients.${k}`, { defaultValue: k })).join(lang === "ar" ? "، " : ", "));
  const setting = x.attributes?.setting;
  if (setting && setting !== "either") parts.push(translate(`v3.profile.settingValue.${setting}`, { defaultValue: setting }));
  if (lang === "ar" && x.action_ar && x.name_ar) parts.unshift(String(x.action_ar));
  else if (lang !== "ar" && x.action_en && x.name_en) parts.unshift(String(x.action_en));
  return { title, why: parts.join(" · ") };
}
