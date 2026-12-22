// REC18: a time field ("HH:mm" in the form state, shown in the phone's 12 or 24 hour format) with the platform's own picker.
import React, { useRef, useState } from "react";
import { Keyboard, Platform, ScrollView, StyleSheet, TouchableOpacity, View } from "react-native";
import { Text } from "./LocalizedText";
import LocalizedView from "./LocalizedView";
import PickerField from "./PickerField";
import PickerSheet from "./PickerSheet";
import { nativePicker, uses12Hour } from "./nativePicker";
import { i18n, translate } from "../localization/core";
import { timeLabel, timeText, timeValue } from "../v3/timing";
import { COLORS } from "../v3/ui";

const two = (n: number) => String(n).padStart(2, "0");

export default function TimeInput({ label, value, onChange, optional = false, hint, testID = "time-input" }: { label: string; value: string;
  onChange: (time: string) => void; optional?: boolean; hint?: string; testID?: string }) {
  const [draft, setDraft] = useState<Date | null>(null);
  const shown = useRef(new Set<string>());      // each list opens once at the chosen hour or minute
  const lang = i18n.language === "ar" ? "ar" : "en", hour12 = uses12Hour();
  const native = nativePicker();
  const open = () => {
    Keyboard.dismiss();
    const start = timeValue(value) ?? new Date();
    if (native && Platform.OS === "android")
      native.DateTimePickerAndroid.open({ mode: "time", value: start, is24Hour: !hour12, onValueChange: (_e, d) => onChange(timeText(d)) });
    else { shown.current.clear(); setDraft(start); }
  };
  const Ios = native && Platform.OS === "ios" ? native.default : null;
  const list = (values: number[], active: number, set: (n: number) => void, name: string, text: (n: number) => string) => (
    <ScrollView style={styles.list} contentContainerStyle={{ gap: 4 }}
      ref={r => { if (r && !shown.current.has(name)) { shown.current.add(name); setTimeout(() => r.scrollTo({ y: Math.max(0, values.indexOf(active) - 2) * 48, animated: false }), 0); } }}>{values.map(n => (
      <TouchableOpacity key={n} testID={`${testID}-${name}-${n}`} accessibilityRole="radio" accessibilityState={{ selected: n === active }}
        onPress={() => set(n)} style={[styles.option, n === active && styles.chosen]}><Text style={styles.optionText}>{text(n)}</Text></TouchableOpacity>))}
    </ScrollView>);
  const at = (h: number, m: number) => { const d = new Date(draft!); d.setHours(h, m); setDraft(d); };
  return (
    <>
      <PickerField label={label} value={timeLabel(value, lang, hour12)} placeholder={translate(optional ? "rec18.picker.noTime" : "rec18.picker.chooseTime")}
        icon="time-outline" onPress={open} onClear={optional ? () => onChange("") : undefined} clearLabel={translate("rec18.picker.clearTime")}
        hint={hint} testID={testID} openLabel={translate("rec18.picker.openTime", { field: label })} />
      {draft && (
        <PickerSheet title={label} testID={`${testID}-sheet`} onCancel={() => setDraft(null)} onDone={() => { onChange(timeText(draft)); setDraft(null); }}>
          {Ios ? <Ios mode="time" display="spinner" value={draft} locale={lang} themeVariant="light" onValueChange={(_e, d) => setDraft(d)} />
            : <LocalizedView layoutDirection="ltr" style={{ flexDirection: "row", gap: 12 }}>
                {list(Array.from({ length: 24 }, (_, i) => i), draft.getHours(), h => at(h, draft.getMinutes()), "hour",
                  h => new Intl.DateTimeFormat(lang, { hour: "2-digit", hourCycle: hour12 ? "h12" : "h23" }).format(new Date(2026, 0, 15, h)))}
                {list([...new Set([...Array.from({ length: 12 }, (_, i) => i * 5), draft.getMinutes()])].sort((a, b) => a - b), draft.getMinutes(),
                  m => at(draft.getHours(), m), "minute", m => new Intl.NumberFormat(lang, { minimumIntegerDigits: 2 }).format(m) || two(m))}
              </LocalizedView>}
        </PickerSheet>)}
    </>);
}

const styles = StyleSheet.create({
  list: { flex: 1, maxHeight: 240 },
  option: { minHeight: 44, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  chosen: { backgroundColor: "#DDF3ED" },
  optionText: { fontSize: 15, textAlign: "center", color: COLORS.black },
});
