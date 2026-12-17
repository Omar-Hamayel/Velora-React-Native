import AsyncStorage from "@react-native-async-storage/async-storage";
import { Platform } from "react-native";
import { resolveApiBaseUrl } from "./config";
import { debugErrors, describeFailure } from "./errorText";
import { translate, type Language } from "../localization/core";
import type { ExerciseScreening, ExerciseScreeningStatus, SubmitExerciseScreening } from "../screening/exerciseScreening";

const API_BASE_URL = resolveApiBaseUrl(process.env.EXPO_PUBLIC_API_BASE_URL, Platform.OS, __DEV__,
  process.env.EXPO_PUBLIC_ALLOW_LOCAL_HTTP === "true", {
    pageOrigin: Platform.OS === "web" && typeof window !== "undefined" ? window.location?.origin : undefined,
    localApi: process.env.EXPO_PUBLIC_LOCAL_WEB_API_BASE_URL,
  });

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

let authToken: string | null = null;
let rememberSession = false;

export function setAuthToken(token: string | null): void {
  authToken = token;
}

export function getAuthToken(): string | null {
  return authToken;
}

export type CurrentUser = {
  userId: string;
  fullName: string;
  email: string;
  gender?: Gender;
  dateOfBirth?: string;
};

let currentUser: CurrentUser | null = null;

export function setCurrentUser(user: CurrentUser | null): void {
  currentUser = user;
}

export function getCurrentUser(): CurrentUser | null {
  return currentUser;
}

const SESSION_STORAGE_KEY = "velora_session";

type StoredSession = { token: string; user: CurrentUser; rememberMe?: boolean };

async function saveSession(): Promise<void> {
  if (!authToken || !currentUser) return;
  const session: StoredSession = { token: authToken, user: currentUser, rememberMe: true };
  try {
    if (rememberSession) await AsyncStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(session));
    else await AsyncStorage.removeItem(SESSION_STORAGE_KEY);
  } catch {
  }
}

export async function loadPersistedSession(): Promise<boolean> {
  try {
    const raw = await AsyncStorage.getItem(SESSION_STORAGE_KEY);
    if (!raw) return false;
    const session = JSON.parse(raw) as StoredSession;
    if (!session.token || !session.user || session.rememberMe === false) return false;
    authToken = session.token;
    currentUser = session.user;
    rememberSession = true;
    return true;
  } catch {
    return false;
  }
}

export async function clearSession(): Promise<void> {
  authToken = null;
  currentUser = null;
  await import("../reminders/device").then(m=>m.clearDeviceReminders()).catch(()=>undefined);
  await import("../wearables/appHealthSync").then(m=>m.signOutWearables()).catch(()=>undefined);
  rememberSession = false;
  try {
    await AsyncStorage.removeItem(SESSION_STORAGE_KEY);
  } catch {
  }
}

