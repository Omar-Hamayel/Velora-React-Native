// Shared look for the STEP 5E screens: the existing VeLora teal palette, a header with a back button and cards.
import React from "react";
import { Platform, StatusBar, StyleSheet, TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useTranslation } from "react-i18next";
import { Text } from "../components/LocalizedText";

export const COLORS = {
  teal: "#14919B", tealDark: "#0F7A82", tealTint: "#E3F7F1", green: "#56BB54", amber: "#B7791F", amberTint: "#FFF6E5",
  black: "#1A1A1A", gray: "#6B7280", grayLight: "#9CA3AF", border: "#E4E7E7", white: "#FFFFFF", background: "#F5F8F7",
  error: "#D64545",
};
export const HEADER_TOP_INSET = Platform.OS === "ios" ? 54 : (StatusBar.currentHeight ?? 24) + 12;

export function Header({ title, onBack }: { title: string; onBack: () => void }) {
  const { i18n } = useTranslation();
  const rtl = i18n.language === "ar";
  return (
    <View style={[s.header, { paddingTop: HEADER_TOP_INSET }]}>
      <TouchableOpacity accessibilityRole="button" accessibilityLabel={title} onPress={onBack} style={s.back}>
        <Ionicons name={rtl ? "chevron-forward" : "chevron-back"} size={22} color={COLORS.teal} />
      </TouchableOpacity>
      <Text style={s.title}>{title}</Text>
    </View>
  );
}

export function Card({ children, tone = "default" }: { children: React.ReactNode; tone?: "default" | "notice" }) {
  return <View style={[s.card, tone === "notice" && { backgroundColor: COLORS.amberTint, borderColor: "#F6E0B5" }]}>{children}</View>;
}

export function Chip({ label, active, onPress }: { label: string; active?: boolean; onPress?: () => void }) {
  return (
    <TouchableOpacity accessibilityRole="button" accessibilityState={{ selected: !!active }} onPress={onPress}
      style={[s.chip, active && { backgroundColor: COLORS.teal, borderColor: COLORS.teal }]}>
      <Text style={[s.chipText, active && { color: COLORS.white }]}>{label}</Text>
    </TouchableOpacity>
  );
}

export function Button({ label, onPress, kind = "primary", disabled }: { label: string; onPress: () => void; kind?: "primary" | "ghost"; disabled?: boolean }) {
  return (
    <TouchableOpacity accessibilityRole="button" disabled={disabled} onPress={onPress}
      style={[s.button, kind === "ghost" && s.ghost, disabled && { opacity: 0.5 }]}>
      <Text style={[s.buttonText, kind === "ghost" && { color: COLORS.teal }]}>{label}</Text>
    </TouchableOpacity>
  );
}

export const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: COLORS.background },
  header: { flexDirection: "row", alignItems: "center", paddingHorizontal: 16, paddingBottom: 12, backgroundColor: COLORS.white,
            borderBottomWidth: 1, borderBottomColor: COLORS.border },
  back: { padding: 6, marginEnd: 8 },
  title: { fontSize: 18, fontWeight: "700", color: COLORS.black, flex: 1 },
  body: { padding: 16, paddingBottom: 48, gap: 12 },
  card: { backgroundColor: COLORS.white, borderRadius: 14, borderWidth: 1, borderColor: COLORS.border, padding: 14, gap: 6 },
  h2: { fontSize: 16, fontWeight: "700", color: COLORS.black },
  text: { fontSize: 14, color: COLORS.black, lineHeight: 20 },
  muted: { fontSize: 13, color: COLORS.gray, lineHeight: 18 },
  label: { fontSize: 12, fontWeight: "700", color: COLORS.tealDark, textTransform: "uppercase", marginTop: 6 },
  row: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: { borderWidth: 1, borderColor: COLORS.border, borderRadius: 16, paddingHorizontal: 12, paddingVertical: 6, backgroundColor: COLORS.white },
  chipText: { fontSize: 13, color: COLORS.black },
  button: { backgroundColor: COLORS.teal, borderRadius: 12, paddingVertical: 12, paddingHorizontal: 16, alignItems: "center" },
  ghost: { backgroundColor: COLORS.white, borderWidth: 1, borderColor: COLORS.teal },
  buttonText: { color: COLORS.white, fontWeight: "700", fontSize: 14 },
  input: { borderWidth: 1, borderColor: COLORS.border, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, backgroundColor: COLORS.white, fontSize: 14 },
});
