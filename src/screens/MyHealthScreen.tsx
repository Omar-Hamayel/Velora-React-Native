// REC-09C: My Health. Connects the phone's health app (Health Connect on Android, Apple Health on iOS) to the signed-in
// VeLora account, syncs on request and when the app comes to the foreground, and shows the measurements stored on the
// server: a missing observation reads "No data", a recorded zero reads 0, partial daily totals and older readings are
// labelled, and every metric says whether it is used for recommendations and why not.
import React, { useEffect, useState } from "react";
import { ActivityIndicator, Alert, ScrollView, View } from "react-native";
import { useTranslation } from "react-i18next";
import { Text } from "../components/LocalizedText";
import LocalizedView from "../components/LocalizedView";
import ErrorBanner from "../components/ErrorBanner";
import { translate } from "../localization/core";
import { Button, Card, COLORS, Header, s } from "../v3/ui";
import { healthCapability, healthSync, platformProviderName } from "../wearables/appHealthSync";
import { reasonText } from "../wearables/reasonText";

// Metric type codes of the wire contract -> their label keys under "wearables." (REC-10)
export const typeLabelKey = (type: string) =>
  type === "systolic" || type === "diastolic" ? "bloodPressure" : type === "sleepSession" ? "sleep" : type;

type Total = { day: string; value: number | null; unit: string; partial: boolean; skipped: number };
type Latest = { provider: string; type: string; value: number | null; unit: string; end: string; source: string; device?: string | null;
  recordingMethod?: string | null; mealRelation?: string | null; pairId?: string | null; ageHours: number; stale: boolean };
type Overview = {
  today: string; connections: { provider: string; active: boolean; grantedTypes: string[]; lastSuccessfulSync: string | null }[];
  dailyTotals: { type: string; total: Total }[]; steps: Total[]; activity: Total[]; sleep: { night: string; minutes: number | null; sources: string[] }[];
  latestDetailed: Latest[]; bloodPressure: { systolic: number; diastolic: number; end: string; provider: string; source: string; device?: string | null } | null;
  unpairedBloodPressure: boolean; lastSuccessfulSync: string | null;
  verifications: { id: number; provider: string; source: string; device?: string | null; kind: string }[];
  sources: { provider: string; source: string; device?: string | null }[];
  recommendationUse: { allowed: boolean; blockedReason: string | null; metrics: { type: string; use: string; used: boolean; reason: string; readings: number }[] };
};
type State = { phase: string; error: string | null; overview: Overview | null; queue: { pending: number } | null };

const PROVIDER_CODE: Record<string, string> = { "Health Connect": "health_connect", "Apple Health": "healthkit" };
const t = (key: string, options?: Record<string, unknown>) => translate("wearables." + key, options);