function safeJsonParse(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

export function errorKey(status: number): string {
  if (status === 0) return "errors.network";
  if (status === 401) return "errors.session";
  if (status === 403) return "errors.forbidden";
  if (status === 404) return "errors.notFound";
  if (status === 400 || status === 422) return "errors.validation";
  if (status === 408 || status === 504) return "errors.timeout";
  if (status === 503) return "errors.unavailable";
  if (status === 502 || status === 530) return "errors.gateway";
  return "errors.server";
}

/** Shared authenticated JSON client for feature modules (STEP 5E v3 API). */
export function apiRequest<T>(path: string, options: RequestInit = {}): Promise<T> {
  const compute = /^\/api\/v3\/(evaluation|recommendations|plans)(?:\?|$)/.test(path);
  return request<T>(path, options, compute ? 120000 : 25000);
}
/** Base URL of the backend (for multipart uploads that cannot use the JSON client). */
export function apiBaseUrl(): string { return API_BASE_URL; }

async function request<T>(path: string, options: RequestInit = {}, timeoutMs = 25000): Promise<T> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(`${API_BASE_URL}${path}`, {
      ...options, signal: controller.signal,
      headers: { "Content-Type": "application/json", ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}), ...(options.headers ?? {}) },
    });
    const text = await response.text();
    const data = text ? safeJsonParse(text) : null;
    if (!response.ok) {
      if (response.status === 401) await clearSession();
      const unconfirmed = path.endsWith("/login") && typeof (data as any)?.message === "string" && (data as any).message.includes("confirm your email");
      if(path.startsWith("/api/User/Reminder") && (data as any)?.code==="reminder_schema_unavailable")throw new ApiError(translate("reminders.serverNotReady"),503);
      throw new ApiError(unconfirmed ? translate("auth.confirmEmail")
        : describeFailure(response.status, data, options.method ?? "GET", path, debugErrors), response.status);
    }
    if(options.method && options.method!=="GET" && /^\/api\/User\/(LabResult|BloodPressureReading|Medication)(\/|$)/.test(path)) {
      void import("../reminders/sync").then(m=>m.refreshDeviceReminders()).catch(()=>undefined);
    }
    return data as T;
  } catch (error) {
    if (error instanceof ApiError) throw error;
    throw new ApiError(translate(controller.signal.aborted ? "errors.timeout" : "errors.network"), controller.signal.aborted ? 408 : 0);
  } finally { clearTimeout(timeout); }
}

export type Gender = "female" | "male";

export type RegisterRequest = {
  fullName: string;
  email: string;
  password: string;
  confirmPassword: string;
  gender: Gender;
  dateOfBirth: string; // ISO "YYYY-MM-DD"
};

export type RegisterResponse = {
  message?: string;
  userId?: string;
  fullName?: string;
  email?: string;
} & Record<string, unknown>;

export async function register(payload: RegisterRequest): Promise<RegisterResponse> {
  const result = await request<RegisterResponse>("/api/Identity/Auth/register", {
    method: "POST",
    body: JSON.stringify(payload),
  });
  setCurrentUser({
    userId: result.userId ?? "",
    fullName: payload.fullName,
    email: payload.email,
    gender: payload.gender,
    dateOfBirth: payload.dateOfBirth,
  });
  return result;
}

export function confirmEmail(userId: string, token: string): Promise<unknown> {
  const query = `UserId=${encodeURIComponent(userId)}&Token=${encodeURIComponent(token)}`;
  return request(`/api/Identity/Auth/confirm-email?${query}`, { method: "GET" });
}

export function resendConfirmationEmail(email: string): Promise<unknown> {
  return request("/api/Identity/Auth/resend-confirmation-email", {
    method: "POST",
    body: JSON.stringify({ email }),
  });
}

export function forgotPassword(email: string): Promise<unknown> {
  return request("/api/Identity/Auth/forgot-password", {
    method: "POST",
    body: JSON.stringify({ email }),
  });
}

export type LoginRequest = { email: string; password: string };

export type LoginResponse = {
  gender?: Gender;
  dateOfBirth?: string;
  token: string;
  userId: string;
  fullName: string;
  email: string;
  requiresProfileCompletion: boolean;
  nextStep?: string | null;
};

export function mapNextStepToUiStep(nextStep: string | null | undefined): 1 | 2 | 3 {
  return nextStep === "Diseases" ? 3 : nextStep === "Lifestyle" ? 2 : 1;
}

export async function login(payload: LoginRequest, options: { rememberMe?: boolean } = {}): Promise<LoginResponse> {
  const result = await request<LoginResponse>("/api/Identity/Auth/login", {
    method: "POST",
    body: JSON.stringify(payload),
  });
  setAuthToken(result.token);
  rememberSession = options.rememberMe ?? true;
  const previous = currentUser?.email === result.email ? currentUser : null;
  setCurrentUser({
    ...previous,
    gender: result.gender ?? previous?.gender,
    dateOfBirth: result.dateOfBirth ?? previous?.dateOfBirth,
    userId: result.userId,
    fullName: result.fullName,
    email: result.email,
  });
  await saveSession();
  return result;
}


