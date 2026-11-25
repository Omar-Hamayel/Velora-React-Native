import React from "react";
import { StyleSheet, TouchableOpacity } from "react-native";
import { Text } from "./LocalizedText";
import { Ionicons } from "@expo/vector-icons";
import LocalizedView from "./LocalizedView";
import { translate } from "../localization/core";

const COLORS = {
  background: "#FDECEC",
  border: "#F3B7B7",
  text: "#B42318",
  icon: "#D64545",
};

export default function ErrorBanner({
  message,
  onDismiss,
  tone = "error",
}: {
  message: string | null;
  onDismiss?: () => void;
  tone?: "error" | "success" | "warning";
}) {
  if (!message) return null;

  return (
    <LocalizedView layoutDirection="ltr" accessibilityRole="alert" style={[styles.banner, tone === "success" && styles.successBanner, tone === "warning" && styles.warningBanner]}>
      <Ionicons name={tone === "success" ? "checkmark-circle" : "alert-circle"} size={18} color={tone === "success" ? "#1E7A52" : tone === "warning" ? "#8A4B00" : COLORS.icon} />
      <Text style={[styles.text, tone === "success" && styles.successText, tone === "warning" && styles.warningText]}>{message}</Text>
      {onDismiss && (
        <TouchableOpacity accessibilityRole="button" accessibilityLabel={translate("common.close")} onPress={onDismiss} hitSlop={8} activeOpacity={0.7}>
          <Ionicons name="close" size={16} color={COLORS.icon} />
        </TouchableOpacity>
      )}
    </LocalizedView>
  );
}

const styles = StyleSheet.create({
  banner: {
    width: "100%",
    marginTop: 12,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 12,
    backgroundColor: COLORS.background,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  text: {
    flex: 1,
    fontSize: 12.5,
    fontWeight: "600",
    color: COLORS.text,
  },
  successBanner: {
    backgroundColor: "#EAF7F0",
    borderColor: "#B6DECA",
  },
  warningBanner: { backgroundColor: "#FFF7E5", borderColor: "#E6C46A" },
  warningText: {color:"#8A4B00"},
  successText: {
    color: "#1E7A52",
  },
});
