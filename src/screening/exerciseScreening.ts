// ExerciseSafetyScreeningV1: pure, UI-independent model for the Exercise Safety Check.
// New symptom/medication answers are never pre-selected. An existing canonical diagnosed T2D entry may
// populate the visible history fact for a NEW reviewed submission. A blank is NEVER sent as "no"; "Not sure" is
// "unknown". Drafts live in memory only (no AsyncStorage: health answers are not persisted on the device).

export type TriAnswer = "yes" | "no" | "unknown";
export type Intensity = "light" | "moderate" | "vigorous" | "unknown";
export type MobilitySite = "lower_limb" | "upper_limb" | "back" | "balance" | "other";
export type SelfReportedClearanceStatus = "unknown" | "pending" | "reported_cleared";
export type AccountGender = "male" | "female";

export const SCHEMA_VERSION = "exercise-safety-screening-v1";
export const SYMPTOM_KEYS = [
  "chestPain", "unusualShortnessOfBreath", "dizzinessOrFainting", "palpitations", "otherWarningSymptoms",
  "breathlessnessLyingDown", "ankleSwelling", "legPainWhenWalking", "knownHeartMurmur", "unusualFatigueWithUsualActivities",
] as const;
export type SymptomKey = (typeof SYMPTOM_KEYS)[number];
export const HISTORY_KEYS = ["knownCardiovascularDisease", "knownRenalDisease", "knownMetabolicDisease"] as const;
export type HistoryKey = (typeof HISTORY_KEYS)[number];
export const MOBILITY_SITES: MobilitySite[] = ["lower_limb", "upper_limb", "back", "balance", "other"];

export type Section = "symptoms" | "history" | "pregnancy" | "exercise" | "limitations" | "clearance" | "review";

/** null = not answered yet. A number field may also be "unknown" (Not sure). */
export type Draft = {
  symptoms: Record<SymptomKey, TriAnswer | null>;
  history: Record<HistoryKey, TriAnswer | null>;
  insulinOrInsulinSecretagogue: TriAnswer | null;
  pregnancyStatus: TriAnswer | null;
  currentlyExercising: TriAnswer | null;
  exerciseDaysPerWeek: number | "unknown" | null;
  exerciseMinutesPerSession: number | "unknown" | null;
  usualExerciseIntensity: Intensity | null;
  regularForAtLeast3Months: TriAnswer | null;
  jointOrMobilityLimitations: TriAnswer | null;
  mobilityLimitationSites: MobilitySite[];
  exerciseRestrictionsReported: TriAnswer | null;
  selfReportedClearance: SelfReportedClearanceStatus | null;
};

export type SubmitExerciseScreening = {
  schemaVersion: string;
  basedOnScreeningId: string | null;
  symptoms: Record<SymptomKey, TriAnswer>;
  knownCardiovascularDisease: TriAnswer;
  knownRenalDisease: TriAnswer;
  knownMetabolicDisease: TriAnswer;
  insulinOrInsulinSecretagogue?: TriAnswer;
  pregnancyStatus: TriAnswer | "not_asked";
  currentlyExercising: TriAnswer;
  exerciseDaysPerWeek: number | null;
  exerciseMinutesPerSession: number | null;
  usualExerciseIntensity: Intensity;
  regularForAtLeast3Months: TriAnswer;
  jointOrMobilityLimitations: TriAnswer;
  mobilityLimitationSites: MobilitySite[];
  exerciseRestrictionsReported: TriAnswer;
  selfReportedClearance: { status: SelfReportedClearanceStatus; date: string | null; scope: string | null };
};

export type ExerciseScreening = SubmitExerciseScreening & {
  screeningId: string;
  answeredAtUtc: string;
  submittedAtUtc: string;
  supersedesScreeningId: string | null;
  conditionsAtScreening: string[];
};

export type ExerciseScreeningStatus = {
  hasScreening: boolean;
  currentScreeningId: string | null;
  answeredAtUtc: string | null;
  completeness: "not_collected" | "incomplete" | "conflicting" | "complete" | "chain_inconsistent";
  missingFields: string[];
  conflicts: string[];
  rescreenRequired: boolean;
  rescreenReasons: string[];
  freshness: string;
  concerningSymptomsReported: boolean;
  chainConsistent: boolean;
  exerciseRecommendationsAvailable: boolean;
  exerciseRecommendationsUnavailableReason: string;
};

export function emptyDraft(): Draft {
  return {
    symptoms: Object.fromEntries(SYMPTOM_KEYS.map(k => [k, null])) as Record<SymptomKey, null>,
    history: Object.fromEntries(HISTORY_KEYS.map(k => [k, null])) as Record<HistoryKey, null>,
    insulinOrInsulinSecretagogue:null,
    pregnancyStatus: null, currentlyExercising: null, exerciseDaysPerWeek: null, exerciseMinutesPerSession: null,
    usualExerciseIntensity: null, regularForAtLeast3Months: null, jointOrMobilityLimitations: null,
    mobilityLimitationSites: [], exerciseRestrictionsReported: null, selfReportedClearance: null,
  };
}

export function draftForConditions(conditions:readonly string[]):Draft {
  const draft=emptyDraft();
  if(conditions.includes("type_2_diabetes"))draft.history.knownMetabolicDisease="yes";
  return draft;
}

