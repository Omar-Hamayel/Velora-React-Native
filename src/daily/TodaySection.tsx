// REC19: the top of Home. What matters today in the server's order (urgent, restriction, missing information, today, general),
// whether exercise suits this moment, and the day so far. Details, reasons and sources open on request. No health score.
import React, { useState } from "react";
import { ActivityIndicator, Linking, TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useTranslation } from "react-i18next";
import { Text } from "../components/LocalizedText";
import { translate } from "../localization/core";
import { uses12Hour } from "../components/nativePicker";
import { retryPlanV3, type Category } from "../api/v3Api";
import type { DailyView, Priority } from "../api/dailyApi";
import type { MissingField } from "../v3/plan";
import { Button, Card, COLORS, IconBadge, IconButton, Pill, s, SectionHeader } from "../v3/ui";
import CheckInCard from "./CheckInCard";
import type { DailyState } from "./useDaily";
import { becauseLines, dayRows, exerciseView, expired, isUpdating, updateFailed, LEVEL_TONE, openTarget, priorityIcon, say, slotTime, type Lang } from "./view";

const t = (k: string, o?: Record<string, unknown>) => translate("rec19." + k, o);
const COLOR = { red: [COLORS.redTint, COLORS.red], amber: [COLORS.amberTint, COLORS.amber], blue: [COLORS.blueTint, COLORS.blue], teal: [COLORS.tealTint, COLORS.tealDark],
  gray: ["#F1F3F3", COLORS.gray], green: [COLORS.greenTint, "#2F855A"] } as const;
const FIRST = 3;

type Open = { onOpen: (tab?: Category | "plan") => void; onOpenMissing?: (m: MissingField) => void; onOpenHealth?: () => void };

function Row({ p, view, lang, onOpen, onOpenMissing, onOpenHealth, last }: { p: Priority; view: DailyView; lang: Lang; last: boolean } & Open) {
  const [why, setWhy] = useState(false);
  const [bg, fg] = COLOR[LEVEL_TONE[p.level]];
  const target = openTarget(p), a = p.action;
  const go = target ? onOpenMissing && (() => onOpenMissing(target)) : a?.type === "choose_source" ? onOpenHealth
    : a?.type === "open_plan" ? () => onOpen("plan") : a?.type === "open_item" && p.category ? () => onOpen(p.category as Category) : undefined;
  const lines = becauseLines(p.because, uses12Hour(), lang), sources = view.sources.filter(x => p.evidence.includes(x.id));
  const urgent = p.level === 1;
  return (
    <View style={{ paddingVertical: 10, borderBottomWidth: last ? 0 : 1, borderBottomColor: "#F0F2F2" }} testID={`today-priority-${p.rank}`}>
      <View style={{ flexDirection: "row", gap: 10, alignItems: "center" }}>
        <TouchableOpacity accessibilityRole={go ? "button" : "text"} disabled={!go} onPress={go} style={{ flex: 1, flexDirection: "row", gap: 10, alignItems: "center", minHeight: 44 }}>
          <IconBadge icon={priorityIcon(p)} color={fg} background={bg} size={34} />
          <View style={{ flex: 1, gap: 1 }}>
            <Text style={[s.h3, urgent && { color: COLORS.red }]}>{say(p.title, lang)}</Text>
            {!!p.text && <Text style={urgent ? s.text : s.caption} numberOfLines={urgent || why ? undefined : 2}>{say(p.text, lang)}</Text>}
          </View>
          {go && <Ionicons name={lang === "ar" ? "chevron-back" : "chevron-forward"} size={16} color={COLORS.grayLight} />}
        </TouchableOpacity>
        {(lines.length > 0 || sources.length > 0) && <TouchableOpacity accessibilityRole="button" accessibilityLabel={t("why")} accessibilityState={{ expanded: why }} hitSlop={8}
          testID={`today-why-${p.rank}`} onPress={() => setWhy(v => !v)} style={{ padding: 4 }}>
          <Ionicons name={why ? "information-circle" : "information-circle-outline"} size={20} color={COLORS.teal} /></TouchableOpacity>}
      </View>
      {why && <View style={{ gap: 4, marginTop: 6, marginStart: 44 }} testID={`today-because-${p.rank}`}>
        {lines.map(x => <Text key={x} style={s.caption}>{`• ${x}`}</Text>)}
        <Sources rows={sources} />
      </View>}
    </View>);
}

