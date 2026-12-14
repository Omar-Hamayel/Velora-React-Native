// The generated lifestyle plan on the Recommendations screen. REC-07: ordinary accounts see the production plan the
// Agent's release gate released (only the released parts carry content; every other part says why it is not shown),
// or why the whole plan is withheld; a Developer account on a fixture-mode development Agent sees the research test
// plan with a TEST banner. Every value comes from the Backend; pending and unknown values stay pending and unknown.
import React from "react";
import { View } from "react-native";
import { Text } from "../components/LocalizedText";
import { translate } from "../localization/core";
import type { PlanResponse } from "../api/v3Api";
import { nutrientLine } from "./display";
import { planHasEnglishFallback, planStatusText, presentationText } from "../localization/presentation";
import { approvalBasis, exerciseWeek, foodDay, habitRows, mealRows, nutrientRows, pendingSpecialists, pilotComponents,
  planStatusKind, safetyMessages, stopCriteria, todayRows, todaySafety, wellnessRows, withheldComponent, type Lang,
  type PlanComponent } from "./plan";
import { Button, Card, COLORS, s } from "./ui";

function Nutrients({ n, lang }: { n: Record<string, unknown> | null; lang: Lang }) {
  return <>{nutrientRows(n as never).map(r => (
    <Text key={r.key} style={s.muted}>{translate(`v3.nutrients.${r.key}`, { defaultValue: r.key })}: {nutrientLine(r.value, r.unit, lang)}</Text>))}</>;
}

function Withheld({ plan, c, lang }: { plan: Record<string, any>; c: PlanComponent; lang: Lang }) {
  const w = withheldComponent(plan, c);
  if (!w) return null;
  return <>
    <Text style={s.text}>{translate(`v3.plan.withheldStatus.${w.status}`, { defaultValue: translate("v3.plan.withheldStatus.withheld") })}</Text>
    {lang === "en" && w.reason ? <Text style={s.muted}>{w.reason}</Text> : null}
    {pendingSpecialists(plan, c).length > 0 && <Text style={s.muted}>{translate("v3.plan.specialistsPending",
      { list: pendingSpecialists(plan, c).map(x => translate(`v3.specialists.${x}`, { defaultValue: x.replace(/_/g, " ") }))
          .join(lang === "ar" ? "، " : ", ") })}</Text>}
  </>;
}