export type ActivityLevel = "Sedentary" | "Light" | "Moderate" | "Active" | "VeryActive";
export type StressLevel = "Low" | "Medium" | "High";
/** REC13C (signed decision Q17): the explicit NASEM 2023 physical activity category used by the energy equations. It is
 * a separate question from ``ActivityLevel`` (which personalises exercise) and is never derived from it. */
export type NasemActivityCategory = "Inactive" | "LowActive" | "Active" | "VeryActive";
export const NASEM_ACTIVITY_CATEGORIES: NasemActivityCategory[] = ["Inactive", "LowActive", "Active", "VeryActive"];
const NASEM_ACTIVITY_CODES: Record<NasemActivityCategory, number> = { Inactive: 1, LowActive: 2, Active: 3, VeryActive: 4 };
/** The stored category as the Backend returns it (enum name), or null when the question was not answered. */
export function nasemCategoryFromLabel(label: string | null | undefined): NasemActivityCategory | null {
  return NASEM_ACTIVITY_CATEGORIES.includes(label as NasemActivityCategory) ? (label as NasemActivityCategory) : null;
}

/** REC13D-AM: the user's own, optional regional food preference. It only adds familiarity to verified regional dishes
 * and never overrides nutrition, safety, allergies, restrictions or stated food preferences. It is never inferred from
 * the app language, nationality or location. "NoPreference" is an explicit answer; null means not answered. */
export type RegionalFoodPreference =
  "NoPreference" | "Palestinian" | "Levantine" | "Jordanian" | "Lebanese" | "Syrian" | "MiddleEastern";
export const REGIONAL_FOOD_PREFERENCES: RegionalFoodPreference[] =
  ["NoPreference", "Palestinian", "Levantine", "Jordanian", "Lebanese", "Syrian", "MiddleEastern"];
const REGIONAL_FOOD_PREFERENCE_CODES: Record<RegionalFoodPreference, number> =
  { NoPreference: 1, Palestinian: 2, Levantine: 3, Jordanian: 4, Lebanese: 5, Syrian: 6, MiddleEastern: 7 };
/** The stored preference as the Backend returns it (enum name), or null when the question was not answered. */
export function regionalPreferenceFromLabel(label: string | null | undefined): RegionalFoodPreference | null {
  return REGIONAL_FOOD_PREFERENCES.includes(label as RegionalFoodPreference) ? (label as RegionalFoodPreference) : null;
}

const ACTIVITY_LEVEL_CODES: Record<ActivityLevel, number> = {
  Sedentary: 1,
  Light: 2,
  Moderate: 3,
  Active: 4,
  VeryActive: 5,
};

const STRESS_LEVEL_CODES: Record<StressLevel, number> = {
  Low: 1,
  Medium: 2,
  High: 3,
};

export type BodyInfoRequest = {
  heightCm: number;
  weightKg: number;
  waistCircumferenceCm: number;
  activityLevel: ActivityLevel;
  sleepHours: number;
  waterIntakeLitersPerDay: number;
  isSmoker: boolean;
  stressLevel: StressLevel;
  /** REC13C: optional; when absent the stored answer is kept. */
  nasemActivityCategory?: NasemActivityCategory | null;
  /** REC13D-AM: optional; when absent the stored answer is kept ("NoPreference" clears it). */
  regionalFoodPreference?: RegionalFoodPreference | null;
};

function buildUserHealthProfileBody(payload: BodyInfoRequest) {
  const { isSmoker, activityLevel, stressLevel, nasemActivityCategory, regionalFoodPreference, ...rest } = payload;
  return {
    ...rest,
    IsSmoker: isSmoker,
    activityLevel: ACTIVITY_LEVEL_CODES[activityLevel],
    stressLevel: STRESS_LEVEL_CODES[stressLevel],
    ...(nasemActivityCategory ? { nasemActivityCategory: NASEM_ACTIVITY_CODES[nasemActivityCategory] } : {}),
    ...(regionalFoodPreference ? { regionalFoodPreference: REGIONAL_FOOD_PREFERENCE_CODES[regionalFoodPreference] } : {}),
  };
}

