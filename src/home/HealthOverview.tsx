// REC-12B: Home health overview. Four tiles from the account's imported health data (Apple Health or Health
// Connect) on the server. Absent is "No data", never 0. When no source is connected the section says so and offers
// the connection screen instead of showing empty numbers.
import React from "react";
import { View } from "react-native";
import { useTranslation } from "react-i18next";
import { Text } from "../components/LocalizedText";
import { translate } from "../localization/core";
import { useHealthOverview } from "../wearables/useHealthOverview";
import MetricTile from "./MetricTile";
import { metric, type MetricKey } from "./metrics";
import { Button, Card, IconBadge, s, SectionHeader } from "../v3/ui";

const HOME_METRICS: MetricKey[] = ["steps", "activity", "sleep", "pulse"];

export default function HealthOverview({ onOpen }: { onOpen: () => void }) {
  const { i18n } = useTranslation();
  const lang = i18n.language === "ar" ? "ar" : "en";
  const { state, providerName, connection } = useHealthOverview(true);
  const overview = state.overview;
  const anyData = !!overview && (overview.latestDetailed.length > 0 || overview.steps.some(d => d.value !== null)
    || overview.sleep.some(n => n.minutes !== null));
  const connected = !!connection?.active;

  return (
    <View style={{ gap: 10 }} testID="home-health-overview">
      <SectionHeader title={translate("experience.home.health")} action={translate("experience.viewAll")} onAction={onOpen}
        subtitle={connected && overview?.lastSuccessfulSync
          ? translate("experience.home.synced", { time: new Date(overview.lastSuccessfulSync).toLocaleString(lang, { hour: "2-digit", minute: "2-digit", day: "numeric", month: "short" }) })
          : null} />
      {!anyData && !connected ? (
        <Card>
          <View style={{ flexDirection: "row", gap: 12, alignItems: "center" }}>
            <IconBadge icon="watch-outline" />
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={s.h3}>{translate("experience.home.connectTitle", { provider: providerName ?? translate("experience.home.healthApp") })}</Text>
              <Text style={s.caption}>{translate("experience.home.connectText")}</Text>
            </View>
          </View>
          <Button label={translate("experience.home.connect")} icon="link-outline" kind="ghost" onPress={onOpen} />
        </Card>
      ) : (
        <View style={{ gap: 10 }}>
          {[HOME_METRICS.slice(0, 2), HOME_METRICS.slice(2)].map((row, i) => (
            <View key={i} style={{ flexDirection: "row", gap: 10 }}>
              {row.map(k => {
                const m = metric(k, overview, lang);
                return <MetricTile key={k} compact icon={m.icon} color={m.color} background={m.background} label={m.label}
                  value={m.value} unit={m.unit} time={m.time} note={m.note} onPress={onOpen} testID={`home-metric-${k}`} />;
              })}
            </View>))}
        </View>
      )}
    </View>
  );
}