export default function PlanView({ data, lang, onRefresh }: { data: PlanResponse; lang: Lang; onRefresh: () => void }) {
  const kind = planStatusKind(data);
  if (kind !== "generated_test" && kind !== "production")
    return (
      <Card tone="notice">
        <Text style={s.h2}>{translate("v3.plan.title")}</Text>
        <Text style={s.text}>{translate(kind === "withheld_test" ? "v3.plan.withheldTest" : "v3.plan.withheld")}</Text>
        {kind === "other" && <Text style={s.muted}>{planStatusText(data.status, null, lang)}</Text>}
      </Card>);
  const plan = data.plan!;
  const day = foodDay(plan);
  const ex = exerciseWeek(plan, lang);
  const changed = data.changed_components ?? [];
  const production = kind === "production";
  const basis = approvalBasis(plan);
  const off = (c: PlanComponent) => production && withheldComponent(plan, c) !== null;
  const stops = stopCriteria(plan, lang);
  const safety = production ? safetyMessages(plan) : [];
  const today = production ? todaySafety(plan, lang) : null;
  const pilot = production ? pilotComponents(plan) : [];
  return (
    <View style={{ gap: 12 }}>
      {safety.length > 0 && <Card tone="notice">
        <Text style={[s.h2, { color: COLORS.amber }]}>{translate("v3.plan.safetyTitle")}</Text>
        {safety.map((m, i) => <Text key={i} style={s.text}>• {lang === "en" ? m.text : translate(`v3.plan.withheldStatus.${m.status}`,
          { defaultValue: m.text })}</Text>)}
      </Card>}
      {today && (!today.allowed || today.messages.length > 0 || today.before.length > 0) && <Card tone="notice">
        <Text style={[s.h2, { color: COLORS.amber }]}>{translate("v3.plan.todaySafetyTitle")}</Text>
        {!today.allowed && <Text style={s.text}>{translate(`v3.plan.withheldStatus.${today.status}`,
          { defaultValue: translate("v3.status.postponedToday") })}</Text>}
        {today.messages.map((m, i) => <Text key={i} style={s.text}>• {m}</Text>)}
        {today.allowed && today.before.length > 0 && <Text style={s.label}>{translate("v3.plan.beforeStarting")}</Text>}
        {today.allowed && today.before.map((m, i) => <Text key={"b" + i} style={s.text} testID="plan-before-starting">• {m}</Text>)}
      </Card>}
      <Card tone="notice">
        {data.testing_deployment || plan?.release?.policy === 'general_lifestyle' ? <Text style={s.h2}>{translate("v3.plan.title")}</Text> : production ? <>
          <Text style={s.h2}>{translate("v3.plan.reviewedBanner")}</Text>
          {basis?.verbal && !basis.written && <Text style={s.muted}>{translate("v3.plan.basisVerbal")}</Text>}
          {basis?.written && <Text style={s.muted}>{translate("v3.plan.basisSigned")}</Text>}
          {pilot.length > 0 && <Text style={[s.muted, { color: COLORS.amber }]}>{translate("v3.plan.pilotBanner")}</Text>}
        </> : <Text style={[s.h2, { color: COLORS.amber }]}>{translate("v3.plan.testBanner")}</Text>}
        {plan?.release?.policy==='general_lifestyle' && <Text style={s.muted}>{lang==='ar'
          ?'مثال لوجبات وأنشطة تراعي المعلومات المسجّلة. الحصص الغذائية ليست وصفة علاجية؛ ناقش الأهداف العلاجية مع فريق رعايتك.'
          :'An example of meals and activities using your recorded information. Portions are not a treatment prescription; discuss therapeutic targets with your care team.'}</Text>}
        <Text style={s.muted}>{changed.length ? translate("v3.plan.changed", { parts: changed
          .map(c => translate(`v3.categories.${c}`, { defaultValue: c.replace(/_/g, " ") })).join(lang === "ar" ? "، " : ", ") })
          : translate("v3.plan.unchanged")}</Text>
      </Card>
      <Card>
        <Text testID="plan-today-heading" style={s.h2}>{translate("v3.plan.today")}</Text>
        {lang === "ar" && planHasEnglishFallback(plan) && <Text style={s.caption}>{presentationText("fallbackNotice", lang)}</Text>}
        {todayRows(plan, lang).map((t, i) => <Text key={i} style={s.text}>• {t.slot}: {t.title}</Text>)}
      </Card>
      <Card>
        <Text style={s.h2}>{translate("v3.plan.meals")}</Text>
        {off("food") ? <Withheld plan={plan} c="food" lang={lang} /> : <>
        {day.status && day.status !== "generated" && <Text style={s.muted}>{planStatusText(day.status, day.reason, lang)}</Text>}
        {mealRows(plan, lang).map(m => (
          <View key={m.id} style={{ gap: 2, marginTop: 6 }}>
            <Text style={s.label}>{m.slot}</Text>
            <Text style={s.text}>{m.name}</Text>
            {m.ingredients.map((x, i) => <Text key={i} style={s.muted}>  {x}</Text>)}
          </View>))}
        <Text style={s.label}>{translate("v3.plan.dailyTotals")}</Text>
        <Nutrients n={day.totals} lang={lang} />
        {day.unknown.length > 0 && <Text style={s.muted}>{translate("v3.plan.unknownNutrients", { list: day.unknown
          .map(key => translate(`v3.nutrients.${key}`, { defaultValue: presentationText("unknownLabel", lang) }))
          .join(lang === "ar" ? "، " : ", ") })}</Text>}
        {day.alternatives > 0 && <Text style={s.muted}>{translate("v3.plan.alternatives")}: {day.alternatives}</Text>}
        </>}
      </Card>
      <Card>
        <Text style={s.h2}>{translate("v3.plan.exercise")}</Text>
        {off("exercise") ? <Withheld plan={plan} c="exercise" lang={lang} /> : <>
        {ex.status !== "generated" && <Text style={s.muted}>{planStatusText(ex.status, ex.reason, lang)}</Text>}
        {ex.sessions.map((x, i) => (
          <Text key={i} style={s.text}>• {x.day}: {x.status==='postponed_today'?`${translate('v3.status.postponedToday')} · `:''}{x.name}
            {x.status!=='postponed_today'&&x.minutes !== null ? ` · ${translate("v3.plan.minutes", { n: x.minutes })}` : ""}
            {x.status!=='postponed_today'&&x.intensity ? ` · ${x.intensity}` : ""}</Text>))}
        {ex.explanations.map((e, i) => <Text key={i} style={s.muted}>{e}</Text>)}
        {stops.length > 0 && <>
          <Text style={s.label}>{translate("v3.plan.stopTitle")}</Text>
          {stops.map((t, i) => <Text key={i} style={s.text}>• {t}</Text>)}
        </>}
        <Text style={[s.muted, { fontSize: 11 }]}>{translate("v3.fitt.pending")}</Text>
        </>}
      </Card>
      <Card>
        <Text style={s.h2}>{translate("v3.plan.habits")}</Text>
        {off("daily_habits") && <Withheld plan={plan} c="daily_habits" lang={lang} />}
        {habitRows(plan, lang).map((h, i) => <Text key={i} style={s.text}>• {h.time ?? h.slot}: {h.text}</Text>)}
      </Card>
      <Card>
        <Text style={s.h2}>{translate("v3.plan.wellness")}</Text>
        {off("wellness") && <Withheld plan={plan} c="wellness" lang={lang} />}
        {wellnessRows(plan, lang).map((w, i) => <Text key={i} style={s.text}>• {w.day}: {w.title}. {w.text}</Text>)}
      </Card>
      <Button kind="ghost" label={translate("v3.plan.refresh")} onPress={onRefresh} />
    </View>
  );
}
