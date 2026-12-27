// REC19: today's view (GET /api/v3/daily), the short daily check-in, and the choice between two sources that disagree.
import { apiRequest } from "./authApi";
import type { Bilingual } from "./v3Api";
import type { Generation } from "../v3/generation";

export type Level = 1 | 2 | 3 | 4 | 5;
export type Because = { input: string; value: unknown; source?: string | null; at?: string | null };
export type Priority = { rank: number; level: Level; topic: string; code: string; title: Bilingual; text: Bilingual | null; because: Because[]; evidence: string[];
  action: { type: string; target?: string | null; field?: string | null; item_id?: string | null } | null; category: string | null };
export type ExerciseState = "not_today" | "needs_reading" | "needs_information" | "done" | "now" | "later" | "no_time_left" | "rest_day" | "no_plan";
export type Reason = { code: string; basis: string; evidence: string[]; text: Bilingual };
export type DailySession = { candidate_id: string; name: Bilingual; minutes?: number; remaining_minutes?: number; setting?: string | null };
export type DailyExercise = { state: ExerciseState; safety: { status: string; max_intensity: string | null }; reasons: Reason[]; minutes?: number;
  slot: { start: string; end: string; start_local: string; end_local: string; place: string; minutes: number } | null;
  alternatives: { start_local: string; end_local: string; place: string }[]; sessions: DailySession[];
  completed?: { done_minutes: number; planned_minutes: number }; next_day?: { day: Bilingual } | null; indoor_alternative?: { name: Bilingual } | null };
export type WeekDay = { date: string; day: Bilingual; minutes: number; sessions: Bilingual[]; state: string; start_local: string | null; end_local: string | null };
export type ConflictOption = { provider: string; source: string; value: number; unit: string };
export type Conflict = { metric: "sleep" | "steps" | "weight"; day: string; options: ConflictOption[] };
export type CheckIn = { date: string; symptoms: string[]; tiredness: string | null; soreness: string | null; stress: string | null };
export type EffectiveValue = { name: string; value: number; unit: string | null; source_kind: "wearable" | "laboratory" | "calculated" | "device" | "manual"; date: string | null;
  reason: "calculated" | "newest_reading" | "only_source"; other_sources: { source_kind: string; value: number; date: string | null }[] };
export type DailyView = { date: string; local_time: string; next_change_at: string; plan_state: "none" | "withheld" | "updating" | "current"; lists_state: string;
  priorities: Priority[]; exercise: DailyExercise; week: { timed: boolean; days: WeekDay[] };
  sleep: { last_night: { minutes: number; stages?: Record<string, number> | null } | null; last_night_state: "recorded" | "conflict" | "not_recorded"; usual_hours: number | null; usual_basis?: string | null };
  heart: { recent: number | null; usual_low: number | null; usual_high: number | null; trend: "above" | "below" | "usual" | null; latest: [string, number] | null; text: Bilingual | null;
    medicine_note: Bilingual | null; session: { average: number; highest: number; readings: number } | null; baseline_days: number };
  activity: { steps_today: number | null; active_minutes_today: number | null; week_minutes: number | null; week_goal_minutes: number };
  nutrition: { next_planned_meal: { label: Bilingual; name: Bilingual; usual_time: string | null } | null; planned_meals: unknown[]; focus: { key: string; text: Bilingual }[]; energy_note: Bilingual };
  measurements_to_update: { key: string; label: Bilingual; section: string }[]; effective_values: EffectiveValue[]; conflicts: Conflict[]; check_in: CheckIn | null;
  stop_criteria: { criteria: (Bilingual & { id: string })[] }; precautions: Bilingual[]; sources: { id: string; title: string; year?: number | null; url?: string | null }[]; limits: Bilingual;
  wearables_connected: boolean; weather_shared: boolean;
  /** REC19-B: what the server is doing for this account now (absent from earlier servers) */
  generation?: Generation | null };

export const getDaily = () => apiRequest<DailyView>("/api/v3/daily");
export type CheckInAnswer = { symptoms: string[]; tiredness?: string | null; soreness?: string | null; stress?: string | null };
export const saveCheckIn = (answer: CheckInAnswer) => apiRequest<CheckIn>("/api/v3/daily/check-in", { method: "PUT", body: JSON.stringify(answer) });
export const clearCheckIn = () => apiRequest("/api/v3/daily/check-in", { method: "DELETE" });
export const chooseSource = (metric: Conflict["metric"], o: Pick<ConflictOption, "provider" | "source">) =>
  apiRequest(`/api/v1/wearables/sources/${metric}`, { method: "PUT", body: JSON.stringify({ provider: o.provider, source: o.source }) });
export const clearSourceChoice = (metric: string) => apiRequest(`/api/v1/wearables/sources/${metric}`, { method: "DELETE" });
