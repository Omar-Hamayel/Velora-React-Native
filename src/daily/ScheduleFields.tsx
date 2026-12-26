// REC19: optional availability in the Health Profile: free time windows on each weekday, preferred part of the day, usual
// sleep, work or study hours and meal times. Everything can stay empty; then the plan uses the minutes per day as before.
import React from "react";
import { TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { Text } from "../components/LocalizedText";
import TimeInput from "../components/TimeInput";
import { translate } from "../localization/core";
import { Choices } from "../profile/parts";
import { Chip, COLORS, s } from "../v3/ui";
import { DAYS, MEALS, scheduleProblem, type Schedule, type TimeWindow } from "./view";

const t = (k: string, o?: Record<string, unknown>) => translate("rec19.schedule." + k, o);
export const dayName = (d: number) => translate(`rec19.day${d}`);
const order = (w: TimeWindow[]) => [...w].sort((a, b) => DAYS.indexOf(a.day) - DAYS.indexOf(b.day) || a.start.localeCompare(b.start));

function Problem({ value }: { value: Schedule }) {
  const p = scheduleProblem(value);
  return p ? <Text testID="schedule-problem" style={[s.caption, { color: COLORS.error, marginTop: 6 }]}>{t(`problem.${p}`)}</Text> : null;
}

export function AvailabilityFields({ value, onChange }: { value: Schedule; onChange: (s: Schedule) => void }) {
  const windows = value.available_windows ?? [];
  const put = (w: TimeWindow[]) => onChange({ ...value, available_windows: w.length ? w : undefined });
  const days = DAYS.filter(d => windows.some(w => w.day === d));
  // a new day starts with the times of the last edited day, so equal days are one tap each
  const toggle = (d: number) => put(days.includes(d) ? windows.filter(w => w.day !== d)
    : order([...windows, ...(days.length ? windows.filter(w => w.day === days[days.length - 1]).map(w => ({ ...w, day: d })) : [{ day: d, start: "18:00", end: "19:00" }])]));
  return (
    <View style={{ gap: 8, marginTop: 16 }} testID="schedule-availability">
      <Text style={s.h3}>{t("title")}</Text><Text style={s.caption}>{t("hint")}</Text>
      <View style={s.row}>{DAYS.map(d => <Chip key={d} testID={`schedule-day-${d}`} label={dayName(d)} active={days.includes(d)} onPress={() => toggle(d)} />)}</View>
      {days.map(d => (
        <View key={d} style={{ gap: 4 }}>
          <Text style={s.label}>{dayName(d)}</Text>
          {windows.map((w, i) => w.day !== d ? null : (
            <View key={i} style={{ flexDirection: "row", gap: 8, alignItems: "flex-end" }}>
              <View style={{ flex: 1 }}><TimeInput testID={`window-start-${d}`} label={t("start")} value={w.start} onChange={start => put(windows.map((x, j) => (j === i ? { ...x, start } : x)))} /></View>
              <View style={{ flex: 1 }}><TimeInput testID={`window-end-${d}`} label={t("end")} value={w.end} onChange={end => put(windows.map((x, j) => (j === i ? { ...x, end } : x)))} /></View>
              <TouchableOpacity accessibilityRole="button" accessibilityLabel={t("remove")} onPress={() => put(windows.filter((_, j) => j !== i))} style={{ minWidth: 44, minHeight: 46, alignItems: "center", justifyContent: "center" }}>
                <Ionicons name="trash-outline" size={20} color={COLORS.gray} /></TouchableOpacity>
            </View>))}
          <Text accessibilityRole="button" testID={`window-add-${d}`} style={[s.link, { paddingVertical: 8 }]} onPress={() => put(order([...windows, { day: d, start: "", end: "" }]))}>{t("add")}</Text>
        </View>))}
      {days.length > 0 && days.length < 7 && <Text accessibilityRole="button" testID="schedule-copy" style={[s.link, { paddingVertical: 8 }]}
        onPress={() => { const first = windows.filter(w => w.day === days[0]); put(order(DAYS.flatMap(d => first.map(w => ({ ...w, day: d }))))); }}>{t("copy")}</Text>}
      <Problem value={{ available_windows: windows }} />
      <Choices testID="schedule-preferred" label={t("preferred")} options={["morning", "afternoon", "evening"] as const} value={value.preferred_time} text={v => t(`part.${v}`)}
        onChange={v => onChange({ ...value, preferred_time: value.preferred_time === v ? undefined : v })} />
    </View>);
}

export function UsualDayFields({ value, onChange }: { value: Schedule; onChange: (s: Schedule) => void }) {
  const field = (k: "bedtime" | "wake_time" | "work_start" | "work_end", label: string) => (
    <View style={{ flex: 1 }}><TimeInput testID={`schedule-${k}`} optional label={label} value={value[k] ?? ""} onChange={v => onChange({ ...value, [k]: v || undefined })} /></View>);
  const work = value.work_days ?? [];
  return (
    <View style={{ gap: 8, marginTop: 16 }} testID="schedule-day">
      <Text style={s.h3}>{t("dayTitle")}</Text><Text style={s.caption}>{t("dayHint")}</Text>
      <View style={{ flexDirection: "row", gap: 8 }}>{field("bedtime", t("bedtime"))}{field("wake_time", t("wake"))}</View>
      <View style={{ flexDirection: "row", gap: 8 }}>{field("work_start", t("workStart"))}{field("work_end", t("workEnd"))}</View>
      {!!value.work_start && !!value.work_end && <><Text style={s.label}>{t("workDays")}</Text>
        <View style={s.row}>{DAYS.map(d => <Chip key={d} testID={`work-day-${d}`} label={dayName(d)} active={work.includes(d)}
          onPress={() => { const next = work.includes(d) ? work.filter(x => x !== d) : [...work, d].sort(); onChange({ ...value, work_days: next.length ? next : undefined }); }} />)}</View></>}
      <Problem value={{ ...value, available_windows: undefined }} />
    </View>);
}

export function MealTimeFields({ value, onChange }: { value: Schedule; onChange: (s: Schedule) => void }) {
  return (
    <View style={{ gap: 4, marginTop: 16 }} testID="schedule-meals">
      <Text style={s.h3}>{t("mealsTitle")}</Text>
      <View style={{ flexDirection: "row", flexWrap: "wrap", columnGap: 10 }}>{MEALS.map(m => <View key={m} style={{ width: "47%" }}>
        <TimeInput testID={`meal-${m}`} optional label={t(`meal.${m}`)} value={value.meal_times?.[m] ?? ""}
          onChange={v => { const next = { ...value.meal_times, [m]: v }; if (!v) delete next[m]; onChange({ ...value, meal_times: Object.keys(next).length ? next : undefined }); }} /></View>)}</View>
    </View>);
}
