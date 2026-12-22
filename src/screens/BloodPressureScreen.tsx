// Blood pressure readings. REC18: a new reading starts at the current date and time (the exercise check of the signed Q01
// needs a reading with its time from the last 60 minutes); structured context; newest measurement first.
import React, { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, KeyboardAvoidingView, Platform, RefreshControl, ScrollView, StyleSheet, TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useTranslation } from "react-i18next";
import { Text } from "../components/LocalizedText";
import LocalizedView from "../components/LocalizedView";
import ErrorBanner from "../components/ErrorBanner";
import MeasurementNotice from "../components/MeasurementNotice";
import FormField from "../components/FormField";
import WhenFields from "../components/WhenFields";
import { ConfirmDialog, useUnsavedGuard } from "../components/unsaved";
import { uses12Hour } from "../components/nativePicker";
import { medicalNumber, translate } from "../localization/core";
import { ApiError, deleteBloodPressureReading, getBloodPressureReadings, submitBloodPressureReading, updateBloodPressureReading,
  type BloodPressureReadingRecord, type BloodPressureReadingRequest, type MeasurementAlert } from "../api/authApi";
import { dateLabel, isPlaceholderDate, localDateAndTime, measuredAtPayload, nowFields, timeKey, timeLabel, whenProblem } from "../v3/timing";
import { Button, Card, Chip, COLORS, EmptyState, Header, IconBadge, IconButton, s, SectionHeader, useBottomInset } from "../v3/ui";

/** The limits the server accepts (typing errors), not a normal range. */
const LIMITS = { systolic: [50, 300], diastolic: [30, 200], pulse: [20, 250] } as const;
export const BP_CONTEXTS = ["resting", "before_exercise", "after_exercise", "other"] as const;
type Form = { systolic: string; diastolic: string; pulse: string; measuredAt: string; time: string; notes: string; context: string };
const newForm = (context = ""): Form => ({ systolic: "", diastolic: "", pulse: "", notes: "", context, ...nowFields() });
const recordForm = (r: BloodPressureReadingRecord): Form => ({ systolic: String(r.systolic), diastolic: String(r.diastolic),
  pulse: r.pulse != null ? String(r.pulse) : "", ...localDateAndTime(r.measuredAt), notes: r.notes ?? "", context: r.context ?? "" });
const payload = (f: Form): BloodPressureReadingRequest => ({ systolic: medicalNumber(f.systolic), diastolic: medicalNumber(f.diastolic),
  pulse: f.pulse.trim() ? medicalNumber(f.pulse) : undefined, measuredAt: measuredAtPayload(f.measuredAt, f.time), notes: f.notes.trim() || undefined, context: f.context || undefined });