export async function submitBodyInfo(payload: BodyInfoRequest): Promise<unknown> {
  const body = onboardingBody(payload, []);
  await request("/api/User/Onboarding/body", {method: "POST", body: JSON.stringify(body.body)});
  return request("/api/User/Onboarding/lifestyle", {method: "POST", body: JSON.stringify(body.lifestyle)});
}

export type UserHealthProfileRecord = {
  id: number;
  heightCm: number;
  weightKg: number;
  bmi: number;
  waistCircumferenceCm: number;
  activityLevel: string;
  sleepHours: number;
  stressLevel: string;
  isSmoker: boolean;
  waterIntakeLitersPerDay: number;
  /** REC13C: enum name ("Inactive" ... "VeryActive") or null when not answered. */
  nasemActivityCategory?: string | null;
  /** REC13D-AM: enum name ("NoPreference", "Palestinian", ...) or null when not answered. */
  regionalFoodPreference?: string | null;
};

export async function getUserHealthProfile(): Promise<UserHealthProfileRecord | null> {
  const list = await request<UserHealthProfileRecord[]>("/api/User/UserHealthProfile", {
    method: "GET",
  });
  if (!Array.isArray(list) || list.length === 0) return null;
  return list[list.length - 1];
}

const ACTIVITY_LEVEL_FROM_LABEL: Record<string, ActivityLevel> = {
  Sedentary: "Sedentary",
  LightlyActive: "Light",
  ModeratelyActive: "Moderate",
  VeryActive: "Active",
  ExtraActive: "VeryActive",
};

const STRESS_LEVEL_FROM_LABEL: Record<string, StressLevel> = {
  Low: "Low",
  Moderate: "Medium",
  High: "High",
};

export function activityLevelFromLabel(label: string): ActivityLevel | null {
  return ACTIVITY_LEVEL_FROM_LABEL[label] ?? null;
}

export function stressLevelFromLabel(label: string): StressLevel | null {
  return STRESS_LEVEL_FROM_LABEL[label] ?? null;
}

export function updateUserHealthProfile(id: number, payload: BodyInfoRequest): Promise<unknown> {
  return request(`/api/User/UserHealthProfile/${id}`, {
    method: "PUT",
    body: JSON.stringify(buildUserHealthProfileBody(payload)),
  });
}

/** REC13C: saves only the explicit NASEM activity category (the other profile fields are sent back unchanged).
 * Saving changes the plan fingerprint in the Backend, so the next plan request regenerates the meal plan. */
export async function saveNasemActivityCategory(category: NasemActivityCategory): Promise<unknown> {
  const p = await getUserHealthProfile();
  if (!p) throw new Error("no health profile");
  const activityLevel = activityLevelFromLabel(p.activityLevel);
  const stressLevel = stressLevelFromLabel(p.stressLevel);
  if (!activityLevel || !stressLevel) throw new Error("incomplete health profile");
  return updateUserHealthProfile(p.id, { heightCm: p.heightCm, weightKg: p.weightKg, waistCircumferenceCm: p.waistCircumferenceCm,
    activityLevel, sleepHours: p.sleepHours, waterIntakeLitersPerDay: p.waterIntakeLitersPerDay, isSmoker: p.isSmoker, stressLevel,
    nasemActivityCategory: category });
}

/** REC13D-AM: saves only the regional food preference (the other profile fields are sent back unchanged). Saving
 * changes the context fingerprint in the Backend, so recommendations and the plan are regenerated on the next request. */
