// REC18: the Health Profile. Everything the recommendations use, in eight sections: personal, conditions, measurements and
// labs, medicines and reminders, nutrition, physical activity, sleep and lifestyle, and connected health data. One section is
// open at a time; its changes are saved together and only what changed is sent. Records with their own screen (lab results,
// blood pressure, medicines, reminders, connected data) are linked, not entered twice.
import React, { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, KeyboardAvoidingView, Platform, ScrollView, View } from "react-native";
import { useTranslation } from "react-i18next";
import { Text } from "../components/LocalizedText";
import LocalizedView from "../components/LocalizedView";
import ErrorBanner from "../components/ErrorBanner";
import FormField from "../components/FormField";
import WhenFields from "../components/WhenFields";
import UserConditions from "../components/UserConditions";
import NasemActivityPicker, { nasemCategoryTitle } from "../components/NasemActivityPicker";
import RegionalPreferencePicker from "../components/RegionalPreferencePicker";
import { useUnsavedGuard } from "../components/unsaved";
import { medicalNumber, translate } from "../localization/core";
import { measurementName, presentationLabel } from "../localization/presentation";
import { addComplicationV3, addMeasurementV3, getHealthProfileV3, removeComplicationV3, setMedicationClassV3, updateHealthProfileV3, type HealthProfileV3 } from "../api/v3Api";
import { activityLevelFromLabel, ApiError, getBloodPressureReadings, getCurrentUser, getLabResults, getReminders, getUserDiseases, getUserHealthProfile, nasemCategoryFromLabel,
  patchUserHealthProfile, regionalPreferenceFromLabel, stressLevelFromLabel, SUPPORTED_CONDITIONS, type ActivityLevel, type BloodPressureReadingRecord, type NasemActivityCategory,
  type RegionalFoodPreference, type StressLevel, type UserHealthProfileRecord } from "../api/authApi";
import { KIDNEY_NAMES, labEntries, latestValues } from "../labs/labEntries";
import { dateLabel, localDateAndTime, measuredAtPayload, nowFields, timeKey, whenProblem } from "../v3/timing";
import { isoToDdmmyyyy } from "../components/dateText";
import { Button, Card, Chip, COLORS, EmptyState, Header, s, useBottomInset } from "../v3/ui";
import { Choices, Fact, LinkRow, ProfileSection, SaveBar, WordPicker } from "../profile/parts";
import { AvailabilityFields, MealTimeFields, UsualDayFields } from "../daily/ScheduleFields";
import { schedulePayload, scheduleProblem, type Schedule } from "../daily/view";
import WeightGoalFields from "../profile/WeightGoal";
import { ageOn, screenFromServer, screenPayload, WEIGHT_GOALS, type WeightGoal, type WeightScreen } from "../profile/weight";
import { sectionFor, SECTIONS, wordLabel, type SectionKey } from "../profile/vocabulary";

/** REC13B (D1): the field a plan asked for (``field``) and the section that holds it (``section``). */
export type ProfileFocus = { field: string; section: string };

type Draft = {
  weightGoal: WeightGoal | null; weightScreen: WeightScreen;
  height: string; weight: string; waist: string; water: string; sleep: string; smoker: boolean | null; stress: StressLevel | null; activityLevel: ActivityLevel | null;
  nasem: NasemActivityCategory | null; regional: RegionalFoodPreference | null; allergies: string[]; diet: string | null;
  fitness: string; setting: string | null; limitations: string[]; equipment: string[]; preferences: string[]; minutes: string;
  steps: string; heartRate: string; weekly: string; schedule: Schedule;
  glucose: string; glucoseContext: string; measuredAt: string; time: string };
/** What the server accepts (typing errors), not a normal range. */
const LIMITS: Partial<Record<keyof Draft, [number, number]>> = { height: [100, 250], weight: [20, 350], waist: [40, 250], water: [0, 15], sleep: [0, 24], minutes: [1, 600],
  steps: [0, 100000], heartRate: [25, 220], weekly: [0, 5000], glucose: [10, 1000] };