/** Sections shown to this user. The pregnancy section is shown only for female accounts. */
export function sectionsFor(gender: AccountGender): Section[] {
  return ["symptoms", "history", ...(gender === "female" ? ["pregnancy" as const] : []),
    "exercise", "limitations", "clearance", "review"];
}

/** Item keys of a section that still need an answer ("Not sure" counts as an answer; null does not). */
export function unanswered(draft: Draft, section: Section): string[] {
  switch (section) {
    case "symptoms": return SYMPTOM_KEYS.filter(k => draft.symptoms[k] === null);
    case "history": return [...HISTORY_KEYS.filter(k => draft.history[k] === null),
      ...(draft.history.knownMetabolicDisease==="yes" && draft.insulinOrInsulinSecretagogue===null ? ["insulinOrInsulinSecretagogue"] : [])];
    case "pregnancy": return draft.pregnancyStatus === null ? ["pregnancyStatus"] : [];
    case "exercise": {
      if (draft.currentlyExercising === null) return ["currentlyExercising"];
      if (draft.currentlyExercising !== "yes") return [];
      const out: string[] = [];
      if (draft.exerciseDaysPerWeek === null) out.push("exerciseDaysPerWeek");
      if (draft.exerciseMinutesPerSession === null) out.push("exerciseMinutesPerSession");
      if (draft.usualExerciseIntensity === null) out.push("usualExerciseIntensity");
      if (draft.regularForAtLeast3Months === null) out.push("regularForAtLeast3Months");
      return out;
    }
    case "limitations": {
      const out: string[] = [];
      if (draft.jointOrMobilityLimitations === null) out.push("jointOrMobilityLimitations");
      if (draft.exerciseRestrictionsReported === null) out.push("exerciseRestrictionsReported");
      return out;
    }
    case "clearance": return draft.selfReportedClearance === null ? ["selfReportedClearance"] : [];
    case "review": return [];
  }
}

export function canSubmit(draft: Draft, gender: AccountGender): boolean {
  return sectionsFor(gender).every(s => unanswered(draft, s).length === 0);
}

export function hasConcerningSymptom(draft: Draft): boolean {
  return SYMPTOM_KEYS.some(k => draft.symptoms[k] === "yes");
}

function inRange(v: number | "unknown" | null, max: number): number | null {
  if (v === null || v === "unknown") return null;
  if (!Number.isInteger(v) || v < 0 || v > max) throw new Error("Value out of range.");
  return v;
}

/**
 * Builds the request. Throws if any item is unanswered: a blank is never converted to "no".
 * Follow-up exercise items are sent as null/"unknown" when the user is not currently exercising.
 */
export function buildSubmitRequest(draft: Draft, gender: AccountGender, basedOnScreeningId: string | null): SubmitExerciseScreening {
  if (!canSubmit(draft, gender)) throw new Error("Every question needs an answer (Not sure is allowed).");
  const exercising = draft.currentlyExercising === "yes";
  const sites = draft.jointOrMobilityLimitations === "yes" ? [...new Set(draft.mobilityLimitationSites)] : [];
  return {
    schemaVersion: SCHEMA_VERSION,
    basedOnScreeningId,
    symptoms: { ...draft.symptoms } as Record<SymptomKey, TriAnswer>,
    knownCardiovascularDisease: draft.history.knownCardiovascularDisease!,
    knownRenalDisease: draft.history.knownRenalDisease!,
    knownMetabolicDisease: draft.history.knownMetabolicDisease!,
    ...(draft.history.knownMetabolicDisease==="yes" && draft.insulinOrInsulinSecretagogue!==null ?
      {insulinOrInsulinSecretagogue:draft.insulinOrInsulinSecretagogue} : {}),
    pregnancyStatus: gender === "female" ? draft.pregnancyStatus! : "not_asked",
    currentlyExercising: draft.currentlyExercising!,
    exerciseDaysPerWeek: exercising ? inRange(draft.exerciseDaysPerWeek, 7) : null,
    exerciseMinutesPerSession: exercising ? inRange(draft.exerciseMinutesPerSession, 600) : null,
    usualExerciseIntensity: exercising ? draft.usualExerciseIntensity! : "unknown",
    regularForAtLeast3Months: exercising ? draft.regularForAtLeast3Months! : "unknown",
    jointOrMobilityLimitations: draft.jointOrMobilityLimitations!,
    mobilityLimitationSites: sites,
    exerciseRestrictionsReported: draft.exerciseRestrictionsReported!,
    selfReportedClearance: { status: draft.selfReportedClearance!, date: null, scope: null },
  };
}

/**
 * Idempotency key for one submission attempt (reused on retry). Uses crypto.randomUUID when the runtime has it;
 * otherwise a timestamp + random fallback (sufficient for de-duplicating retries; not a security token).
 * expo-crypto is NOT installed (dependency approval pending).
 */
export function makeIdempotencyKey(random: () => number = Math.random): string {
  const uuid = (globalThis as { crypto?: { randomUUID?: () => string } }).crypto?.randomUUID?.();
  if (uuid && /^[A-Za-z0-9-]{16,64}$/.test(uuid)) return uuid;
  const part = () => Math.floor(random() * 0x100000000).toString(36).padStart(7, "0");
  return `ess-${Date.now().toString(36)}-${part()}-${part()}`;
}
