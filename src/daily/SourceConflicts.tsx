// REC19: two sources disagree about the same night, day or weight and no rule can settle it. The user chooses; until then the
// value is not used. The original records are never changed, and the choice can be removed.
import React, { useState } from "react";
import { View } from "react-native";
import { useTranslation } from "react-i18next";
import { Text } from "../components/LocalizedText";
import { translate } from "../localization/core";
import { chooseSource, type Conflict, type ConflictOption } from "../api/dailyApi";
import { sourceAppName } from "../wearables/sourceName";
import { Button, Card, COLORS, s } from "../v3/ui";
import { hoursText } from "./view";

const t = (k: string, o?: Record<string, unknown>) => translate("rec19.conflict." + k, o);
export const optionName = (o: Pick<ConflictOption, "provider" | "source">) => (o.provider === "manual" ? t("entered") : sourceAppName(o.source));
export function optionValue(metric: Conflict["metric"], o: ConflictOption, lang: string) {
  return metric === "sleep" ? hoursText(o.value) : metric === "steps" ? translate("rec19.day.steps", { n: Math.round(o.value).toLocaleString(lang) })
    : translate("rec19.kg", { value: o.value.toLocaleString(lang, { maximumFractionDigits: 1 }) });
}

export default function SourceConflicts({ conflicts, onChosen }: { conflicts: Conflict[]; onChosen: () => void }) {
  const lang = useTranslation().i18n.language === "ar" ? "ar" : "en";
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  // one question for a metric: the newest day that disagrees
  const shown = conflicts.filter((c, i) => conflicts.findIndex(x => x.metric === c.metric) === i);
  if (!shown.length) return null;
  const choose = async (c: Conflict, o: ConflictOption) => {
    setBusy(c.metric + o.provider + o.source); setError(null);
    try { await chooseSource(c.metric, o); onChosen(); } catch (e) { setError((e as Error).message); } finally { setBusy(null); }
  };
  return (
    <View style={{ gap: 10 }} testID="source-conflicts">
      {shown.map(c => (
        <Card key={c.metric} tone="notice">
          <Text style={s.h3}>{t(`title.${c.metric}`)}</Text>
          <Text style={s.caption}>{t("text", { day: new Date(c.day + "T12:00:00").toLocaleDateString(lang, { weekday: "long", day: "numeric", month: "long" }) })}</Text>
          <View style={{ gap: 8, marginTop: 4 }}>
            {c.options.map(o => { const key = c.metric + o.provider + o.source; return (
              <Button key={key} kind="ghost" testID={`choose-${c.metric}-${o.provider}`} busy={busy === key} disabled={!!busy} label={`${optionName(o)}: ${optionValue(c.metric, o, lang)}`} onPress={() => void choose(c, o)} />); })}
          </View>
        </Card>))}
      {!!error && <Text style={[s.caption, { color: COLORS.error }]}>{error}</Text>}
    </View>);
}
