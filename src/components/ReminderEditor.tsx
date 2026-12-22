import React, { useState } from "react";
import { StyleSheet, TouchableOpacity, View } from "react-native";
import { Text } from "./LocalizedText";
import DateInput, { isoToDdmmyyyy, ddmmyyyyToIso, isValidOrEmptyDate } from "./DateInput";
import FormField from "./FormField";
import TimeInput from "./TimeInput";
import { translate } from "../localization/core";
import type { ReminderRecord, ReminderRequest, ReminderKind } from "../api/authApi";
import { dateInZone } from "../reminders/planner";
import { Button } from "../v3/ui";

/** REC18: where a new reminder's time starts. It is a starting point to edit, never presented as prescribed. */
export const STARTING_TIME = "08:00";

export default function ReminderEditor({ kind, medicationId, initial, onSave, onCancel, busy }: {
  kind: ReminderKind; medicationId?: number; initial?: ReminderRecord; onSave: (value: ReminderRequest) => void; onCancel: () => void; busy: boolean }) {
  const zone = initial?.timeZoneId ?? Intl.DateTimeFormat().resolvedOptions().timeZone ?? "UTC";
  const [interval, setInterval] = useState(initial ? String(initial.intervalDays) : "");
  const [clock, setClock] = useState(initial?.localTime ?? STARTING_TIME);
  const [day, setDay] = useState(isoToDdmmyyyy(initial?.startDate ?? dateInZone(new Date(), zone)));
  const every = Number(interval);
  const intervalOk = interval.trim() !== "" && Number.isInteger(every) && every >= 1 && every <= 365;
  const valid = intervalOk && clock !== "" && day !== "" && isValidOrEmptyDate(day);
  return (
    <View style={styles.card} testID="reminder-editor">
      <Text style={styles.title}>{translate("reminders.chooseSchedule")}</Text>
      <Text style={styles.label}>{translate("reminders.frequency")}</Text>
      <View style={styles.row}>{[1, 2, 3, 7].map(n => (
        <TouchableOpacity key={n} accessibilityRole="radio" accessibilityState={{ selected: every === n }} style={[styles.choice, every === n && styles.selected]}
          onPress={() => setInterval(String(n))}><Text>{translate(`reminders.every${n}`)}</Text></TouchableOpacity>))}</View>
      <FormField label={translate("reminders.intervalDays")} value={interval} onChange={setInterval} numeric="integer" maxLength={3}
        error={interval.trim() && !intervalOk ? translate("rec18.reminder.interval") : null} testID="reminder-interval" />
      <TimeInput label={translate("rec18.reminder.time")} value={clock} onChange={setClock} testID="reminder-time"
        hint={initial ? undefined : translate(kind === "medication" ? "rec18.reminder.medicationTimeHint" : "rec18.reminder.timeHint")} />
      <DateInput label={translate("reminders.startDate")} value={day} onChangeText={setDay} invalid={!isValidOrEmptyDate(day)} testID="reminder-date" />
      <Text style={styles.meta}>{translate("reminders.zone", { zone })}</Text>
      {!intervalOk && <Text style={styles.meta}>{translate("rec18.reminder.chooseFrequency")}</Text>}
      <Button testID="reminder-save" label={translate("common.save")} disabled={!valid} busy={busy}
        onPress={() => onSave({ kind, medicationId: medicationId ?? null, intervalDays: every, startDate: ddmmyyyyToIso(day)!, localTime: clock, timeZoneId: zone, enabled: true })} />
      <Button label={translate("common.cancel")} kind="ghost" onPress={onCancel} />
    </View>);
}

const styles = StyleSheet.create({
  card: { padding: 16, borderRadius: 18, backgroundColor: "white", gap: 10, borderWidth: 1, borderColor: "#DDE7E3" },
  title: { fontSize: 17, fontWeight: "700" }, label: { fontSize: 12.5, fontWeight: "600" }, row: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  choice: { minHeight: 44, justifyContent: "center", paddingHorizontal: 14, borderRadius: 12, borderWidth: 1, borderColor: "#DDE7E3" },
  selected: { backgroundColor: "#E3F7F1", borderColor: "#14919B" }, meta: { fontSize: 12, color: "#6B7280", lineHeight: 18 },
});
