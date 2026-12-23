// REC18: a labelled text or number field with its unit, an example and an inline message.
import React from "react";
import { StyleSheet, View } from "react-native";
import { Text, TextInput } from "./LocalizedText";
import { COLORS } from "../v3/ui";

export default function FormField({ label, value, onChange, unit, placeholder, numeric, error, hint, testID, autoFocus, multiline, maxLength }: {
  label: string; value: string; onChange: (t: string) => void; unit?: string; placeholder?: string; numeric?: "decimal" | "integer"; error?: string | null;
  hint?: string; testID?: string; autoFocus?: boolean; multiline?: boolean; maxLength?: number }) {
  return (
    <View style={styles.wrap}>
      <Text style={styles.label}>{label}</Text>
      <View style={[styles.row, !!error && { borderColor: COLORS.error }]}>
        <TextInput testID={testID} accessibilityLabel={unit ? `${label} (${unit})` : label} style={[styles.input, multiline && { minHeight: 72, textAlignVertical: "top" }]}
          value={value} onChangeText={onChange} placeholder={placeholder} placeholderTextColor={COLORS.grayLight} autoFocus={autoFocus} multiline={multiline}
          keyboardType={numeric === "decimal" ? "decimal-pad" : numeric === "integer" ? "number-pad" : "default"} maxLength={maxLength} />
        {!!unit && <Text style={styles.unit} contentDirection={/[\u0600-\u06FF]/.test(unit) ? undefined : "ltr"}>{unit}</Text>}
      </View>
      {!!error && <Text style={styles.error} accessibilityLiveRegion="polite">{error}</Text>}
      {!!hint && <Text style={styles.hint}>{hint}</Text>}
    </View>);
}

const styles = StyleSheet.create({
  wrap: { width: "100%", gap: 6, marginTop: 10 },
  label: { fontSize: 12.5, fontWeight: "600", color: COLORS.black },
  row: { flexDirection: "row", alignItems: "center", minHeight: 48, borderWidth: 1.5, borderColor: COLORS.border, borderRadius: 12, backgroundColor: COLORS.white },
  input: { flex: 1, minWidth: 0, minHeight: 46, paddingHorizontal: 13, paddingVertical: 10, fontSize: 14, color: COLORS.black },
  unit: { paddingHorizontal: 12, fontSize: 12.5, fontWeight: "600", color: COLORS.gray },
  error: { fontSize: 11.5, lineHeight: 16, color: COLORS.error },
  hint: { fontSize: 11.5, lineHeight: 16, color: COLORS.gray },
});
