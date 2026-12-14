// REC-12B: one health metric: icon, name, value and unit, time, availability and source. A missing observation reads
// "No data" (never 0); a recorded zero reads 0; partial daily totals and older readings are labelled.
import React from "react";
import { TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { Text } from "../components/LocalizedText";
import { translate } from "../localization/core";
import { COLORS, s, type IconName } from "../v3/ui";

export type MetricTileProps = {
  icon: IconName; color: string; background: string; label: string;
  value: string | null; unit?: string | null; time?: string | null; note?: string | null; source?: string | null;
  compact?: boolean; onPress?: () => void; testID?: string;
};

export default function MetricTile({ icon, color, background, label, value, unit, time, note, source, compact, onPress, testID }: MetricTileProps) {
  const missing = value === null;
  const body = (
    <View testID={testID} style={{ flex: 1, minHeight: compact ? 92 : 112, backgroundColor: COLORS.white, borderRadius: 16, padding: 12, gap: 4,
      borderWidth: 1, borderColor: "#EDF0EF" }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
        <View style={{ width: 26, height: 26, borderRadius: 9, backgroundColor: background, alignItems: "center", justifyContent: "center" }}>
          <Ionicons name={icon} size={15} color={color} />
        </View>
        <Text style={[s.caption, { flex: 1, fontWeight: "600", color: COLORS.black }]} numberOfLines={1}>{label}</Text>
      </View>
      {missing
        ? <Text style={[s.muted, { fontSize: 14, marginTop: 4 }]}>{translate("wearables.noData")}</Text>
        : <View style={{ flexDirection: "row", alignItems: "baseline", gap: 4, flexWrap: "wrap" }}>
            <Text style={{ fontSize: compact ? 20 : 22, fontWeight: "800", color: COLORS.black }} contentDirection="ltr">{value}</Text>
            {!!unit && <Text style={s.caption}>{unit}</Text>}
          </View>}
      {!!time && <Text style={[s.caption, { fontSize: 11 }]} numberOfLines={1}>{time}</Text>}
      {!!note && <Text style={[s.caption, { fontSize: 11, color: COLORS.amber }]} numberOfLines={1}>{note}</Text>}
      {!compact && !!source && <Text style={[s.caption, { fontSize: 11 }]} numberOfLines={1}>{source}</Text>}
    </View>);
  return onPress ? <TouchableOpacity accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={{ flex: 1 }}>{body}</TouchableOpacity> : body;
}
