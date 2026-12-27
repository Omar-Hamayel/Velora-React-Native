// STEP 5E: client for the Backend /api/v3 endpoints (direct recommendation engine, food camera, meals,
// recommendation health profile). The app never calls the Python services directly.
import { PLAN_POLL_MS, PLAN_WAIT_MS, type Generation } from "../v3/generation";
import { ApiError, apiBaseUrl, apiRequest, getAuthToken } from "./authApi";
import { translate } from "./v3Errors";
import { debugErrors, describeFailure, parseBody } from "./errorText";

export type Category = "food" | "exercise" | "daily_habits" | "wellness";
export const CATEGORIES: Category[] = ["food", "exercise", "daily_habits", "wellness"];

export type Bilingual = { en?: string | null; ar?: string | null };
export type Restriction = { code?: string; text_en?: string; text_ar?: string };
export type FittField = { value: unknown; status?: string; bound?: string | null; origin?: unknown };

export type RecommendationItem = {
  id: string; candidate_id: string; category: Category;
  name_en: string; name_ar?: string | null; description_en?: string | null; description_ar?: string | null;
  eligibility_status: string; rank: number; ranking_score: number; ranking_score_meaning: string;
  review_status: string; test_only: boolean;
  restrictions?: Restriction[] | null; missing_information?: string[] | null;
  personal_reasons?: Bilingual[]; status_note?: Bilingual[]; rule_explanations?: Bilingual[];
  measurement_explanations?: Bilingual[]; evidence?: Bilingual[]; nutrient_explanations?: Bilingual[];
  energy_cost?: Bilingual[];
  fitt_vp?: Record<string, FittField> | null; met?: { range?: number[] | null } | null;
  contraindications?: { rule_id: string; restrictions?: Restriction[] }[] | null;
  medical_clearance?: { user_status?: string; required_by_rule?: string[] } | null;
  food?: { unknown_nutrients?: string[] | null; variant_choice_required?: boolean | null;
           alternatives?: { candidate_id: string; name_en: string }[] | null } | null;
  /** REC-08: "modified" (changed for today) or "allowed"; stop criteria and effort for exercise. */
  today_status?: string | null;
  exercise_safety?: { intensity_band?: string | null; perceived_exertion?: { borg?: string; talk?: string } | null;
                      stop_criteria?: { criteria?: (Bilingual & { id?: string; tier?: number })[] } | null } | null;
  /** REC-12B: recorded conditions and stored measurements the item relates to; habit or wellness timing */
  targeted_conditions?: string[] | null;
  relevant_measurements?: { name: string; value: number; unit: string; date?: string | null; source?: string; status?: string }[] | null;
  guidance?: { family?: string | null; timing?: string | null; statement_type?: string | null } | null;
};

export type TodaySafety = { status: string; allowed: boolean; max_intensity?: string | null;
                            messages?: (Bilingual & { question?: string; status?: string })[] };

export type CategoryResult = {
  status: "recommendations_available" | "information_required" | "medical_review_required" | "no_approved_recommendation"
    | "withheld_test_only" | string;
  reason?: string | null; data_requests?: { item: string }[]; items: RecommendationItem[];
  /** REC-08 production direct recommendations */
  release_label?: string | null; safety_today?: TodaySafety | null;
  withheld_because?: { type: string; specialist?: string; questions?: string[] }[] | null;
  pending_specialist?: { type: string; specialist?: string }[] | null;
  /** REC-12B: candidates that passed screening (eligible_total) of which ``returned`` are shown; catalog size apart */
  eligible_total?: number | null; returned?: number | null; catalog_size?: number | null;
  /** REC-12B: shown in validated English while the Arabic clinical text awaits validation (Q20) */
  language_notice?: { type: string; question?: string; language?: string } | null;
  /** REC19-A: what each saved result does in this list */
  result_uses?: { measurement: string; value?: number | null; unit?: string | null; code?: string; changes_order?: boolean; checked_before_exercise?: boolean; text_en?: string; text_ar?: string }[] | null;
};

export type RecommendationsResponse = {
  transient?: boolean;
  testing_deployment?: boolean;
  run_id: string; requested_at: string; cached: boolean; mode: string; test_only: boolean; withheld: boolean;
  clinical_rule_version: string; approved_rule_count: number; context_warnings: string[];
  categories: Partial<Record<Category, CategoryResult>>; disclaimer: string;
  /** Local facts the context carried: time period and, with consent, weather and outdoor availability. */
  situation?: Record<string, unknown> | null;
  /** REC-08: today's exercise safety decision, delivered even when exercise is withheld. */
  safety?: { exercise_today?: TodaySafety | null } | null;
};

