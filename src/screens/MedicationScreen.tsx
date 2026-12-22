// Medicines. REC18: the dose is an amount with a chosen unit, the form is chosen, dates use the platform picker, and the
// reminders of a medicine follow it: they are edited from here, end with its last day and are removed with it.
import React, { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, KeyboardAvoidingView, Platform, RefreshControl, ScrollView, StyleSheet, TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useTranslation } from "react-i18next";
import { Text } from "../components/LocalizedText";
import LocalizedView from "../components/LocalizedView";
import ErrorBanner from "../components/ErrorBanner";
import FormField from "../components/FormField";
import DateInput from "../components/DateInput";
import { ConfirmDialog, useUnsavedGuard } from "../components/unsaved";
import { uses12Hour } from "../components/nativePicker";
import { translate } from "../localization/core";
import { ApiError, deleteMedication, getMedications, getReminders, submitMedication, updateMedication, type MedicationRecord, type ReminderRecord } from "../api/authApi";
import { cancelMedicationNotifications } from "../reminders/device";
import { remindersChanged, requestReminderSync } from "../reminders/sync";
import { COMMON_UNITS, COUNTED, DOSE_UNITS, doseLabel, FORMULATIONS, isCurrent, medicationForm, medicationOrder, medicationPayload, medicationProblems, newMedication,
  STRENGTH_UNITS, type MedicationForm } from "../medications/dose";
import { dateLabel, dateText, timeLabel } from "../v3/timing";
import { isoToDdmmyyyy, ddmmyyyyToIso } from "../components/dateText";
import { Button, Card, Chip, COLORS, EmptyState, Header, IconBadge, IconButton, Pill, s, SectionHeader, useBottomInset } from "../v3/ui";

