// REC19: My Health details: the values the recommendations read now (source, date, other stored values), the resting heart
// rate against the person's own usual range (shown only, it changes nothing), and this week's exercise times.
import React, { useState } from "react";
import { TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useTranslation } from "react-i18next";
import { Text } from "../components/LocalizedText";
import { uses12Hour } from "../components/nativePicker";
import { translate } from "../localization/core";
import { measurementName, presentationLabel } from "../localization/presentation";
import type { DailyView, EffectiveValue } from "../api/dailyApi";
import { Card, COLORS, s } from "../v3/ui";
import { say, slotTime, type Lang } from "./view";

const t = (k: string, o?: Record<string, unknown>) => translate("rec19." + k, o);
const useLang = (): Lang => (useTranslation().i18n.language === "ar" ? "ar" : "en");
const num = (v: number, lang: Lang) => v.toLocaleString(lang, { maximumFractionDigits: 1 });
const date = (d: string | null, lang: Lang) => (d ? new Date(d.slice(0, 10) + "T12:00:00").toLocaleDateString(lang, { day: "numeric", month: "short" }) : "");

export function EffectiveValues({ values }: { values: EffectiveValue[] }) {
  const lang = useLang(), [open, setOpen] = useState(false);
  if (!values.length) return null;
  return (
    <Card>
      <TouchableOpacity accessibilityRole="button" accessibilityState={{ expanded: open }} testID="effective-values" onPress={() => setOpen(v => !v)} style={{ flexDirection: "row", alignItems: "center", gap: 8, minHeight: 32 }}>
        <Ionicons name="options-outline" size={18} color={COLORS.teal} />
        <Text style={[s.h3, { flex: 1 }]}>{t("values.title")}</Text>
        <Ionicons name={open ? "chevron-up" : "chevron-down"} size={16} color={COLORS.teal} />
      </TouchableOpacity>
      {open && <View style={{ gap: 10 }} testID="effective-values-list">
        <Text style={s.caption}>{t("values.hint")}</Text>
        {values.map(v => <View key={v.name} style={{ gap: 1 }}>
          <View style={{ flexDirection: "row", gap: 8 }}>
            <Text style={[s.text, { flex: 1 }]}>{v.name === "systolic_bp" || v.name === "diastolic_bp" ? t(`values.${v.name}`) : measurementName(v.name, lang)}</Text>
            <Text style={[s.text, { fontWeight: "700" }]}>{`${num(v.value, lang)}${v.unit ? " " + presentationLabel("unit", v.unit, lang) : ""}`}</Text>
          </View>
          <Text style={s.caption}>{[t(`values.kind.${v.source_kind}`), date(v.date, lang)].filter(Boolean).join(" · ")}</Text>
          {v.other_sources.length > 0 && <Text style={s.caption}>{`${t("values.newest")} ${t("values.other", { list: v.other_sources.map(o =>
            `${num(o.value, lang)} (${[t(`values.kind.${o.source_kind}`), date(o.date, lang)].filter(Boolean).join(lang === "ar" ? "، " : ", ")})`).join(lang === "ar" ? "، " : ", ") })}`}</Text>}
        </View>)}
      </View>}
    </Card>);
}

export function HeartTrend({ view }: { view: DailyView }) {
  const lang = useLang(), h = view.heart;
  if (!h.latest && !h.session) return null;
  return (
    <Card>
      <View testID="heart-trend" style={{ gap: 4 }}>
        <Text style={s.h3}>{t("heart.title")}</Text>
        {!!h.text && <Text style={s.text}>{say(h.text, lang)}</Text>}
        {h.usual_low != null && h.usual_high != null && <Text style={s.caption}>{t("heart.range", { low: num(h.usual_low, lang), high: num(h.usual_high, lang) })}</Text>}
        {!!h.session && <Text style={s.caption}>{t("heart.session", { average: num(h.session.average, lang), highest: num(h.session.highest, lang) })}</Text>}
        {!!h.medicine_note && <Text style={s.caption}>{say(h.medicine_note, lang)}</Text>}
        <Text style={s.caption}>{t("heart.note")}</Text>
      </View>
    </Card>);
}

/** The week's start times, only when the user stated time windows. A suggested time is never shown as done. */
export function WeekTimes({ view }: { view: DailyView }) {
  const lang = useLang();
  if (!view.week.timed || !view.week.days.length) return null;
  return (
    <Card>
      <View testID="week-times" style={{ gap: 8 }}>
        <Text style={s.h3}>{t("schedule.week")}</Text>
        {view.week.days.map(d => <View key={d.date} style={{ flexDirection: "row", gap: 8 }}>
          <Text style={[s.text, { width: 92 }]}>{say(d.day, lang)}</Text>
          <View style={{ flex: 1 }}>
            <Text style={s.text}>{d.start_local && d.end_local ? slotTime({ start_local: d.start_local, end_local: d.end_local }, lang, uses12Hour()) : t(d.state === "done" ? "exercise.done" : "schedule.doesNotFit")}</Text>
            <Text style={s.caption}>{d.sessions.map(x => say(x, lang)).join(lang === "ar" ? "، " : ", ")}</Text>
          </View>
        </View>)}
      </View>
    </Card>);
}