export function getRecommendationsV3(categories: Category[] = CATEGORIES, refresh = false): Promise<RecommendationsResponse> {
  return generationRead(retry => {
    const q = new URLSearchParams({ categories: categories.join(","), ...(refresh && !retry ? { refresh: "true" } : {}) });
    return apiRequest(`/api/v3/recommendations?${q.toString()}`);
  });
}

// Another request can own the per-account generation lock (for example the automatic refresh after a saved value). Its
// result is read as soon as it is ready: REC18 keeps waiting up to the time one generation may take, instead of failing
// after one retry. Never force another generation on retry, retry other errors, or switch to a different account.
const GENERATION_WAIT_MS = 120000;
async function generationRead<T>(read: (retry: boolean) => Promise<T>): Promise<T> {
  const session=getAuthToken();
  const until=Date.now()+GENERATION_WAIT_MS;
  for(let retry=false;;retry=true) {
    try { return await read(retry); }
    catch(error) {
      if (!(error instanceof ApiError) || error.status!==409 || Date.now()>=until) throw error;
      await new Promise(resolve=>setTimeout(resolve,2000));
      if(getAuthToken()!==session) throw error;
    }
  }
}

export type FeedbackAction = "accepted" | "declined" | "completed" | "rated";
export function sendRecommendationFeedback(itemId: string, action: FeedbackAction, rating?: number, comment?: string) {
  return apiRequest<{ item_id: string; action: string; note: string }>(`/api/v3/recommendations/items/${encodeURIComponent(itemId)}/feedback`,
    { method: "POST", body: JSON.stringify({ action, rating, comment }) });
}

/** REC-10: the signed-in user's own feedback, newest first (never test-only items). */
export type FeedbackEntry = { item_id: string; category: Category; candidate_id: string; name_en: string; name_ar?: string | null;
  action: FeedbackAction; rating?: number | null; recorded_at: string };
export const getFeedbackHistoryV3 = (take = 50) =>
  apiRequest<{ feedback: FeedbackEntry[] }>(`/api/v3/recommendations/feedback?take=${take}`);

/** Latest action per item, for marking the current cards (the list is newest first). */
export function latestFeedback(entries: FeedbackEntry[]): Record<string, FeedbackEntry> {
  const out: Record<string, FeedbackEntry> = {};
  for (const e of entries) if (!out[e.item_id]) out[e.item_id] = e;
  return out;
}

// ---------------------------------------------------------------- health profile (v3)
export type HealthProfileV3 = {
  schedule?: import("../daily/view").Schedule | null;
  medication_list_status: "complete" | "incomplete" | "unknown"; complication_status: "assessed" | "not_assessed" | "unknown";
  medical_clearance_status: string; fitness_level: string; allergies: string[]; physical_limitations: string[];
  dietary_pattern?: string | null; dietary_restrictions: string[]; food_preferences: string[]; exercise_preferences: string[];
  /** REC19-A: weight goal and the answered safety questions (absent = not answered) */
  weight_goal?: string | null; weight_screen?: Record<string, unknown> | null;
  dislikes: string[]; available_equipment: string[]; available_minutes_per_day?: number | null; indoor_outdoor_preference?: string | null;
  complications: { id: number; code: string; diagnosed_at?: string | null }[];
  medications: { id: number; name: string; dose?: string | null; medication_class?: string | null; active: boolean;
    // REC13B: the classes the engine receives (chosen class, else from the name) and how they were obtained
    formulation?: string | null; engine_classes?: string[]; class_source?: "user_selected" | "name_dictionary" | "unclassified" }[];
  measurements: { name: string; value: number; unit: string; measured_at: string; source: string; value_status: string;
    id?: number; context?: string | null }[];
  vocabulary: { medication_classes: string[]; complications: string[]; measurements: string[]; measurement_contexts?: string[] };
};
export const getHealthProfileV3 = () => apiRequest<HealthProfileV3>("/api/v3/health-profile");
export const updateHealthProfileV3 = (patch: Record<string, unknown>) =>
  apiRequest<HealthProfileV3>("/api/v3/health-profile", { method: "PUT", body: JSON.stringify(patch) });
export const addComplicationV3 = (code: string) =>
  apiRequest("/api/v3/health-profile/complications", { method: "POST", body: JSON.stringify({ code }) });
export const removeComplicationV3 = (id: number) =>
  apiRequest(`/api/v3/health-profile/complications/${id}`, { method: "DELETE" });
