// Shared look for the VeLora screens: the existing teal/green palette, a safe-area aware header with a back button,
// cards, chips and buttons (STEP 5E), plus the REC-12B kit: section headers, icon badges, pills, icon buttons and
// empty states used by the redesigned Home, Recommendations and Health screens.
import React from "react";
import { ActivityIndicator, Platform, StatusBar, StyleSheet, TouchableOpacity, View, type ViewStyle } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useTranslation } from "react-i18next";
import { SafeAreaInsetsContext } from "react-native-safe-area-context";
import { Text } from "../components/LocalizedText";
import { translate } from "../localization/core";
import LocalizedView from "../components/LocalizedView";

export const COLORS = {
  teal: "#14919B", tealDark: "#0F7A82", tealTint: "#E3F7F1", green: "#56BB54", greenTint: "#EAF7E9",
  gradientStart: "#0DB9AB", gradientEnd: "#56BB54",
  amber: "#B7791F", amberTint: "#FFF6E5", red: "#C53030", redTint: "#FDECEC", blue: "#2B6CB0", blueTint: "#EAF2FB",
  purple: "#6B46C1", purpleTint: "#F1EDFB",
  black: "#1A1A1A", gray: "#6B7280", grayLight: "#9CA3AF", border: "#E4E7E7", white: "#FFFFFF", background: "#F5F8F7",
  error: "#D64545",
};
/** Fallback when the safe-area provider is not mounted (tests, web export). */
export const HEADER_TOP_INSET = Platform.OS === "ios" ? 54 : (StatusBar.currentHeight ?? 24) + 12;

export type IconName = keyof typeof Ionicons.glyphMap;

/** Top inset that clears the status bar, notch or Dynamic Island on every phone (measured by the safe-area provider). */
export function useTopInset(extra = 8): number {
  const insets = React.useContext(SafeAreaInsetsContext);
  const top = insets?.top ?? 0;
  return (top || (Platform.OS === "ios" ? 47 : Platform.OS === "web" ? 12 : StatusBar.currentHeight ?? 24)) + extra;
}

/** Bottom inset above the home indicator (0 on phones without one). */
export function useBottomInset(): number {
  return React.useContext(SafeAreaInsetsContext)?.bottom ?? 0;
}

export function Header({ title, onBack, right }: { title: string; onBack: () => void; right?: React.ReactNode }) {
  const { i18n } = useTranslation();
  const rtl = i18n.language === "ar";
  const top = useTopInset(6);
  return (
    <View style={[s.header, { paddingTop: top }]}>
      <TouchableOpacity testID="screen-back" accessibilityRole="button" accessibilityLabel={translate("common.back")} onPress={() => onBack()} style={s.back} hitSlop={8}>
        <Ionicons name={rtl ? "chevron-forward" : "chevron-back"} size={22} color={COLORS.teal} />
      </TouchableOpacity>
      <Text style={s.title} numberOfLines={1}>{title}</Text>
      {right}
    </View>
  );
}

export function Card({ children, tone = "default", style }: { children: React.ReactNode; tone?: "default" | "notice" | "danger" | "soft";
  style?: ViewStyle }) {
  return <LocalizedView style={[s.card, tone === "notice" && { backgroundColor: COLORS.amberTint, borderColor: "#F6E0B5" },
    tone === "danger" && { backgroundColor: COLORS.redTint, borderColor: "#F5C2C2" },
    tone === "soft" && { backgroundColor: COLORS.tealTint, borderColor: "#CBEDE4" }, style]}>{children}</LocalizedView>;
}

