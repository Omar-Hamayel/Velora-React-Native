// Verified general education for one category, shown under the clinical recommendation status and never instead of
// it. Each card names its source, the population the guideline addresses and its limits (owner decision D8).
import React from "react";
import { View } from "react-native";
import { Text } from "../components/LocalizedText";
import { translate } from "../localization/core";
import type { EducationCategory } from "../api/v3Api";
import { missingInformationText } from "../localization/presentation";
import { educationText, type Lang } from "./plan";
import { Card, COLORS, s } from "./ui";

export default function EducationSection({ data, lang }: { data: EducationCategory | undefined; lang: Lang }) {
  if (!data) return null;
  return (
    <View style={{ gap: 10 }}>
      <Text style={s.h2}>{translate("v3.education.title")}</Text>
      <Text style={s.muted}>{translate("v3.education.intro")}</Text>
      {data.missing_clinical_information.length > 0 && (
        <Card tone="notice">
          <Text style={s.text}>{translate("v3.education.missing")}</Text>
          {data.missing_clinical_information.map((m, i) => (
            <Text key={i} style={s.muted}>• {missingInformationText(m, lang)}</Text>))}
        </Card>)}
      {data.items.length === 0 && <Text style={s.muted}>{translate("v3.education.none")}</Text>}
      {data.items.map(item => {
        const { text, englishOnly, population, limitations, translationPending } = educationText(item, lang);
        const safety = item.recommendation_type === "safety_information";
        return (
          <Card key={item.education_id} tone={safety ? "notice" : "default"}>
            {safety && <Text style={[s.label, { color: COLORS.amber }]}>{translate("v3.education.safety")}</Text>}
            <Text style={s.text} contentDirection={englishOnly ? "ltr" : undefined}>{text}</Text>
            {englishOnly && <Text style={[s.muted, { fontSize: 11 }]}>{translate("v3.education.englishOnly")}</Text>}
            {translationPending && <Text style={[s.muted, { fontSize: 11 }]}>{translate("v3.education.translationPending")}</Text>}
            {!!population && <Text style={s.muted}>{translate("v3.education.population", { population })}</Text>}
            {!!limitations && <Text style={s.muted}>{translate("v3.education.limitations", { text: limitations })}</Text>}
            <Text style={[s.muted, { fontSize: 11 }]}>
              {translate("v3.education.source", { source: item.source.document || item.source.source_id })}
            </Text>
            <Text style={[s.muted, { fontSize: 11 }]}>{lang === "ar" ? item.presentation.ar : item.presentation.en}</Text>
          </Card>);
      })}
    </View>
  );
}