export const setMedicationClassV3 = (id: number, medicationClass: string | null) =>
  apiRequest(`/api/v3/health-profile/medications/${id}/class`, { method: "PUT", body: JSON.stringify({ medicationClass }) });
export const MEASUREMENT_UNITS: Record<string, string> = {
  mscoff_yes: "count", paid5_total: "score",
  daily_steps: "steps/day", resting_heart_rate: "bpm", exercise_heart_rate: "bpm", weekly_activity_minutes: "min/week",
  sedentary_minutes: "min/day", sleep_duration: "h/night", waist_circumference: "cm", weight: "kg", random_glucose: "mg/dL",
  premeal_glucose: "mg/dL", postmeal_glucose: "mg/dL",
  // REC-08 (Q15): kidney and potassium results (lab report, entered with the test date)
  serum_potassium: "mmol/L", egfr: "mL/min/1.73m2", uacr: "mg/g" };
const measurementBody = (name: string, value: number, measuredAt: string, source: string, context?: string | null) =>
  JSON.stringify({ name, value, unit: MEASUREMENT_UNITS[name], measuredAt, source, valueStatus: source === "device" ? "observed" : "user_reported",
    ...(context ? { context } : {}) });
export const addMeasurementV3 = (name: string, value: number, measuredAt: string, source = "user_entry", context?: string | null) =>
  apiRequest<{ id: number }>("/api/v3/health-profile/measurements", { method: "POST", body: measurementBody(name, value, measuredAt, source, context) });
// REC18: the stored readings of some measurements (newest first), and correcting or removing one's own reading
export type StoredMeasurement = { id: number; name: string; value: number; unit: string; measured_at: string; source: string; value_status: string; context?: string | null };
export const getMeasurementsV3 = (names: string[], take = 200) =>
  apiRequest<{ measurements: StoredMeasurement[] }>(`/api/v3/health-profile/measurements?names=${names.join(",")}&take=${take}`);
export const updateMeasurementV3 = (id: number, name: string, value: number, measuredAt: string, source = "user_entry", context?: string | null) =>
  apiRequest<StoredMeasurement>(`/api/v3/health-profile/measurements/${id}`, { method: "PUT", body: measurementBody(name, value, measuredAt, source, context) });
export const deleteMeasurementV3 = (id: number) => apiRequest(`/api/v3/health-profile/measurements/${id}`, { method: "DELETE" });

// ---------------------------------------------------------------- food camera and meals
export type FoodCandidate = { rank: number; label: string; display_name: string; name_ar?: string | null; kb_food_id?: string | null;
  confidence: number; mapping_status?: string | null; origin: "model_estimate" };
export type FoodAnalysis = { analysis_id: string; expires_at: string; abstained: boolean; abstention_reason?: string | null;
  candidates: FoodCandidate[]; image_retained: false; note: string;
  portion_suggestion?: { source?: string; status?: string; plate?: { mass_g?: number | null; kcal?: number | null; carb_g?: number | null;
    protein_g?: number | null; fat_g?: number | null } } | null };

/** Sends a photo through the authenticated Backend. The photo is not stored anywhere (owner decision D5). */
export type UploadStage = "uploading" | "recognizing";

/** Sends one XMLHttpRequest. React Native's XHR understands its own {uri, name, type} file parts; Expo SDK 58 replaces
 * the global fetch with expo/fetch, which cannot send them ("Unsupported FormDataPart implementation") and fails on the
 * phone before any byte leaves the device. That was the "HTTP 0" of the food camera. */
export function xhrUpload(url: string, form: FormData, headers: Record<string, string>, timeoutMs: number,
  onStage?: (stage: UploadStage, fraction?: number) => void, Xhr: typeof XMLHttpRequest = XMLHttpRequest)
  : Promise<{ status: number; text: string; error?: "network" | "timeout" }> {
  return new Promise(resolve => {
    const xhr = new Xhr();
    xhr.open("POST", url);
    for (const [k, v] of Object.entries(headers)) xhr.setRequestHeader(k, v);   // never Content-Type: the boundary is set by XHR
    xhr.timeout = timeoutMs;
    if (xhr.upload) {
      xhr.upload.onprogress = (e: ProgressEvent) => onStage?.("uploading", e.lengthComputable && e.total ? e.loaded / e.total : undefined);
      xhr.upload.onload = () => onStage?.("recognizing");
    }
    xhr.onload = () => resolve({ status: xhr.status, text: xhr.responseText ?? "" });
    xhr.onerror = () => resolve({ status: 0, text: "", error: "network" });
    xhr.ontimeout = () => resolve({ status: 0, text: "", error: "timeout" });
    onStage?.("uploading", 0);
    xhr.send(form);
  });
}