const FIELDS: Record<SectionKey, (keyof Draft)[]> = { personal: ["height", "weight", "waist", "weightGoal", "weightScreen"], conditions: [], measurements: ["glucose"], medications: [],
  nutrition: ["allergies", "diet", "regional", "water", "schedule"], activity: ["nasem", "activityLevel", "fitness", "minutes", "preferences", "equipment", "setting", "limitations", "steps", "heartRate", "weekly", "schedule"],
  lifestyle: ["sleep", "stress", "smoker", "schedule"], connected: [] };
const ICON = { personal: "person-outline", conditions: "heart-outline", measurements: "flask-outline", medications: "medkit-outline", nutrition: "nutrition-outline",
  activity: "walk-outline", lifestyle: "moon-outline", connected: "watch-outline" } as const;
const GLUCOSE_CONTEXTS = ["random", "before_meal", "after_meal", "before_exercise", "low_symptoms_gone"] as const;
const ACTIVITY_LEVELS: ActivityLevel[] = ["Sedentary", "Light", "Moderate", "Active", "VeryActive"];
const MINUTES = [15, 20, 30, 45, 60];

const draftOf = (p: HealthProfileV3, b: UserHealthProfileRecord | null): Draft => ({
  weightGoal: WEIGHT_GOALS.find(g => g === p.weight_goal) ?? null, weightScreen: screenFromServer(p.weight_screen),
  height: b ? String(b.heightCm) : "", weight: b ? String(b.weightKg) : "", waist: b ? String(b.waistCircumferenceCm) : "", water: b ? String(b.waterIntakeLitersPerDay) : "",
  sleep: b ? String(b.sleepHours) : "", smoker: b?.isSmoker ?? null, stress: b ? stressLevelFromLabel(b.stressLevel) : null, activityLevel: b ? activityLevelFromLabel(b.activityLevel) : null,
  nasem: nasemCategoryFromLabel(b?.nasemActivityCategory), regional: regionalPreferenceFromLabel(b?.regionalFoodPreference), allergies: p.allergies, diet: p.dietary_pattern ?? null,
  fitness: p.fitness_level, setting: p.indoor_outdoor_preference ?? null, limitations: p.physical_limitations, equipment: p.available_equipment, preferences: p.exercise_preferences,
  minutes: p.available_minutes_per_day ? String(p.available_minutes_per_day) : "", steps: "", heartRate: "", weekly: "", schedule: p.schedule ?? {}, glucose: "", glucoseContext: "", ...nowFields() });
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

