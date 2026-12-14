// REC-12D: pure helpers of the Research profiles screen (no React Native imports, so they are unit-tested). The
// research view runs the complete recommendation engine on fictional research profiles; nothing here is clinical:
// values, statuses, counts and labels all come from the Backend.
import { CATEGORIES, type Category, type ResearchRequest, type ResearchResponse, type TopChoice } from "../api/v3Api";
import { MEASUREMENT_FIELDS, PRE_EXERCISE } from "./inspectorModel";

export type ResearchState = {
  profileId: string; top: TopChoice; values: Record<string, string>; preExercise: boolean;
  conditions: string[] | null; allergies: string; temperature: string; mscoff: string; paid5: string;
  includePlans: boolean;
};

function num(raw: string | undefined): number | null {
  const t = (raw ?? "").trim();
  if (!t) return null;
  const v = Number(t.replace(",", "."));
  return Number.isFinite(v) ? v : null;
}

/** The request: only edited values are sent; an empty field keeps the profile's value; "-" removes a measurement. */
export function buildResearchBody(st: ResearchState): ResearchRequest {
  const measurements: NonNullable<ResearchRequest["measurements"]> = {};
  for (const f of MEASUREMENT_FIELDS) {
    const raw = (st.values[f.name] ?? "").trim();
    if (!raw) continue;
    if (raw === "-") { measurements[f.name] = null; continue; }
    const v = num(raw);
    if (v === null) continue;
    measurements[f.name] = st.preExercise && PRE_EXERCISE.has(f.name)
      ? { value: v, unit: f.unit, context: "pre-exercise", minutes_ago: 10 }
      : { value: v, ...(f.unit ? { unit: f.unit } : {}) };
  }
  const medical: Record<string, unknown> = {};
  if (st.conditions) medical.diagnosed_conditions = st.conditions;
  const allergies = st.allergies.split(",").map(a => a.trim().toLowerCase()).filter(Boolean);
  if (st.allergies.trim()) medical.allergies = allergies;
  const profile: NonNullable<ResearchRequest["profile"]> = {};
  if (Object.keys(medical).length) profile.medical_profile = medical;
  const t = num(st.temperature);
  if (t !== null) profile.environment = { temperature_c: t };
  const q: NonNullable<ResearchRequest["questionnaires"]> = {};
  const m = num(st.mscoff), p = num(st.paid5);
  if (m !== null) q.mscoff_yes = Math.round(m);
  if (p !== null) q.paid5_total = Math.round(p);
  return { profile_id: st.profileId, top: st.top, include_plans: st.includePlans, include_trace: false,
    ...(Object.keys(measurements).length ? { measurements } : {}), ...(Object.keys(profile).length ? { profile } : {}),
    ...(Object.keys(q).length ? { questionnaires: q } : {}) };
}

export type CategoryChange = { category: Category; before: number; after: number; eligibleBefore: number;
  eligibleAfter: number; added: string[]; removed: string[]; experimentalAfter: number };

/** Before-and-after for the same profile: counts per category and which items entered or left the list. */
export function compareRuns(before: ResearchResponse | null, after: ResearchResponse | null): CategoryChange[] {
  if (!before || !after) return [];
  return CATEGORIES.map(category => {
    const b = before.categories[category], a = after.categories[category];
    const names = (c: typeof a) => (c?.items ?? []).map(i => i.name_en);
    const bn = names(b), an = names(a);
    return { category, before: bn.length, after: an.length,
      eligibleBefore: before.counts[category]?.eligible_total ?? 0, eligibleAfter: after.counts[category]?.eligible_total ?? 0,
      added: an.filter(n => !bn.includes(n)), removed: bn.filter(n => !an.includes(n)),
      experimentalAfter: after.counts[category]?.experimental ?? 0 };
  });
}

export function changed(c: CategoryChange): boolean {
  return c.before !== c.after || c.eligibleBefore !== c.eligibleAfter || c.added.length > 0 || c.removed.length > 0;
}

/** Score as the engine returns it (0-1), shown with 2 decimals; it ranks options and is not a measure of benefit. */
export function scoreText(score: number | null | undefined): string {
  return typeof score === "number" && Number.isFinite(score) ? score.toFixed(2) : "-";
}