function Sources({ rows }: { rows: DailyView["sources"] }) {
  if (!rows.length) return null;
  return <View style={{ gap: 2 }}><Text style={[s.caption, { fontWeight: "700" }]}>{t("sources")}</Text>
    {rows.slice(0, 4).map(x => <Text key={x.id} contentDirection="ltr" style={[s.caption, !!x.url && { color: COLORS.teal }]} accessibilityRole={x.url ? "link" : "text"}
      onPress={x.url ? () => { void Linking.openURL(x.url!).catch(() => undefined); } : undefined}>{`${x.title}${x.year ? ` (${x.year})` : ""}`}</Text>)}</View>;
}

function Exercise({ view, lang, onCheckIn, onOpen }: { view: DailyView; lang: Lang; onCheckIn: () => void; onOpen: Open["onOpen"] }) {
  const [more, setMore] = useState(false);
  const hour12 = uses12Hour(), x = exerciseView(view, lang, hour12), e = view.exercise;
  const active = x.state === "now" || x.state === "later", [bg, fg] = COLOR[x.tone];
  const sources = view.sources.filter(z => e.reasons.some(r => r.evidence.includes(z.id)));
  const medicine = say(view.heart.medicine_note, lang);
  return (
    <Card>
      <View testID="today-exercise" style={{ gap: 6 }}>
        <TouchableOpacity accessibilityRole="button" accessibilityState={{ expanded: more }} testID="today-exercise-more" onPress={() => setMore(v => !v)}
          style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
          <IconBadge icon="walk-outline" color={fg} background={bg} size={40} />
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={s.caption}>{t("exercise.title")}</Text>
            <Text style={s.h2} testID="today-exercise-state">{x.title}</Text>
            {!!x.time && <Text style={[s.text, { fontWeight: "600" }]}>{[x.time, x.place].filter(Boolean).join(" · ")}</Text>}
          </View>
          <Ionicons name={more ? "chevron-up" : "chevron-down"} size={18} color={COLORS.gray} />
        </TouchableOpacity>
        {x.sessions.map(z => <Text key={z} style={s.text}>{z}</Text>)}
        {!!x.note && <Text style={s.caption}>{x.note}</Text>}
        {x.reasons.slice(0, more ? undefined : 2).map(r => <View key={r.code} style={{ flexDirection: "row", gap: 6 }}>
          <Ionicons name={r.basis === "clinical_rule" ? "shield-checkmark-outline" : r.basis === "environmental_safety" ? "partly-sunny-outline" : "information-circle-outline"} size={15}
            color={r.basis === "clinical_rule" ? COLORS.amber : COLORS.teal} style={{ marginTop: 1 }} />
          <Text style={[s.caption, { flex: 1 }]}>{say(r.text, lang)}</Text></View>)}
        {more && <View style={{ gap: 6 }} testID="today-exercise-details">
          {!!e.indoor_alternative && <Text style={s.caption}>{t("exercise.indoor", { name: say(e.indoor_alternative.name, lang) })}</Text>}
          {e.alternatives.length > 0 && active && <Text style={s.caption}>{t("exercise.otherTimes", { list: e.alternatives.map(o => slotTime(o, lang, hour12)).join(lang === "ar" ? "، " : ", ") })}</Text>}
          {active && !!e.completed && e.completed.done_minutes > 0 && <Text style={s.caption}>{t("exercise.recorded", { n: e.completed.done_minutes })}</Text>}
          {!!medicine && active && <Text style={s.caption}>{medicine}</Text>}
          {active && view.precautions.map((p, i) => <Text key={i} style={s.caption}>{`• ${say(p, lang)}`}</Text>)}
          {active && <><Text style={[s.caption, { fontWeight: "700" }]}>{t("exercise.stop")}</Text>
            {(view.stop_criteria?.criteria ?? []).map(c => <Text key={c.id} style={s.caption}>{`• ${say(c, lang)}`}</Text>)}</>}
          <Sources rows={sources} />
          {view.plan_state === "current" && <Text style={[s.link, { paddingVertical: 8 }]} accessibilityRole="button" onPress={() => onOpen("plan")}>{translate("experience.viewPlan")}</Text>}
        </View>}
        <Button kind="ghost" testID="today-check-in" icon="happy-outline" label={t(view.check_in ? "checkIn.change" : "checkIn.open")} onPress={onCheckIn} />
      </View>
    </Card>);
}
export default function TodaySection({ daily, reload, onOpen, onOpenMissing, onOpenHealth }: { daily: DailyState; reload: () => Promise<void> } & Open) {
  const lang: Lang = useTranslation().i18n.language === "ar" ? "ar" : "en";
  const [all, setAll] = useState(false);
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const { view, loading, error, unsupported, loadedAt } = daily;
  if (unsupported) return null;
  const refresh = async () => { setBusy(true); if (updateFailed(view)) await retryPlanV3().catch(() => null); await reload(); setBusy(false); };
  const old = !!view && expired(view), time = loadedAt ? new Date(loadedAt).toLocaleTimeString(lang, { hour: "2-digit", minute: "2-digit" }) : null;
  // a statement about this moment is not repeated once it is out of date; restrictions and requests stay
  const items = (view?.priorities ?? []).filter(p => !old || p.level <= 3), shown = all ? items : items.filter((p, i) => i < FIRST || p.level <= 2);
  const urgent = items.filter(p => p.level === 1);        // they come first and are always shown
  const list = (ps: Priority[]) => view && ps.map((p, i) => <Row key={p.topic + p.code} p={p} view={view} lang={lang} onOpen={onOpen} onOpenMissing={onOpenMissing} onOpenHealth={onOpenHealth} last={i === ps.length - 1} />);
  const rows = view ? dayRows(view, lang, uses12Hour()) : [];
  return (
    <View style={{ gap: 10 }} testID="home-today">
      <SectionHeader title={t("title")} subtitle={updateFailed(view) ? t("generation.short") : isUpdating(view) ? t("updating") : time ? translate("experience.updated", { time }) : null}
        right={<IconButton icon="refresh" label={translate("v3.refresh")} busy={busy} onPress={() => void refresh()} />} />
      {loading && !view && <Card><ActivityIndicator color={COLORS.teal} accessibilityLabel={translate("common.loading")} /></Card>}
      {!!error && <Card tone={view ? "notice" : "default"}><Text style={s.caption} testID="today-offline">{view ? t("offline", { time }) : t("unavailable")}</Text>
        {!view && <Button kind="ghost" label={translate("common.retry")} icon="refresh-outline" busy={busy} onPress={() => void refresh()} />}</Card>}
      {updateFailed(view) && <Card tone="notice"><Text style={s.caption} testID="today-generation-failed">{t("generation.failed")}</Text>
        <Button kind="ghost" label={translate("common.retry")} icon="refresh-outline" busy={busy} onPress={() => void refresh()} /></Card>}
      {view && <>
        {urgent.length > 0 && <Card tone="danger" style={{ paddingVertical: 4, gap: 0 }}>{list(urgent)}</Card>}
        {items.length > urgent.length && <Card style={{ paddingVertical: 4, gap: 0 }}>
          {list(shown.slice(urgent.length))}
          {items.length > shown.length || all ? <Text testID="today-all" accessibilityRole="button" onPress={() => setAll(v => !v)} style={[s.link, { paddingVertical: 10 }]}>
            {all ? t("less") : t("more", { count: items.length - shown.length })}</Text> : null}
        </Card>}
        {asking ? <CheckInCard answer={view.check_in} onCancel={() => setAsking(false)} onDone={() => { setAsking(false); void reload(); }} />
          : <Exercise view={view} lang={lang} onCheckIn={() => setAsking(true)} onOpen={onOpen} />}
        {rows.length > 0 && <Card style={{ paddingVertical: 4, gap: 0 }}>
          {rows.map((r, i) => <TouchableOpacity key={r.key} testID={`today-day-${r.key}`} accessibilityRole="button" onPress={() => (r.key === "food" ? onOpen("plan") : onOpenHealth?.())}
            style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 10, minHeight: 48, borderBottomWidth: i < rows.length - 1 ? 1 : 0, borderBottomColor: "#F0F2F2" }}>
            <Ionicons name={r.icon} size={18} color={COLORS.teal} />
            <View style={{ flex: 1, gap: 1 }}><Text style={s.caption}>{r.title}</Text><Text style={s.h3} numberOfLines={2}>{r.value}</Text>
              {!!r.detail && <Text style={s.caption}>{r.detail}</Text>}</View>
          </TouchableOpacity>)}
        </Card>}
        {view.measurements_to_update.length > 0 && <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6, alignItems: "center" }} testID="today-measurements">
          <Text style={s.caption}>{t("addToImprove")}</Text>
          {view.measurements_to_update.slice(0, 3).map(m => <TouchableOpacity key={m.key} accessibilityRole="button" hitSlop={8} disabled={!onOpenMissing}
            onPress={() => onOpenMissing?.({ key: m.key, field: MEASUREMENT_FIELD[m.key] ?? m.key, section: m.section, text: say(m.label, lang), why: null })}>
            <Pill tone="blue" icon="add" label={say(m.label, lang)} /></TouchableOpacity>)}</View>}
        <Text style={[s.caption, { fontSize: 11 }]}>{say(view.limits, lang)}</Text>
      </>}
    </View>);
}
const MEASUREMENT_FIELD: Record<string, string> = { hba1c: "hba1c", glucose: "hba1c", lipids: "ldl", bp: "systolic_bp", bmi: "weight", sleep: "sleep_duration", activity: "weekly_activity_minutes" };
