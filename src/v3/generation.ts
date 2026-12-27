// REC19-B: what the app says while the server prepares a plan. The server names the state; the app never guesses that work is
// going on, and never shows a plan of an earlier health record in the meantime.
import { translate } from "../localization/core";

export type LaneState = "idle" | "waiting" | "running" | "retrying" | "failed";
export type Generation = { lists: LaneState; plan: LaneState; superseded: boolean; since?: string | null };
export type PlanWait = "waiting" | "running" | "retrying" | "superseded" | "failed";

/** null when nothing is being prepared (the plan on screen, if any, is the current one). */
export function planWait(status: string | null | undefined, g: Generation | null | undefined): PlanWait | null {
  if (status === "generation_failed") return "failed";
  if (status !== "generating") return null;
  if (g?.superseded) return "superseded";
  return g?.plan === "retrying" || g?.lists === "retrying" ? "retrying" : g?.plan === "running" ? "running" : "waiting";
}
export const planWaitText = (w: PlanWait) => translate(`rec19.generation.${w}`);

/** The last try failed and nothing is running or waiting any more: saying "updating" would be wrong. */
export const generationFailed = (g: Generation | null | undefined) => !!g && [g.lists, g.plan].includes("failed") && ![g.lists, g.plan].some(x => x === "waiting" || x === "running" || x === "retrying");

export const PLAN_POLL_MS = 2500;
/** How long one screen keeps asking. The server goes on without it; the next visit continues from its state. */
export const PLAN_WAIT_MS = 5 * 60 * 1000;
