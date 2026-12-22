// REC18: the closed form of a date or time field: label, current value, one large touch target. Nothing is typed.
import React from "react";
import { StyleSheet, TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { Text } from "./LocalizedText";
import { COLORS, type IconName } from "../v3/ui";

export default function PickerField({ label, value, placeholder, icon, onPress, onClear, clearLabel, invalid, error, hint, testID, openLabel }: {
  label: string; value: string; placeholder: string; icon: IconName; onPress: () => void; onClear?: () => void; clearLabel?: string;
  invalid?: boolean; error?: string; hint?: string; testID?: string; openLabel: string }) {
  return (
    <View style={styles.wrap}>
      <Text style={styles.label}>{label}</Text>
      <View style={[styles.row, invalid && { borderColor: COLORS.error }]}>
        <TouchableOpacity testID={testID} accessibilityRole="button" accessibilityLabel={`${openLabel}${value ? `. ${value}` : ""}`} onPress={onPress} style={styles.main}>
          <Ionicons name={icon} size={20} color={COLORS.teal} />
          <Text style={[styles.value, !value && { color: COLORS.grayLight }]}>{value || placeholder}</Text>
        </TouchableOpacity>
        {!!value && onClear && (
          <TouchableOpacity testID={testID ? `${testID}-clear` : undefined} accessibilityRole="button" accessibilityLabel={clearLabel} onPress={onClear} style={styles.clear}>
            <Ionicons name="close-circle" size={20} color={COLORS.grayLight} />
          </TouchableOpacity>)}
      </View>
      {invalid && !!error && <Text style={styles.error}>{error}</Text>}
      {!!hint && <Text style={styles.hint}>{hint}</Text>}
    </View>);
}

const styles = StyleSheet.create({
  wrap: { width: "100%", marginTop: 14 },
  label: { fontSize: 12.5, fontWeight: "600", color: COLORS.black },
  row: { marginTop: 7, flexDirection: "row", alignItems: "center", minHeight: 48, borderWidth: 1.5, borderColor: COLORS.border, borderRadius: 12,
         backgroundColor: COLORS.white },
  main: { flex: 1, minHeight: 46, flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 13 },
  value: { flex: 1, fontSize: 14, color: COLORS.black },
  clear: { width: 44, minHeight: 44, alignItems: "center", justifyContent: "center" },
  error: { marginTop: 5, fontSize: 11.5, color: COLORS.error },
  hint: { marginTop: 5, fontSize: 11.5, lineHeight: 16, color: COLORS.gray },
});
