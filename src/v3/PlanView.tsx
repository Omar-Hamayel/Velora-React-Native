// The generated lifestyle plan on the Recommendations screen. Ordinary accounts see why it is withheld (0 approved
// clinical rules); a Developer account on a fixture-mode development Agent sees the research test plan with a TEST
// banner. Every value comes from the Backend; pending and unknown values stay pending and unknown.
import React from "react";
import { View } from "react-native";
import { Text } from "../components/LocalizedText";
import { translate } from "../localization/core";
import type { PlanResponse } from "../api/v3Api";
import { nutrientLine } from "./display";
import { exerciseWeek, foodDay, habitRows, mealRows, nutrientRows, planStatusKind, todayRows, wellnessRows, type Lang } from "./plan";
import { Button, Card, COLORS, s } from "./ui";

function Nutrients({ n, lang }: { n: Record<string, unknown> | null; lang: Lang }) {
  return <>{nutrientRows(n as never).map(r => (
    <Text key={r.key} style={s.muted}>{translate(`v3.nutrients.${r.key}`, { defaultValue: r.key })}: {nutrientLine(r.value, r.unit, lang)}</Text>))}</>;
}

export default function PlanView({ data, lang, onRefresh }: { data: PlanResponse; lang: Lang; onRefresh: () => void }) {
  const kind = planStatusKind(data);
  if (kind !== "generated_test")
    return (
      <Card tone="notice">
        <Text style={s.h2}>{translate("v3.plan.title")}</Text>
        <Text style={s.text}>{translate(kind === "withheld_test" ? "v3.plan.withheldTest" : "v3.plan.withheld")}</Text>
        {kind === "other" && <Text style={s.muted}>{translate("v3.plan.status", { status: data.status })}</Text>}
      </Card>);
  const plan = data.plan!;
  const day = foodDay(plan);
  const ex = exerciseWeek(plan, lang);
  const changed = data.changed_components ?? [];
  return (
    <View style={{ gap: 12 }}>
      <Card tone="notice">
        <Text style={[s.h2, { color: COLORS.amber }]}>{translate("v3.plan.testBanner")}</Text>
        <Text style={s.muted}>{translate("v3.plan.version", { v: data.plan_version ?? "?" })}</Text>
        <Text style={s.muted}>{changed.length ? translate("v3.plan.changed", { parts: changed.join(", ") })
          : translate("v3.plan.unchanged")}</Text>
      </Card>
      <Card>
        <Text style={s.h2}>{translate("v3.plan.today")}</Text>
        {todayRows(plan, lang).map((t, i) => <Text key={i} style={s.text}>• {t.slot}: {t.title}</Text>)}
      </Card>
      <Card>
        <Text style={s.h2}>{translate("v3.plan.meals")}</Text>
        {day.status && day.status !== "generated" && <Text style={s.muted}>{translate("v3.plan.notGenerated", { reason: day.reason ?? day.status })}</Text>}
        {mealRows(plan, lang).map(m => (
          <View key={m.id} style={{ gap: 2, marginTop: 6 }}>
            <Text style={s.label}>{m.slot}</Text>
            <Text style={s.text}>{m.name}</Text>
            {m.ingredients.map((x, i) => <Text key={i} style={s.muted}>  {x}</Text>)}
          </View>))}
        <Text style={s.label}>{translate("v3.plan.dailyTotals")}</Text>
        <Nutrients n={day.totals} lang={lang} />
        {day.unknown.length > 0 && <Text style={s.muted}>{translate("v3.plan.unknownNutrients", { list: day.unknown.join(", ") })}</Text>}
        {day.alternatives > 0 && <Text style={s.muted}>{translate("v3.plan.alternatives")}: {day.alternatives}</Text>}
      </Card>
      <Card>
        <Text style={s.h2}>{translate("v3.plan.exercise")}</Text>
        {ex.status !== "generated" && <Text style={s.muted}>{translate("v3.plan.notGenerated", { reason: ex.reason ?? ex.status })}</Text>}
        {ex.sessions.map((x, i) => (
          <Text key={i} style={s.text}>• {x.day}: {x.name}
            {x.minutes !== null ? ` · ${translate("v3.plan.minutes", { n: x.minutes })}` : ""}
            {x.intensity ? ` · ${x.intensity}` : ""}</Text>))}
        {ex.explanations.map((e, i) => <Text key={i} style={s.muted}>{e}</Text>)}
        <Text style={[s.muted, { fontSize: 11 }]}>{translate("v3.fitt.pending")}</Text>
      </Card>
      <Card>
        <Text style={s.h2}>{translate("v3.plan.habits")}</Text>
        {habitRows(plan, lang).map((h, i) => <Text key={i} style={s.text}>• {h.time ?? h.slot}: {h.text}</Text>)}
      </Card>
      <Card>
        <Text style={s.h2}>{translate("v3.plan.wellness")}</Text>
        {wellnessRows(plan, lang).map((w, i) => <Text key={i} style={s.text}>• {w.day}: {w.title}. {w.text}</Text>)}
      </Card>
      <Button kind="ghost" label={translate("v3.plan.refresh")} onPress={onRefresh} />
    </View>
  );
}
