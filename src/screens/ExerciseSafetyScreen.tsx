// Exercise Safety Check (ExerciseSafetyScreeningV1). Reachable ONLY when EXERCISE_SAFETY_CHECK_ENABLED is true
// via the opt-in local launcher. Drafts are in memory only; the Agent evaluates eligibility after submission.
import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  AccessibilityInfo, ActivityIndicator, Alert, Platform, ScrollView, StatusBar, StyleSheet, TouchableOpacity, View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { Text, TextInput } from "../components/LocalizedText";
import ErrorBanner from "../components/ErrorBanner";
import LocalizedView from "../components/LocalizedView";
import { translate, i18n, medicalNumber } from "../localization/core";
import {
  ApiError, getCurrentExerciseScreening, getCurrentUser, getExerciseScreeningStatus, getUserDiseases, submitExerciseScreening,
} from "../api/authApi";
import {
  buildSubmitRequest, emptyDraft, draftForConditions, hasConcerningSymptom, HISTORY_KEYS, makeIdempotencyKey, MOBILITY_SITES, sectionsFor,
  SYMPTOM_KEYS, unanswered, type AccountGender, type Draft, type ExerciseScreeningStatus, type Intensity,
  type SelfReportedClearanceStatus, type Section, type TriAnswer,
} from "../screening/exerciseScreening";
import { EXERCISE_SAFETY_URGENT_CARE_LINE_ENABLED } from "../config/featureFlags";

const K = "screens.ExerciseSafety.";
const HEADER_TOP_INSET = Platform.OS === "ios" ? 54 : (StatusBar.currentHeight ?? 24) + 12;
const COLORS = { teal: "#14919B", tealTint: "#E3F7F1", black: "#1A1A1A", gray: "#6B7280", border: "#E4E7E7",
  white: "#FFFFFF", background: "#F5F8F7", warning: "#8A4B00", warningTint: "#FFF4E5" };
const TRI: TriAnswer[] = ["yes", "no", "unknown"];

type Props = { entry: "postOnboarding" | "records"; onBack: () => void };
type Mode = "loading" | "landing" | "form" | "confirmation";

function Choice<T extends string>({ label, value, options, optionLabel, onChange }: {
  label: string; value: T | null; options: T[]; optionLabel: (o: T) => string; onChange: (v: T) => void;
}) {
  return (
    <View style={styles.question} accessibilityRole="radiogroup" accessibilityLabel={label}>
      <Text style={styles.questionText}>{label}</Text>
      <View style={styles.choiceRow}>
        {options.map(o => {
          const selected = value === o;
          return (
            <TouchableOpacity key={o} onPress={() => onChange(o)} style={[styles.choice, selected && styles.choiceSelected]}
              accessibilityRole="radio" accessibilityState={{ selected }} accessibilityLabel={`${label} ${optionLabel(o)}`}>
              <Text style={[styles.choiceText, selected && styles.choiceTextSelected]}>{optionLabel(o)}</Text>
            </TouchableOpacity>
          );
        })}
      </View>
    </View>
  );
}