export async function saveRegionalFoodPreference(preference: RegionalFoodPreference): Promise<unknown> {
  const p = await getUserHealthProfile();
  if (!p) throw new Error("no health profile");
  const activityLevel = activityLevelFromLabel(p.activityLevel);
  const stressLevel = stressLevelFromLabel(p.stressLevel);
  if (!activityLevel || !stressLevel) throw new Error("incomplete health profile");
  return updateUserHealthProfile(p.id, { heightCm: p.heightCm, weightKg: p.weightKg, waistCircumferenceCm: p.waistCircumferenceCm,
    activityLevel, sleepHours: p.sleepHours, waterIntakeLitersPerDay: p.waterIntakeLitersPerDay, isSmoker: p.isSmoker, stressLevel,
    regionalFoodPreference: preference });
}

export type DiseaseType = "type_2_diabetes" | "hypertension" | "hypercholesterolemia" | "insulin_resistance";
export const SUPPORTED_CONDITIONS: { code: DiseaseType; label: string }[] = [
  {code:"type_2_diabetes",label:"screens.HealthInfo.type2Diabetes"},
  {code:"hypertension",label:"screens.HealthInfo.hypertension"},
  {code:"hypercholesterolemia",label:"screens.HealthInfo.hypercholesterolemia"},
  {code:"insulin_resistance",label:"screens.HealthInfo.insulinResistance"},
];
export type UserDiseaseRecord = {
  id: number; diseaseId: number; conditionCode: string | null; diseaseName: string;
  diagnosisDate: string | null; isDiagnosed: boolean; notes: string | null;
};
export function getUserDiseases(): Promise<UserDiseaseRecord[]> { return request("/api/User/UserDisease"); }
export async function addUserDisease(code: DiseaseType, diagnosisDate?: string): Promise<UserDiseaseRecord> {
  const [diseaseId] = await resolveDiseaseIds([code]);
  return request("/api/User/UserDisease", {method:"POST",body:JSON.stringify({diseaseId,isDiagnosed:true,diagnosisDate:diagnosisDate ?? null})});
}
export function updateUserDisease(record: UserDiseaseRecord, diagnosisDate?: string): Promise<UserDiseaseRecord> {
  return request(`/api/User/UserDisease/${record.id}`, {method:"PUT",body:JSON.stringify({diagnosisDate:diagnosisDate ?? null,isDiagnosed:record.isDiagnosed,notes:record.notes})});
}
export function removeUserDisease(id: number): Promise<void> { return request(`/api/User/UserDisease/${id}`, {method:"DELETE"}); }
export type DiseaseRecord = { id: number; code: string | null; name: string; description?: string };
export function getDiseaseCatalog(): Promise<DiseaseRecord[]> { return request("/api/Admin/Disease"); }
export async function resolveDiseaseIds(codes: DiseaseType[]): Promise<number[]> {
  const catalog = await getDiseaseCatalog();
  return codes.map(code => {
    const matches = catalog.filter(row => row.code === code);
    if (matches.length !== 1) throw new ApiError(translate("health.conditionUnavailable"), 400);
    return matches[0].id;
  });
}
export type DiseasesRequest = { diseases: DiseaseType[] };
export async function submitDiseases(payload: DiseasesRequest): Promise<unknown> {
  const ids = await resolveDiseaseIds(payload.diseases);
  return request("/api/User/Onboarding/diseases", { method: "POST", body: JSON.stringify({ diseaseIds: ids }) });
}
export type FamilyRelation = "mother" | "father";
export type FamilyHistoryEntry = { disease: DiseaseType; relation: FamilyRelation };
export type FamilyHistoryRequest = { entries: FamilyHistoryEntry[] };
export async function submitFamilyHistory(payload: FamilyHistoryRequest): Promise<unknown> {
  const codes = [...new Set(payload.entries.map(e => e.disease))];
  const ids = await resolveDiseaseIds(codes);
  const saved = await request<{ diseaseId: number; relation: string }[]>("/api/User/FamilyHistory");
  for (const entry of payload.entries) {
    const diseaseId = ids[codes.indexOf(entry.disease)];
    const relation = entry.relation === "mother" ? "Mother" : "Father";
    if (!saved.some(row => row.diseaseId === diseaseId && row.relation === relation))
      await request("/api/User/FamilyHistory", { method: "POST", body: JSON.stringify({ diseaseId, relation }) });
  }
  return undefined;
}

