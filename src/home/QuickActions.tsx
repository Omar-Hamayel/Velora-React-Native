// REC-12B: quick actions with one consistent icon set. Each opens a real screen; actions whose screen is switched off
// in this build are left out rather than shown disabled.
import React from "react";
import { TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { Text } from "../components/LocalizedText";
import { translate } from "../localization/core";
import { COLORS, SectionHeader, type IconName } from "../v3/ui";

export type QuickAction = { key: string; icon: IconName; color: string; background: string; onPress?: () => void };

export default function QuickActions({ actions }: { actions: QuickAction[] }) {
  const visible = actions.filter(a => a.onPress);
  return (
    <View style={{ gap: 10 }} testID="home-quick-actions">
      <SectionHeader title={translate("experience.home.quickActions")} />
      <View style={{ flexDirection: "row", flexWrap: "wrap", rowGap: 12 }}>
        {visible.map(a => (
          <TouchableOpacity key={a.key} accessibilityRole="button" accessibilityLabel={translate(`experience.quick.${a.key}`)}
            onPress={a.onPress} testID={`quick-${a.key}`} style={{ width: "25%", alignItems: "center", gap: 6 }}>
            <View style={{ width: 50, height: 50, borderRadius: 16, backgroundColor: a.background, alignItems: "center", justifyContent: "center" }}>
              <Ionicons name={a.icon} size={22} color={a.color} />
            </View>
            <Text style={{ fontSize: 11.5, color: COLORS.black, textAlign: "center", fontWeight: "600" }} numberOfLines={2}>
              {translate(`experience.quick.${a.key}`)}</Text>
          </TouchableOpacity>))}
      </View>
    </View>
  );
}