export function Chip({ label, active, onPress, icon, count, testID }: { label: string; active?: boolean; onPress?: () => void; icon?: IconName;
  count?: number | null; testID?: string }) {
  return (
    <TouchableOpacity testID={testID} accessibilityRole="button" accessibilityState={{ selected: !!active }} onPress={onPress}
      style={[s.chip, active && { backgroundColor: COLORS.teal, borderColor: COLORS.teal }]}>
      {icon && <Ionicons name={icon} size={14} color={active ? COLORS.white : COLORS.teal} />}
      <Text style={[s.chipText, active && { color: COLORS.white }]}>{label}</Text>
      {count !== undefined && count !== null && (
        <View style={[s.chipCount, active && { backgroundColor: "rgba(255,255,255,0.25)" }]}>
          <Text style={[s.chipCountText, active && { color: COLORS.white }]}>{count}</Text>
        </View>)}
    </TouchableOpacity>
  );
}

export function Button({ label, onPress, kind = "primary", disabled, icon, busy, testID, tone }: { label: string; onPress: () => void;
  kind?: "primary" | "ghost"; disabled?: boolean; icon?: IconName; busy?: boolean; testID?: string; tone?: "danger" }) {
  const accent = tone === "danger" ? COLORS.error : COLORS.teal;
  return (
    <TouchableOpacity testID={testID} accessibilityRole="button" disabled={disabled || busy} onPress={onPress}
      accessibilityState={{ disabled: !!(disabled || busy), busy: !!busy }}
      style={[s.button, { backgroundColor: accent }, kind === "ghost" && [s.ghost, { borderColor: accent }], (disabled || busy) && { opacity: 0.5 }]}>
      {busy ? <ActivityIndicator size="small" color={kind === "ghost" ? accent : COLORS.white} />
        : icon ? <Ionicons name={icon} size={16} color={kind === "ghost" ? accent : COLORS.white} /> : null}
      <Text style={[s.buttonText, kind === "ghost" && { color: accent }]}>{label}</Text>
    </TouchableOpacity>
  );
}

/** Round icon button (refresh, close, more). */
export function IconButton({ icon, label, onPress, busy, tint = COLORS.teal, size = 18, background = COLORS.tealTint }: { icon: IconName;
  label: string; onPress: () => void; busy?: boolean; tint?: string; size?: number; background?: string }) {
  return (
    <TouchableOpacity accessibilityRole="button" accessibilityLabel={label} onPress={onPress} disabled={busy} hitSlop={8}
      style={[s.iconButton, { backgroundColor: background }]}>
      {busy ? <ActivityIndicator size="small" color={tint} /> : <Ionicons name={icon} size={size} color={tint} />}
    </TouchableOpacity>
  );
}

export function IconBadge({ icon, color = COLORS.teal, background = COLORS.tealTint, size = 36 }: { icon: IconName; color?: string;
  background?: string; size?: number }) {
  return (
    <View style={{ width: size, height: size, borderRadius: size / 3, backgroundColor: background, alignItems: "center", justifyContent: "center" }}>
      <Ionicons name={icon} size={Math.round(size * 0.5)} color={color} />
    </View>
  );
}

export type Tone = "teal" | "amber" | "gray" | "red" | "green" | "blue";
export function Pill({ label, tone = "teal", icon }: { label: string; tone?: Tone; icon?: IconName }) {
  const palette = { teal: [COLORS.tealTint, COLORS.tealDark], amber: [COLORS.amberTint, COLORS.amber], gray: ["#F1F3F3", COLORS.gray],
    red: [COLORS.redTint, COLORS.red], green: [COLORS.greenTint, "#2F855A"], blue: [COLORS.blueTint, COLORS.blue] }[tone];
  return (
    <View style={[s.pill, { backgroundColor: palette[0] }]}>
      {icon && <Ionicons name={icon} size={12} color={palette[1]} />}
      <Text style={[s.pillText, { color: palette[1] }]} numberOfLines={1}>{label}</Text>
    </View>
  );
}

/** Section title with an optional trailing action (View all) or control (refresh). */
export function SectionHeader({ title, action, onAction, right, subtitle }: { title: string; action?: string; onAction?: () => void;
  right?: React.ReactNode; subtitle?: string | null }) {
  return (
    <View style={s.sectionHeader}>
      <View style={{ flex: 1, gap: 1 }}>
        <Text style={s.sectionTitle}>{title}</Text>
        {!!subtitle && <Text style={s.caption}>{subtitle}</Text>}
      </View>
      {right}
      {!!action && onAction && (
        <TouchableOpacity accessibilityRole="button" onPress={onAction} hitSlop={8}>
          <Text style={s.link}>{action}</Text>
        </TouchableOpacity>)}
    </View>
  );
}