export default function MyHealthScreen({ onBack }: { onBack: () => void }) {
  const { i18n } = useTranslation();
  const locale = i18n.language === "ar" ? "ar" : "en";
  const providerName = platformProviderName();
  // REC-11: inside Expo Go the phone's health app cannot be read; the server dashboard is still loaded and shown.
  const expoGo = healthCapability() === "expo_go";
  const [state, setState] = useState<State>({ phase: "loading", error: null, overview: null, queue: null });

  useEffect(() => {
    if (!providerName) { setState({ phase: "ready", error: "unavailable", overview: null, queue: null }); }
    const sync = healthSync();
    const stop = sync.subscribe((next: State) => setState(next));
    sync.load().catch(() => undefined);
    return () => { stop(); };
  }, [providerName]);

  const run = (action: () => Promise<unknown>) => { action().catch(() => undefined); };
  const confirm = (title: string, message: string, action: () => Promise<unknown>) =>
    Alert.alert(title, message, [{ text: t("cancel"), style: "cancel" }, { text: t("confirm"), style: "destructive", onPress: () => run(action) }]);

  const o = state.overview;
  const code = providerName ? PROVIDER_CODE[providerName] : null;
  const connection = o?.connections.find(c => c.provider === code) ?? null;
  const busy = ["loading", "connecting", "syncing", "disconnecting", "deleting", "verifying"].includes(state.phase);
  const num = (v: number, digits = 1) => new Intl.NumberFormat(locale, { maximumFractionDigits: digits }).format(v);
  const unit = (u: string) => t("units." + u);
  const time = (iso: string | null | undefined) => iso ? new Date(iso).toLocaleString(locale) : "";
  const valueText = (total: Total | undefined | null, digits = 1) =>
    total == null || total.value == null ? t("noData") : `${num(total.value, digits)} ${unit(total.unit)}`;
  const latest = (type: string) => o?.latestDetailed.find(x => x.type === type) ?? null;
  const daily = (type: string) => o?.dailyTotals.find(x => x.type === type)?.total ?? null;
  const verified = (row: { provider: string; source: string; device?: string | null }, kind: string) =>
    o?.verifications.find(v => v.kind === kind && v.provider === row.provider && v.source === row.source && (v.device ?? null) === (row.device ?? null)) ?? null;

  const statusText = !providerName ? t("provider.none")
    : expoGo ? t("status.expo_go")
    : state.error ? t("status." + state.error)
    : busy ? t(state.phase === "loading" ? "status.loading" : "status.syncing")
    : connection?.active ? t("status.connected") : connection ? t("status.withdrawn") : t("status.notConnected");

  const Reading = ({ type, label, digits = 1 }: { type: string; label: string; digits?: number }) => {
    const r = latest(type);
    return (
      <View style={{ gap: 2 }}>
        <Text style={s.h2}>{label}</Text>
        <Text style={[s.text, { fontSize: 18, color: r ? COLORS.tealDark : COLORS.gray }]}>
          {r && r.value != null ? `${num(r.value, digits)} ${unit(r.unit)}` : t("noData")}
        </Text>
        {r && <Text style={s.muted}>{t("measuredAt", { time: time(r.end) })}{r.stale ? " · " + t("stale") : ""}</Text>}
        {r && <Text style={s.muted}>{t("source", { source: r.source })}{r.device ? " · " + t("device", { device: r.device }) : ""}
          {r.recordingMethod === "manual" ? " · " + t("manual") : ""}</Text>}
        {r?.type === "glucose" && <Text style={s.muted}>{t("mealRelation." + (r.mealRelation ?? "unknown"))}</Text>}
      </View>
    );
  };

  type SourceRow = { provider: string; source: string; device?: string | null };
  const Confirmation = ({ row, kind }: { row: SourceRow | null; kind: "bp_upper_arm_cuff" | "glucose_meter" }) => {
    if (!row) return null;
    const v = verified(row, kind);
    if (v) return (
      <View style={{ gap: 6 }}>
        <Text style={[s.muted, { color: COLORS.green }]}>{t("confirmed")}</Text>
        <Button kind="ghost" label={t("removeConfirmation")} disabled={busy} onPress={() => run(() => healthSync().unverify(v.id))} />
      </View>);
    const [title, text] = kind === "bp_upper_arm_cuff" ? [t("confirmCuff"), t("confirmCuffText")] : [t("confirmMeter"), t("confirmMeterText")];
    return <Button kind="ghost" label={title} disabled={busy}
      onPress={() => Alert.alert(title, text, [{ text: t("cancel"), style: "cancel" },
        { text: t("confirm"), onPress: () => run(() => healthSync().verifySource(row, kind)) }])} />;
  };

  return (
    <LocalizedView style={s.screen}>
      <Header title={t("title")} onBack={onBack} />
      <ScrollView contentContainerStyle={s.body} testID="my-health">
        <Card>
          <Text style={s.text}>{t("intro")}</Text>
          <Text style={s.h2}>{providerName ?? t("provider.none")}</Text>
          <Text style={s.text} testID="my-health-status">{statusText}</Text>
          <Text style={s.muted}>{o?.lastSuccessfulSync ? t("lastSync", { time: time(o.lastSuccessfulSync) }) : t("neverSynced")}</Text>
          {connection?.active && <Text style={s.muted} testID="my-health-permissions">{connection.grantedTypes.length
            ? t(code === "healthkit" ? "permissionsApple" : "permissions",
                { types: [...new Set(connection.grantedTypes.map(x => t(typeLabelKey(x))))].join(locale === "ar" ? "، " : ", ") })
            : t("noPermissions")}</Text>}
          {connection?.active && code === "healthkit" && <Text style={s.muted}>{t("appleDenialNote")}</Text>}
          {!!state.queue?.pending && <Text style={s.muted}>{t("pending", { count: state.queue.pending })}</Text>}
          {busy && <ActivityIndicator color={COLORS.teal} />}
          {expoGo && <Text style={s.muted} testID="my-health-expo-go">{t("expoGoNote")}</Text>}
          {providerName && !expoGo && (connection?.active
            ? <Button label={state.error === "permission" ? t("reviewPermissions") : t("syncNow")} disabled={busy}
                onPress={() => run(() => state.error === "permission" ? healthSync().connect() : healthSync().syncNow())} />
            : <Button label={t("connect")} disabled={busy} onPress={() => run(() => healthSync().connect())} />)}
          {connection?.active && <Button kind="ghost" label={t("disconnect")} disabled={busy}
            onPress={() => confirm(t("disconnect"), t("disconnectConfirm"), () => healthSync().disconnect())} />}
          <Text style={s.muted}>{t("consentNote")}</Text>
        </Card>

        {o && !o.recommendationUse.allowed && o.recommendationUse.blockedReason && (
          <ErrorBanner tone="warning" message={t("blocked." + o.recommendationUse.blockedReason)} />)}

        {o && (<>
          <Card>
            <Text style={s.label}>{t("today")}</Text>
            {(["steps", "activity", "walking", "energy"] as const).map(type => {
              const total = daily(type);
              return (
                <View key={type} style={{ gap: 2 }}>
                  <Text style={s.h2}>{t(type)}</Text>
                  <Text style={[s.text, { fontSize: 18, color: total?.value == null ? COLORS.gray : COLORS.tealDark }]}>
                    {valueText(total, type === "steps" ? 0 : 1)}</Text>
                  {total?.value != null && total.partial && <Text style={s.muted}>{t("partial")}</Text>}
                </View>);
            })}
          </Card>

          <Card>
            <Text style={s.label}>{t("steps")} · {t("lastSevenDays")}</Text>
            {o.steps.map(d => {
              const active = o.activity.find(a => a.day === d.day);      // matched by day, never by position
              return (
              <View key={d.day} style={[s.row, { justifyContent: "space-between" }]}>
                <Text style={s.text}>{new Date(d.day + "T12:00:00").toLocaleDateString(locale, { weekday: "short", day: "numeric", month: "short" })}</Text>
                <Text style={[s.text, d.value == null && { color: COLORS.gray }]}>{valueText(d, 0)}
                  {active?.value != null ? ` · ${num(active.value, 0)} ${unit("min")}` : ""}
                  {(d.value != null && d.partial) || (active?.value != null && active.partial) ? " · " + t("partial") : ""}</Text>
              </View>);
            })}
          </Card>

          <Card>
            <Text style={s.label}>{t("sleep")} · {t("lastSevenNights")}</Text>
            {o.sleep.map(n => (
              <View key={n.night} style={[s.row, { justifyContent: "space-between" }]}>
                <Text style={s.text}>{new Date(n.night + "T12:00:00").toLocaleDateString(locale, { weekday: "short", day: "numeric", month: "short" })}</Text>
                <Text style={[s.text, n.minutes == null && { color: COLORS.gray }]}>
                  {n.minutes == null ? t("noData") : `${num(n.minutes / 60, 1)} ${unit("h")}`}</Text>
              </View>))}
          </Card>

          <Card>
            <Reading type="pulse" label={t("pulse")} digits={0} />
            <Reading type="resting" label={t("resting")} digits={0} />
            <Reading type="weight" label={t("weight")} />
          </Card>

          <Card>
            <Text style={s.h2}>{t("bloodPressure")}</Text>
            {o.bloodPressure
              ? <>
                  <Text style={[s.text, { fontSize: 18, color: COLORS.tealDark }]}>
                    {`${num(o.bloodPressure.systolic, 0)}/${num(o.bloodPressure.diastolic, 0)} ${unit("mmHg")}`}</Text>
                  <Text style={s.muted}>{t("measuredAt", { time: time(o.bloodPressure.end) })}</Text>
                  <Text style={s.muted}>{t("source", { source: o.bloodPressure.source })}
                    {o.bloodPressure.device ? " · " + t("device", { device: o.bloodPressure.device }) : ""}</Text>
                  <Confirmation row={o.bloodPressure} kind="bp_upper_arm_cuff" />
                </>
              : <Text style={[s.text, { color: COLORS.gray }]}>{t("noData")}</Text>}
            {o.unpairedBloodPressure && <Text style={s.muted}>{t("unpairedBp")}</Text>}
          </Card>

          <Card>
            <Reading type="glucose" label={t("glucose")} digits={0} />
            <Confirmation row={latest("glucose")} kind="glucose_meter" />
          </Card>

          <Card>
            <Text style={s.label}>{t("recommendationUse")}</Text>
            {o.recommendationUse.metrics.filter(m => m.type !== "diastolic").map(m => (
              <View key={m.type} style={{ gap: 1 }}>
                <Text style={s.text}>{t(typeLabelKey(m.type))}
                  {" · "}{m.used ? t("used") : t("notUsed")}</Text>
                <Text style={s.muted}>{t("useKinds." + m.use)} · {reasonText(m.reason)}</Text>
              </View>))}
          </Card>

          {o.sources.length > 0 && (
            <Card>
              <Text style={s.label}>{t("sources")}</Text>
              {o.sources.map(src => <Text key={src.provider + src.source + (src.device ?? "")} style={s.muted}>
                {t("provider." + src.provider)} · {src.source}{src.device ? " · " + src.device : ""}</Text>)}
            </Card>)}

          {(o.connections.length > 0 || o.sources.length > 0) &&
            <Button kind="ghost" label={t("deleteAll")} disabled={busy}
              onPress={() => confirm(t("deleteAll"), t("deleteAllConfirm"), () => healthSync().purge())} />}
        </>)}
      </ScrollView>
    </LocalizedView>
  );
}