export async function analyzeFoodPhoto(photo: { uri: string; mimeType?: string | null; file?: Blob | null; name?: string },
  suggestPortion = false, onStage?: (stage: UploadStage, fraction?: number) => void): Promise<FoodAnalysis> {
  const form = new FormData();
  const name = photo.name ?? "meal.jpg";
  if (photo.file) form.append("image", photo.file as Blob, name);
  else form.append("image", { uri: photo.uri, name, type: photo.mimeType ?? "image/jpeg" } as unknown as Blob);
  const token = getAuthToken();
  const path = "/api/v3/food/analyze";
  // Measured: ~1 s per photo once the models are loaded; the cold load (~90 s from disk) happens at service start-up
  // (warm-up), so 120 s covers a slow upload of a large camera photo plus inference with margin.
  const r = await xhrUpload(`${apiBaseUrl()}${path}?topK=5&suggestPortion=${suggestPortion}`, form,
    token ? { Authorization: `Bearer ${token}`, Accept: "application/json" } : { Accept: "application/json" }, 120000, onStage);
  if (r.error === "timeout")
    throw new ApiError(describeFailure(504, { code: "ai_timeout" }, "POST", path, debugErrors, "food"), 504);
  if (r.error === "network")
    throw new ApiError(translate("v3.food.uploadNetwork") + (debugErrors ? " [HTTP 0 · no response · POST /api/v3/food/analyze]" : ""), 0);
  const data = parseBody(r.text) as any;
  if (r.status < 200 || r.status >= 300) {
    if (r.status === 400 && typeof data?.message === "string" && /larger than|too large/i.test(data.message))
      throw new ApiError(translate("v3.food.tooLarge"), 413);
    if (r.status === 400 && typeof data?.message === "string" && /JPEG, PNG or WebP/i.test(data.message))
      throw new ApiError(translate("v3.food.unsupportedFormat"), 415);
    if (r.status === 400 && typeof data?.message === "string" && /could not be analysed/i.test(data.message))
      throw new ApiError(translate("v3.food.notAnImage"), 422);
    if (r.status === 413) throw new ApiError(translate("v3.food.tooLarge"), 413);
    throw new ApiError(describeFailure(r.status, data, "POST", path, debugErrors, "food"), r.status);
  }
  return data as FoodAnalysis;
}

export type FoodSearchResult = {
  regional: { food_id: string; name_en: string; name_ar?: string | null; variant_choice_required: boolean;
              variants: { fdc_id: number; description: string }[]; has_nutrients: boolean;
              portions: { description: string; gram_weight: number }[] }[];
  usda: { fdc_id: number; description: string; data_type: string }[]; note?: string | null;
};
export const searchFoods = (q: string, locale: "en" | "ar") =>
  apiRequest<FoodSearchResult>(`/api/v3/food/search?${new URLSearchParams({ q, locale }).toString()}`);
export const foodPortions = (fdcId: number) =>
  apiRequest<{ portions: { description: string; gram_weight: number }[] }>(`/api/v3/food/${fdcId}/portions`);

export type MealItemInput = {
  confirmedFoodId?: string | null; fdcId?: number | null; variantFdcId?: number | null; identityConfirmed: boolean;
  grams?: number | null; gramsConfirmed: boolean; portionDescription?: string | null; portionQuantity?: number | null;
  portionConfirmed?: boolean; portionSuggestionG?: number | null; recognitionConfidence?: number | null;
  allergenCheckConfirmedByUser?: boolean; displayName?: string; identityOrigin: "user_confirmed_candidate" | "user_search" | "manual";
  ingredientsConfirmed?: boolean; confirmedIngredients?: { component?: string | null; fdcId?: number | null; grams?: number | null }[] | null;
};
export type DishComponents = { food_id: string; documented: boolean; quantities_documented?: boolean; note?: string;
  components: { component: string; fdc_id?: number | null; status?: string; search_hint?: string | null; note?: string | null }[] };
/** Documented component list of a regional mixed dish (no quantities are documented; the user enters grams). */
export const dishComponents = (foodId: string) => apiRequest<DishComponents>(`/api/v3/food/components/${encodeURIComponent(foodId)}`);
export type Nutrients = Record<string, number | null>;
export type ConfirmResponse = { status: "complete" | "incomplete"; items: { status: string; reasons: string[]; nutrients?: Nutrients | null;
  unknown_nutrients?: string[] | null; variant_options?: { fdc_id: number; description: string }[]; nutrient_origin?: string | null;
  grams?: number | null }[]; totals?: Nutrients | null };
