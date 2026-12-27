// REC19: what the Today section shows, as pure functions over GET /api/v3/daily. Every text comes from the server's decision or
// from the translations; no health value is calculated here, and an unknown code is left out instead of being shown.
import { i18n, translate } from "../localization/core";
import { timeLabel } from "../v3/timing";
import type { Bilingual } from "../api/v3Api";
import type { Because, DailyView, ExerciseState, Level, Priority, Reason } from "../api/dailyApi";
import type { MissingField } from "../v3/plan";
import type { IconName, Tone } from "../v3/ui";
import { generationFailed } from "../v3/generation";

export type Lang = "en" | "ar";
/** Readings and dates keep their own left-to-right order inside Arabic text; without the isolates "186/122 mmHg, 2026-12-26" is shown in pieces. The joiners keep a date on one line. */
export const readable = (text: string) => text.replace(/\d+\/\d+(?: mmHg)?|\d{4}-\d{2}-\d{2}/g, m => `\u2066${m.replace(/-/g, "\u2060-\u2060").replace(" ", "\u00a0")}\u2069`);
export const say = (b: Bilingual | null | undefined, lang: Lang): string => (b ? (lang === "ar" ? readable(b.ar || b.en || "") : b.en) || "" : "");
const t = (k: string, o?: Record<string, unknown>) => translate("rec19." + k, o);
const known = (k: string) => i18n.exists("rec19." + k);

export const LEVEL_TONE: Record<Level, Tone> = { 1: "red", 2: "amber", 3: "blue", 4: "teal", 5: "gray" };
export function priorityIcon(p: Priority): IconName {
  if (p.level === 1) return "alert-circle";
  if (p.topic.startsWith("conflict")) return "git-compare-outline";
  if (p.topic.startsWith("missing")) return "create-outline";
  if (p.topic === "medicine_food") return "medkit-outline";
  return p.category === "food" ? "nutrition-outline" : p.category === "exercise" ? "walk-outline" : p.category === "wellness" ? "leaf-outline" : "repeat-outline";
}

/** The answer depends on the time of day. After its own end (plus a short grace) it is no longer shown as current. */
export const GRACE_MS = 5 * 60 * 1000;
export const expired = (v: DailyView, now = Date.now()) => now > Date.parse(v.next_change_at) + GRACE_MS;
export const UPDATING_RETRY_MS = [8000, 20000, 45000];
const outdated = (v: DailyView | null) => v?.plan_state === "updating" || v?.lists_state === "updating";
/** REC19-B: new recommendations are needed and the server could not make them; it is not "updating" any more. */
export const updateFailed = (v: DailyView | null) => outdated(v) && generationFailed(v?.generation);
export const isUpdating = (v: DailyView | null) => outdated(v) && !updateFailed(v);
/** When to ask again: soon while the server prepares new recommendations, otherwise when the answer can change by time. */
export function nextLoadDelay(v: DailyView, tries: number, now = Date.now()): number {
  if (isUpdating(v) && tries < UPDATING_RETRY_MS.length) return UPDATING_RETRY_MS[tries];
  return Math.min(60 * 60000, Math.max(60000, Date.parse(v.next_change_at) - now + 1000));
}

export type ExerciseView = { state: ExerciseState | "outdated"; title: string; tone: Tone; time: string | null; place: string | null; sessions: string[]; reasons: Reason[]; note: string | null };
const TONE: Record<ExerciseState, Tone> = { not_today: "red", needs_reading: "amber", needs_information: "blue", done: "green", now: "green", later: "teal", no_time_left: "gray", rest_day: "gray", no_plan: "gray" };
export const slotTime = (o: { start_local: string; end_local: string }, lang: Lang, hour12: boolean) =>
  t("exercise.time", { start: timeLabel(o.start_local, lang, hour12), end: timeLabel(o.end_local, lang, hour12) });
