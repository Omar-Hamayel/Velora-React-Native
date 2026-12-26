// REC-09C / REC-12B / REC13B-W: My Health. The phone's health platform (Health Connect on Android, Apple Health on
// iOS): its name, the connection and synchronisation status, the last successful synchronisation, a Sync button,
// actionable error messages with a retry, then clean measurement cards (value, unit, date; "No data" when nothing was
// recorded), seven-day charts, sleep stages, the measuring-device confirmations that the safety checks need for blood
// pressure and glucose, and the permissions and privacy controls. No package name, device or source identifier, sync
// metadata or development message is shown; provenance stays on the server.
import React, { useState } from "react";
import { ActivityIndicator, Alert, Platform, ScrollView, TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useTranslation } from "react-i18next";
import { Text } from "../components/LocalizedText";
import LocalizedView from "../components/LocalizedView";
import { translate } from "../localization/core";
import { Button, Card, COLORS, Header, IconBadge, IconButton, Pill, s, SectionHeader, useBottomInset } from "../v3/ui";
import { healthSync } from "../wearables/appHealthSync";
import { latest, useHealthOverview } from "../wearables/useHealthOverview";
import { anyMeasurement, connectionView } from "../wearables/healthView";
import { sourceAppName } from "../wearables/sourceName";
import { MI_FITNESS_STATUSES, miFitnessStatuses, sourceSummary } from "../wearables/miFitness";
import MetricTile from "../home/MetricTile";
import WeekChart from "../home/WeekChart";
import { formatNumber, metric, type MetricKey } from "../home/metrics";
import { clearSourceChoice } from "../api/dailyApi";
import { useDaily } from "../daily/useDaily";
import SourceConflicts, { optionName } from "../daily/SourceConflicts";
import { EffectiveValues, HeartTrend, WeekTimes } from "../daily/HealthDetails";
import WeightImport from "../daily/WeightImport";
import type { HistoryRow } from "../wearables/sleepStages";

// Metric type codes of the wire contract -> their label keys under "wearables." (REC-10)
export const typeLabelKey = (type: string) =>
  type === "systolic" || type === "diastolic" ? "bloodPressure" : type === "sleepSession" ? "sleep" : type;

const t = (key: string, options?: Record<string, unknown>) => translate("wearables." + key, options);
const GRID: MetricKey[][] = [["steps", "activity"], ["distance", "walking"], ["energy", "workout"], ["pulse", "resting"],
  ["sleep", "weight"], ["bloodPressure", "glucose"], ["oxygen"]];
const ACTIVITY_WINDOW = "the last 7 complete days are not yet fully covered by consent and a later sync";

