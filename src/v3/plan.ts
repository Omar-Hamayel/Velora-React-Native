// Pure helpers that turn the Backend's generated lifestyle plan (Agent generators: MILP meals, FITT-VP exercise,
// daily routine, wellness week, integrated day) and the verified general education into display rows. Nothing clinical
// is computed here: every name, gram amount, minute value and nutrient comes from the response; a value the response
// marks as pending or unknown stays pending or unknown.
import type { EducationItem, PlanResponse } from "../api/v3Api";
import { translate } from "../localization/core";
import { presentationLabel } from "../localization/presentation";
import { arabicDisplayText } from "../localization/catalogArabic";
import { rec13fCatalogText, rec13fHasCatalogLabel } from "../localization/rec13fCatalog";
import { userFacingText } from "../localization/technicalText";

export type Lang = "en" | "ar";
type AnyObj = Record<string, any>;

const pick = (o: AnyObj | null | undefined, lang: Lang, base: string): string => {
  const english = o?.[`${base}_en`] || o?.[base] || "";
  const text = String(lang === "ar" ? rec13fCatalogText(english, o?.[`${base}_ar`] || undefined, lang) ?? "" : english);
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
/** ``why``: the Agent's reason, in the user's language, when it gives one (REC18). */
export type MissingField = { key: string; field: string; section: string; text: string; why?: string | null };
/** REC18: the screen where a missing piece of information is entered. */
export type MissingTarget = "labs" | "date" | "bp" | "profile";
export function missingTarget(m: { key?: string; section: string }): MissingTarget {
  if (m.key === "measurement_date") return "date";
  return m.section === "kidney_labs" || m.section === "lab_results" ? "labs" : m.section === "blood_pressure" ? "bp" : "profile";
}
export function missingField(m: AnyObj, lang: Lang): MissingField {
  return { key: String(m.key), field: String(m.field ?? m.key), section: String(m.section ?? ""), why: (lang === "ar" ? m.reason_ar : m.reason_en) || null,
    text: translate(`v3.plan.missing.${m.key}`, { defaultValue: String((lang === "ar" ? m.ar : m.en) || m.en || m.key) }) };
}
const LAB_ITEMS = /^(serum_potassium|egfr|uacr|hba1c|fasting_glucose|random_glucose|ogtt|ldl|hdl|total_cholesterol|triglycerides|fasting_insulin)$/;
/** REC18: a category's data request -> the field to fill in, or null when no screen can answer it. */
export function requestField(d: AnyObj, lang: Lang): MissingField | null {
  const name = String(d?.item ?? "").split(":")[0].trim(), why = (lang === "ar" ? d?.reason_ar : d?.reason_en) || null;
  const make = (key: string, section: string, text: string): MissingField => ({ key, field: name, section, text, why });
  if (d?.state === "invalid_date") return make("measurement_date", "lab_results", translate("v3.plan.missing.measurement_date"));
  if (LAB_ITEMS.test(name)) return make(name, "lab_results", translate(`v3.measurement.${name}`));
  if (/^(systolic|diastolic)_bp$/.test(name)) return make(name, "blood_pressure", translate("v3.measurement.systolic_bp"));
  if (/^(complete )?medication (list|type)/i.test(name)) return make("medication_list_status", "medications", translate("v3.missing.medicationList"));
  return null;
}
/** REC13B (D1): why a plan component has no content, separated into missing information (with the exact fields and the
 * health-profile section that holds them), a clinical safety restriction, an infeasible plan, a specialist sign-off
 * that withholds it, or another release reason. Uses the Agent's ``availability``; plans stored before REC13B are
 * classified from their status (missing available minutes is recognised from the Agent's reason). */
export function componentAvailability(plan: AnyObj | null | undefined, c: PlanComponent, lang: Lang):
  { state: AvailabilityState; status: string; missing: MissingField[]; reason: string | null; specialists: string[] } | null {
  const r = plan?.release?.components?.[c];
  if (!r) return null;
  const reason = (plan?.[c]?.reason ?? r.reason ?? null) as string | null;
  const field = (m: AnyObj) => missingField(m, lang);
  const a = r.availability as AnyObj | undefined;
  if (a?.state) {
    if (a.state === "generated") return null;
    // REC13D-AM-F: the Agent gives its own bilingual reason for a medicine whose food handling awaits review
    const own = (lang === "ar" ? a.reason_ar : a.reason_en) || a.reason_en;
    return { state: a.state as AvailabilityState, status: String(r.status ?? a.state), missing: (a.missing_information ?? []).map(field),
             reason: a.review_pending && own ? String(own) : reason, specialists: pendingSpecialists(plan, c) };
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

/** REC19-A: answers that would change a part that is already shown (the part never waits for them). */
export function improvingFields(plan: AnyObj | null | undefined, c: PlanComponent, lang: Lang): MissingField[] {
  const a = plan?.release?.components?.[c]?.availability;
  return a?.state === "generated" ? (a.improving_information ?? []).filter((m: AnyObj) => m?.key).map((m: AnyObj) => missingField(m, lang)) : [];
}

export type EnergyView = { rows: { key: string; text: string }[]; reason: string; uncertainty: string };
/** REC19-A: how the energy target of the meal plans was reached: need, change for the goal, target, and why. */
export function energyView(plan: AnyObj | null | undefined, lang: Lang): EnergyView | null {
  const e = plan?.food?.energy_decision;
  if (!e || !plan?.food?.plans?.length) return null;
  const kcal = (v: unknown) => `${Math.round(Number(v)).toLocaleString("en-US")} ${presentationLabel("unit", "kcal", lang)}`;
  const range = (r: unknown) => (Array.isArray(r) && r.length === 2 ? translate("rec19a.energy.range", { low: Math.round(r[0]).toLocaleString("en-US"), high: kcal(r[1]) }) : null);
  const row = (key: string, value: string | null) => (value ? [{ key, text: translate(`rec19a.energy.${key}`, { value }) }] : []);
  const num = (v: unknown) => (typeof v === "number" ? v : null), adj = num(e.adjustment_kcal);
  return { reason: String((lang === "ar" ? e.text_ar : e.text_en) || e.text_en || ""), uncertainty: String((lang === "ar" ? e.uncertainty_ar : e.uncertainty_en) || e.uncertainty_en || ""),
    rows: [...row("maintenance", num(e.maintenance_kcal) !== null ? kcal(e.maintenance_kcal) : range(e.maintenance_range_kcal)),
      ...(adj !== null && adj !== 0 ? row(adj < 0 ? "less" : "more", kcal(Math.abs(adj))) : []),
      ...row("target", num(e.target_kcal) !== null ? kcal(e.target_kcal) : range(e.plan_range_kcal)),
      ...(e.activity_category ? row("activity", translate(`nasemActivity.${String(e.activity_category).replace(/_([a-z])/g, (_, x: string) => x.toUpperCase())}.title`, { defaultValue: String(e.activity_category).replace(/_/g, " ") })) : [])] };
}

/** REC19-A: this week against the long-term target, one line per part, and that later days are planned, not cleared. */
export function weekStructure(plan: AnyObj | null | undefined, lang: Lang): { parts: { key: string; status: string; line: string; text: string }[]; later: string | null } {
  const w = plan?.exercise?.plans?.[0]?.week_structure, own = (o: AnyObj | undefined, k = "") => String((lang === "ar" ? o?.[`${k}ar`] : o?.[`${k}en`]) || o?.[`${k}en`] || "");
  return { later: own(w?.later_days) || null, parts: (w?.parts ?? []).map((p: AnyObj) => ({ key: String(p.part), status: String(p.status), text: own(p, "text_"),
    line: translate(`rec19a.week.${p.part === "strength" ? "strength" : "aerobic"}`, { now: p.this_week, target: p.long_term_target }) })) };
}

/** REC19-A: where two parts of the plan pull in different directions, and why. */
export function tradeOffs(plan: AnyObj | null | undefined, lang: Lang): string[] {
  return (plan?.release?.final_validation?.cross_consistency?.trade_offs ?? []).map((n: AnyObj) => String((lang === "ar" ? n.text_ar : n.text_en) || n.text_en || "")).filter(Boolean);
}

/** REC13C (signed Q17): the meal plan's energy estimate spans all four NASEM activity categories because the explicit
 * physical activity question is not answered (the Agent asks for it with relationship ENERGY-PAL-UNKNOWN). */
export function energyActivityUnknown(plan: AnyObj | null | undefined): boolean {
  const food = plan?.food;
  if (!food?.plans?.length) return false;
  if ((food.information_requests ?? []).some((r: AnyObj) => r?.relationship === "ENERGY-PAL-UNKNOWN")) return true;
  return food.plans[0]?.energy_target?.pal_recorded === false && !food.plans[0]?.energy_target?.pal_source;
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
function mealName(meal: AnyObj, lang: Lang): string {
  const ingredients = meal.ingredients;
  return lang === 'ar' && Array.isArray(ingredients) && ingredients.length > 0 && ingredients.every(i => rec13fHasCatalogLabel(i.name_en))
    ? ingredients.map(i => rec13fCatalogText(i.name_en, i.name_ar, lang)).join(' + ') : pick(meal, lang, 'name');
}
export function mealRows(plan: AnyObj | null | undefined, lang: Lang, index = 0): MealRow[] {
  const day = plan?.food?.plans?.[index];
  return (day?.meals ?? []).map((m: AnyObj) => ({
    id: String(m.meal_id), slot: presentationLabel("slot", String(m.meal_type ?? ""), lang), name: mealName(m, lang),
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

/** REC13D-AM Part 2: medication-food notes of a daily meal plan (bilingual text from the Agent's knowledge base). */
export function medicationFoodNotes(plan: AnyObj | null | undefined, lang: Lang, index = 0): string[] {
  const notes = (plan?.food?.plans?.[index]?.medication_food?.notes ?? []) as AnyObj[];
  return [...new Set(notes.map(n => String((lang === "ar" ? n?.ar : n?.en) || n?.en || "")).filter(Boolean))];
}

/** REC18: what the Agent says about a daily plan: less than ideal points, medicine-related reporting, fewer alternatives. */
export function planNotes(plan: AnyObj | null | undefined, lang: Lang, index = 0): string[] {
  const p = plan?.food?.plans?.[index] ?? {}, a = plan?.food?.alternatives ?? {};
  const text = (n: AnyObj, base = "") => String((lang === "ar" ? n[`${base}ar`] : n[`${base}en`]) || n[`${base}en`] || "");
  return [...new Set([...(p.quality_notes ?? []).map((n: AnyObj) => text(n)), ...(p.nutrition_notes ?? []).map((n: AnyObj) => text(n, "text_")),
    a.reason_en ? text(a, "reason_") : ""].filter(Boolean))] as string[];
}
/** REC18: today's exercise permission next to the weekly plan, and what happened to each activity the user asked for. */
export function weekNotes(plan: AnyObj | null | undefined, lang: Lang): { today: string | null; allowed: boolean; preferences: string[] } {
  const w = plan?.integrated?.weekly_plan ?? {}, text = (n: AnyObj) => String((lang === "ar" ? n?.ar : n?.en) || n?.en || "");
  return { today: text(w.today) || null, allowed: w.today?.allowed !== false, preferences: (w.preference_notes ?? []).map(text).filter(Boolean) };
}

const PENDING = /not_specified_pending_specialist_review/;
export const isPending = (v: unknown) => typeof v === "string" && PENDING.test(v);

export type SessionRow = { day: string; name: string; type: string; minutes: number | null; intensity: string | null; status?: string; dayTotal?: number };
export function exerciseWeek(plan: AnyObj | null | undefined, lang: Lang): { status: string; reason: string | null;
  sessions: SessionRow[]; explanations: string[] } {
  const ex = plan?.exercise ?? {};
  const p = ex.plans?.[0];
  const sessions: SessionRow[] = [];
  for (const d of p?.week ?? []) {
    const rows = d.sessions ?? [];
    // REC13E: the whole time the day takes, with one warm-up and cool-down (shown once, on the last session of the day)
    const total = typeof d.total_min === "number" && d.total_min > 0 ? d.total_min : null;
    rows.forEach((x: AnyObj, i: number) =>
      sessions.push({ day: lang === "ar" ? (d.day_ar || presentationLabel("day", d.day, lang)) : d.day, name: pick(x, lang, "name"), type: String(x.type ?? ""), ...(x.status ? {status:String(x.status)} : {}),
        minutes: typeof x.duration_min === "number" ? x.duration_min : null,
        intensity: typeof x.intensity === "string" && !isPending(x.intensity) ? presentationLabel("intensity", x.intensity, lang) : null,
        ...(total !== null && i === rows.length - 1 ? { dayTotal: total } : {}) }));
  }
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
  const meals = new Map<string, string>((plan?.food?.plans ?? []).flatMap((d: AnyObj) => (d.meals ?? []).map((m: AnyObj) => [m.meal_id, mealName(m, lang)])));
  return (plan?.integrated?.daily_plan?.timeline ?? []).filter((t:AnyObj)=>t.kind!=='exercise'||
    (!['postponed_today','withheld','withheld_today'].includes(String(t.status))&&plan?.release?.safety?.exercise_today?.allowed!==false))
    .map((t: AnyObj) => ({ slot: presentationLabel("slot", String(t.slot ?? ""), lang), kind: String(t.kind ?? ""),
    title: lang === 'ar' && t.kind === 'meal' && meals.has(t.item_id) ? meals.get(t.item_id)! : pick(t, lang, "title") }));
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
