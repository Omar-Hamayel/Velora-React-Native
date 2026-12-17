// STEP 5E: the extra health information the personalised engine needs and the app did not store before:
// medication classes and whether the list is complete, assessed complications, medical clearance, limitations,
// allergies, dietary and exercise preferences, equipment, time, and activity measurements (steps, weekly activity
// minutes, resting heart rate, sleep) plus a non-fasting glucose reading. Only values the user types are saved, with the
// time of entry; an empty field saves nothing (missing stays missing).
import React, { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { ActivityIndicator, ScrollView, View } from "react-native";
import { Text, TextInput } from "../components/LocalizedText";
import LocalizedView from "../components/LocalizedView";
import ErrorBanner from "../components/ErrorBanner";
import { translate } from "../localization/core";
import { addComplicationV3, addMeasurementV3, getHealthProfileV3, removeComplicationV3, setMedicationClassV3, updateHealthProfileV3,
  type HealthProfileV3 } from "../api/v3Api";
import { Button, Card, Chip, COLORS, Header, s } from "../v3/ui";
import { parseMeasurement } from "../v3/display";
import { labDateIso } from "../v3/timing";
import { testingCopy } from "../localization/rec12f";
import { measurementDateLabel, presentationLabel } from "../localization/presentation";
import { getUserHealthProfile, nasemCategoryFromLabel, regionalPreferenceFromLabel, saveNasemActivityCategory,
  saveRegionalFoodPreference, type NasemActivityCategory, type RegionalFoodPreference } from "../api/authApi";
import NasemActivityPicker from "../components/NasemActivityPicker";
import RegionalPreferencePicker from "../components/RegionalPreferencePicker";

/** REC13B (D1): the field a plan asked for (``field``) and the card that holds it (``section``). */
export type ProfileFocus = { field: string; section: string };

const splitList = (t: string) => t.split(/[,،]/).map(x => x.trim()).filter(Boolean);

/** REC-12B: how each kind of information is used by the recommendation engine (verified against the engine with fictional profiles:
 * docs/ml/v2/rec12b/measurement_effects_s1.md and _s6.md in the Agent repository). Shown so a user knows why a value matters before and after saving it. */
const EFFECTS: [string, string][] = [["bloodPressure", "safety"], ["glucose", "safety"], ["hba1c", "scoring"],
  ["cholesterol", "information"], ["weight", "scoring"], ["activity", "scoring"], ["sleep", "scoring"], ["medications", "safety"],
  ["conditions", "eligibility"]];

export default function HealthProfileV3Screen({ onBack, onOpenRecommendations, focus }: { onBack: () => void;
  onOpenRecommendations?: () => void; focus?: ProfileFocus | null }) {
  // REC13B (D1): opened from a plan that needs a field: scroll to its card, focus it, and after it is saved go back to
  // the plan, which is rebuilt from the saved record (the Backend fingerprint changes, so no stored plan is reused)
  const scrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const sectionY = useRef<Record<string, number>>({});
  const at = (section: string) => ({ onLayout: (e: { nativeEvent: { layout: { y: number } } }) => {
    sectionY.current[section] = e.nativeEvent.layout.y;
    if (focus?.section === section) scrollRef.current?.scrollTo({ y: Math.max(0, e.nativeEvent.layout.y - 12), animated: true });
  } });
  const focused = (section: string) => focus?.section === section ? { borderWidth: 2, borderColor: COLORS.teal } : undefined;
  const { i18n } = useTranslation();
  const lang = i18n.language === "ar" ? "ar" : "en";
  const copy = testingCopy[lang];
  const [p, setP] = useState<HealthProfileV3 | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [allergies, setAllergies] = useState("");
  const [limitations, setLimitations] = useState("");
  const [equipment, setEquipment] = useState("");
  const [prefs, setPrefs] = useState("");
  const [minutes, setMinutes] = useState("");
  const [steps, setSteps] = useState("");
  const [hr, setHr] = useState("");
  const [weekly, setWeekly] = useState("");
  const [sleep, setSleep] = useState("");
  const [glucose, setGlucose] = useState("");
  const [potassium, setPotassium] = useState("");
  const [egfr, setEgfr] = useState("");
  const [uacr, setUacr] = useState("");
  const [labDate, setLabDate] = useState("");
  const [changed, setChanged] = useState(false);
  // REC13C (signed Q17): the explicit NASEM physical activity category (stored on the health profile)
  const [nasem, setNasem] = useState<NasemActivityCategory | null>(null);
  // REC13D-AM: optional regional food preference (stored on the health profile; familiarity only)
  const [regional, setRegional] = useState<RegionalFoodPreference | null>(null);
  const [showEffects, setShowEffects] = useState(false);

  const load = async () => {
    try {
      const d = await getHealthProfileV3(); setP(d);
      setAllergies(d.allergies.join(", ")); setLimitations(d.physical_limitations.join(", "));
      setEquipment(d.available_equipment.join(", ")); setPrefs(d.exercise_preferences.join(", "));
      setMinutes(d.available_minutes_per_day ? String(d.available_minutes_per_day) : "");
      const hp = await getUserHealthProfile().catch(() => null);
      setNasem(nasemCategoryFromLabel(hp?.nasemActivityCategory));
      setRegional(regionalPreferenceFromLabel(hp?.regionalFoodPreference));
    } catch (e) { setError((e as Error).message); }
  };
  useEffect(() => { void load(); }, []);
  const act = async (fn: () => Promise<unknown>): Promise<boolean> => { setError(null); setNotice(null);
    try { await fn(); await load(); setNotice(translate("v3.profile.saved")); setChanged(true); return true; }
    catch (e) { setError((e as Error).message); return false; } };

  if (!p) return <LocalizedView style={s.screen}><Header title={translate("v3.profile.title")} onBack={onBack} />
    {error ? <ErrorBanner message={error} /> : <ActivityIndicator color={COLORS.teal} />}</LocalizedView>;
  const update = (patch: Record<string, unknown>) => act(() => updateHealthProfileV3(patch));
  return (
    <LocalizedView style={s.screen}>
      <Header title={translate("v3.profile.title")} onBack={onBack} />
      <ScrollView ref={scrollRef} contentContainerStyle={s.body} keyboardShouldPersistTaps="handled">
        {focus && <Card tone="notice"><Text testID="profile-focus-notice" style={s.text}>{translate("v3.plan.profileFocus")}</Text></Card>}
        {error && <ErrorBanner message={error} />}
        {notice && <ErrorBanner message={notice} tone="success" />}
        {changed && onOpenRecommendations && (
          <Card tone="soft">
            <Text style={s.text}>{translate("experience.profileChanged")}</Text>
            <Button label={translate("experience.seeUpdated")} icon="sparkles-outline" onPress={onOpenRecommendations} />
          </Card>)}
        <Card>
          <Chip label={translate("experience.effects.title")} icon={showEffects ? "chevron-up" : "information-circle-outline"}
            active={showEffects} onPress={() => setShowEffects(v => !v)} />
          {showEffects && EFFECTS.map(([k, kind]) => (
            <View key={k} style={{ gap: 1 }}>
              <Text style={s.h3}>{translate(`experience.effects.${k}.name`)} · <Text style={[s.caption, { color: COLORS.tealDark }]}>
                {translate(`experience.effects.kinds.${kind}`)}</Text></Text>
              <Text style={s.caption}>{translate(`experience.effects.${k}.text`)}</Text>
            </View>))}
        </Card>
        <View {...at("medications")}><Card style={focused("medications")}>
          <Text style={s.h2}>{translate("v3.profile.medications")}</Text>
          <Text style={s.muted}>{translate("v3.profile.medicationsHint")}</Text>
          {p.medications.filter(m => m.active).map(m => (
            <View key={m.id} style={{ gap: 4 }}>
              <Text style={s.text}>{m.name}{m.dose ? ` · ${m.dose}` : ""}</Text>
              {!m.medication_class && <Text testID="profile-medication-engine-class" style={s.caption}>{(m.engine_classes ?? []).length
                ? translate("v3.profile.engineClass", { list: (m.engine_classes ?? []).map(c => translate(`v3.medClass.${c}`, { defaultValue: c }))
                    .join(lang === "ar" ? "، " : ", ") })
                : translate("v3.profile.unclassified")}</Text>}
              <View style={s.row}>{p.vocabulary.medication_classes.map(c => (
                <Chip key={c} label={translate(`v3.medClass.${c}`, { defaultValue: c })} active={m.medication_class === c}
                  onPress={() => void act(() => setMedicationClassV3(m.id, m.medication_class === c ? null : c))} />))}</View>
            </View>))}
          <Text style={s.label}>{translate("v3.profile.listComplete")}</Text>
          <View style={s.row}>{(["complete", "incomplete", "unknown"] as const).map(v => (
            <Chip key={v} label={translate(`v3.profile.status.${v}`)} active={p.medication_list_status === v} onPress={() => void update({ medicationListStatus: v })} />))}</View>
        </Card></View>
        <View {...at("clearance")}><Card style={focused("clearance")}>
          <Text style={s.h2}>{translate("v3.profile.complications")}</Text>
          <View style={s.row}>{p.vocabulary.complications.map(c => {
            const rec = p.complications.find(x => x.code === c);
            return <Chip key={c} label={translate(`v3.complication.${c}`, { defaultValue: c })} active={!!rec}
              onPress={() => void act(() => rec ? removeComplicationV3(rec.id) : addComplicationV3(c))} />; })}</View>
          <Text style={s.label}>{translate("v3.profile.assessed")}</Text>
          <View style={s.row}>{(["assessed", "not_assessed", "unknown"] as const).map(v => (
            <Chip key={v} label={translate(`v3.profile.status.${v}`)} active={p.complication_status === v} onPress={() => void update({ complicationStatus: v })} />))}</View>
          <Text style={s.label}>{translate("v3.profile.clearance")}</Text>
          <View style={s.row}>{(["obtained", "not_obtained", "unknown"] as const).map(v => (
            <Chip key={v} label={translate(`v3.profile.status.${v}`)} active={p.medical_clearance_status === v} onPress={() => void update({ medicalClearanceStatus: v })} />))}</View>
        </Card></View>
        <Card>
          <Text style={s.h2}>{translate("v3.profile.foodTitle")}</Text>
          <Text style={s.label}>{translate("v3.profile.allergies")}</Text>
          <TextInput style={s.input} value={allergies} onChangeText={setAllergies} placeholder={translate("v3.profile.listPlaceholder")} />
          <Text style={s.label}>{translate("v3.profile.diet")}</Text>
          <View style={s.row}>{["regular", "vegetarian", "lacto_vegetarian", "vegan", "pescetarian"].map(v => (
            <Chip key={v} label={translate(`v3.diet.${v}`)} active={p.dietary_pattern === v} onPress={() => void update({ dietaryPattern: v })} />))}</View>
          <Button label={translate("common.save", { defaultValue: "Save" })} onPress={() => void update({ allergies: splitList(allergies) })} />
        </Card>
        <View {...at("exercise")}><Card style={focused("exercise")}>
          <Text style={s.h2}>{translate("v3.profile.exerciseTitle")}</Text>
          <Text style={s.label}>{translate("v3.profile.fitness")}</Text>
          <View style={s.row}>{["low", "moderate", "high", "unknown"].map(v => (
            <Chip key={v} label={translate(`v3.profile.fitnessLevel.${v}`)} active={p.fitness_level === v} onPress={() => void update({ fitnessLevel: v })} />))}</View>
          <Text style={s.label}>{translate("v3.profile.setting")}</Text>
          <View style={s.row}>{["indoor", "outdoor", "either"].map(v => (
            <Chip key={v} label={translate(`v3.profile.settingValue.${v}`)} active={p.indoor_outdoor_preference === v} onPress={() => void update({ indoorOutdoorPreference: v })} />))}</View>
          <Text style={s.label}>{translate("v3.profile.limitations")}</Text>
          <TextInput style={s.input} value={limitations} onChangeText={setLimitations} placeholder={translate("v3.profile.listPlaceholder")} />
          <Text style={s.label}>{translate("v3.profile.equipment")}</Text>
          <TextInput style={s.input} value={equipment} onChangeText={setEquipment} placeholder={translate("v3.profile.listPlaceholder")} />
          <Text style={s.label}>{translate("v3.profile.preferences")}</Text>
          <TextInput style={s.input} value={prefs} onChangeText={setPrefs} placeholder={translate("v3.profile.listPlaceholder")} />
          <Text style={s.label}>{translate("v3.profile.minutes")}</Text>
          <TextInput testID="profile-available-minutes" style={s.input} keyboardType="number-pad" value={minutes} onChangeText={setMinutes}
            autoFocus={focus?.field === "available_minutes_per_day"} />
          <Button testID="profile-exercise-save" label={translate("common.save", { defaultValue: "Save" })} onPress={() => void (async () => {
            const ok = await update({
              physicalLimitations: splitList(limitations), availableEquipment: splitList(equipment), exercisePreferences: splitList(prefs),
              availableMinutesPerDay: minutes ? Number(minutes) : null });
            // the plan asked for these minutes: once they are saved, go back to the plan, which is rebuilt automatically
            if (ok && focus?.field === "available_minutes_per_day" && minutes && onOpenRecommendations) onOpenRecommendations();
          })()} />
        </Card></View>
        <View {...at("activity")}><Card style={focused("activity")}>
          <Text style={s.h2}>{translate("v3.profile.activityTitle")}</Text>
          <NasemActivityPicker testID="profile-v3-nasem-activity" value={nasem} showError={focus?.field === "nasem_activity_category"}
            onChange={(c) => void (async () => {
              setNasem(c);
              const ok = await act(() => saveNasemActivityCategory(c));
              // the plan asked for this answer: once it is saved, go back to the plan, which is rebuilt automatically
              if (ok && focus?.field === "nasem_activity_category" && onOpenRecommendations) onOpenRecommendations();
            })()} />
          <RegionalPreferencePicker testID="profile-v3-regional-preference" value={regional}
            onChange={(r) => void (async () => {
              setRegional(r);
              // saving changes the context fingerprint, so recommendations and the plan are rebuilt on the next request
              await act(() => saveRegionalFoodPreference(r));
            })()} />
          <Text style={s.label}>{translate("v3.measurement.daily_steps")}</Text>
          <TextInput style={s.input} keyboardType="number-pad" value={steps} onChangeText={setSteps} />
          <Text style={s.label}>{translate("v3.measurement.resting_heart_rate")}</Text>
          <TextInput style={s.input} keyboardType="number-pad" value={hr} onChangeText={setHr} />
          <Text style={s.label}>{translate("v3.measurement.weekly_activity_minutes")}</Text>
          <TextInput style={s.input} keyboardType="number-pad" value={weekly} onChangeText={setWeekly} />
          <Text style={s.label}>{translate("v3.measurement.sleep_duration")}</Text>
          <TextInput style={s.input} keyboardType="decimal-pad" value={sleep} onChangeText={setSleep} />
          <Text style={s.label}>{translate("v3.measurement.random_glucose")} (mg/dL)</Text>
          <TextInput style={s.input} keyboardType="number-pad" value={glucose} onChangeText={setGlucose} />
          <Button label={translate("common.save", { defaultValue: "Save" })} onPress={() => void act(async () => {
            const now = new Date().toISOString();
            const num = parseMeasurement;
            const entries: [string, string][] = [["daily_steps", steps], ["resting_heart_rate", hr],
              ["weekly_activity_minutes", weekly], ["sleep_duration", sleep], ["random_glucose", glucose]];
            for (const [name, text] of entries) {
              if (!text.trim()) continue;
              const v = num(text);
              if (v === null) throw new Error(translate("v3.profile.invalidNumber", { defaultValue: "Enter a number such as 30 or 6.5." }));
              await addMeasurementV3(name, v, now);
            }
            setSteps(""); setHr(""); setWeekly(""); setSleep(""); setGlucose(""); })} />
        </Card></View>
        <View {...at("kidney_labs")}><Card style={focused("kidney_labs")}>
          <Text style={s.h2}>{translate("v3.profile.kidneyLabsTitle")}</Text>
          <Text style={s.label}>{translate("v3.measurement.serum_potassium")} (mmol/L)</Text>
          <TextInput style={s.input} keyboardType="decimal-pad" value={potassium} onChangeText={setPotassium} />
          <Text style={s.label}>{translate("v3.measurement.egfr")} (mL/min/1.73m²)</Text>
          <TextInput style={s.input} keyboardType="number-pad" value={egfr} onChangeText={setEgfr} />
          <Text style={s.label}>{translate("v3.measurement.uacr")} (mg/g)</Text>
          <TextInput style={s.input} keyboardType="decimal-pad" value={uacr} onChangeText={setUacr} />
          <Text style={s.label}>{translate("v3.profile.labDate")}</Text>
          <TextInput style={s.input} value={labDate} onChangeText={setLabDate} placeholder="DD/MM/YYYY" />
          <Button label={translate("common.save", { defaultValue: "Save" })} onPress={() => void act(async () => {
            const at = labDateIso(labDate);
            if (!at) throw new Error(translate("v3.profile.labDate"));
            const entries: [string, string][] = [["serum_potassium", potassium], ["egfr", egfr], ["uacr", uacr]];
            for (const [name, text] of entries) {
              if (!text.trim()) continue;
              const v = parseMeasurement(text);
              if (v === null) throw new Error(translate("v3.profile.invalidNumber", { defaultValue: "Enter a number such as 30 or 6.5." }));
              await addMeasurementV3(name, v, at, "lab_report");
            }
            setPotassium(""); setEgfr(""); setUacr(""); setLabDate(""); })} />
          {p.measurements.map(m => <Text key={m.name} style={s.muted}>{translate(`v3.measurement.${m.name}`, { defaultValue:
            m.name === "mscoff_yes" ? copy.mscoff : m.name === "paid5_total" ? copy.paid5 : m.name })}: {m.value} {presentationLabel("unit", m.unit, lang)} · {measurementDateLabel(m.measured_at, lang)}</Text>)}
        </Card></View>
      </ScrollView>
    </LocalizedView>
  );
}
