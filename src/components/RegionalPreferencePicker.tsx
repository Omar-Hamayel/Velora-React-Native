import React from "react";
import { StyleSheet, TouchableOpacity, View } from "react-native";
import { Text } from "./LocalizedText";
import { translate } from "../localization/core";
import { REGIONAL_FOOD_PREFERENCES, type RegionalFoodPreference } from "../api/authApi";

const TEAL = "#14919B";
const TEAL_TINT = "#E3F7F1";
const GRAY = "#6B7280";
const BORDER = "#E4E7E7";
const BLACK = "#1A1A1A";

const KEY: Record<RegionalFoodPreference, string> = {
  NoPreference: "noPreference", Palestinian: "palestinian", Levantine: "levantine", Jordanian: "jordanian",
  Lebanese: "lebanese", Syrian: "syrian", MiddleEastern: "middleEastern",
};

/** The localized name of a regional food preference (for read-only rows). */
export function regionalPreferenceTitle(preference: RegionalFoodPreference): string {
  return translate(`regionalPreference.${KEY[preference]}`);
}

/**
 * REC13D-AM: the optional regional food preference question. The answer only adds familiarity to verified regional
 * dishes; it never overrides nutrition, safety, allergies, restrictions or stated food preferences, it does not claim
 * that a food is available locally, and it is never inferred from the app language or the user's location.
 */
export default function RegionalPreferencePicker({ value, onChange, testID }: {
  value: RegionalFoodPreference | null;
  onChange: (preference: RegionalFoodPreference) => void;
  testID?: string;
}) {
  return (
    <View style={styles.wrap} testID={testID}>
      <Text style={styles.question}>{translate("regionalPreference.question")}</Text>
      <Text style={styles.help}>{translate("regionalPreference.help")}</Text>
      <View style={styles.row}>
        {REGIONAL_FOOD_PREFERENCES.map((r) => {
          const selected = value === r;
          return (
            <TouchableOpacity
              key={r}
              testID={`regional-preference-${KEY[r]}`}
              accessibilityRole="radio"
              accessibilityState={{ checked: selected }}
              aria-checked={selected}
              activeOpacity={0.8}
              style={[styles.option, selected && styles.optionSelected]}
              onPress={() => onChange(r)}
            >
              <Text style={[styles.title, selected && styles.titleSelected]}>{translate(`regionalPreference.${KEY[r]}`)}</Text>
            </TouchableOpacity>
          );
        })}
      </View>
      <Text style={styles.source}>{translate("regionalPreference.note")}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { width: "100%", gap: 8, marginTop: 8 },
  question: { fontSize: 14, fontWeight: "700", color: BLACK },
  help: { fontSize: 12, color: GRAY },
  row: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  option: { borderWidth: 1.5, borderColor: BORDER, borderRadius: 20, paddingVertical: 8, paddingHorizontal: 12 },
  optionSelected: { borderColor: TEAL, backgroundColor: TEAL_TINT },
  title: { fontSize: 13, fontWeight: "600", color: BLACK },
  titleSelected: { color: TEAL },
  source: { fontSize: 11, color: GRAY },
});
