// REC-09C / REC-12B: My Health, the health dashboard. A compact connection card (Health Connect on Android, Apple Health
// on iOS: status, last sync, sync now, permissions, disconnect), a grid of metric cards (icon, name, value and unit,
// time, availability, source), seven-day charts for steps, active minutes and sleep, the measuring-device
// confirmations for blood pressure and glucose, and whether each metric is used for recommendations. Values are the
// observations stored on the server for this account: a missing observation reads "No data", a recorded zero reads 0.
import React, { useState } from "react";
import { ActivityIndicator, Alert, ScrollView, TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useTranslation } from "react-i18next";
import { Text } from "../components/LocalizedText";
import LocalizedView from "../components/LocalizedView";
import ErrorBanner from "../components/ErrorBanner";
import { translate } from "../localization/core";
import { Button, Card, COLORS, Header, IconBadge, IconButton, Pill, s, SectionHeader, useBottomInset } from "../v3/ui";
import { healthSync } from "../wearables/appHealthSync";
import { latest, useHealthOverview } from "../wearables/useHealthOverview";
import { reasonText } from "../wearables/reasonText";
import MetricTile from "../home/MetricTile";
import WeekChart from "../home/WeekChart";
import { formatNumber, metric, type MetricKey } from "../home/metrics";

// Metric type codes of the wire contract -> their label keys under "wearables." (REC-10)
export const typeLabelKey = (type: string) =>
  type === "systolic" || type === "diastolic" ? "bloodPressure" : type === "sleepSession" ? "sleep" : type;

const t = (key: string, options?: Record<string, unknown>) => translate("wearables." + key, options);
const GRID: MetricKey[][] = [["steps", "activity"], ["walking", "energy"], ["pulse", "resting"], ["sleep", "weight"], ["bloodPressure", "glucose"]];