export function EmptyState({ icon, title, text, action, onAction }: { icon: IconName; title: string; text?: string | null; action?: string;
  onAction?: () => void }) {
  return (
    <View style={s.empty}>
      <IconBadge icon={icon} color={COLORS.grayLight} background="#F1F3F3" size={40} />
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={s.h3}>{title}</Text>
        {!!text && <Text style={s.caption}>{text}</Text>}
        {!!action && onAction && (
          <TouchableOpacity accessibilityRole="button" onPress={onAction} hitSlop={6}><Text style={s.link}>{action}</Text></TouchableOpacity>)}
      </View>
    </View>
  );
}

export const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: COLORS.background },
  header: { flexDirection: "row", alignItems: "center", paddingHorizontal: 12, paddingBottom: 10, backgroundColor: COLORS.white,
            borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: COLORS.border, gap: 4 },
  back: { minWidth: 40, minHeight: 40, alignItems: "center", justifyContent: "center" },
  title: { fontSize: 18, fontWeight: "700", color: COLORS.black, flex: 1 },
  body: { padding: 16, paddingBottom: 48, gap: 12 },
  card: { backgroundColor: COLORS.white, borderRadius: 18, borderWidth: 1, borderColor: "#EDF0EF", padding: 14, gap: 6,
          shadowColor: "#04372F", shadowOpacity: 0.05, shadowRadius: 10, shadowOffset: { width: 0, height: 4 }, elevation: 1 },
  h2: { fontSize: 16, fontWeight: "700", color: COLORS.black },
  h3: { fontSize: 14, fontWeight: "700", color: COLORS.black },
  text: { fontSize: 14, color: COLORS.black, lineHeight: 20 },
  muted: { fontSize: 13, color: COLORS.gray, lineHeight: 18 },
  caption: { fontSize: 12, color: COLORS.gray, lineHeight: 16 },
  label: { fontSize: 12, fontWeight: "700", color: COLORS.tealDark, marginTop: 6 },
  link: { fontSize: 13, fontWeight: "700", color: COLORS.teal },
  row: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: { flexDirection: "row", alignItems: "center", gap: 5, borderWidth: 1, borderColor: COLORS.border, borderRadius: 18,
          paddingHorizontal: 12, paddingVertical: 7, minHeight: 40, backgroundColor: COLORS.white },
  chipText: { fontSize: 13, color: COLORS.black, fontWeight: "600" },
  chipCount: { minWidth: 18, paddingHorizontal: 5, borderRadius: 9, backgroundColor: COLORS.tealTint, alignItems: "center" },
  chipCountText: { fontSize: 11, fontWeight: "700", color: COLORS.tealDark, textAlign: "center" },
  button: { flexDirection: "row", gap: 6, backgroundColor: COLORS.teal, borderRadius: 12, paddingVertical: 12, paddingHorizontal: 16,
            alignItems: "center", justifyContent: "center", minHeight: 46 },
  ghost: { backgroundColor: COLORS.white, borderWidth: 1, borderColor: COLORS.teal },
  buttonText: { color: COLORS.white, fontWeight: "700", fontSize: 14 },
  iconButton: { width: 34, height: 34, borderRadius: 17, alignItems: "center", justifyContent: "center" },
  input: { borderWidth: 1, borderColor: COLORS.border, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, backgroundColor: COLORS.white, fontSize: 14 },
  pill: { flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 10, alignSelf: "flex-start" },
  pillText: { fontSize: 11, fontWeight: "700" },
  sectionHeader: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 10 },
  sectionTitle: { fontSize: 17, fontWeight: "800", color: COLORS.black },
  empty: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 4 },
});