export default function MedicationScreen({ onBack, onConfigureReminder }: { onBack: () => void; onConfigureReminder?: (medicationId?: number) => void }) {
  const { i18n } = useTranslation();
  const lang = i18n.language === "ar" ? "ar" : "en", hour12 = uses12Hour(), bottom = useBottomInset();
  const [records, setRecords] = useState<MedicationRecord[]>([]);
  const [reminders, setReminders] = useState<ReminderRecord[]>([]);
  const [state, setState] = useState<"loading" | "ready" | "failed">("loading");
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [editing, setEditing] = useState<MedicationRecord | "new" | null>(null);
  const [form, setForm] = useState<MedicationForm>(newMedication);
  const [initial, setInitial] = useState("");
  const [allUnits, setAllUnits] = useState(false);
  const [saving, setSaving] = useState(false);
  const [removing, setRemoving] = useState<MedicationRecord | null>(null);
  const today = ddmmyyyyToIso(dateText(new Date()))!;

  const load = useCallback(async () => {
    try {
      // reminders are an addition to this screen: their failure never hides the medicines
      const [m, r] = await Promise.all([getMedications(), getReminders().catch(() => [] as ReminderRecord[])]);
      setRecords(m); setReminders(r); setState("ready");
    } catch (e) {
      setError(e instanceof ApiError ? e.message : translate("screens.Medication.couldnTLoadMedications"));
      setState(x => (x === "ready" ? x : "failed"));
    }
  }, []);
  useEffect(() => { void load(); }, [load]);
  const begin = (r: MedicationRecord | "new") => {
    const f = r === "new" ? newMedication() : medicationForm(r);
    setForm(f); setInitial(JSON.stringify(f)); setAllUnits(!!f.doseUnit && !COMMON_UNITS.includes(f.doseUnit)); setEditing(r); setError(null); setNotice(null);
  };
  const set = (patch: Partial<MedicationForm>) => setForm(f => ({ ...f, ...patch }));
  const problems = medicationProblems(form);
  const dirty = editing !== null && JSON.stringify(form) !== initial;
  const { dialog, guard } = useUnsavedGuard(dirty);
  const linked = (id: number) => reminders.filter(r => r.kind === "medication" && r.medicationId === id && r.enabled);

  const save = async () => {
    if (problems.length || saving || editing === null) return;
    setSaving(true); setError(null);
    try {
      if (editing === "new") {
        const saved = await submitMedication(medicationPayload(form));
        setEditing(null);
        if (onConfigureReminder) { onConfigureReminder(saved.id); return; }
      } else {
        await updateMedication(editing.id, medicationPayload(form));     // the saved change re-plans this medicine's notifications
        setEditing(null); remindersChanged();
      }
      setNotice(translate("rec18.med.saved")); await load();
    } catch (e) { setError(e instanceof ApiError ? e.message : translate("screens.Medication.couldnTSaveThisMedication")); }
    finally { setSaving(false); }
  };
  const remove = async () => {
    if (!removing) return;
    setSaving(true); setError(null);
    const { id } = removing, ids = linked(id).map(r => r.id);
    try {
      await deleteMedication(id);                                        // the server removes its reminders in the same transaction
      setRecords(x => x.filter(r => r.id !== id)); setReminders(x => x.filter(r => r.medicationId !== id));
      setEditing(null);
      const stopped = await cancelMedicationNotifications(id, ids).then(() => true, () => false);
      const synced = await requestReminderSync();
      remindersChanged();
      setNotice(translate(stopped || synced ? ids.length ? "rec18.med.deletedWithReminders" : "rec18.med.deleted" : "rec18.med.deletedRetry"));
      await load();
    } catch (e) { setError(e instanceof ApiError ? e.message : translate("screens.Medication.couldnTDeleteThisMedication")); }
    finally { setRemoving(null); setSaving(false); }
  };

  const units = allUnits ? DOSE_UNITS : DOSE_UNITS.filter(u => COMMON_UNITS.includes(u));
  const showStrength = COUNTED.includes(form.doseUnit) || !!form.strengthAmount;
  const list = medicationOrder(records, today);
  const current = list.filter(m => isCurrent(m, today)), past = list.filter(m => !isCurrent(m, today));
  const card = (m: MedicationRecord) => {
    const own = linked(m.id), dose = doseLabel(m, translate), active = isCurrent(m, today);
    return (
      <TouchableOpacity key={m.id} testID={`medication-${m.id}`} activeOpacity={0.85} accessibilityRole="button" onPress={() => begin(m)}>
        <Card><View style={{ flexDirection: "row", gap: 12, alignItems: "flex-start" }}>
          <IconBadge icon="medkit-outline" color={active ? COLORS.teal : COLORS.grayLight} background={active ? COLORS.tealTint : "#F1F3F3"} />
          <View style={{ flex: 1, gap: 4 }}>
            <Text style={s.h2}>{m.name}</Text>
            {(!!dose || !!m.frequency) && <Text style={s.text}>{[dose, m.frequency].filter(Boolean).join(" · ")}</Text>}
            {!!m.formulation && m.formulation !== "unknown" && <Text style={s.caption}>{translate(`rec18.form.${m.formulation}`)}</Text>}
            {!!m.relatedDisease && <Text style={s.caption}>{translate("screens.Medication.for")} {m.relatedDisease}</Text>}
            <Text style={s.caption}>{translate(active ? "rec18.med.since" : "rec18.med.until", { date: dateLabel(isoToDdmmyyyy(active ? m.startDate : m.endDate), lang) })}</Text>
            {active && <View style={s.row}>{own.length ? own.map(r => <Pill key={r.id} icon="alarm-outline" label={timeLabel(r.localTime, lang, hour12)} />)
              : <Pill tone="gray" icon="notifications-off-outline" label={translate("rec18.med.noReminder")} />}</View>}
          </View>
          <Ionicons name="create-outline" size={18} color={COLORS.gray} />
        </View></Card>
      </TouchableOpacity>);
  };

  return (
    <LocalizedView style={s.screen} testID="medication-screen">
      <Header title={translate("rec18.med.title")} onBack={() => guard(onBack)}
        right={editing === null ? <IconButton icon="add" label={translate("screens.Medication.addMedication")} onPress={() => begin("new")} size={22} tint={COLORS.white} background={COLORS.teal} /> : undefined} />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <ScrollView contentContainerStyle={[s.body, styles.column, { paddingBottom: 48 + bottom }]} keyboardShouldPersistTaps="handled"
          refreshControl={<RefreshControl refreshing={refreshing} tintColor={COLORS.teal} onRefresh={() => { setRefreshing(true); void load().finally(() => setRefreshing(false)); }} />}>
          <ErrorBanner message={error} onDismiss={() => setError(null)} />
          <ErrorBanner message={notice} tone="success" onDismiss={() => setNotice(null)} />
          {editing !== null && <Card>
            <Text style={s.h2} accessibilityRole="header">{translate(editing === "new" ? "screens.Medication.addMedication" : "screens.Medication.editMedication")}</Text>
            <FormField testID="med-name" label={translate("screens.Medication.name")} value={form.name} onChange={name => set({ name })} placeholder={translate("screens.Medication.eGMetformin")} maxLength={150} />

            <Text style={s.label}>{translate("rec18.med.form")}</Text>
            <View style={s.row}>{FORMULATIONS.map(f => <Chip key={f} testID={`med-form-${f}`} label={translate(`rec18.form.${f}`)} active={form.formulation === f}
              onPress={() => set({ formulation: form.formulation === f ? "" : f })} />)}</View>
            <Text style={s.caption}>{translate("rec18.med.formHint")}</Text>

            {!!form.legacyDose && !form.doseAmount.trim() && <View style={styles.legacy} testID="med-legacy-dose">
              <Text style={s.caption}>{translate("rec18.med.legacy")}</Text><Text style={s.h3}>{form.legacyDose}</Text>
              <Text style={s.caption}>{translate("rec18.med.legacyHint")}</Text></View>}
            <FormField testID="med-dose" label={translate("rec18.med.dose")} value={form.doseAmount} onChange={doseAmount => set({ doseAmount })} numeric="decimal"
              unit={form.doseUnit ? translate(`rec18.doseUnit.${form.doseUnit}`) : undefined} error={problems.includes("dose") ? translate("rec18.med.amountError") : null} />
            <Text style={s.label}>{translate("rec18.med.unit")}</Text>
            <View style={s.row}>{units.map(u => <Chip key={u} testID={`med-unit-${u}`} label={translate(`rec18.doseUnit.${u}`)} active={form.doseUnit === u} onPress={() => set({ doseUnit: u })} />)}
              {!allUnits && <Chip testID="med-unit-more" icon="ellipsis-horizontal" label={translate("rec18.med.moreUnits")} onPress={() => setAllUnits(true)} />}</View>
            {problems.includes("doseUnit") && <Text style={[s.caption, { color: COLORS.error }]}>{translate("rec18.med.unitError")}</Text>}
            {showStrength && <>
              <FormField testID="med-strength" label={translate("rec18.med.strength")} value={form.strengthAmount} onChange={strengthAmount => set({ strengthAmount })} numeric="decimal"
                unit={translate(`rec18.strengthUnit.${form.strengthUnit}`)} hint={translate("rec18.med.strengthHint")} error={problems.includes("strength") ? translate("rec18.med.amountError") : null} />
              <View style={[s.row, { marginTop: 6 }]}>{STRENGTH_UNITS.map(u => <Chip key={u} testID={`med-strength-${u}`} label={translate(`rec18.strengthUnit.${u}`)} active={form.strengthUnit === u} onPress={() => set({ strengthUnit: u })} />)}</View>
            </>}
            <FormField label={translate("screens.Medication.frequency")} value={form.frequency} onChange={frequency => set({ frequency })} placeholder={translate("screens.Medication.eGTwiceDaily")} maxLength={100} />
            <FormField label={translate("screens.Medication.relatedCondition")} value={form.relatedDisease} onChange={relatedDisease => set({ relatedDisease })} placeholder={translate("screens.Medication.eGDiabetes")} maxLength={150} />
            <DateInput testID="med-start" label={translate("screens.Medication.startDate")} value={form.startDate} onChangeText={startDate => set({ startDate })}
              invalid={problems.includes("start")} hint={editing === "new" ? translate("rec18.med.startHint") : undefined} />
            <DateInput testID="med-end" optional label={translate("rec18.med.lastDay")} value={form.endDate} onChangeText={endDate => set({ endDate })}
              invalid={problems.includes("end")} errorMessage={translate("rec18.med.endError")} hint={translate("rec18.med.lastDayHint")} />
            {editing !== "new" && !form.endDate && <TouchableOpacity testID="med-stop" accessibilityRole="button" style={styles.linkRow} onPress={() => set({ endDate: dateText(new Date()) })}>
              <Text style={s.link}>{translate("rec18.med.stopToday")}</Text></TouchableOpacity>}
            <FormField label={translate("screens.Medication.notes")} value={form.notes} onChange={notes => set({ notes })} placeholder={translate("screens.Medication.optionalNotes")} multiline maxLength={500} />
            {editing !== "new" && onConfigureReminder && <Button kind="ghost" icon="alarm-outline" label={translate("rec18.med.reminders", { count: linked(editing.id).length })}
              onPress={() => guard(() => onConfigureReminder(editing.id))} />}
            <View style={{ height: 6 }} />
            <Button testID="med-save" label={translate("screens.Medication.save")} onPress={() => void save()} disabled={problems.length > 0} busy={saving} />
            <Button label={translate("screens.Medication.cancel")} kind="ghost" onPress={() => guard(() => setEditing(null))} disabled={saving} />
            {editing !== "new" && <Button testID="med-delete" label={translate("screens.Medication.deleteMedication")} icon="trash-outline" kind="ghost" tone="danger" onPress={() => setRemoving(editing)} disabled={saving} />}
          </Card>}
          {state === "loading" && <ActivityIndicator style={{ marginTop: 24 }} color={COLORS.teal} accessibilityLabel={translate("common.loading")} />}
          {state === "failed" && editing === null && <Card><EmptyState icon="cloud-offline-outline" title={translate("rec18.med.loadFailed")} action={translate("common.retry")}
            onAction={() => { setState("loading"); setError(null); void load(); }} /></Card>}
          {editing === null && state === "ready" && <>
            {onConfigureReminder && <TouchableOpacity testID="medication-all-reminders" accessibilityRole="button" onPress={() => onConfigureReminder()}>
              <Card tone="soft"><View style={{ flexDirection: "row", gap: 12, alignItems: "center" }}><IconBadge icon="alarm-outline" background={COLORS.white} />
                <View style={{ flex: 1 }}><Text style={s.h3}>{translate("reminders.appointments")}</Text><Text style={s.caption}>{translate("reminders.quickAccess")}</Text></View></View></Card>
            </TouchableOpacity>}
            {list.length === 0 && <Card><EmptyState icon="medkit-outline" title={translate("rec18.med.emptyTitle")} text={translate("rec18.med.emptyText")} />
              <Button icon="add" label={translate("screens.Medication.addMedication")} onPress={() => begin("new")} /></Card>}
            {current.length > 0 && <SectionHeader title={translate("rec18.med.current")} />}{current.map(card)}
            {past.length > 0 && <SectionHeader title={translate("rec18.med.past")} subtitle={translate("rec18.med.pastHint")} />}{past.map(card)}
          </>}
        </ScrollView>
      </KeyboardAvoidingView>
      {dialog}
      {removing && <ConfirmDialog testID="med-delete-dialog" title={translate("rec18.med.deleteTitle", { name: removing.name })}
        text={translate(linked(removing.id).length ? "rec18.med.deleteWithReminders" : "rec18.med.deleteText", { count: linked(removing.id).length })}
        confirm={translate("screens.Medication.yesDelete")} danger busy={saving} onCancel={() => setRemoving(null)} onConfirm={() => void remove()} />}
    </LocalizedView>);
}

const styles = StyleSheet.create({
  column: { width: "100%", maxWidth: 560, alignSelf: "center" },
  legacy: { marginTop: 10, padding: 12, gap: 4, borderRadius: 12, backgroundColor: COLORS.amberTint },
  linkRow: { minHeight: 44, justifyContent: "center", alignSelf: "flex-start" },
});