export default function HealthProfileV3Screen({ onBack, onOpenRecommendations, focus, onOpenLabs, onOpenBloodPressure, onOpenMedications, onOpenReminders, onOpenConnected }: {
  onBack: () => void; onOpenRecommendations?: () => void; focus?: ProfileFocus | null; onOpenLabs?: () => void; onOpenBloodPressure?: () => void; onOpenMedications?: () => void;
  onOpenReminders?: () => void; onOpenConnected?: () => void }) {
  const { i18n } = useTranslation();
  const lang = i18n.language === "ar" ? "ar" : "en", sep = lang === "ar" ? "، " : ", ", bottom = useBottomInset();
  const [p, setP] = useState<HealthProfileV3 | null>(null);
  const [body, setBody] = useState<UserHealthProfileRecord | null>(null);
  const [conditions, setConditions] = useState<string[]>([]);
  const [latest, setLatest] = useState<{ labs: ReturnType<typeof latestValues>; bp: BloodPressureReadingRecord | null; reminders: number }>({ labs: [], bp: null, reminders: 0 });
  const [draft, setDraft] = useState<Draft | null>(null);
  const [stored, setStored] = useState<Draft | null>(null);
  const [timeChosen, setTimeChosen] = useState(false);
  const wanted = sectionFor(focus?.section, focus?.field);
  const [open, setOpen] = useState<SectionKey | null>(wanted);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [changed, setChanged] = useState(false);
  const scroll = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const jumped = useRef(false);

  const load = useCallback(async () => {
    try {
      const [d, b] = await Promise.all([getHealthProfileV3(), getUserHealthProfile().catch(() => null)]);
      const next = draftOf(d, b);
      setP(d); setBody(b); setDraft(next); setStored(next); setTimeChosen(false);
      // the summaries below the titles; a failure leaves them out and never hides the profile
      void Promise.all([getUserDiseases().catch(() => []), getLabResults().catch(() => []), getBloodPressureReadings().catch(() => []), getReminders().catch(() => [])]).then(([dis, labs, bp, rem]) => {
        setConditions(dis.filter(x => x.isDiagnosed).map(x => { const known = SUPPORTED_CONDITIONS.find(c => c.code === x.conditionCode); return known ? translate(known.label) : x.diseaseName; }));
        const kidney = d.measurements.filter(m => KIDNEY_NAMES.includes(m.name)).map((m, i) => ({ ...m, id: m.id ?? -i - 1 }));
        setLatest({ labs: latestValues(labEntries(labs, kidney)), bp: [...bp].sort((x, y) => timeKey(y.measuredAt) - timeKey(x.measuredAt) || y.id - x.id)[0] ?? null, reminders: rem.filter(r => r.enabled).length });
      });
    } catch (e) { setError((e as Error).message); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const keys = open ? FIELDS[open] : [];
  const edited = draft && stored ? keys.filter(k => !same(draft[k], stored[k])) : [];
  const dirty = edited.length > 0;
  const { dialog, guard } = useUnsavedGuard(dirty);
  const set = (patch: Partial<Draft>) => setDraft(d => (d ? { ...d, ...patch } : d));
  const reset = () => { setDraft(stored); setTimeChosen(false); };
  const problem = (k: keyof Draft): string | null => {
    const limit = LIMITS[k], text = String(draft?.[k] ?? "").trim();
    if (!limit || !draft) return null;
    if (!text) return stored?.[k] && k !== "minutes" ? translate("rec18.profile.required") : null;
    const v = medicalNumber(text);
    if (!Number.isFinite(v)) return translate("v3.profile.invalidNumber");
    if (["steps", "heartRate", "minutes", "weekly"].includes(k) && !Number.isInteger(v)) return translate("rec18.bp.whole");
    return v < limit[0] || v > limit[1] ? translate("rec18.profile.range", { min: limit[0], max: limit[1] }) : null;
  };
  const valid = edited.every(k => !problem(k)) && !(edited.includes("schedule") && !!scheduleProblem(draft!.schedule)) && !(edited.includes("glucose") && !!whenProblem(draft!.measuredAt, draft!.time));

  /** Runs one saving action, shows its result, and goes back to the plan that asked for the field once it is answered. */
  const act = async (fn: () => Promise<unknown>, answered = false) => {
    if (busy) return;
    setBusy(true); setError(null); setNotice(null);
    try { await fn(); await load(); setNotice(translate("v3.profile.saved")); setChanged(true); if (answered && onOpenRecommendations) onOpenRecommendations(); }
    catch (e) { setError(e instanceof ApiError || e instanceof Error ? e.message : translate("errors.server")); }
    finally { setBusy(false); }
  };
  const ANSWERS: Record<string, keyof Draft> = { available_minutes_per_day: "minutes", nasem_activity_category: "nasem", current_activity: "weekly", weekly_activity_minutes: "weekly", weight: "weight", weight_goal: "weightGoal", weight_screen: "weightScreen" };
  const save = () => act(async () => {
    const d = draft!, on = (k: keyof Draft) => edited.includes(k), num = (k: keyof Draft) => medicalNumber(String(d[k]));
    const bodyPatch = { ...(on("height") && { heightCm: num("height") }), ...(on("weight") && { weightKg: num("weight") }), ...(on("waist") && { waistCircumferenceCm: num("waist") }),
      ...(on("water") && { waterIntakeLitersPerDay: num("water") }), ...(on("sleep") && { sleepHours: num("sleep") }), ...(on("stress") && d.stress && { stressLevel: d.stress }),
      ...(on("smoker") && d.smoker !== null && { isSmoker: d.smoker }), ...(on("activityLevel") && d.activityLevel && { activityLevel: d.activityLevel }),
      ...(on("nasem") && { nasemActivityCategory: d.nasem }), ...(on("regional") && { regionalFoodPreference: d.regional }) };
    const profilePatch = { ...(on("weightGoal") && { weightGoal: d.weightGoal ?? "not_stated" }), ...(on("weightScreen") && { weightScreen: screenPayload(d.weightScreen) }),
      ...(on("allergies") && { allergies: d.allergies }), ...(on("diet") && { dietaryPattern: d.diet }), ...(on("fitness") && { fitnessLevel: d.fitness }),
      ...(on("setting") && { indoorOutdoorPreference: d.setting }), ...(on("limitations") && { physicalLimitations: d.limitations }), ...(on("equipment") && { availableEquipment: d.equipment }),
      ...(on("preferences") && { exercisePreferences: d.preferences }), ...(on("schedule") && { schedule: schedulePayload(d.schedule) }), ...(on("minutes") && { availableMinutesPerDay: d.minutes.trim() ? num("minutes") : null }) };
    if (Object.keys(bodyPatch).length) await patchUserHealthProfile(bodyPatch);
    if (Object.keys(profilePatch).length) await updateHealthProfileV3(profilePatch);
    const now = new Date().toISOString();
    for (const [k, name] of [["steps", "daily_steps"], ["heartRate", "resting_heart_rate"], ["weekly", "weekly_activity_minutes"]] as const)
      if (on(k) && d[k].trim()) await addMeasurementV3(name, num(k), now);
    if (on("glucose")) {
      const name = d.glucoseContext === "before_meal" ? "premeal_glucose" : d.glucoseContext === "after_meal" ? "postmeal_glucose" : "random_glucose";
      await addMeasurementV3(name, num("glucose"), measuredAtPayload(d.measuredAt, d.time)!, "user_entry", d.glucoseContext || null);
    }
  }, !!focus && edited.includes(ANSWERS[focus.field]));

  if (!p || !draft) return (
    <LocalizedView style={s.screen}><Header title={translate("rec18.profile.title")} onBack={onBack} />
      <View style={s.body}>{error ? <Card><EmptyState icon="cloud-offline-outline" title={translate("rec18.profile.loadFailed")} text={error} action={translate("common.retry")}
        onAction={() => { setError(null); void load(); }} /></Card> : <ActivityIndicator color={COLORS.teal} accessibilityLabel={translate("common.loading")} />}</View></LocalizedView>);

  const user = getCurrentUser();
  const unit = (u: string) => presentationLabel("unit", u, lang);
  const day = (raw: string) => dateLabel(localDateAndTime(raw).measuredAt, lang);
  const active = p.medications.filter(m => m.active);
  const none = translate("rec18.profile.notRecorded");
  const list = (kind: Parameters<typeof wordLabel>[0], words: string[]) => words.map(w => wordLabel(kind, w)).join(sep);
  const summary: Record<SectionKey, string> = {
    personal: body ? [`${body.heightCm} ${unit("cm")}`, `${body.weightKg} ${unit("kg")}`, translate("rec18.profile.bmi", { value: Math.round(body.bmi * 10) / 10 })].join(" · ") : none,
    conditions: conditions.length ? conditions.join(sep) : translate("rec18.profile.noConditions"),
    measurements: [latest.bp ? `${translate("screens.BloodPressure.bloodPressure")} ${latest.bp.systolic}/${latest.bp.diastolic}` : "",
      ...latest.labs.slice(0, 2).map(v => `${translate(`rec18.labs.test.${v.field.key}`)} ${v.value}`)].filter(Boolean).join(" · ") || none,
    medications: [active.length ? active.map(m => m.name).join(sep) : translate("rec18.profile.noMedicines"), latest.reminders ? translate("rec18.profile.reminders", { count: latest.reminders }) : ""].filter(Boolean).join(" · "),
    nutrition: [p.dietary_pattern ? translate(`v3.diet.${p.dietary_pattern}`, { defaultValue: p.dietary_pattern }) : "", p.allergies.length ? `${translate("v3.profile.allergies")}: ${list("allergy", p.allergies)}` : ""].filter(Boolean).join(" · ") || none,
    activity: [stored?.nasem ? nasemCategoryTitle(stored.nasem) : translate("rec18.profile.activityUnanswered"), p.schedule?.available_windows?.length ? translate("rec19.schedule.summary", { count: p.schedule.available_windows.length }) : "", p.available_minutes_per_day ? translate("v3.plan.minutes", { n: p.available_minutes_per_day }) : "",
      p.exercise_preferences.length ? list("activity", p.exercise_preferences) : ""].filter(Boolean).join(" · "),
    lifestyle: body ? [translate("rec18.profile.sleepLine", { hours: body.sleepHours }), translate(body.isSmoker ? "rec18.profile.smoker" : "rec18.profile.nonSmoker")].join(" · ") : none,
    connected: translate("rec18.profile.connectedLine") };
  const missing: Partial<Record<SectionKey, boolean>> = { activity: !stored?.nasem || !p.available_minutes_per_day,
    medications: p.medication_list_status !== "complete" || active.some(m => !m.medication_class && !(m.engine_classes ?? []).length) };
  const field = (k: keyof Draft, label: string, u: string | undefined, numeric: "decimal" | "integer", extra: Partial<React.ComponentProps<typeof FormField>> = {}) => (
    <FormField testID={`profile-${k}`} label={label} unit={u} numeric={numeric} value={String(draft[k] ?? "")} onChange={t => set({ [k]: t } as Partial<Draft>)}
      error={!same(draft[k], stored?.[k]) ? problem(k) : null} {...extra} />);
  const saved = (name: string) => { const m = p.measurements.find(x => x.name === name); return m ? translate("rec18.profile.lastValue", { value: m.value, unit: unit(m.unit), date: day(m.measured_at) }) : undefined; };
  const status = (v: string) => translate(`v3.profile.status.${v}`);

  const content: Record<SectionKey, () => React.ReactNode> = {
    personal: () => <>
      <Fact label={translate("screens.Profile.fullName")} value={user?.fullName || "—"} />
      {!!user?.dateOfBirth && <Fact label={translate("screens.Profile.dateOfBirth")} value={dateLabel(isoToDdmmyyyy(user.dateOfBirth), lang)} />}
      {!!user?.gender && <Fact label={translate("screens.Profile.gender")} value={translate(`enums.${user.gender === "male" ? "Male" : "Female"}`)} />}
      {body ? <>{field("height", translate("rec18.profile.height"), unit("cm"), "decimal")}{field("weight", translate("rec18.profile.weight"), unit("kg"), "decimal")}
        {field("waist", translate("rec18.profile.waist"), unit("cm"), "decimal")}<Text style={[s.caption, { marginTop: 8 }]}>{translate("rec18.profile.bodyHint")}</Text></>
        : <Text style={s.muted}>{translate("screens.Profile.noHealthProfileDataYet")}</Text>}
      <WeightGoalFields goal={draft.weightGoal} screen={draft.weightScreen} sex={user?.gender?.toLowerCase()} age={ageOn(user?.dateOfBirth)}
        onGoal={weightGoal => set({ weightGoal })} onScreen={weightScreen => set({ weightScreen })} />
    </>,
    conditions: () => <>
      <UserConditions onChanged={() => { setChanged(true); void load(); }} embedded />
      <View style={{ gap: 8, marginTop: 14 }}><Text style={s.h3}>{translate("v3.profile.complications")}</Text>
        <View style={s.row}>{p.vocabulary.complications.map(c => { const rec = p.complications.find(x => x.code === c);
          return <Chip key={c} label={translate(`v3.complication.${c}`, { defaultValue: c })} active={!!rec} onPress={() => void act(() => rec ? removeComplicationV3(rec.id) : addComplicationV3(c))} />; })}</View></View>
      <Choices testID="complications-checked" label={translate("v3.profile.assessed")} hint={translate("rec19a.complicationsHint")} options={["assessed", "not_assessed", "unknown"] as const} value={p.complication_status} text={status}
        onChange={v => void act(() => updateHealthProfileV3({ complicationStatus: v }), focus?.field === "complication_status")} />
      <Choices testID="clearance" label={translate("v3.profile.clearance")} options={["obtained", "not_obtained", "unknown"] as const} value={p.medical_clearance_status} text={status}
        onChange={v => void act(() => updateHealthProfileV3({ medicalClearanceStatus: v }), focus?.section === "clearance")} />
    </>,
    measurements: () => <>
      <LinkRow testID="profile-open-labs" icon="flask-outline" title={translate("screens.LabResults.labResults")} onPress={onOpenLabs && (() => guard(onOpenLabs))}
        value={latest.labs.slice(0, 3).map(v => `${translate(`rec18.labs.test.${v.field.key}`)} ${v.value} ${unit(v.field.unit)}`).join(" · ") || translate("rec18.profile.labsHint")} />
      <LinkRow testID="profile-open-bp" icon="heart-outline" title={translate("screens.BloodPressure.bloodPressure")} onPress={onOpenBloodPressure && (() => guard(onOpenBloodPressure))}
        value={latest.bp ? `${latest.bp.systolic}/${latest.bp.diastolic} ${unit("mmHg")} · ${day(latest.bp.measuredAt ?? "")}` : none} />
      <Text style={[s.h3, { marginTop: 14 }]}>{translate("rec18.profile.glucoseTitle")}</Text>
      <Text style={s.caption}>{translate("rec18.profile.glucoseHint")}</Text>
      {field("glucose", translate("rec18.profile.glucose"), unit("mg/dL"), "decimal", { hint: saved("random_glucose") })}
      {!!draft.glucose.trim() && <>
        <WhenFields value={draft} timeChosen={timeChosen} onChange={(w, chosen) => { set(w); setTimeChosen(chosen); }} dateText={translate("screens.BloodPressure.dateMeasured")} timeText={translate("rec18.when.time")}
          hint={translate("rec18.profile.glucoseTime")} />
        <Choices label={translate("rec18.context.title")} options={GLUCOSE_CONTEXTS} value={draft.glucoseContext} text={c => translate(`rec18.context.${c}`)}
          onChange={c => set({ glucoseContext: draft.glucoseContext === c ? "" : c })} /></>}
    </>,
    medications: () => <>
      <LinkRow testID="profile-open-medications" icon="medkit-outline" title={translate("rec18.profile.manageMedicines")} value={active.length ? active.map(m => m.name).join(sep) : translate("rec18.profile.noMedicines")}
        onPress={onOpenMedications && (() => guard(onOpenMedications))} />
      <LinkRow testID="profile-open-reminders" icon="alarm-outline" title={translate("reminders.title")} value={translate("rec18.profile.reminders", { count: latest.reminders })}
        onPress={onOpenReminders && (() => guard(onOpenReminders))} />
      <Choices testID="medication-list" label={translate("v3.profile.listComplete")} options={["complete", "incomplete", "unknown"] as const} value={p.medication_list_status} text={status}
        onChange={v => void act(() => updateHealthProfileV3({ medicationListStatus: v }), focus?.field === "medication_list_status")} />
      {active.length > 0 && <><Text style={[s.h3, { marginTop: 14 }]}>{translate("rec18.profile.medicineTypes")}</Text><Text style={s.caption}>{translate("v3.profile.medicationsHint")}</Text></>}
      {active.map(m => <MedicineType key={m.id} m={m} classes={p.vocabulary.medication_classes} sep={sep} onChange={c => void act(() => setMedicationClassV3(m.id, c), focus?.field === "medication_class")} />)}
    </>,
    nutrition: () => <>
      <Choices label={translate("v3.profile.diet")} options={["regular", "vegetarian", "lacto_vegetarian", "vegan", "pescetarian"] as const} value={draft.diet} text={v => translate(`v3.diet.${v}`)} onChange={diet => set({ diet })} />
      <WordPicker kind="allergy" label={translate("v3.profile.allergies")} hint={translate("rec18.profile.allergyHint")} value={draft.allergies} onChange={allergies => set({ allergies })} />
      {body && <RegionalPreferencePicker testID="profile-v3-regional-preference" value={draft.regional} onChange={regional => set({ regional })} />}
      {body && field("water", translate("rec18.profile.water"), translate("rec18.profile.litres"), "decimal")}
      <MealTimeFields value={draft.schedule} onChange={schedule => set({ schedule })} />
    </>,
    activity: () => <>
      {body && <NasemActivityPicker testID="profile-v3-nasem-activity" value={draft.nasem} showError={focus?.field === "nasem_activity_category"} onChange={nasem => set({ nasem })} />}
      <View style={{ gap: 8, marginTop: 4 }}>{field("minutes", translate("v3.profile.minutes"), translate("rec18.profile.min"), "integer", { testID: "profile-available-minutes", hint: translate("rec18.profile.minutesHint"), maxLength: 3 })}
        <View style={s.row}>{MINUTES.map(n => <Chip key={n} testID={`minutes-${n}`} label={translate("v3.plan.minutes", { n })} active={draft.minutes.trim() === String(n)} onPress={() => set({ minutes: String(n) })} />)}</View></View>
      <AvailabilityFields value={draft.schedule} onChange={schedule => set({ schedule })} />
      <WordPicker kind="activity" label={translate("v3.profile.preferences")} hint={translate("rec18.profile.preferencesHint")} value={draft.preferences} onChange={preferences => set({ preferences })} />
      <WordPicker kind="equipment" label={translate("rec18.profile.equipment")} value={draft.equipment} onChange={equipment => set({ equipment })} />
      <WordPicker kind="limitation" label={translate("v3.profile.limitations")} value={draft.limitations} onChange={limitations => set({ limitations })} />
      <Choices label={translate("v3.profile.fitness")} options={["low", "moderate", "high", "unknown"] as const} value={draft.fitness} text={v => translate(`v3.profile.fitnessLevel.${v}`)} onChange={fitness => set({ fitness })} />
      <Choices label={translate("v3.profile.setting")} options={["indoor", "outdoor", "either"] as const} value={draft.setting} text={v => translate(`v3.profile.settingValue.${v}`)} onChange={setting => set({ setting })} />
      {body && <Choices label={translate("screens.Profile.activityLevel")} hint={translate("rec18.profile.activityLevelHint")} options={ACTIVITY_LEVELS} value={draft.activityLevel}
        text={v => translate(`screens.Profile.${v === "VeryActive" ? "veryActive" : v.toLowerCase()}`)} onChange={activityLevel => set({ activityLevel })} />}
      <Text style={[s.h3, { marginTop: 16 }]}>{translate("v3.profile.activityTitle")}</Text><Text style={s.caption}>{translate("rec18.profile.measuredHint")}</Text>
      {field("weekly", translate("v3.measurement.weekly_activity_minutes"), undefined, "integer", { hint: saved("weekly_activity_minutes") })}
      {field("steps", translate("v3.measurement.daily_steps"), undefined, "integer", { hint: saved("daily_steps") })}
      {field("heartRate", translate("v3.measurement.resting_heart_rate"), undefined, "integer", { hint: saved("resting_heart_rate") })}
    </>,
    lifestyle: () => <>{body ? <>
      {field("sleep", translate("rec18.profile.sleep"), translate("rec18.profile.hours"), "decimal", { hint: saved("sleep_duration") })}
      <Choices label={translate("rec18.profile.stress")} options={["Low", "Medium", "High"] as StressLevel[]} value={draft.stress} text={v => translate(`rec18.profile.stressLevel.${v}`)} onChange={stress => set({ stress })} />
      <Choices label={translate("rec18.profile.smoking")} options={["yes", "no"] as const} value={draft.smoker === null ? null : draft.smoker ? "yes" : "no"} text={v => translate(`rec18.profile.${v}`)} onChange={v => set({ smoker: v === "yes" })} />
    </> : <Text style={s.muted}>{translate("screens.Profile.noHealthProfileDataYet")}</Text>}
      <UsualDayFields value={draft.schedule} onChange={schedule => set({ schedule })} /></>,
    connected: () => <LinkRow testID="profile-open-connected" icon="watch-outline" title={translate("wearables.homeEntry")} value={translate("rec18.profile.connectedHint")} onPress={onOpenConnected && (() => guard(onOpenConnected))} /> };

  return (
    <LocalizedView style={s.screen} testID="health-profile-screen">
      <Header title={translate("rec18.profile.title")} onBack={() => guard(onBack)} />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <ScrollView ref={scroll} contentContainerStyle={[s.body, { width: "100%", maxWidth: 560, alignSelf: "center", paddingBottom: 48 + bottom }]} keyboardShouldPersistTaps="handled">
          <Text style={s.muted}>{translate("rec18.profile.intro")}</Text>
          {focus && <Card tone="notice"><Text testID="profile-focus-notice" style={s.text}>{translate("rec18.profile.focus")}</Text></Card>}
          <ErrorBanner message={error} onDismiss={() => setError(null)} />
          <ErrorBanner message={notice} tone="success" onDismiss={() => setNotice(null)} />
          {changed && onOpenRecommendations && <Card tone="soft"><Text style={s.text}>{translate("experience.profileChanged")}</Text>
            <Button label={translate("experience.seeUpdated")} icon="sparkles-outline" onPress={() => guard(onOpenRecommendations)} /></Card>}
          {SECTIONS.map(k => (
            <View key={k} onLayout={e => { if (k === wanted && !jumped.current) { jumped.current = true; scroll.current?.scrollTo({ y: Math.max(0, e.nativeEvent.layout.y - 12), animated: false }); } }}>
              <ProfileSection id={k} icon={ICON[k]} title={translate(`rec18.profile.section.${k}`)} summary={summary[k]} open={open === k} missing={missing[k]}
                onToggle={() => guard(() => { reset(); setOpen(o => (o === k ? null : k)); })}>
                {open === k && <>{content[k]()}<SaveBar testID={`profile-save-${k}`} dirty={dirty} valid={valid} busy={busy} onSave={() => void save()} onCancel={reset} /></>}
              </ProfileSection>
            </View>))}
        </ScrollView>
      </KeyboardAvoidingView>
      {dialog}
    </LocalizedView>);
}

/** The type of one medicine: what the plan uses now, and the full list only when the user wants to change it. */
function MedicineType({ m, classes, sep, onChange }: { m: HealthProfileV3["medications"][number]; classes: string[]; sep: string; onChange: (c: string | null) => void }) {
  const known = m.medication_class ? [m.medication_class] : m.engine_classes ?? [];
  const [choose, setChoose] = useState(known.length === 0);
  const name = (c: string) => translate(`v3.medClass.${c}`, { defaultValue: c });
  return (
    <View style={{ gap: 6, marginTop: 10 }}>
      <Text style={s.h3}>{m.name}</Text>
      <Text testID="profile-medication-engine-class" style={s.caption}>{known.length ? translate("rec18.profile.typeUsed", { list: known.map(name).join(sep) }) : translate("v3.profile.unclassified")}</Text>
      {choose ? <View style={s.row}>{classes.map(c => <Chip key={c} label={name(c)} active={m.medication_class === c} onPress={() => { onChange(m.medication_class === c ? null : c); setChoose(false); }} />)}</View>
        : <Text style={[s.link, { paddingVertical: 10 }]} accessibilityRole="button" onPress={() => setChoose(true)}>{translate("rec18.profile.changeType")}</Text>}
    </View>);
}