export default function MyHealthScreen({ onBack }: { onBack: () => void }) {
  const { i18n } = useTranslation();
  const locale = i18n.language === "ar" ? "ar" : "en";
  const bottom = useBottomInset();
  const { state, providerName, code, connection, capability } = useHealthOverview(true);
  const expoGo = capability === "expo_go";
  const [details, setDetails] = useState(false);

  const run = (action: () => Promise<unknown>) => { action().catch(() => undefined); };
  const confirm = (title: string, message: string, action: () => Promise<unknown>) =>
    Alert.alert(title, message, [{ text: t("cancel"), style: "cancel" }, { text: t("confirm"), style: "destructive", onPress: () => run(action) }]);

  const o = state.overview;
  const busy = ["loading", "connecting", "syncing", "disconnecting", "deleting", "verifying"].includes(state.phase);
  const time = (iso: string | null | undefined) => iso ? new Date(iso).toLocaleString(locale, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "";
  const verified = (row: { provider: string; source: string; device?: string | null }, kind: string) =>
    o?.verifications.find(v => v.kind === kind && v.provider === row.provider && v.source === row.source && (v.device ?? null) === (row.device ?? null)) ?? null;

  const statusText = !providerName ? t("provider.none")
    : expoGo ? t("status.expo_go")
    : state.error ? t("status." + state.error)
    : busy ? t(state.phase === "loading" ? "status.loading" : "status.syncing")
    : connection?.active ? t("status.connected") : connection ? t("status.withdrawn") : t("status.notConnected");
  const statusTone = connection?.active && !state.error ? "green" : state.error ? "amber" : "gray";

  type SourceRow = { provider: string; source: string; device?: string | null };
  const Confirmation = ({ row, kind }: { row: SourceRow | null; kind: "bp_upper_arm_cuff" | "glucose_meter" }) => {
    if (!row) return null;
    const v = verified(row, kind);
    if (v) return (
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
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
  const average = (xs: { value: number | null }[], digits: number, unit: string) => {
    const v = xs.map(x => x.value).filter((x): x is number => x !== null);
    return v.length ? translate("experience.health.average", { value: formatNumber(v.reduce((a, b) => a + b, 0) / v.length, locale, digits),
      unit, days: v.length }) : null;
  };

  return (
    <LocalizedView style={s.screen}>
      <Header title={t("title")} onBack={onBack}
        right={providerName && !expoGo && connection?.active
          ? <IconButton icon="sync-outline" label={t("syncNow")} busy={busy} onPress={() => run(() => healthSync().syncNow())} /> : undefined} />
      <ScrollView contentContainerStyle={[s.body, { paddingBottom: 28 + bottom }]} testID="my-health">
        {/* Connection */}
        <Card>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
            <IconBadge icon={code === "healthkit" ? "heart-circle-outline" : "fitness-outline"} size={42} />
            <View style={{ flex: 1, gap: 3 }}>
              <Text style={s.h3}>{providerName ?? t("provider.none")}</Text>
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6, alignItems: "center" }}>
                <Pill tone={statusTone} label={statusText} />
                {!!state.queue?.pending && <Pill tone="amber" icon="cloud-upload-outline" label={t("pending", { count: state.queue.pending })} />}
              </View>
              <Text style={s.caption} testID="my-health-status">
                {o?.lastSuccessfulSync ? t("lastSync", { time: time(o.lastSuccessfulSync) }) : t("neverSynced")}</Text>
            </View>
            {busy && <ActivityIndicator color={COLORS.teal} />}
          </View>
          {expoGo && <Text style={s.caption} testID="my-health-expo-go">{t("expoGoNote")}</Text>}
          {providerName && !expoGo && (connection?.active
            ? (state.error === "permission"
              ? <Button label={t("reviewPermissions")} icon="key-outline" disabled={busy} onPress={() => run(() => healthSync().connect())} />
              : null)
            : <Button label={t("connect")} icon="link-outline" disabled={busy} onPress={() => run(() => healthSync().connect())} />)}
          <TouchableOpacity accessibilityRole="button" onPress={() => setDetails(v => !v)} style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
            <Text style={s.link}>{translate(details ? "experience.health.hideDetails" : "experience.health.showDetails")}</Text>
            <Ionicons name={details ? "chevron-up" : "chevron-down"} size={14} color={COLORS.teal} />
          </TouchableOpacity>
          {details && (
            <View style={{ gap: 6 }}>
              <Text style={s.caption}>{t("intro")}</Text>
              {connection?.active && <Text style={s.caption} testID="my-health-permissions">{connection.grantedTypes.length
                ? t(code === "healthkit" ? "permissionsApple" : "permissions",
                    { types: [...new Set(connection.grantedTypes.map(x => t(typeLabelKey(x))))].join(locale === "ar" ? "، " : ", ") })
                : t("noPermissions")}</Text>}
              {connection?.active && code === "healthkit" && <Text style={s.caption}>{t("appleDenialNote")}</Text>}
              <Text style={s.caption}>{t("consentNote")}</Text>
              {connection?.active && <Button kind="ghost" icon="unlink-outline" label={t("disconnect")} disabled={busy}
                onPress={() => confirm(t("disconnect"), t("disconnectConfirm"), () => healthSync().disconnect())} />}
            </View>)}
        </Card>

        {o && !o.recommendationUse.allowed && o.recommendationUse.blockedReason && (
          <ErrorBanner tone="warning" message={t("blocked." + o.recommendationUse.blockedReason)} />)}

        {/* Metric grid */}
        <SectionHeader title={translate("experience.health.latest")} />
        <View style={{ gap: 10 }} testID="my-health-grid">
          {GRID.map((row, i) => (
            <View key={i} style={{ flexDirection: "row", gap: 10 }}>
              {row.map(k => {
                const m = metric(k, o, locale);
                return <MetricTile key={k} icon={m.icon} color={m.color} background={m.background} label={m.label} value={m.value}
                  unit={m.unit} time={m.time} note={m.note} source={m.source} testID={`metric-${k}`} />;
              })}
            </View>))}
        </View>

        {/* Seven-day charts */}
        <SectionHeader title={translate("experience.health.trends")} />
        <WeekChart title={t("steps")} icon="footsteps-outline" color={COLORS.teal} background={COLORS.tealTint} days={steps}
          unit={null} lang={locale} testID="chart-steps" summary={average(steps, 0, "")} />
        <WeekChart title={t("activity")} icon="flame-outline" color="#DD6B20" background="#FFF3E6" days={activity}
          unit={t("units.min")} lang={locale} testID="chart-activity" summary={average(activity, 0, t("units.min"))} />
        <WeekChart title={t("sleep")} icon="moon-outline" color={COLORS.purple} background={COLORS.purpleTint} days={sleep}
          unit={t("units.h")} lang={locale} digits={1} testID="chart-sleep" summary={average(sleep, 1, t("units.h"))} />

        {/* Measuring devices */}
        {o && (o.bloodPressure || latest(o, "glucose") || o.unpairedBloodPressure) && (
          <Card>
            <Text style={s.h3}>{translate("experience.health.devices")}</Text>
            {o.bloodPressure && <>
              <Text style={s.caption}>{t("bloodPressure")} · {t("source", { source: o.bloodPressure.source })}
                {o.bloodPressure.device ? " · " + t("device", { device: o.bloodPressure.device }) : ""}</Text>
              <Confirmation row={o.bloodPressure} kind="bp_upper_arm_cuff" />
            </>}
            {o.unpairedBloodPressure && <Text style={s.caption}>{t("unpairedBp")}</Text>}
            {latest(o, "glucose") && <>
              <Text style={s.caption}>{t("glucose")} · {t("mealRelation." + (latest(o, "glucose")!.mealRelation ?? "unknown"))}</Text>
              <Confirmation row={latest(o, "glucose")} kind="glucose_meter" />
            </>}
          </Card>)}

        {/* Use in recommendations */}
        {o && o.recommendationUse.metrics.length > 0 && (
          <Card>
            <Text style={s.h3}>{t("recommendationUse")}</Text>
            {o.recommendationUse.metrics.filter(m => m.type !== "diastolic").map(m => (
              <View key={m.type} style={{ flexDirection: "row", gap: 8, alignItems: "flex-start" }}>
                <Ionicons name={m.used ? "checkmark-circle" : "ellipse-outline"} size={16} color={m.used ? COLORS.green : COLORS.grayLight} style={{ marginTop: 2 }} />
                <View style={{ flex: 1 }}>
                  <Text style={s.text}>{t(typeLabelKey(m.type))} · {m.used ? t("used") : t("notUsed")}</Text>
                  <Text style={s.caption}>{t("useKinds." + m.use)} · {reasonText(m.reason)}</Text>
                </View>
              </View>))}
          </Card>)}

        {o && o.sources.length > 0 && (
          <Card>
            <Text style={s.h3}>{t("sources")}</Text>
            {o.sources.map(src => <Text key={src.provider + src.source + (src.device ?? "")} style={s.caption}>
              {t("provider." + src.provider)} · {src.source}{src.device ? " · " + src.device : ""}</Text>)}
          </Card>)}

        {o && (o.connections.length > 0 || o.sources.length > 0) &&
          <Button kind="ghost" icon="trash-outline" label={t("deleteAll")} disabled={busy}
            onPress={() => confirm(t("deleteAll"), t("deleteAllConfirm"), () => healthSync().purge())} />}
      </ScrollView>
    </LocalizedView>
  );
}
