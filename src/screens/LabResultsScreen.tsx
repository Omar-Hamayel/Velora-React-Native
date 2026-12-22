// REC18: laboratory results. One place for glucose, HbA1c, lipids, insulin, potassium, eGFR and urine albumin: the latest
// value of each test, then the history (newest measurement first), and one form with the date and time of the test. A new
// result starts at the current date and time. An older entry saved without a real date is listed first for correction.
import React, { useCallback, useEffect, useMemo, useState } from "react";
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
import { translate } from "../localization/core";
import { presentationLabel } from "../localization/presentation";
import { ApiError, deleteLabResult, getLabResults, submitLabResult, updateLabResult, type LabResultRecord, type MeasurementAlert } from "../api/authApi";
import { addMeasurementV3, deleteMeasurementV3, getMeasurementsV3, updateMeasurementV3 } from "../api/v3Api";
import { emptyValues, entryForm, fieldProblem, formProblem, KIDNEY_NAMES, labEntries, LAB_FIELDS, LAB_GROUPS, latestValues, saveSteps,
  type LabEntry, type LabForm, type LabGroup, type LabKey, type LabStep, type Reading } from "../labs/labEntries";
import { dateLabel, localDateAndTime, nowFields, timeLabel } from "../v3/timing";
import { uses12Hour } from "../components/nativePicker";
import { Button, Card, Chip, COLORS, EmptyState, Header, IconBadge, IconButton, s, SectionHeader, useBottomInset, type IconName } from "../v3/ui";

export type LabFocus = { fields: LabKey[]; invalidDate?: boolean };
const ICON: Record<LabGroup, IconName> = { glucose: "water-outline", lipids: "pulse-outline", kidney: "flask-outline" };
const PAGE = 20;