export const confirmMeal = (items: MealItemInput[]) =>
  apiRequest<ConfirmResponse>("/api/v3/food/confirm", { method: "POST", body: JSON.stringify({ items }) });

export type Assessment = { state: string; test_only: boolean; totals?: Nutrients | null; reasons?: string[] | null;
  restrictions?: Restriction[] | null; alternatives?: { candidate_id: string; name_en: string }[] | null;
  explanations?: { kind: string; en: string; ar: string }[]; unknown_nutrients?: string[] | null };
export const assessMeal = (items: MealItemInput[]) =>
  apiRequest<Assessment>("/api/v3/food/assess", { method: "POST", body: JSON.stringify({ items }) });
export const saveMeal = (items: MealItemInput[], eatenAt: string, mealType: string, analysisId?: string, idempotencyKey?: string) =>
  apiRequest<{ meal_id: string; assessment: Assessment; status: string }>("/api/v3/food/meals",
    { method: "POST", body: JSON.stringify({ items, eatenAt, mealType, analysisId, idempotencyKey }) });
export const listMeals = () => apiRequest<{ meals: { meal_id: string; eaten_at: string; meal_type: string; status: string;
  items: { display_name: string; grams?: number | null; energy_kcal?: number | null }[] }[] }>("/api/v3/food/meals");

// ---------------------------------------------------------------- general education (owner decision D8)
export type EducationItem = {
  education_id: string; category: Category; recommendation_type: "general_education" | "safety_information";
  individualized: false; statement_en: string; statement_ar?: string | null; applicable_population?: string | null;
  limitations?: string | null; conditions: string[]; relevance_reasons: string[]; verification_status: string;
  applicable_population_ar?: string | null; limitations_ar?: string | null; translation_status?: string | null;
  source: { source_id: string; document?: string | null; url?: string | null; section?: string | null; edition?: string | null };
  presentation: { en: string; ar: string };
};
export type EducationCategory = { items: EducationItem[]; available: number; missing_clinical_information: string[];
  evidence_gaps: { evidence_id: string; statement: string }[] };
export type EducationResponse = { categories: Partial<Record<Category, EducationCategory>>; individualized: false; note: string;
  knowledge_base_version?: string };
/** Verified guideline statements for the recorded conditions: general information, never an individual prescription. */
export const getEducationV3 = (categories: Category[] = CATEGORIES) =>
  apiRequest<EducationResponse>(`/api/v3/education?${new URLSearchParams({ categories: categories.join(",") }).toString()}`);

// ---------------------------------------------------------------- generated lifestyle plan
export type PlanResponse = {
  transient?: boolean;
  testing_deployment?: boolean;
  run_id: string; requested_at: string; cached: boolean; mode: string; test_only: boolean; approved_rule_count: number;
  status: "withheld_pending_rule_approval" | "withheld_test_only" | "generated_test_only" | string; reason?: string | null;
  plan_version?: number | null; changed_components?: string[] | null; plan?: Record<string, any> | null; warnings?: string[];
  /** REC19-B: with status "generating" or "generation_failed" */
  generation?: Generation | null;
};
/** The Backend rebuilds the context and regenerates only the affected components when the stored record changed. REC19-B: it answers
 * at once; while the plan is being made this asks again and reports the state, so the lists and the screen never wait for a plan. The
 * result is a finished plan, "generation_failed", or the last "generating" when the wait ended (or `onState` returned false). A server
 * from before REC19-B ignores wait=false and answers with the plan. */
export async function getPlanV3(refresh = false, onState?: (p: PlanResponse) => boolean | void): Promise<PlanResponse> {
  const session = getAuthToken(), until = Date.now() + PLAN_WAIT_MS;
  for (let first = true; ; first = false) {
    const force = refresh && first;
    const plan = await generationRead(retry => apiRequest<PlanResponse>(`/api/v3/plans?wait=false${force && !retry ? "&refresh=true" : ""}`));
    if (plan.status !== "generating") return plan;
    if (onState?.(plan) === false || Date.now() >= until || getAuthToken() !== session) return plan;
    await new Promise(resolve => setTimeout(resolve, PLAN_POLL_MS));
    if (getAuthToken() !== session) return plan;
  }
}
/** Starts a failed preparation again without waiting for it. */
export const retryPlanV3 = () => getPlanV3(true, () => false);