export function getProfileCompletionStatus(): Promise<unknown> {
  return request("/api/User/ProfileCompletion", { method: "GET" });
}

export function onboardingBody(payload: BodyInfoRequest, diseaseIds: number[]) {
  return { body: { heightCm: payload.heightCm, weightKg: payload.weightKg, waistCircumferenceCm: payload.waistCircumferenceCm },
    lifestyle: { isSmoker: payload.isSmoker, sleepHours: payload.sleepHours, waterIntakeLitersPerDay: payload.waterIntakeLitersPerDay,
      stressLevel: STRESS_LEVEL_CODES[payload.stressLevel], activityLevel: ACTIVITY_LEVEL_CODES[payload.activityLevel],
      ...(payload.nasemActivityCategory ? { nasemActivityCategory: NASEM_ACTIVITY_CODES[payload.nasemActivityCategory] } : {}),
      ...(payload.regionalFoodPreference
        ? { regionalFoodPreference: REGIONAL_FOOD_PREFERENCE_CODES[payload.regionalFoodPreference] } : {}) },
    diseases: { diseaseIds } };
}
export async function completeOnboarding(payload: BodyInfoRequest, conditions: DiseaseType[] = []): Promise<LoginResponse> {
  const ids = await resolveDiseaseIds(conditions);
  // The device zone makes the first plan the user's local-day plan, so opening Home does not
  // trigger a second generation (older backends ignore the extra field).
  const result = await request<LoginResponse>("/api/User/Onboarding/complete", { method: "POST", body: JSON.stringify({ ...onboardingBody(payload, ids), timeZoneId: recommendationTimeZone() }) });
  setAuthToken(result.token);
  await saveSession();
  return result;
}