function NumberAnswer({ label, value, max, onChange }: {
  label: string; value: number | "unknown" | null; max: number; onChange: (v: number | "unknown" | null) => void;
}) {
  const [text, setText] = useState(typeof value === "number" ? String(value) : "");
  return (
    <View style={styles.question}>
      <Text style={styles.questionText}>{label}</Text>
      <View style={styles.choiceRow}>
        <TextInput value={text} keyboardType="number-pad" accessibilityLabel={label} style={styles.numberInput}
          onChangeText={t => {
            setText(t);
            const n = medicalNumber(t);
            onChange(Number.isInteger(n) && n >= 0 && n <= max ? n : null);
          }} />
        <TouchableOpacity onPress={() => { setText(""); onChange("unknown"); }} accessibilityRole="radio"
          accessibilityState={{ selected: value === "unknown" }}
          style={[styles.choice, value === "unknown" && styles.choiceSelected]}>
          <Text style={[styles.choiceText, value === "unknown" && styles.choiceTextSelected]}>{translate(K + "exercise.notSureNumber")}</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

export default function ExerciseSafetyScreen({ entry, onBack }: Props) {
  const gender = getCurrentUser()?.gender as AccountGender | undefined;
  const sections = useMemo(() => (gender ? sectionsFor(gender) : []), [gender]);
  const [mode, setMode] = useState<Mode>("loading");
  const [status, setStatus] = useState<ExerciseScreeningStatus | null>(null);
  const [recordedDiabetes,setRecordedDiabetes]=useState(false);
  const [basedOn, setBasedOn] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft>(emptyDraft);
  const [index, setIndex] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const keyRef = useRef<string | null>(null);   // one key per submission attempt; reused on retry
  const concerning = hasConcerningSymptom(draft);
  const section: Section | undefined = sections[index];

  async function load() {
    setMode("loading"); setError(null);
    try {
      const [s, current,conditions] = await Promise.all([getExerciseScreeningStatus(), getCurrentExerciseScreening(),getUserDiseases()]);
      setRecordedDiabetes(conditions.some(d=>d.isDiagnosed && d.conditionCode==="type_2_diabetes"));
      setStatus(s); setBasedOn(current?.screeningId ?? null); setMode("landing");
    } catch (e) {
      setError(e instanceof ApiError ? e.message : translate("errors.network")); setMode("landing");
    }
  }
  useEffect(() => { void load(); }, []);
  useEffect(() => { if (concerning) AccessibilityInfo.announceForAccessibility(translate(K + "warningSymptom")); }, [concerning]);

  const set = (patch: Partial<Draft>) => { keyRef.current = null; setDraft(d => ({ ...d, ...patch })); };
  const dirty = JSON.stringify(draft) !== JSON.stringify(emptyDraft());

  function leave() {
    if (mode !== "form" || !dirty) { onBack(); return; }
    Alert.alert(translate(K + "discardTitle"), translate(K + "discardBody"), [
      { text: translate(K + "keepEditing"), style: "cancel" },
      { text: translate(K + "discard"), style: "destructive", onPress: onBack },
    ]);
  }

  async function submit() {
    if (!gender || submitting) return;
    setSubmitting(true); setError(null);
    keyRef.current ??= makeIdempotencyKey();
    try {
      const saved = await submitExerciseScreening(buildSubmitRequest(draft, gender, basedOn), keyRef.current);
      setSavedAt(saved.answeredAtUtc); setBasedOn(saved.screeningId); keyRef.current = null; setMode("confirmation");
    } catch (e) {
      if (e instanceof ApiError && e.status === 409) {
        // Never auto-resubmit: reload the current screening and let the user review again.
        keyRef.current = null;
        setError(translate(K + "staleConflict"));
        try { setBasedOn((await getCurrentExerciseScreening())?.screeningId ?? null); } catch { /* keep message */ }
      } else {
        setError(e instanceof ApiError ? e.message : translate("errors.network"));   // retry reuses the same key
      }
    } finally { setSubmitting(false); }
  }

  const tri = (o: TriAnswer) => translate(K + "answers." + o);
  const missing = section ? unanswered(draft, section) : [];

  function renderSection(s: Section) {
    switch (s) {
      case "symptoms": return SYMPTOM_KEYS.map(k => (
        <View key={k}>
          <Choice label={translate(K + "symptoms." + k)} value={draft.symptoms[k]} options={TRI} optionLabel={tri}
            onChange={v => set({ symptoms: { ...draft.symptoms, [k]: v } })} />
          {draft.symptoms[k] === "yes" && <Text style={styles.inlineWarning}>{translate(K + "warningSymptom")}</Text>}
        </View>));
      case "history": return <>
        {HISTORY_KEYS.map(k => k==="knownMetabolicDisease" && recordedDiabetes ?
          <View key={k} testID="recorded-diabetes" style={styles.question}>
            <Text style={styles.questionText}>{translate(K+"history."+k)} · {tri("yes")}</Text>
            <Text style={styles.note}>{translate(K+"recordedDiabetes")}</Text>
          </View> : <Choice key={k} label={translate(K + "history." + k)} value={draft.history[k]} options={TRI} optionLabel={tri}
            onChange={v => set({ history: { ...draft.history, [k]: v },
              ...(k==="knownMetabolicDisease" ? {insulinOrInsulinSecretagogue:null}: {}) })} />)}
        {draft.history.knownMetabolicDisease==="yes" && <>
          <Choice label={translate(K+"insulinQuestion")} value={draft.insulinOrInsulinSecretagogue} options={TRI} optionLabel={tri}
            onChange={v=>set({insulinOrInsulinSecretagogue:v})}/>
          <Text style={styles.note}>{translate(K+"insulinHint")}</Text>
        </>}
      </>;
      case "pregnancy": return (
        <Choice label={translate(K + "pregnancyQuestion")} value={draft.pregnancyStatus} options={TRI} optionLabel={tri}
          onChange={v => set({ pregnancyStatus: v })} />);
      case "exercise": return (<>
        <Choice label={translate(K + "exercise.currentlyExercising")} value={draft.currentlyExercising} options={TRI} optionLabel={tri}
          onChange={v => set(v === "yes" ? { currentlyExercising: v } : { currentlyExercising: v, exerciseDaysPerWeek: null,
            exerciseMinutesPerSession: null, usualExerciseIntensity: null, regularForAtLeast3Months: null })} />
        {draft.currentlyExercising === "yes" && (<>
          <NumberAnswer label={translate(K + "exercise.days")} value={draft.exerciseDaysPerWeek} max={7} onChange={v => set({ exerciseDaysPerWeek: v })} />
          <NumberAnswer label={translate(K + "exercise.minutes")} value={draft.exerciseMinutesPerSession} max={600} onChange={v => set({ exerciseMinutesPerSession: v })} />
          <Choice<Intensity> label={translate(K + "exercise.intensity")} value={draft.usualExerciseIntensity}
            options={["light", "moderate", "vigorous", "unknown"]} optionLabel={o => translate(K + "exercise.intensityOptions." + o)}
            onChange={v => set({ usualExerciseIntensity: v })} />
          <Choice label={translate(K + "exercise.regular3Months")} value={draft.regularForAtLeast3Months} options={TRI} optionLabel={tri}
            onChange={v => set({ regularForAtLeast3Months: v })} />
        </>)}
      </>);
      case "limitations": return (<>
        <Choice label={translate(K + "limitations.joint")} value={draft.jointOrMobilityLimitations} options={TRI} optionLabel={tri}
          onChange={v => set({ jointOrMobilityLimitations: v, mobilityLimitationSites: v === "yes" ? draft.mobilityLimitationSites : [] })} />
        {draft.jointOrMobilityLimitations === "yes" && (
          <View style={styles.question}>
            <Text style={styles.questionText}>{translate(K + "limitations.sites")}</Text>
            <View style={styles.choiceRow}>
              {MOBILITY_SITES.map(site => {
                const selected = draft.mobilityLimitationSites.includes(site);
                return (
                  <TouchableOpacity key={site} accessibilityRole="checkbox" accessibilityState={{ checked: selected }}
                    style={[styles.choice, selected && styles.choiceSelected]}
                    onPress={() => set({ mobilityLimitationSites: selected ? draft.mobilityLimitationSites.filter(x => x !== site) : [...draft.mobilityLimitationSites, site] })}>
                    <Text style={[styles.choiceText, selected && styles.choiceTextSelected]}>{translate(K + "limitations.siteOptions." + site)}</Text>
                  </TouchableOpacity>);
              })}
            </View>
          </View>)}
        <Choice label={translate(K + "limitations.restrictions")} value={draft.exerciseRestrictionsReported} options={TRI} optionLabel={tri}
          onChange={v => set({ exerciseRestrictionsReported: v })} />
      </>);
      case "clearance": return (<>
        <Choice<SelfReportedClearanceStatus> label={translate(K + "clearance.question")} value={draft.selfReportedClearance}
          options={["unknown", "pending", "reported_cleared"]} optionLabel={o => translate(K + "clearance.options." + o)}
          onChange={v => set({ selfReportedClearance: v })} />
        <Text style={styles.note}>{translate(K + "clearance.notVerified")}</Text>
      </>);
      case "review": return sections.filter(x => x !== "review").map(x => (
        <TouchableOpacity key={x} onPress={() => setIndex(sections.indexOf(x))} accessibilityRole="button">
          <LocalizedView layoutDirection="ltr" style={styles.reviewRow}>
          <Ionicons name={i18n.language === "ar" ? "chevron-back" : "chevron-forward"} size={18} color={COLORS.gray} />
          <Text style={[styles.questionText,{flex:1}]}>{translate(K + "sections." + x)}</Text>
          </LocalizedView>
        </TouchableOpacity>));
    }
  }

  const warning = concerning && (
    <LocalizedView layoutDirection="ltr" style={styles.warning} accessibilityLiveRegion="polite" accessibilityRole="alert">
      <Ionicons name="warning-outline" size={18} color={COLORS.warning} />
      <View style={{ flex: 1 }}>
        <Text style={styles.warningText}>{translate(K + "warningSymptom")}</Text>
        {EXERCISE_SAFETY_URGENT_CARE_LINE_ENABLED && <Text style={styles.warningText}>{translate(K + "urgentCare")}</Text>}
      </View>
    </LocalizedView>);

  return (
    <LocalizedView testID="exercise-screen" style={styles.screen}>
      <LocalizedView layoutDirection="ltr" testID="exercise-header" style={styles.header}>
        <TouchableOpacity onPress={leave} accessibilityRole="button" accessibilityLabel={translate(K + "back")}>
          <Ionicons name={i18n.language === "ar" ? "arrow-forward" : "arrow-back"} size={20} color={COLORS.black} />
        </TouchableOpacity>
        <Text style={[styles.title,{flex:1}]} accessibilityRole="header">{translate(K + "title")}</Text>
      </LocalizedView>
      <ScrollView contentContainerStyle={styles.content}>
        <ErrorBanner message={error} onDismiss={() => setError(null)} />
        <Text style={styles.note}>{translate(K + "draftNotice")}</Text>
        {!gender && <Text style={styles.body}>{translate(K + "genderUnavailable")}</Text>}
        {gender && mode === "loading" && <ActivityIndicator color={COLORS.teal} />}
        {gender && mode === "landing" && (<>
          <Text style={styles.body}>{translate(K + "intro")}</Text>
          {entry === "records" && status && (
            <Text style={styles.body}>{!status.hasScreening ? translate(K + "statusNotCompleted")
              : status.rescreenRequired || status.completeness !== "complete" ? translate(K + "statusReview")
                : translate(K + "statusCompletedOn", { date: (status.answeredAtUtc ?? "").slice(0, 10) })}</Text>)}
          {status?.concerningSymptomsReported && <Text style={styles.inlineWarning}>{translate(K + "warningSymptom")}</Text>}
          <Text style={styles.note}>{translate(K + "notAvailable")}</Text>
          <View style={styles.actions}>
            <TouchableOpacity style={styles.primary} accessibilityRole="button" onPress={() => { setDraft(draftForConditions(recordedDiabetes ? ["type_2_diabetes"] : [])); setIndex(0); setMode("form"); }}>
              <Text style={styles.primaryText}>{translate(K + (entry === "postOnboarding" ? "startNow" : "continue"))}</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.secondary} accessibilityRole="button" onPress={onBack}>
              <Text style={styles.secondaryText}>{translate(K + (entry === "postOnboarding" ? "later" : "notNow"))}</Text>
            </TouchableOpacity>
          </View>
        </>)}
        {gender && mode === "form" && section && (<>
          <Text style={styles.progress} accessibilityLiveRegion="polite">
            {translate(K + "sectionProgress", { current: index + 1, total: sections.length })} · {translate(K + "sections." + section)}
          </Text>
          {warning}
          {renderSection(section)}
          {missing.length > 0 && <Text style={styles.note}>{translate(K + "unansweredHint")}</Text>}
          <View style={styles.actions}>
            {index > 0 && (
              <TouchableOpacity style={styles.secondary} accessibilityRole="button" onPress={() => setIndex(i => i - 1)}>
                <Text style={styles.secondaryText}>{translate(K + "back")}</Text>
              </TouchableOpacity>)}
            {section !== "review" ? (
              <TouchableOpacity style={[styles.primary, missing.length > 0 && styles.disabled]} disabled={missing.length > 0}
                accessibilityRole="button" accessibilityState={{ disabled: missing.length > 0 }} onPress={() => setIndex(i => i + 1)}>
                <Text style={styles.primaryText}>{translate(K + "next")}</Text>
              </TouchableOpacity>
            ) : (
              <TouchableOpacity style={[styles.primary, submitting && styles.disabled]} disabled={submitting} accessibilityRole="button"
                onPress={submit}>
                <Text style={styles.primaryText}>{translate(K + (submitting ? "submitting" : "submit"))}</Text>
              </TouchableOpacity>)}
          </View>
        </>)}
        {gender && mode === "confirmation" && (<>
          <Text style={styles.title}>{translate(K + "confirmTitle")}</Text>
          <Text style={styles.body}>{translate(K + "confirmBody", { date: (savedAt ?? "").slice(0, 10) })}</Text>
          {warning}
          <Text style={styles.body}>{translate(K + "notAvailable")}</Text>
          <TouchableOpacity style={styles.primary} accessibilityRole="button" onPress={onBack}>
            <Text style={styles.primaryText}>{translate(K + "done")}</Text>
          </TouchableOpacity>
        </>)}
      </ScrollView>
    </LocalizedView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: COLORS.background },
  header: { flexDirection: "row", alignItems: "center", gap: 12, paddingTop: HEADER_TOP_INSET, paddingHorizontal: 20, paddingBottom: 12 },
  title: { fontSize: 20, fontWeight: "700", color: COLORS.black, flexShrink: 1 },
  content: { padding: 20, gap: 14, maxWidth: 430, width: "100%", alignSelf: "center" },
  body: { fontSize: 15, color: COLORS.black, lineHeight: 22 },
  note: { fontSize: 13, color: COLORS.gray },
  progress: { fontSize: 13, color: COLORS.teal, fontWeight: "600" },
  question: { backgroundColor: COLORS.white, borderRadius: 14, padding: 14, gap: 10, borderWidth: 1, borderColor: COLORS.border },
  questionText: { fontSize: 15, color: COLORS.black, lineHeight: 21, flexShrink: 1 },
  choiceRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  choice: { minHeight: 44, minWidth: 64, paddingHorizontal: 14, borderRadius: 22, borderWidth: 1, borderColor: COLORS.border,
    alignItems: "center", justifyContent: "center", backgroundColor: COLORS.white },
  choiceSelected: { backgroundColor: COLORS.teal, borderColor: COLORS.teal },
  choiceText: { fontSize: 14, color: COLORS.black },
  choiceTextSelected: { color: COLORS.white, fontWeight: "600" },
  numberInput: { minHeight: 44, minWidth: 90, borderWidth: 1, borderColor: COLORS.border, borderRadius: 10, paddingHorizontal: 12, backgroundColor: COLORS.white },
  inlineWarning: { fontSize: 13, color: COLORS.warning, marginTop: 6 },
  warning: { flexDirection: "row", gap: 8, padding: 12, borderRadius: 12, backgroundColor: COLORS.warningTint },
  warningText: { fontSize: 14, color: COLORS.warning, lineHeight: 20 },
  reviewRow: { flexDirection: "row", alignItems: "center", gap:12, minHeight: 48, padding: 14,
    backgroundColor: COLORS.white, borderRadius: 12, borderWidth: 1, borderColor: COLORS.border },
  actions: { flexDirection: "row", gap: 12, marginTop: 8 },
  primary: { flex: 1, minHeight: 48, borderRadius: 24, backgroundColor: COLORS.teal, alignItems: "center", justifyContent: "center" },
  primaryText: { color: COLORS.white, fontWeight: "700", fontSize: 15 },
  secondary: { flex: 1, minHeight: 48, borderRadius: 24, borderWidth: 1, borderColor: COLORS.teal, alignItems: "center", justifyContent: "center" },
  secondaryText: { color: COLORS.teal, fontWeight: "600", fontSize: 15 },
  disabled: { opacity: 0.45 },
});
