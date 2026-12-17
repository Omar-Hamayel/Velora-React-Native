import React from "react";
import { StyleSheet, TouchableOpacity, View } from "react-native";
import { Text } from "./LocalizedText";
import { translate } from "../localization/core";
import { NASEM_ACTIVITY_CATEGORIES, type NasemActivityCategory } from "../api/authApi";

const TEAL = "#14919B";
const TEAL_TINT = "#E3F7F1";
const GRAY = "#6B7280";
const BORDER = "#E4E7E7";
const BLACK = "#1A1A1A";

const KEY: Record<NasemActivityCategory, string> = {
  Inactive: "inactive", LowActive: "lowActive", Active: "active", VeryActive: "veryActive",
};

/** The localized title of a NASEM physical activity category (for read-only rows). */
export function nasemCategoryTitle(category: NasemActivityCategory): string {
  return translate(`nasemActivity.${KEY[category]}.title`);
}

/**
 * REC13C (signed decision Q17): the explicit NASEM 2023 physical activity question. Four categories, each with a plain
 * description written from the NASEM 2023 category definitions (Dietary Reference Intakes for Energy, chapter 5). The
 * answer is used directly by the energy equations; it is a separate question from the five-option activity level.
 */
export default function NasemActivityPicker({ value, onChange, showError, testID }: {
  value: NasemActivityCategory | null;
  onChange: (category: NasemActivityCategory) => void;
  showError?: boolean;
  testID?: string;
}) {
  return (
    <View style={styles.wrap} testID={testID}>
      <Text style={styles.question}>{translate("nasemActivity.question")}</Text>
      <Text style={styles.help}>{translate("nasemActivity.help")}</Text>
      {NASEM_ACTIVITY_CATEGORIES.map((c) => {
        const selected = value === c;
        return (
          <TouchableOpacity
            key={c}
            testID={`nasem-activity-${KEY[c]}`}
            accessibilityRole="radio"
            accessibilityState={{ checked: selected }}
            aria-checked={selected}
            activeOpacity={0.8}
            style={[styles.option, selected && styles.optionSelected]}
            onPress={() => onChange(c)}
          >
            <Text style={[styles.title, selected && styles.titleSelected]}>{translate(`nasemActivity.${KEY[c]}.title`)}</Text>
            <Text style={styles.description}>{translate(`nasemActivity.${KEY[c]}.description`)}</Text>
          </TouchableOpacity>
        );
      })}
      {showError && value === null && <Text style={styles.error}>{translate("nasemActivity.required")}</Text>}
      <Text style={styles.source}>{translate("nasemActivity.source")}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { width: "100%", gap: 8, marginTop: 8 },
  question: { fontSize: 14, fontWeight: "700", color: BLACK },
  help: { fontSize: 12, color: GRAY },
  option: { borderWidth: 1.5, borderColor: BORDER, borderRadius: 12, paddingVertical: 10, paddingHorizontal: 12, gap: 2 },
  optionSelected: { borderColor: TEAL, backgroundColor: TEAL_TINT },
  title: { fontSize: 14, fontWeight: "600", color: BLACK },
  titleSelected: { color: TEAL },
  description: { fontSize: 12, color: GRAY },
  error: { fontSize: 12, color: "#D64545" },
  source: { fontSize: 11, color: GRAY },
});