export function exerciseView(v: DailyView, lang: Lang, hour12: boolean, now = Date.now()): ExerciseView {
  const x = v.exercise;
  if (expired(v, now)) return { state: "outdated", title: t("exercise.outdated"), tone: "gray", time: null, place: null, sessions: [], reasons: [], note: null };
  const minutes = (n: number) => t("minutes", { n });
  const waiting = x.state === "no_plan" && v.plan_state === "updating", failed = waiting && updateFailed(v);
  return { state: x.state, title: failed ? t("exercise.failed") : waiting ? t("exercise.preparing") : x.state === "no_plan" && v.plan_state === "withheld" ? t("exercise.withheld") : t(`exercise.${x.state}`), tone: TONE[x.state],
    time: x.slot ? slotTime(x.slot, lang, hour12) : null,
    place: x.slot && known(`place.${x.slot.place}`) ? t(`place.${x.slot.place}`) : null,
    sessions: x.sessions.map(s => `${say(s.name, lang)} · ${minutes(s.remaining_minutes ?? s.minutes ?? 0)}`),
    reasons: x.reasons,
    note: x.next_day && ["done", "rest_day", "no_time_left"].includes(x.state) ? t("exercise.next", { day: say(x.next_day.day, lang) }) : null };
}

export const hoursText = (minutes: number) => { const h = Math.floor(minutes / 60), m = Math.round(minutes % 60); return m ? t("hoursMinutes", { h, m }) : t("hours", { h }); };

export type DayRow = { key: "food" | "sleep" | "movement" | "heart"; icon: IconName; title: string; value: string; detail: string | null };
export function dayRows(v: DailyView, lang: Lang, hour12: boolean): DayRow[] {
  const rows: DayRow[] = [], n = v.nutrition, sl = v.sleep, a = v.activity, h = v.heart;
  const meal = n.next_planned_meal;
  if (meal || n.focus.length) rows.push({ key: "food", icon: "nutrition-outline", title: t("day.food"),
    value: meal ? t("day.nextMeal", { meal: say(meal.label, lang), name: say(meal.name, lang) }) : say(n.focus[0].text, lang), detail: meal && n.focus.length ? say(n.focus[0].text, lang) : null });
  const usual = sl.usual_hours ? t("day.usualSleep", { value: hoursText(Math.round(sl.usual_hours * 60)) }) : null;
  if (sl.last_night || sl.last_night_state === "conflict" || usual) rows.push({ key: "sleep", icon: "moon-outline", title: t("day.sleep"),
    value: sl.last_night ? t("day.lastNight", { value: hoursText(sl.last_night.minutes) }) : sl.last_night_state === "conflict" ? t("day.sleepConflict") : t("day.sleepMissing"), detail: usual });
  if (a.week_minutes != null || a.steps_today != null) rows.push({ key: "movement", icon: "footsteps-outline", title: t("day.movement"),
    value: a.week_minutes != null ? t("day.week", { done: Math.round(a.week_minutes), goal: a.week_goal_minutes }) : t("day.steps", { n: Math.round(a.steps_today!).toLocaleString(lang) }),
    detail: a.week_minutes != null && a.steps_today != null ? t("day.steps", { n: Math.round(a.steps_today).toLocaleString(lang) }) : null });
  if (h.latest) rows.push({ key: "heart", icon: "pulse-outline", title: t("day.heart"), value: h.recent != null ? t("day.heartWeek", { n: h.recent }) : t("day.heartLatest", { n: h.latest[1] }), detail: say(h.text, lang) || null });
  return rows;
}

/** One line for each fact that caused an item, in the user's words; a fact without a translation is left out. */
export function becauseLines(items: Because[], hour12: boolean, lang: Lang): string[] {
  const out: string[] = [];
  for (const b of items) {
    const v = b.value;
    let line: string | null = null;
    if (b.input === "bedtime" && typeof v === "string") line = t("because.bedtime", { value: timeLabel(v, lang, hour12) });
    else if (b.input === "last_night_minutes" && typeof v === "number") line = t("because.last_night_minutes", { value: hoursText(v) });
    else if (b.input === "temperature_c" && typeof v === "number") line = t("because.temperature_c", { value: Math.round(v) });
    else if (b.input === "free_time" && typeof v === "string") line = known(`because.free_time_${b.source}`) ? t(`because.free_time_${b.source}`) : null;
    else if (known(`because.${b.input}`)) line = t(`because.${b.input}`);
    else if (b.source && known(`becauseSource.${b.source}`)) line = t(`becauseSource.${b.source}`);
    if (line && !out.includes(line)) out.push(line);
  }
  return out;
}

