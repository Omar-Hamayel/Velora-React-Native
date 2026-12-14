// STEP 5E: the extra health information the personalised engine needs and the app did not store before:
// medication classes and whether the list is complete, assessed complications, medical clearance, limitations,
// allergies, dietary and exercise preferences, equipment, time, and activity measurements (steps, weekly activity
// minutes, resting heart rate, sleep) plus a non-fasting glucose reading. Only values the user types are saved, with the
// time of entry; an empty field saves nothing (missing stays missing).
import React, { useEffect, useState } from "react";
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
import { getDeploymentInfo } from "../api/v3Api";
import { testingCopy } from "../localization/rec12f";
import { measurementDateLabel, presentationLabel } from "../localization/presentation";

const splitList = (t: string) => t.split(/[,،]/).map(x => x.trim()).filter(Boolean);

/** REC-12B: how each kind of information is used by the recommendation engine (verified against the engine with fictional profiles:
 * docs/ml/v2/rec12b/measurement_effects_s1.md and _s6.md in the Agent repository). Shown so a user knows why a value matters before and after saving it. */
const EFFECTS: [string, string][] = [["bloodPressure", "safety"], ["glucose", "safety"], ["hba1c", "scoring"],
  ["cholesterol", "information"], ["weight", "scoring"], ["activity", "scoring"], ["sleep", "scoring"], ["medications", "safety"],
  ["conditions", "eligibility"]];

export default function HealthProfileV3Screen({ onBack, onOpenRecommendations }: { onBack: () => void; onOpenRecommendations?: () => void }) {
  const { i18n } = useTranslation();
  const lang = i18n.language === "ar" ? "ar" : "en";
  const copy = testingCopy[lang];
  const [testing, setTesting] = useState(false);
  const [mscoff, setMscoff] = useState("");
  const [paid5, setPaid5] = useState("");
  useEffect(() => { getDeploymentInfo().then(x => setTesting(x.testing_deployment)).catch(() => setTesting(false)); }, []);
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
  const [showEffects, setShowEffects] = useState(false);

  const load = async () => {
    try {
      const d = await getHealthProfileV3(); setP(d);
      setAllergies(d.allergies.join(", ")); setLimitations(d.physical_limitations.join(", "));
      setEquipment(d.available_equipment.join(", ")); setPrefs(d.exercise_preferences.join(", "));
      setMinutes(d.available_minutes_per_day ? String(d.available_minutes_per_day) : "");
    } catch (e) { setError((e as Error).message); }
  };
  useEffect(() => { void load(); }, []);
  const act = async (fn: () => Promise<unknown>) => { setError(null); setNotice(null);
    try { await fn(); await load(); setNotice(translate("v3.profile.saved")); setChanged(true); } catch (e) { setError((e as Error).message); } };

  if (!p) return <LocalizedView style={s.screen}><Header title={translate("v3.profile.title")} onBack={onBack} />
    {error ? <ErrorBanner message={error} /> : <ActivityIndicator color={COLORS.teal} />}</LocalizedView>;
  const update = (patch: Record<string, unknown>) => act(() => updateHealthProfileV3(patch));
  return (
    <LocalizedView style={s.screen}>
      <Header title={translate("v3.profile.title")} onBack={onBack} />
      <ScrollView contentContainerStyle={s.body} keyboardShouldPersistTaps="handled">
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
        <Card>
          <Text style={s.h2}>{translate("v3.profile.medications")}</Text>
          <Text style={s.muted}>{translate("v3.profile.medicationsHint")}</Text>
          {p.medications.filter(m => m.active).map(m => (
            <View key={m.id} style={{ gap: 4 }}>
              <Text style={s.text}>{m.name}{m.dose ? ` · ${m.dose}` : ""}</Text>
              <View style={s.row}>{p.vocabulary.medication_classes.map(c => (
                <Chip key={c} label={translate(`v3.medClass.${c}`, { defaultValue: c })} active={m.medication_class === c}
                  onPress={() => void act(() => setMedicationClassV3(m.id, m.medication_class === c ? null : c))} />))}</View>
            </View>))}
          <Text style={s.label}>{translate("v3.profile.listComplete")}</Text>
          <View style={s.row}>{(["complete", "incomplete", "unknown"] as const).map(v => (
            <Chip key={v} label={translate(`v3.profile.status.${v}`)} active={p.medication_list_status === v} onPress={() => void update({ medicationListStatus: v })} />))}</View>
        </Card>
        <Card>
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
        </Card>
        <Card>
          <Text style={s.h2}>{translate("v3.profile.foodTitle")}</Text>
          <Text style={s.label}>{translate("v3.profile.allergies")}</Text>
          <TextInput style={s.input} value={allergies} onChangeText={setAllergies} placeholder={translate("v3.profile.listPlaceholder")} />
          <Text style={s.label}>{translate("v3.profile.diet")}</Text>
          <View style={s.row}>{["regular", "vegetarian", "lacto_vegetarian", "vegan", "pescetarian"].map(v => (
            <Chip key={v} label={translate(`v3.diet.${v}`)} active={p.dietary_pattern === v} onPress={() => void update({ dietaryPattern: v })} />))}</View>
          <Button label={translate("common.save", { defaultValue: "Save" })} onPress={() => void update({ allergies: splitList(allergies) })} />
        </Card>
        <Card>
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
          <TextInput style={s.input} keyboardType="number-pad" value={minutes} onChangeText={setMinutes} />
          <Button label={translate("common.save", { defaultValue: "Save" })} onPress={() => void update({
            physicalLimitations: splitList(limitations), availableEquipment: splitList(equipment), exercisePreferences: splitList(prefs),
            availableMinutesPerDay: minutes ? Number(minutes) : null })} />
        </Card>
        <Card>
          <Text style={s.h2}>{translate("v3.profile.activityTitle")}</Text>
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
        </Card>
        <Card>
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
        </Card>
        {testing && <Card>
          <Text style={s.h2}>{copy.scoresTitle}</Text>
          <Text style={s.caption}>{copy.scoresHint}</Text>
          <Text style={s.label}>{copy.mscoff}</Text>
          <TextInput style={s.input} keyboardType="number-pad" value={mscoff} onChangeText={setMscoff} />
          <Text style={s.label}>{copy.paid5}</Text>
          <TextInput style={s.input} keyboardType="number-pad" value={paid5} onChangeText={setPaid5} />
          <Button label={translate("common.save")} onPress={() => void act(async () => {
            for (const [name, text, max] of [["mscoff_yes", mscoff, 5], ["paid5_total", paid5, 20]] as const) {
              if (!text.trim()) continue;
              const value = parseMeasurement(text);
              if (value === null || !Number.isInteger(value) || value > max) throw new Error(copy.invalid);
              await addMeasurementV3(name, value, new Date().toISOString());
            }
            setMscoff(""); setPaid5("");
          })} />
        </Card>}
      </ScrollView>
    </LocalizedView>
  );
}