export default function MyHealthScreen({ onBack, onOpenActivityQuestion, onOpenWeight }: { onBack: () => void; onOpenActivityQuestion?: () => void; onOpenWeight?: () => void }) {
  const { i18n } = useTranslation();
  const locale = i18n.language === "ar" ? "ar" : "en";
  const bottom = useBottomInset();
  const { state, providerName, code, connection, capability } = useHealthOverview(true);
  const expoGo = capability === "expo_go";
  const [privacy, setPrivacy] = useState(false);
  const [miHelp, setMiHelp] = useState(false);
  const [background, setBackground] = useState<boolean | null>(null);
  // REC19: open questions between sources, the values the recommendations read, and the person's own heart rate trend
  const daily = useDaily();
  const changed = () => { healthSync().load().catch(() => undefined); void daily.reload(); };
  const provider = providerName ?? t("provider.none");

  const run = (action: () => Promise<unknown>) => { action().catch(() => undefined); };
  const confirm = (title: string, message: string, action: () => Promise<unknown>) =>
    Alert.alert(title, message, [{ text: t("cancel"), style: "cancel" }, { text: t("confirm"), style: "destructive", onPress: () => run(action) }]);
  const stopBackground = async () => { await (await import("../wearables/backgroundSync")).setBackgroundHealthSync(false); };

  const o = state.overview;
  const busy = ["loading", "connecting", "syncing", "disconnecting", "deleting", "verifying"].includes(state.phase);
  const time = (iso: string | null | undefined) => iso ? new Date(iso).toLocaleString(locale, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "";
  const clock = (iso: string) => new Date(iso).toLocaleTimeString(locale, { hour: "2-digit", minute: "2-digit" });
  const connected = !!connection?.active;
  const anyData = anyMeasurement(o);
  const view = connectionView({ connected, busy, phase: state.phase, error: state.error, lastSync: o?.lastSuccessfulSync, anyData });
  const verified = (row: { provider: string; source: string; device?: string | null }, kind: string) =>
    o?.verifications.find(v => v.kind === kind && v.provider === row.provider && v.source === row.source && (v.device ?? null) === (row.device ?? null)) ?? null;
  const activityWaiting = o?.recommendationUse.metrics.some(m => m.type === "activity" && !m.used && m.reason === ACTIVITY_WINDOW);

  const actionButton = () => {
    switch (view.action) {
      case "connect": return <Button label={t("connect", { provider })} icon="link-outline" disabled={busy} onPress={() => run(() => healthSync().connect())} />;
      case "sync": return <Button label={t("syncNow")} icon="sync-outline" disabled={busy} onPress={() => run(() => healthSync().syncNow())} />;
      case "retry": return <Button label={t("retry")} icon="refresh-outline" disabled={busy}
        onPress={() => run(() => connected ? healthSync().syncNow() : healthSync().load())} />;
      case "permissions": return <Button label={t("reviewPermissions")} icon="key-outline" disabled={busy} onPress={() => run(() => healthSync().connect())} />;
      case "settings": return Platform.OS === "android"
        ? <Button kind="ghost" label={t("openSettings", { provider })} icon="open-outline" onPress={() => healthSync().openProviderSettings()} /> : null;
      default: return null;
    }
  };

  type SourceRow = { provider: string; source: string; device?: string | null };
  const Confirmation = ({ row, kind }: { row: SourceRow | null; kind: "bp_upper_arm_cuff" | "glucose_meter" }) => {
    if (!row) return null;
    const v = verified(row, kind);
    if (v) return (
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
        <Pill tone="green" icon="checkmark-circle-outline" label={t("confirmed")} />
        <TouchableOpacity accessibilityRole="button" disabled={busy} onPress={() => run(() => healthSync().unverify(v.id))}>
          <Text style={s.link}>{t("removeConfirmation")}</Text></TouchableOpacity>
      </View>);
    const [title, text] = kind === "bp_upper_arm_cuff" ? [t("confirmCuff"), t("confirmCuffText")] : [t("confirmMeter"), t("confirmMeterText")];
    return <Button kind="ghost" icon="shield-checkmark-outline" label={title} disabled={busy}
      onPress={() => Alert.alert(title, text, [{ text: t("cancel"), style: "cancel" },
        { text: t("confirm"), onPress: () => run(() => healthSync().verifySource(row, kind)) }])} />;
  };

  const steps = (o?.steps ?? []).map(d => ({ day: d.day, value: d.value }));
  const activity = (o?.activity ?? []).map(d => ({ day: d.day, value: d.value }));
  const sleep = (o?.sleep ?? []).map(n => ({ day: n.night, value: n.minutes == null ? null : Math.round(n.minutes / 6) / 10 }));
  // REC19: the total and the stages come from the same record the server chose for that night
  const night = [...(o?.sleep ?? [])].reverse().find(n => n.minutes != null) ?? null;
  const stages = night?.stages && (night.stages.deep || night.stages.rem || night.stages.light) ? night.stages : null;
  const hours = (m?: number) => formatNumber((m ?? 0) / 60, locale, 1);
  const average = (xs: { value: number | null }[], digits: number, unit: string) => {
    const v = xs.map(x => x.value).filter((x): x is number => x !== null);
    return v.length ? translate("experience.health.average", { value: formatNumber(v.reduce((a, b) => a + b, 0) / v.length, locale, digits),
      unit, days: v.length }) : null;
  };
  const glucose = latest(o, "glucose");
  const history = (state as { history?: HistoryRow[] }).history;
  const apps = sourceSummary(history);
  const mi = miFitnessStatuses(history, code);
  const names = (types: string[]) => types.map(x => t(x)).join(locale === "ar" ? "، " : ", ");
  const platform = code === "healthkit" ? "apple" : "android";

  return (
    <LocalizedView style={s.screen}>
      <Header title={t("title")} onBack={onBack}
        right={providerName && !expoGo && connected
          ? <IconButton icon="sync-outline" label={t("syncNow")} busy={busy} onPress={() => run(() => healthSync().syncNow())} /> : undefined} />
      <ScrollView contentContainerStyle={[s.body, { paddingBottom: 28 + bottom }]} testID="my-health">
        {/* Connection and synchronisation */}
        <Card>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
            <IconBadge icon={code === "healthkit" ? "heart-circle-outline" : "fitness-outline"} size={42} />
            <View style={{ flex: 1, gap: 4 }}>
              <Text style={s.h3}>{provider}</Text>
              {!expoGo && providerName && <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6, alignItems: "center" }}>
                <Pill tone={view.tone} label={t(view.label)} />
              </View>}
              {connected && <Text style={s.caption} testID="my-health-status">
                {o?.lastSuccessfulSync ? t("lastSync", { time: time(o.lastSuccessfulSync) }) : t("neverSynced")}</Text>}
            </View>
            {busy && <ActivityIndicator color={COLORS.teal} />}
          </View>
          {expoGo && <Text style={s.caption} testID="my-health-expo-go">{t("expoGoNote")}</Text>}
          {!expoGo && !providerName && <Text style={s.caption}>{t("noPlatform")}</Text>}
          {!expoGo && providerName && !connected && !view.notice && <Text style={s.caption}>{t("intro")}</Text>}
          {!expoGo && view.notice && view.notice !== "noRecords" &&
            <Text style={s.text} testID="my-health-error">{t(view.notice, { provider })}</Text>}
          {!expoGo && state.retryAt && <Text style={s.caption}>{t("retryAt", { time: clock(state.retryAt) })}</Text>}
          {!expoGo && view.notice === "noRecords" && <>
            <Text style={s.text} testID="my-health-no-records">{t(Platform.OS === "ios" ? "noRecordsApple" : "noRecords", { provider })}</Text>
            {Platform.OS === "android" && <Button kind="ghost" label={t("openSettings", { provider })} icon="open-outline"
              onPress={() => healthSync().openProviderSettings()} />}
          </>}
          {!expoGo && providerName && actionButton()}
          {!expoGo && providerName && connected && !view.action && !busy &&
            <Button kind="ghost" label={t("syncNow")} icon="sync-outline" onPress={() => run(() => healthSync().syncNow())} />}
        </Card>

        {onOpenActivityQuestion && <Card>
          <Text style={s.h3}>{translate("nasemActivity.label")}</Text>
          <Text style={s.text}>{translate("nasemActivity.question")}</Text>
          <Button kind="ghost" testID="my-health-nasem-question" label={translate("v3.plan.answerActivity")}
            icon="walk-outline" onPress={onOpenActivityQuestion} />
        </Card>}

        <SourceConflicts conflicts={daily.view?.conflicts ?? []} onChosen={changed} />
        {/* one question about weight at a time, and none after "use what I entered" */}
        {!daily.view?.conflicts.some(c => c.metric === "weight") && !o?.sourceChoices?.some(c => c.metric === "weight" && c.provider === "manual") &&
          <WeightImport overview={o} onChanged={changed} onEnter={onOpenWeight} />}

        {/* Measurements */}
        <SectionHeader title={translate("experience.health.latest")} />
        <View style={{ gap: 10 }} testID="my-health-grid">
          {GRID.map((row, i) => (
            <View key={i} style={{ flexDirection: "row", gap: 10 }}>
              {row.map(k => {
                const m = metric(k, o, locale);
                return <MetricTile key={k} icon={m.icon} color={m.color} background={m.background} label={m.label} value={m.value}
                  unit={m.unit} time={m.time} note={m.note} testID={`metric-${k}`} />;
              })}
              {row.length === 1 && <View style={{ flex: 1 }} />}
            </View>))}
        </View>

        {/* Seven-day charts */}
        <SectionHeader title={translate("experience.health.trends")} />
        <WeekChart title={t("steps")} icon="footsteps-outline" color={COLORS.teal} background={COLORS.tealTint} days={steps}
          unit={null} lang={locale} testID="chart-steps" summary={average(steps, 0, "")} />
        <WeekChart title={t("activity")} icon="flame-outline" color="#DD6B20" background="#FFF3E6" days={activity}
          unit={t("units.min")} lang={locale} testID="chart-activity" summary={average(activity, 0, t("units.min"))} />
        {activityWaiting && <Text style={s.caption} testID="activity-window">{t("activityWindow")}</Text>}
        <WeekChart title={t("sleep")} icon="moon-outline" color={COLORS.purple} background={COLORS.purpleTint} days={sleep}
          unit={t("units.h")} lang={locale} digits={1} testID="chart-sleep" summary={average(sleep, 1, t("units.h"))} />
        {stages && <Text style={s.caption} testID="sleep-stages">{t("stagesLine", { deep: hours(stages.deep), rem: hours(stages.rem),
          light: hours(stages.light), unit: t("units.h") })}</Text>}
        {!!night?.sources?.[0] && <Text style={s.caption} testID="sleep-source">{translate("rec19.sourceUsed.sleep", { source: sourceAppName(night.sources[0]) })}</Text>}
        {daily.view && <HeartTrend view={daily.view} />}
        {daily.view && <WeekTimes view={daily.view} />}
        {daily.view && <EffectiveValues values={daily.view.effective_values} />}

        {/* Measuring devices: the safety checks use consumer blood pressure and glucose only from a confirmed device */}
        {o && (o.bloodPressure || glucose || o.unpairedBloodPressure) && (
          <Card>
            <Text style={s.h3}>{translate("experience.health.devices")}</Text>
            {o.bloodPressure && <>
              <Text style={s.caption}>{t("bpFrom", { app: sourceAppName(o.bloodPressure.source) })}</Text>
              <Confirmation row={o.bloodPressure} kind="bp_upper_arm_cuff" />
            </>}
            {o.unpairedBloodPressure && <Text style={s.caption}>{t("unpairedBp")}</Text>}
            {glucose && <>
              <Text style={s.caption}>{t("glucoseFrom", { app: sourceAppName(glucose.source),
                relation: t("mealRelation." + (glucose.mealRelation ?? "unknown")) })}</Text>
              <Confirmation row={glucose} kind="glucose_meter" />
            </>}
          </Card>)}

        {/* REC19: the sources the user chose; removing a choice returns to the automatic comparison */}
        {(o?.sourceChoices ?? []).length > 0 && <Card>
          <Text style={s.h3}>{translate("rec19.sourceUsed.title")}</Text>
          {o!.sourceChoices!.map(c => <View key={c.metric} style={{ flexDirection: "row", alignItems: "center", gap: 8 }} testID={`source-choice-${c.metric}`}>
            <Text style={[s.text, { flex: 1 }]}>{translate("rec19.sourceUsed.line", { metric: t(c.metric), source: optionName(c) })}</Text>
            <Text accessibilityRole="button" style={[s.link, { paddingVertical: 10 }]} onPress={() => run(async () => { await clearSourceChoice(c.metric); changed(); })}>{translate("rec19.sourceUsed.clear")}</Text>
          </View>)}
        </Card>}

        {/* Which apps the measurements came from */}
        {apps.length > 0 && (
          <Card>
            <Text style={s.h3}>{t("sourceApps.title")}</Text>
            <View style={{ gap: 6 }} testID="my-health-apps">
              {apps.map(x => <View key={x.app}>
                <Text style={s.text}>{x.app.charAt(0).toUpperCase() + x.app.slice(1)}</Text>
                {x.types.length > 0 && <Text style={s.caption}>{names(x.types)}</Text>}
              </View>)}
            </View>
            {apps.length > 1 && <Text style={s.caption}>{t("sourceApps.once")}</Text>}
          </Card>)}

        {/* Mi Fitness (Xiaomi): shares through the phone's health platform, no connection of its own */}
        {providerName && !expoGo && (
          <Card>
            <TouchableOpacity accessibilityRole="button" accessibilityState={{ expanded: miHelp }} testID="my-health-mi-fitness"
              onPress={() => setMiHelp(v => !v)} style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
              <Ionicons name="watch-outline" size={18} color={COLORS.teal} />
              <Text style={[s.h3, { flex: 1 }]}>{t("miFitness.title")}</Text>
              {mi.received.length > 0 && <Pill tone="green" label={t("miFitness.receiving")} />}
              <Ionicons name={miHelp ? "chevron-up" : "chevron-down"} size={16} color={COLORS.teal} />
            </TouchableOpacity>
            {miHelp && (
              <View style={{ gap: 8 }} testID="my-health-mi-fitness-help">
                <Text style={s.caption}>{t("miFitness.how", { provider })}</Text>
                {(["cloud", "link", "allow"] as const).map((step, i) =>
                  <Text key={step} style={s.text}>{`${formatNumber(i + 1, locale, 0)}. ${t(`miFitness.${platform}.${step}`)}`}</Text>)}
                <Text style={s.caption}>{t(`miFitness.${platform}.note`)}</Text>
                <Text style={s.caption}>{t("miFitness.oneApp")}</Text>
                {MI_FITNESS_STATUSES.filter(k => mi[k].length > 0).map(k => <View key={k} testID={`mi-fitness-${k}`}>
                  <Text style={s.text}>{t(`miFitness.status.${k}`)}</Text>
                  <Text style={s.caption}>{names(mi[k])}</Text>
                </View>)}
                <Text style={s.caption}>{t("miFitness.scale")}</Text>
              </View>)}
          </Card>)}

        {/* Permissions and privacy */}
        {providerName && !expoGo && (
          <Card>
            <TouchableOpacity accessibilityRole="button" testID="my-health-privacy" onPress={() => {
              setPrivacy(v => !v);
              if (!privacy && Platform.OS === "android") void healthSync().backgroundAccess().then(setBackground);
            }} style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
              <Ionicons name="lock-closed-outline" size={18} color={COLORS.teal} />
              <Text style={[s.h3, { flex: 1 }]}>{translate("experience.health.showDetails")}</Text>
              <Ionicons name={privacy ? "chevron-up" : "chevron-down"} size={16} color={COLORS.teal} />
            </TouchableOpacity>
            {privacy && (
              <View style={{ gap: 8 }}>
                <Text style={s.caption}>{t("intro")}</Text>
                {connected && <Text style={s.caption} testID="my-health-permissions">{connection!.grantedTypes.length
                  ? t(code === "healthkit" ? "permissionsApple" : "permissions",
                      { types: [...new Set(connection!.grantedTypes.map(x => t(typeLabelKey(x))))].join(locale === "ar" ? "، " : ", ") })
                  : t("noPermissions")}</Text>}
                {connected && code === "healthkit" && <Text style={s.caption}>{t("appleDenialNote")}</Text>}
                <Text style={s.caption}>{t("consentNote")}</Text>
                {connected && Platform.OS === "android" && background !== null &&
                  <Text style={s.caption}>{t(background ? "background.on" : "background.off", { provider })}</Text>}
                {connected && <Button kind="ghost" icon="settings-outline" label={t("managePermissions")}
                  onPress={() => healthSync().openProviderSettings()} />}
                {connected && <Button kind="ghost" icon="unlink-outline" label={t("disconnect")} disabled={busy}
                  onPress={() => confirm(t("disconnect"), t("disconnectConfirm"), async () => { await healthSync().disconnect(); await stopBackground(); })} />}
                {o && (o.connections.length > 0 || anyData) &&
                  <Button kind="ghost" icon="trash-outline" label={t("deleteAll")} disabled={busy}
                    onPress={() => confirm(t("deleteAll"), t("deleteAllConfirm"), async () => { await healthSync().purge(); await stopBackground(); })} />}
              </View>)}
          </Card>)}
      </ScrollView>
    </LocalizedView>
  );
}