export const openTarget = (p: Priority): MissingField | null => (p.action?.type === "open_profile"
  ? { key: p.code, field: p.action.field ?? p.code, section: p.action.target ?? "", text: "", why: null } : null);

// ------------------------------------------------------------------------------------------------ check-in
export const SYMPTOMS = ["chest_pain", "chest_pressure", "fainting", "near_fainting", "severe_breathlessness", "confusion", "unusual_shortness_of_breath", "palpitations", "dizziness",
  "unwell", "nausea", "vomiting", "abdominal_pain", "dehydrated", "severe_joint_pain", "new_muscle_pain", "new_muscle_weakness", "dark_urine", "new_foot_blister_or_wound"] as const;
export const FEELING = ["none", "some", "strong"] as const;
export const STRESS = ["low", "moderate", "high"] as const;

// ------------------------------------------------------------------------------------------------ availability
export type TimeWindow = { day: number; start: string; end: string };
/** The stored answers (server keys). A missing key means "not answered". */
export type Schedule = { available_windows?: TimeWindow[]; preferred_time?: string; bedtime?: string; wake_time?: string; work_start?: string; work_end?: string; work_days?: number[]; meal_times?: Record<string, string> };
export const DAYS = [6, 0, 1, 2, 3, 4, 5];          // shown from Sunday; 0 = Monday, as on the server
export const MEALS = ["breakfast", "lunch", "dinner"] as const;
const minute = (s: string) => { const m = /^(\d\d):(\d\d)$/.exec(s); return m ? +m[1] * 60 + +m[2] : NaN; };
/** The first problem of the typed schedule, as a translation key, or null. The server checks the same rules again. */
export function scheduleProblem(s: Schedule): string | null {
  const w = s.available_windows ?? [];
  for (const x of w) {
    const a = minute(x.start), b = x.end === "24:00" ? 1440 : minute(x.end);
    if (Number.isNaN(a) || Number.isNaN(b)) return "windowTimes";
    if (b - a < 10) return "windowOrder";
    if (w.some(y => y !== x && y.day === x.day && minute(y.start) >= a && minute(y.start) < b)) return "windowOverlap";
  }
  if (s.bedtime && s.bedtime === s.wake_time) return "sleepTimes";
  if (!!s.work_start !== !!s.work_end) return "workBoth";
  if (s.work_start && s.work_end && minute(s.work_end) <= minute(s.work_start)) return "workOrder";
  return null;
}
/** The request body (camelCase DTO); empty answers are left out so that they are cleared on the server. */
export function schedulePayload(s: Schedule) {
  const meals = Object.fromEntries(Object.entries(s.meal_times ?? {}).filter(([, v]) => !!v));
  return { ...(s.available_windows?.length && { availableWindows: s.available_windows }), ...(s.preferred_time && { preferredTime: s.preferred_time }), ...(s.bedtime && { bedtime: s.bedtime }),
    ...(s.wake_time && { wakeTime: s.wake_time }), ...(s.work_start && s.work_end && { workStart: s.work_start, workEnd: s.work_end, ...(s.work_days?.length && { workDays: s.work_days }) }),
    ...(Object.keys(meals).length && { mealTimes: meals }) };
}

// ------------------------------------------------------------------------------------------------ optional import
/** A connected app's weight to offer for the profile: a plausible reading of the last 30 days that differs visibly from the
 * profile and was not answered yet. The offer is the exact reading, so a newer reading may be offered again. */
export function importOffer(w: { value: number | null; end: string; provider: string; ageHours: number } | null | undefined, profileKg: number | null, answered: string | null): { value: number; id: string } | null {
  if (!w || w.value == null || profileKg == null || w.value < 20 || w.value > 350 || w.ageHours > 720 || w.ageHours < 0) return null;
  const value = Math.round(w.value * 10) / 10, id = `${w.provider}|${w.end}|${value}`;
  return Math.abs(value - profileKg) < 0.5 || id === answered ? null : { value, id };
}