export function getOnboardingStatus(): Promise<{ requiresProfileCompletion: boolean; nextStep?: string | null }> { return request("/api/User/Onboarding/status"); }
export function getPreferences(): Promise<{preferredLanguage: Language}> { return request("/api/User/User/preferences"); }
export function updatePreferences(preferredLanguage: Language): Promise<{preferredLanguage: Language}> {
  return request("/api/User/User/preferences", { method: "PATCH", body: JSON.stringify({preferredLanguage}) });
}
export type RecommendationRecord = {
  id: number; recommendationCatalogId: string | null; title: string; description: string; category: string | null;
  reasonCodes: string[]; explanation: string | null; safetyStatus: string | null; score: number | null;
  feedback: "liked" | "disliked" | null; isCompleted: boolean; generationId: string;
  generatedAt?: string; completedAt?: string | null; recurrence?: "daily" | "weekly";
  modelVersion?: string | null; rankingStrategy?: "agent_score_desc_v1" | "cold_start_weak_v1";
  rankingModelVersion?: string | null; isExperimentalRanking?: boolean;
};
export type WeatherState = {weatherConsent:boolean;weatherAvailable?:boolean;weatherCondition?:string|null;temperatureC?:number|null;isDaytime?:boolean|null;timeOfDay?:string;localTime?:string;timeZoneId?:string};
export function getWeatherConsent(): Promise<WeatherState> {
  return request("/api/AI/recommendations/context");
}
export function setWeatherConsent(useWeather: boolean, coordinates?: {latitude: number; longitude: number}): Promise<WeatherState> {
  return request("/api/AI/recommendations/context", {method:"POST",body:JSON.stringify({useWeather,...(useWeather ? coordinates : {})})});
}
export type ReminderKind = "glucose"|"blood_pressure"|"lab"|"medication";
export type ReminderRequest = {kind:ReminderKind;medicationId?:number|null;intervalDays:number;startDate:string;localTime:string;timeZoneId:string;enabled:boolean};
export type ReminderRecord = ReminderRequest & {id:number};
export function getReminders():Promise<ReminderRecord[]> {return request("/api/User/Reminder");}
export function saveReminder(value:ReminderRequest):Promise<ReminderRecord> {return request("/api/User/Reminder",{method:"POST",body:JSON.stringify(value)});}
export function deleteReminder(id:number):Promise<void> {return request(`/api/User/Reminder/${id}`,{method:"DELETE"});}
export type RecommendationPlan = {
  exerciseDecision?: {policy:string;screeningId:string|null;eligible:boolean;holdCodes:string[];activityScope?:"light_daily_activity"|"screened_activity"|null}|null;
  planDate: string; timeZoneId: string; isStale: boolean; isProfileComplete: boolean;
  status: "Pending" | "Generated" | "Failed" | null; generatedAt: string | null; nextRefreshAt: string;
  failureCode?: string | null; generationId?: string | null;
  retryAfterSeconds: number; recommendations: RecommendationRecord[]; completedToday: RecommendationRecord[];
};
export async function getTodayPlan(): Promise<RecommendationPlan> {
  try { return await request("/api/AI/recommendations/today"); }
  catch (error) {
    if (error instanceof ApiError && error.status === 404) throw new ApiError(translate("recommendationUi.serverUpdate"), 404);
    throw error;
  }
}
export function recommendationTimeZone(): string { return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC"; }
export function ensureDailyPlan(): Promise<GenerationState> {
  const zone = recommendationTimeZone();
  return request(`/api/AI/recommendations/ensure?timeZoneId=${encodeURIComponent(zone)}`, {method: "POST"});
}
export function getRecommendationHistory(skip = 0): Promise<RecommendationRecord[]> {
  return request(`/api/AI/recommendations/my?skip=${skip}&take=50`);
}
export type GenerationState = {status: "Pending" | "Generated" | "Failed"; message: string};
export function getRecommendations(): Promise<RecommendationRecord[]> { return request("/api/AI/recommendations/latest"); }
export async function getGenerationStatus(): Promise<GenerationState | null> {
  try { return await request("/api/AI/recommendations/status"); } catch (e) { if (e instanceof ApiError && e.status === 404) return null; throw e; }
}
export function retryGeneration(): Promise<GenerationState> { return request("/api/AI/recommendations/generate", {method: "POST"}); }
// Display evidence for the caller's own recommendations (see src/analytics/impressions.ts for when
// an item counts as displayed). Carries ids and display context only: no health data, no text.
export type ImpressionItem = { recommendationId: number; position: number; listSize: number; clientObservedAt?: string };
export type ImpressionBatch = { surface: "today_plan"; timeZoneId?: string; language?: Language; items: ImpressionItem[] };
export type RecordedImpressions = { items: { recommendationId: number; impressionId: string; created: boolean }[] };
export function recordImpressions(batch: ImpressionBatch): Promise<RecordedImpressions> {
  return request("/api/AI/recommendations/impressions", { method: "POST", body: JSON.stringify(batch) });
}
export function updateRecommendationFeedback(id: number, feedback: "liked" | "disliked" | null, isCompleted: boolean): Promise<RecommendationRecord> {
  return request(`/api/User/Recommendation/${id}/feedback`, { method: "PATCH", body: JSON.stringify({feedback, isCompleted}) });
}


export type LabResultRequest = {
  hbA1c?: number;
  fastingGlucose?: number;
  randomGlucose?: number;
  ogtt?: number;
  totalCholesterol?: number;
  ldl?: number;
  hdl?: number;
  triglycerides?: number;
  fastingInsulin?: number;
  testDate?: string; // ISO "YYYY-MM-DD"
};

export type MeasurementAlert = {code:string;measurement:string;value:number;secondValue:number|null;unit:string;measuredAt:string;sourceUrl:string};
export type LabResultRecord = LabResultRequest & {
  alerts?: MeasurementAlert[];
  id: number;
  homair: number | null;
  createdAt: string;
  updatedAt: string | null;
};

export function submitLabResult(payload: LabResultRequest): Promise<LabResultRecord> {
  return request("/api/User/LabResult", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function updateLabResult(
  id: number,
  payload: LabResultRequest
): Promise<LabResultRecord> {
  return request(`/api/User/LabResult/${id}`, {
    method: "PUT",
    body: JSON.stringify(payload),
  });
}

export function getLabResults(): Promise<LabResultRecord[]> {
  return request("/api/User/LabResult", { method: "GET" });
}

export function deleteLabResult(id: number): Promise<void> {
  return request(`/api/User/LabResult/${id}`, { method: "DELETE" });
}

export type BloodPressureReadingRequest = {
  systolic: number;
  diastolic: number;
  pulse?: number;
  measuredAt?: string; // ISO "YYYY-MM-DD"
  notes?: string;
};

export type BloodPressureReadingRecord = BloodPressureReadingRequest & {
  alerts?: MeasurementAlert[];
  id: number;
  createdAt: string;
  updatedAt: string | null;
};

export function submitBloodPressureReading(
  payload: BloodPressureReadingRequest
): Promise<BloodPressureReadingRecord> {
  return request("/api/User/BloodPressureReading", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function updateBloodPressureReading(
  id: number,
  payload: BloodPressureReadingRequest
): Promise<BloodPressureReadingRecord> {
  return request(`/api/User/BloodPressureReading/${id}`, {
    method: "PUT",
    body: JSON.stringify(payload),
  });
}

export function getBloodPressureReadings(): Promise<BloodPressureReadingRecord[]> {
  return request("/api/User/BloodPressureReading", { method: "GET" });
}

export function deleteBloodPressureReading(id: number): Promise<void> {
  return request(`/api/User/BloodPressureReading/${id}`, { method: "DELETE" });
}

export type MedicationRequest = {
  name: string;
  dose?: string;
  frequency?: string;
  relatedDisease?: string;
  startDate?: string; // ISO "YYYY-MM-DD"
  endDate?: string; // ISO "YYYY-MM-DD"
  notes?: string;
};

export type MedicationRecord = MedicationRequest & {
  id: number;
  createdAt: string;
  updatedAt: string | null;
};

export function submitMedication(payload: MedicationRequest): Promise<MedicationRecord> {
  return request("/api/User/Medication", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function updateMedication(
  id: number,
  payload: MedicationRequest
): Promise<MedicationRecord> {
  return request(`/api/User/Medication/${id}`, {
    method: "PUT",
    body: JSON.stringify(payload),
  });
}

export function getMedications(): Promise<MedicationRecord[]> {
  return request("/api/User/Medication", { method: "GET" });
}

export function deleteMedication(id: number): Promise<void> {
  return request(`/api/User/Medication/${id}`, { method: "DELETE" });
}

// ---- Exercise Safety Check (ExerciseSafetyScreeningV1) --------------------------------------------------------
// Owner-only endpoints; the user id always comes from the JWT. Answers are never logged or stored on the device.
// Screens using these are gated by EXERCISE_SAFETY_CHECK_ENABLED (disabled until clinical/privacy approval).
const SCREENING_PATH = "/api/User/ExerciseSafetyScreening";

export function getExerciseScreeningStatus(): Promise<ExerciseScreeningStatus> {
  return request(`${SCREENING_PATH}/status`);
}

/** The current screening, or null when none is on record (404). */
export async function getCurrentExerciseScreening(): Promise<ExerciseScreening | null> {
  try { return await request<ExerciseScreening>(`${SCREENING_PATH}/current`); }
  catch (e) { if (e instanceof ApiError && e.status === 404) return null; throw e; }
}

/**
 * Submits a new screening. Reuse the same idempotencyKey when retrying after a network failure.
 * A 409 (ApiError.status === 409) means the stored answers changed elsewhere: reload and let the user review;
 * never auto-resubmit.
 */
export function submitExerciseScreening(body: SubmitExerciseScreening, idempotencyKey: string): Promise<ExerciseScreening> {
  return request(SCREENING_PATH, { method: "POST", body: JSON.stringify(body), headers: { "Idempotency-Key": idempotencyKey } });
}
