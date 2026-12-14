// REC-12B: a seven-day bar chart for the health dashboard. Bars are scaled to the largest recorded day; a day with no
// observation shows an empty dashed slot labelled "–" (never a zero bar), a recorded zero shows a flat bar and 0.
import React from "react";
import { View } from "react-native";
import { Text } from "../components/LocalizedText";
import { translate } from "../localization/core";
import { chartBars, type DayValue } from "../v3/experience";
import { formatNumber } from "./metrics";
import { COLORS, IconBadge, s, type IconName } from "../v3/ui";

const HEIGHT = 84;

export default function WeekChart({ title, icon, color, background, days, unit, lang, digits = 0, testID, summary }: {
  title: string; icon: IconName; color: string; background: string; days: DayValue[]; unit: string | null; lang: "en" | "ar";
  digits?: number; testID?: string; summary?: string | null }) {
  const bars = chartBars(days);
  const recorded = bars.filter(b => b.value !== null);
  return (
    <View testID={testID} style={{ backgroundColor: COLORS.white, borderRadius: 18, padding: 14, gap: 10, borderWidth: 1, borderColor: "#EDF0EF" }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <IconBadge icon={icon} color={color} background={background} size={30} />
        <Text style={[s.h3, { flex: 1 }]}>{title}</Text>
        <Text style={s.caption}>{translate("wearables.lastSevenDays")}</Text>
      </View>
      {recorded.length === 0
        ? <Text style={[s.caption, { paddingVertical: 8 }]}>{translate("experience.health.noWeek")}</Text>
        : (
          <View style={{ flexDirection: "row", alignItems: "flex-end", gap: 6, height: HEIGHT + 34 }}>
            {bars.map(b => (
              <View key={b.day} style={{ flex: 1, alignItems: "center", gap: 3 }}>
                <Text style={{ fontSize: 9.5, color: COLORS.gray }} numberOfLines={1}>
                  {b.value === null ? "–" : formatNumber(b.value, lang, digits)}</Text>
                {b.share === null
                  ? <View style={{ width: "70%", height: 6, borderRadius: 3, borderWidth: 1, borderStyle: "dashed", borderColor: COLORS.border }} />
                  : <View style={{ width: "70%", height: Math.max(3, Math.round(b.share * HEIGHT)), borderRadius: 6, backgroundColor: color }} />}
                <Text style={{ fontSize: 10, color: COLORS.grayLight }} numberOfLines={1}>
                  {new Date(b.day + "T12:00:00").toLocaleDateString(lang, { weekday: "narrow" })}</Text>
              </View>))}
          </View>)}
      {!!(summary || unit) && recorded.length > 0 && <Text style={s.caption}>{summary ?? unit}</Text>}
    </View>
  );
}
