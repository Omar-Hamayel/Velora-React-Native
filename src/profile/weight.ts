// REC19-A: weight goal and safety answers of the Health Profile, without any screen code. The server names are the Agent's names.
export const WEIGHT_GOALS = ["lose", "maintain", "gain"] as const;
export type WeightGoal = (typeof WEIGHT_GOALS)[number];
/** ``unplanned_loss`` is asked the way people understand it; the server keeps the opposite (``weight_loss_intentional``). */
export type ScreenKey = "eating_disorder_screen" | "active_cancer_treatment" | "pregnant_or_breastfeeding" | "frailty" | "unplanned_loss";
export type ScreenAnswer = boolean | "positive" | "negative" | null;
export type WeightScreen = Partial<Record<ScreenKey, ScreenAnswer>>;

/** The questions that apply to this person: pregnancy for women, frailty from 65 years (signed Q17). An unknown sex or age is asked. */
export function screenQuestions(sex?: string | null, age?: number | null): ScreenKey[] {
  return ["active_cancer_treatment", ...(sex === "male" ? [] : ["pregnant_or_breastfeeding" as const]), ...(age != null && age < 65 ? [] : ["frailty" as const]),
    "unplanned_loss", "eating_disorder_screen"];
}
export function screenFromServer(w: Record<string, unknown> | null | undefined): WeightScreen {
  const out: WeightScreen = {}, yes = (k: string) => (typeof w?.[k] === "boolean" ? (w[k] as boolean) : null);
  for (const k of ["active_cancer_treatment", "pregnant_or_breastfeeding", "frailty"] as const) if (yes(k) !== null) out[k] = yes(k);
  if (yes("weight_loss_intentional") !== null) out.unplanned_loss = !yes("weight_loss_intentional");
  if (w?.eating_disorder_screen === "positive" || w?.eating_disorder_screen === "negative") out.eating_disorder_screen = w.eating_disorder_screen;
  return out;
}
/** What is sent: an unanswered question is left out as null, so the server never stores a guess. */
export function screenPayload(s: WeightScreen): Record<string, boolean | string | null> {
  const flag = (k: ScreenKey) => (typeof s[k] === "boolean" ? (s[k] as boolean) : null);
  return { pregnantOrBreastfeeding: flag("pregnant_or_breastfeeding"), activeCancerTreatment: flag("active_cancer_treatment"), frailty: flag("frailty"),
    weightLossIntentional: flag("unplanned_loss") === null ? null : !flag("unplanned_loss"), eatingDisorderScreen: typeof s.eating_disorder_screen === "string" ? s.eating_disorder_screen : null };
}
export function ageOn(birth: string | null | undefined, now = new Date()): number | null {
  const m = /^(\d{4})-(\d\d)-(\d\d)/.exec(birth ?? "");
  if (!m || Number(m[1]) < 1900) return null;
  const a = now.getFullYear() - Number(m[1]);
  return now.getMonth() + 1 < Number(m[2]) || (now.getMonth() + 1 === Number(m[2]) && now.getDate() < Number(m[3])) ? a - 1 : a;
}
