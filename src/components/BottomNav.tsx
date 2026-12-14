import { translate } from "../localization/core";
import React, { useState } from "react";
import { GestureResponderEvent, Modal, Pressable, StyleSheet, TouchableOpacity, View } from "react-native";
import { Text } from "./LocalizedText";
import { LinearGradient } from "expo-linear-gradient";
import { Ionicons } from "@expo/vector-icons";
import type { ScreenPoint } from "../screens/OnboardingScreen";
import { useBottomInset } from "../v3/ui";

// Same teal -> green gradient sampled from assets/images/logo.png, used
// throughout the app so this nav bar reads as part of the same product.
const COLORS = {
  gradientStart: "#0DB9AB",
  gradientEnd: "#56BB54",
  teal: "#14919B",
  tealDark: "#0F7A82",
  tealTint: "#E3F7F1",
  grayLight: "#9CA3AF",
  black: "#1A1A1A",
  border: "#E4E7E7",
  white: "#FFFFFF",
};

export type NavKey = "home" | "plan" | "add" | "progress" | "profile";

// REC-12B: "progress" opens My Health (the health dashboard), so it is labelled Health with a pulse icon; outline
// icons throughout, filled when active.
const NAV_ITEMS: { key: NavKey; label: string; icon: keyof typeof Ionicons.glyphMap; active: keyof typeof Ionicons.glyphMap }[] = [
  { key: "home", label: "screens.BottomNav.home", icon: "home-outline", active: "home" },
  { key: "plan", label: "screens.BottomNav.plan", icon: "sparkles-outline", active: "sparkles" },
  { key: "add", label: "screens.BottomNav.add", icon: "add", active: "add" },
  { key: "progress", label: "screens.BottomNav.health", icon: "pulse-outline", active: "pulse" },
  { key: "profile", label: "screens.BottomNav.profile", icon: "person-outline", active: "person" },
];

/** One entry of the central add button's sheet (log a meal, blood pressure, lab result, medication). */
export type AddAction = { key: string; icon: keyof typeof Ionicons.glyphMap; onPress?: (origin: ScreenPoint) => void };

export default function BottomNav({
  activeKey,
  onNavigate,
  bottomInset = 10,
  addActions,
}: {
  activeKey: NavKey;
  onNavigate?: (key: NavKey, origin: ScreenPoint) => void;
  bottomInset?: number;
  /** When given, the add button opens a sheet with these actions instead of navigating. */
  addActions?: AddAction[];
}) {
  const safeBottom = useBottomInset();
  const [sheet, setSheet] = useState(false);
  const actions = (addActions ?? []).filter(a => a.onPress);
  const handlePress = (key: NavKey, event: GestureResponderEvent) => {
    if (key === "add" && actions.length) { setSheet(true); return; }
    onNavigate?.(key, { x: event.nativeEvent.pageX, y: event.nativeEvent.pageY });
  };

  return (
    <View testID="bottom-nav" style={[styles.bottomNav, { paddingBottom: Math.max(bottomInset, safeBottom ? safeBottom - 6 : 0, 8) }]}>
      {NAV_ITEMS.map((item) => {
        const isActive = item.key === activeKey;

        if (item.key === "add") {
          return (
            <TouchableOpacity
              key={item.key}
              accessibilityRole="button"
              accessibilityLabel={translate(item.label)}
              activeOpacity={0.85}
              style={styles.navItem}
              onPress={(e) => handlePress(item.key, e)}
            >
              <LinearGradient
                colors={[COLORS.gradientStart, COLORS.gradientEnd]}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={styles.navAddButton}
              >
                <Ionicons name="add" size={24} color={COLORS.white} />
              </LinearGradient>
            </TouchableOpacity>
          );
        }

        return (
          <TouchableOpacity
            key={item.key}
            accessibilityRole="button"
            accessibilityState={{ selected: isActive }}
            activeOpacity={0.7}
            style={styles.navItem}
            onPress={(e) => handlePress(item.key, e)}
          >
            <Ionicons name={isActive ? item.active : item.icon} size={21} color={isActive ? COLORS.teal : COLORS.grayLight} />
            <Text style={[styles.navLabel, isActive && styles.navLabelActive]} numberOfLines={1}>{translate(item.label)}</Text>
          </TouchableOpacity>
        );
      })}
      <Modal visible={sheet} transparent animationType="fade" onRequestClose={() => setSheet(false)}>
        <Pressable style={styles.backdrop} onPress={() => setSheet(false)} accessibilityLabel={translate("experience.close")}>
          <Pressable style={[styles.sheet, { paddingBottom: 18 + safeBottom }]}>
            <Text style={styles.sheetTitle}>{translate("experience.add.title")}</Text>
            <View style={styles.sheetGrid}>
              {actions.map(a => (
                <TouchableOpacity key={a.key} accessibilityRole="button" testID={`add-${a.key}`} style={styles.sheetItem}
                  onPress={e => { setSheet(false); a.onPress?.({ x: e.nativeEvent.pageX, y: e.nativeEvent.pageY }); }}>
                  <View style={styles.sheetIcon}><Ionicons name={a.icon} size={22} color={COLORS.teal} /></View>
                  <Text style={styles.sheetLabel} numberOfLines={2}>{translate(`experience.add.${a.key}`)}</Text>
                </TouchableOpacity>))}
            </View>
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  bottomNav: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-around",
    paddingHorizontal: 8,
    paddingTop: 8,
    backgroundColor: COLORS.white,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
  },
  navItem: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 2,
    minHeight: 44,
  },
  navLabel: {
    fontSize: 10.5,
    fontWeight: "600",
    color: COLORS.grayLight,
  },
  navLabelActive: {
    color: COLORS.teal,
  },
  navAddButton: {
    width: 46,
    height: 46,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
    shadowColor: COLORS.tealDark,
    shadowOpacity: 0.3,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 4 },
    elevation: 5,
  },
  backdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.35)", justifyContent: "flex-end" },
  sheet: { backgroundColor: COLORS.white, borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 20, gap: 14,
    width: "100%", maxWidth: 430, alignSelf: "center" },
  sheetTitle: { fontSize: 16, fontWeight: "700", color: COLORS.black },
  sheetGrid: { flexDirection: "row", flexWrap: "wrap", rowGap: 14 },
  sheetItem: { width: "25%", alignItems: "center", gap: 6 },
  sheetIcon: { width: 52, height: 52, borderRadius: 16, backgroundColor: COLORS.tealTint, alignItems: "center", justifyContent: "center" },
  sheetLabel: { fontSize: 11.5, fontWeight: "600", color: COLORS.black, textAlign: "center" },
});