export default function BloodPressureScreen({ onBack, startNew, onSaved }: { onBack: () => void; startNew?: boolean; onSaved?: () => void }) {
  const { i18n } = useTranslation();
  const lang = i18n.language === "ar" ? "ar" : "en", hour12 = uses12Hour(), bottom = useBottomInset();
  const [records, setRecords] = useState<BloodPressureReadingRecord[]>([]);
  const [state, setState] = useState<"loading" | "ready" | "failed">("loading");
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [alerts, setAlerts] = useState<MeasurementAlert[]>([]);
  const [editing, setEditing] = useState<BloodPressureReadingRecord | "new" | null>(startNew ? "new" : null);
  const [form, setForm] = useState<Form>(() => newForm(startNew ? "before_exercise" : ""));
  const [initial, setInitial] = useState(() => JSON.stringify(form));
  const [timeChosen, setTimeChosen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [shown, setShown] = useState(30);

  const load = useCallback(async () => {
    try {
      const list = await getBloodPressureReadings();
      setRecords([...list].sort((a, b) => { const x = timeKey(a.measuredAt), y = timeKey(b.measuredAt); return (y > x ? 1 : y < x ? -1 : 0) || b.id - a.id; }));
      setState("ready");
    } catch (e) {
      setError(e instanceof ApiError ? e.message : translate("screens.BloodPressure.couldnTLoadBloodPressureReadings"));
      setState(x => (x === "ready" ? x : "failed"));
    }
  }, []);
  useEffect(() => { void load(); }, [load]);
  const begin = (r: BloodPressureReadingRecord | "new") => {
    const f = r === "new" ? newForm() : recordForm(r);
    setForm(f); setInitial(JSON.stringify(f)); setTimeChosen(r !== "new"); setEditing(r); setError(null); setNotice(null);
  };
  const set = (patch: Partial<Form>) => setForm(f => ({ ...f, ...patch }));
  const problem = (k: keyof typeof LIMITS, required: boolean) => {
    const text = form[k].trim(), [min, max] = LIMITS[k];
    if (!text) return required ? "" : null;
    const v = medicalNumber(text);
    return !Number.isInteger(v) ? translate("rec18.bp.whole") : v < min || v > max ? translate("rec18.labs.range", { min, max, unit: k === "pulse" ? translate("screens.BloodPressure.bpm") : translate("screens.BloodPressure.mmhg") }) : null;
  };
  const problems = [problem("systolic", true), problem("diastolic", true), problem("pulse", false)];
  const order = !problems.some(p => p !== null) && medicalNumber(form.systolic) <= medicalNumber(form.diastolic);
  const valid = problems.every(p => p === null) && !order && !whenProblem(form.measuredAt, form.time);
  const dirty = editing !== null && JSON.stringify(form) !== initial && !!(form.systolic || form.diastolic || form.pulse || form.notes);
  const { dialog, guard } = useUnsavedGuard(dirty);

  const save = async () => {
    if (!valid || saving || editing === null) return;
    setSaving(true); setError(null);
    try {
      const saved = editing === "new" ? await submitBloodPressureReading(payload(form)) : await updateBloodPressureReading(editing.id, payload(form));
      setAlerts(saved.alerts ?? []); setEditing(null); setNotice(translate("rec18.bp.saved")); await load();
      if (startNew && !(saved.alerts ?? []).length) onSaved?.();       // a high reading's message stays on the screen
    } catch (e) { setError(e instanceof ApiError ? e.message : translate("screens.BloodPressure.couldnTSaveThisReading")); }
    finally { setSaving(false); }
  };
  const remove = async () => {
    if (!editing || editing === "new") return;
    setSaving(true);
    try { await deleteBloodPressureReading(editing.id); setEditing(null); setNotice(translate("rec18.bp.deleted")); await load(); }
    catch (e) { setError(e instanceof ApiError ? e.message : translate("screens.BloodPressure.couldnTDeleteThisReading")); }
    finally { setRemoving(false); setSaving(false); }
  };
  const at = (raw: string | undefined) => { const w = localDateAndTime(raw); return [dateLabel(w.measuredAt, lang), w.time ? timeLabel(w.time, lang, hour12) : translate("rec18.when.noTimeShort")].join(lang === "ar" ? "، " : ", "); };
  const mmHg = translate("screens.BloodPressure.mmhg");

  return (
    <LocalizedView style={s.screen} testID="blood-pressure-screen">
      <Header title={translate("screens.BloodPressure.bloodPressure")} onBack={() => guard(onBack)}
        right={editing === null ? <IconButton icon="add" label={translate("screens.BloodPressure.addReading")} onPress={() => begin("new")} size={22} tint={COLORS.white} background={COLORS.teal} /> : undefined} />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <ScrollView contentContainerStyle={[s.body, styles.column, { paddingBottom: 48 + bottom }]} keyboardShouldPersistTaps="handled"
          refreshControl={<RefreshControl refreshing={refreshing} tintColor={COLORS.teal} onRefresh={() => { setRefreshing(true); void load().finally(() => setRefreshing(false)); }} />}>
          <ErrorBanner message={error} onDismiss={() => setError(null)} />
          <ErrorBanner message={notice} tone="success" onDismiss={() => setNotice(null)} />
          <MeasurementNotice alerts={alerts} onDismiss={() => setAlerts([])} />
          {editing !== null && <Card>
            <Text style={s.h2} accessibilityRole="header">{translate(editing === "new" ? "screens.BloodPressure.addReading" : "screens.BloodPressure.editReading")}</Text>
            {editing !== "new" && isPlaceholderDate(editing.measuredAt) && <Text style={[s.muted, { color: COLORS.amber }]}>{translate("rec18.labs.fixDate")}</Text>}
            <View style={{ flexDirection: "row", gap: 12 }}>
              <View style={{ flex: 1 }}><FormField testID="bp-systolic" label={translate("rec18.bp.systolic")} unit={mmHg} numeric="integer" maxLength={3} value={form.systolic}
                onChange={systolic => set({ systolic })} placeholder="120" error={problems[0] || null} autoFocus={startNew} /></View>
              <View style={{ flex: 1 }}><FormField testID="bp-diastolic" label={translate("rec18.bp.diastolic")} unit={mmHg} numeric="integer" maxLength={3} value={form.diastolic}
                onChange={diastolic => set({ diastolic })} placeholder="80" error={problems[1] || (order ? translate("rec18.bp.order") : null)} /></View>
            </View>
            <FormField testID="bp-pulse" label={translate("rec18.bp.pulse")} unit={translate("screens.BloodPressure.bpm")} numeric="integer" maxLength={3} value={form.pulse}
              onChange={pulse => set({ pulse })} error={problems[2]} />
            <WhenFields value={form} timeChosen={timeChosen} onChange={(w, chosen) => { set(w); setTimeChosen(chosen); }}
              dateText={translate("screens.BloodPressure.dateMeasured")} timeText={translate("rec18.when.time")} hint={translate("screens.BloodPressure.timeHint")} />
            <Text style={s.label}>{translate("rec18.context.title")}</Text>
            <View style={s.row}>{BP_CONTEXTS.map(c => <Chip key={c} testID={`bp-context-${c}`} label={translate(`rec18.context.${c}`)} active={form.context === c}
              onPress={() => set({ context: form.context === c ? "" : c })} />)}</View>
            <FormField label={translate("screens.BloodPressure.notes")} value={form.notes} onChange={notes => set({ notes })} placeholder={translate("screens.BloodPressure.eGMorningReading")} maxLength={500} />
            <View style={{ height: 6 }} />
            <Button testID="bp-save" label={translate("screens.BloodPressure.save")} onPress={() => void save()} disabled={!valid} busy={saving} />
            <Button label={translate("screens.BloodPressure.cancel")} kind="ghost" onPress={() => guard(() => setEditing(null))} disabled={saving} />
            {editing !== "new" && <Button label={translate("screens.BloodPressure.deleteReading")} icon="trash-outline" kind="ghost" tone="danger" onPress={() => setRemoving(true)} disabled={saving} />}
          </Card>}
          {state === "loading" && <ActivityIndicator style={{ marginTop: 24 }} color={COLORS.teal} accessibilityLabel={translate("common.loading")} />}
          {state === "failed" && editing === null && <Card><EmptyState icon="cloud-offline-outline" title={translate("rec18.bp.loadFailed")} action={translate("common.retry")}
            onAction={() => { setState("loading"); setError(null); void load(); }} /></Card>}
          {state === "ready" && editing === null && records.length === 0 && <Card>
            <EmptyState icon="heart-outline" title={translate("rec18.bp.emptyTitle")} text={translate("rec18.bp.emptyText")} />
            <Button icon="add" label={translate("screens.BloodPressure.addReading")} onPress={() => begin("new")} /></Card>}
          {state === "ready" && editing === null && records.length > 0 && <>
            <SectionHeader title={translate("rec18.bp.history")} subtitle={translate("rec18.labs.newestFirst")} />
            {records.slice(0, shown).map(r => { const wrong = isPlaceholderDate(r.measuredAt); return (
              <TouchableOpacity key={r.id} testID={`bp-entry-${r.id}`} activeOpacity={0.85} accessibilityRole="button" onPress={() => begin(r)}>
                <Card tone={wrong ? "notice" : "default"}><View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
                  <IconBadge icon="heart-outline" />
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text style={styles.value}><Text style={styles.value} contentDirection="ltr">{`${r.systolic}/${r.diastolic}`}</Text> <Text style={s.caption}>{mmHg}</Text></Text>
                    <Text style={s.caption}>{[wrong ? translate("rec18.labs.dateMissing") : at(r.measuredAt), r.pulse != null ? `${translate("screens.BloodPressure.pulse")} ${r.pulse}` : "",
                      r.context ? translate(`rec18.context.${r.context}`) : ""].filter(Boolean).join(" · ")}</Text>
                    {!!r.notes && <Text style={s.caption} numberOfLines={2}>{r.notes}</Text>}
                  </View>
                  <Ionicons name="create-outline" size={18} color={COLORS.gray} />
                </View></Card>
              </TouchableOpacity>); })}
            {records.length > shown && <Button kind="ghost" label={translate("rec18.labs.more", { count: records.length - shown })} onPress={() => setShown(n => n + 30)} />}
          </>}
        </ScrollView>
      </KeyboardAvoidingView>
      {dialog}
      {removing && <ConfirmDialog title={translate("screens.BloodPressure.deleteReading")} text={translate("screens.BloodPressure.deleteThisReadingThisCanTBeUndone")}
        confirm={translate("screens.BloodPressure.yesDelete")} danger busy={saving} onCancel={() => setRemoving(false)} onConfirm={() => void remove()} />}
    </LocalizedView>);
}

const styles = StyleSheet.create({ column: { width: "100%", maxWidth: 560, alignSelf: "center" }, value: { fontSize: 18, fontWeight: "800", color: COLORS.black } });