export default function LabResultsScreen({ onBack, focus, onSaved }: { onBack: () => void; focus?: LabFocus | null; onSaved?: () => void }) {
  const { i18n } = useTranslation();
  const lang = i18n.language === "ar" ? "ar" : "en", hour12 = uses12Hour(), bottom = useBottomInset();
  const [labs, setLabs] = useState<LabResultRecord[]>([]);
  const [readings, setReadings] = useState<Reading[]>([]);
  const [state, setState] = useState<"loading" | "ready" | "failed">("loading");
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [alerts, setAlerts] = useState<MeasurementAlert[]>([]);
  const [group, setGroup] = useState<LabGroup | null>(null);
  const [shown, setShown] = useState(PAGE);
  const [editing, setEditing] = useState<LabEntry | "new" | null>(null);
  const [form, setForm] = useState<LabForm>({ values: emptyValues(), measuredAt: "", time: "" });
  const [initial, setInitial] = useState("");
  const [timeChosen, setTimeChosen] = useState(false);
  const [open, setOpen] = useState<LabGroup[]>([]);
  const [saving, setSaving] = useState(false);
  const [removing, setRemoving] = useState<LabEntry | null>(null);

  const load = useCallback(async () => {
    try {
      const [l, m] = await Promise.all([getLabResults(), getMeasurementsV3(KIDNEY_NAMES)]);
      setLabs(l); setReadings(m.measurements); setState("ready");
      return labEntries(l, m.measurements);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : translate("screens.LabResults.couldnTLoadLabResults"));
      setState(x => (x === "ready" ? x : "failed"));
      return null;
    }
  }, []);
  const begin = (entry: LabEntry | "new", groups?: LabGroup[]) => {
    const f = entry === "new" ? { values: emptyValues(), ...nowFields() } : entryForm(entry);
    setForm(f); setInitial(JSON.stringify(f)); setTimeChosen(entry !== "new"); setEditing(entry); setError(null); setNotice(null);
    setOpen(groups ?? (entry === "new" ? [group ?? "glucose"] : LAB_GROUPS.filter(g => entry.values.some(v => v.field.group === g))));
  };
  useEffect(() => {
    void load().then(list => {
      if (!list || !focus) return;
      const wrong = focus.invalidDate ? list.find(e => e.dateMissing) : undefined;
      begin(wrong ?? "new", wrong ? undefined : LAB_GROUPS.filter(g => LAB_FIELDS.some(f => f.group === g && focus.fields.includes(f.key))));
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const entries = useMemo(() => labEntries(labs, readings), [labs, readings]);
  const latest = useMemo(() => latestValues(entries), [entries]);
  const visible = group ? entries.filter(e => e.values.some(v => v.field.group === group)) : entries;
  const dirty = editing !== null && JSON.stringify(form) !== initial && Object.values(form.values).some(v => v.trim() !== "");
  const { dialog, guard } = useUnsavedGuard(dirty);
  const problem = formProblem(form);
  const at = (raw: string) => { const w = localDateAndTime(raw); return [dateLabel(w.measuredAt, lang), w.time ? timeLabel(w.time, lang, hour12) : ""].filter(Boolean).join(lang === "ar" ? "، " : ", "); };
  const unit = (u: string) => presentationLabel("unit", u, lang);
  const number = (v: number) => new Intl.NumberFormat("en", { maximumFractionDigits: 2, useGrouping: false }).format(v);

  const run = async (step: LabStep) => {
    if (step.kind === "lab") {
      const saved = step.id === null ? await submitLabResult(step.payload) : await updateLabResult(step.id, step.payload);
      setAlerts(saved.alerts ?? []);
      // a new record that was saved is not sent again if a later part fails
      if (step.id === null) setEditing({ key: "", at: step.payload.testDate!, dateMissing: false, lab: saved, readings: editing && editing !== "new" ? editing.readings : [], values: [], homaIr: null });
    } else if (step.kind === "lab_delete") await deleteLabResult(step.id);
    else if (step.kind === "reading_delete") await deleteMeasurementV3(step.id);
    else if (step.id === null) await addMeasurementV3(step.name, step.value, step.at, "lab_report");
    else await updateMeasurementV3(step.id, step.name, step.value, step.at, "lab_report");
  };
  const save = async () => {
    if (editing === null || problem || saving) return;
    setSaving(true); setError(null);
    const steps = saveSteps(form, editing === "new" ? null : editing);
    let done = 0;
    try {
      for (const step of steps) { await run(step); done++; }
      setEditing(null); setNotice(translate("rec18.labs.saved")); await load();
      if (focus) onSaved?.();
    } catch (e) {
      setError([e instanceof ApiError ? e.message : translate("screens.LabResults.couldnTSaveThisLabResult"), done ? translate("rec18.labs.partlySaved") : ""].filter(Boolean).join(" "));
      if (done) { setEditing(null); await load(); }        // show exactly what is stored; nothing is sent twice
    } finally { setSaving(false); }
  };
  const remove = async () => {
    if (!removing) return;
    setSaving(true); setError(null);
    try {
      if (removing.lab) await deleteLabResult(removing.lab.id);
      for (const r of removing.readings) await deleteMeasurementV3(r.id);
      setEditing(null); setNotice(translate("rec18.labs.deleted"));
    } catch (e) { setError(e instanceof ApiError ? e.message : translate("screens.LabResults.couldnTDeleteThisLabResult")); }
    finally { setRemoving(null); setSaving(false); await load(); }
  };

  const message = (key: LabKey) => {
    const f = LAB_FIELDS.find(x => x.key === key)!, p = fieldProblem(f, form.values[key]);
    return p === "number" ? translate("v3.profile.invalidNumber") : p === "range" ? translate("rec18.labs.range", { min: f.min, max: f.max, unit: unit(f.unit) }) : null;
  };
  const formCard = editing !== null && (
    <Card>
      <Text style={s.h2} accessibilityRole="header">{translate(editing === "new" ? "screens.LabResults.addLabResult" : "screens.LabResults.editLabResult")}</Text>
      {editing !== "new" && editing.dateMissing && <Text testID="lab-date-missing" style={[s.muted, { color: COLORS.amber }]}>{translate("rec18.labs.fixDate")}</Text>}
      {focus && editing === "new" && <Text testID="lab-focus-notice" style={s.muted}>{translate("rec18.labs.focusHint")}</Text>}
      <WhenFields value={form} timeChosen={timeChosen} onChange={(w, chosen) => { setForm(f => ({ ...f, ...w })); setTimeChosen(chosen); }}
        dateText={translate("screens.LabResults.testDate")} timeText={translate("rec18.when.testTime")} hint={translate("rec18.labs.timeHint")} />
      {LAB_GROUPS.map(g => {
        const expanded = open.includes(g), count = LAB_FIELDS.filter(f => f.group === g && form.values[f.key].trim()).length;
        return (
          <View key={g} style={styles.group}>
            <TouchableOpacity testID={`lab-group-${g}`} accessibilityRole="button" accessibilityState={{ expanded }} style={styles.groupHead}
              onPress={() => setOpen(o => o.includes(g) ? o.filter(x => x !== g) : [...o, g])}>
              <Ionicons name={ICON[g]} size={18} color={COLORS.teal} />
              <Text style={[s.h3, { flex: 1 }]}>{translate(`rec18.labs.group.${g}`)}</Text>
              {count > 0 && <Text style={s.caption}>{translate("rec18.labs.filled", { count })}</Text>}
              <Ionicons name={expanded ? "chevron-up" : "chevron-down"} size={18} color={COLORS.gray} />
            </TouchableOpacity>
            {expanded && LAB_FIELDS.filter(f => f.group === g).map(f => (
              <FormField key={f.key} testID={`lab-${f.key}`} label={translate(`rec18.labs.test.${f.key}`)} unit={unit(f.unit)} numeric="decimal"
                value={form.values[f.key]} onChange={t => setForm(x => ({ ...x, values: { ...x.values, [f.key]: t } }))} error={message(f.key)}
                hint={f.key === "serum_potassium" ? translate("rec18.labs.potassiumUnit") : undefined} />))}
          </View>);
      })}
      <Text style={s.caption}>{translate("rec18.labs.source")}</Text>
      {problem === "empty" && <Text style={s.caption}>{translate("rec18.labs.enterOne")}</Text>}
      <Button testID="lab-save" label={translate("screens.LabResults.save")} onPress={() => void save()} disabled={!!problem} busy={saving} />
      <Button label={translate("screens.LabResults.cancel")} kind="ghost" onPress={() => guard(() => setEditing(null))} disabled={saving} />
      {editing !== "new" && <Button testID="lab-delete" label={translate("screens.LabResults.deleteLabResult")} icon="trash-outline" kind="ghost" tone="danger"
        onPress={() => setRemoving(editing)} disabled={saving} />}
    </Card>);

  return (
    <LocalizedView style={s.screen} testID="lab-results-screen">
      <Header title={translate("screens.LabResults.labResults")} onBack={() => guard(onBack)}
        right={editing === null ? <IconButton icon="add" label={translate("screens.LabResults.addLabResult")} onPress={() => begin("new")} size={22} tint={COLORS.white} background={COLORS.teal} /> : undefined} />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <ScrollView contentContainerStyle={[s.body, styles.column, { paddingBottom: 48 + bottom }]} keyboardShouldPersistTaps="handled"
          refreshControl={<RefreshControl refreshing={refreshing} tintColor={COLORS.teal} onRefresh={() => { setRefreshing(true); void load().finally(() => setRefreshing(false)); }} />}>
          <ErrorBanner message={error} onDismiss={() => setError(null)} />
          <ErrorBanner message={notice} tone="success" onDismiss={() => setNotice(null)} />
          <MeasurementNotice alerts={alerts} onDismiss={() => setAlerts([])} />
          {formCard}
          {state === "loading" && <ActivityIndicator style={{ marginTop: 24 }} color={COLORS.teal} accessibilityLabel={translate("common.loading")} />}
          {state === "failed" && editing === null && <Card><EmptyState icon="cloud-offline-outline" title={translate("rec18.labs.loadFailed")}
            action={translate("common.retry")} onAction={() => { setState("loading"); setError(null); void load(); }} /></Card>}
          {state === "ready" && editing === null && entries.length === 0 && <Card>
            <EmptyState icon="flask-outline" title={translate("rec18.labs.emptyTitle")} text={translate("rec18.labs.emptyText")} />
            <Button label={translate("screens.LabResults.addLabResult")} icon="add" onPress={() => begin("new")} /></Card>}
          {state === "ready" && editing === null && entries.length > 0 && <>
            {latest.length > 0 && <>
              <SectionHeader title={translate("rec18.labs.latest")} subtitle={translate("rec18.labs.noRanges")} />
              <View style={styles.grid} testID="lab-latest">{latest.map(v => (
                <View key={v.field.key} style={styles.tile} testID={`lab-latest-${v.field.key}`}>
                  <Text style={s.caption} numberOfLines={2}>{translate(`rec18.labs.test.${v.field.key}`)}</Text>
                  <Text style={styles.value}>{number(v.value)} <Text style={s.caption}>{unit(v.field.unit)}</Text></Text>
                  <Text style={[s.caption, { fontSize: 11 }]}>{at(v.at)}</Text>
                </View>))}</View>
            </>}
            <SectionHeader title={translate("rec18.labs.history")} subtitle={translate("rec18.labs.newestFirst")} />
            <View style={s.row}>
              <Chip label={translate("rec18.labs.all")} active={!group} onPress={() => setGroup(null)} />
              {LAB_GROUPS.map(g => <Chip key={g} testID={`lab-filter-${g}`} icon={ICON[g]} label={translate(`rec18.labs.group.${g}`)} active={group === g} onPress={() => { setGroup(g); setShown(PAGE); }} />)}
            </View>
            {visible.length === 0 && <Text style={s.muted}>{translate("rec18.labs.noneInGroup")}</Text>}
            {visible.slice(0, shown).map(e => (
              <TouchableOpacity key={e.key} testID={`lab-entry-${e.key}`} activeOpacity={0.85} accessibilityRole="button" onPress={() => begin(e)}
                accessibilityLabel={`${translate("screens.LabResults.editLabResult")}. ${e.dateMissing ? translate("rec18.labs.dateMissing") : at(e.at)}`}>
                <Card tone={e.dateMissing ? "notice" : "default"}>
                  <View style={styles.entryHead}>
                    <IconBadge icon={e.dateMissing ? "alert-circle-outline" : "calendar-outline"} size={32} color={e.dateMissing ? COLORS.amber : COLORS.teal}
                      background={e.dateMissing ? COLORS.white : COLORS.tealTint} />
                    <Text style={[s.h3, { flex: 1 }]}>{e.dateMissing ? translate("rec18.labs.dateMissing") : at(e.at)}</Text>
                    <Ionicons name="create-outline" size={18} color={COLORS.gray} />
                  </View>
                  {e.dateMissing && <Text style={s.caption}>{translate("rec18.labs.dateMissingText")}</Text>}
                  {e.values.filter(v => !group || v.field.group === group).map((v, i) => (
                    <View key={v.field.key} style={[styles.line, i > 0 && styles.lineBorder]}>
                      <Text style={[s.text, { flex: 1 }]}>{translate(`rec18.labs.test.${v.field.key}`)}</Text>
                      <Text style={styles.lineValue}>{number(v.value)} <Text style={s.caption}>{unit(v.field.unit)}</Text></Text>
                    </View>))}
                  {e.homaIr != null && group !== "lipids" && group !== "kidney" && <View style={[styles.line, styles.lineBorder]}>
                    <Text style={[s.muted, { flex: 1 }]}>{translate("rec18.labs.homaIr")}</Text><Text style={s.muted}>{number(e.homaIr)}</Text></View>}
                </Card>
              </TouchableOpacity>))}
            {visible.length > shown && <Button kind="ghost" label={translate("rec18.labs.more", { count: visible.length - shown })} onPress={() => setShown(n => n + PAGE)} />}
          </>}
        </ScrollView>
      </KeyboardAvoidingView>
      {dialog}
      {removing && <ConfirmDialog testID="lab-delete-dialog" title={translate("screens.LabResults.deleteLabResult")} text={translate("screens.LabResults.deleteThisLabResultThisCanTBeUndone")}
        confirm={translate("screens.LabResults.yesDelete")} danger busy={saving} onCancel={() => setRemoving(null)} onConfirm={() => void remove()} />}
    </LocalizedView>);
}

const styles = StyleSheet.create({
  column: { width: "100%", maxWidth: 560, alignSelf: "center" },
  group: { borderTopWidth: 1, borderTopColor: "#EDF0EF", marginTop: 8, paddingTop: 2 },
  groupHead: { minHeight: 48, flexDirection: "row", alignItems: "center", gap: 10 },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  tile: { flexGrow: 1, flexBasis: "46%", backgroundColor: COLORS.white, borderRadius: 16, borderWidth: 1, borderColor: "#EDF0EF", padding: 12, gap: 4 },
  value: { fontSize: 18, fontWeight: "800", color: COLORS.black },
  entryHead: { flexDirection: "row", alignItems: "center", gap: 10, marginBottom: 4 },
  line: { flexDirection: "row", alignItems: "center", gap: 10, minHeight: 34 },
  lineBorder: { borderTopWidth: 1, borderTopColor: "#F0F2F2" },
  lineValue: { fontSize: 15, fontWeight: "700", color: COLORS.black },
});
