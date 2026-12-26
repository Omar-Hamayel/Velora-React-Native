// The generated lifestyle plan on the Recommendations screen. REC-07: ordinary accounts see the production plan the
// Agent's release gate released (only the released parts carry content; every other part says why it is not shown),
// or why the whole plan is withheld; a Developer account on a fixture-mode development Agent sees the research test
// plan with a TEST banner. Every value comes from the Backend; pending and unknown values stay pending and unknown.
import React, { useState } from "react";
import { View } from "react-native";
import { Text } from "../components/LocalizedText";
import { translate } from "../localization/core";
import type { PlanResponse } from "../api/v3Api";
import { nutrientLine } from "./display";
import { planHasEnglishFallback, planStatusText, presentationText } from "../localization/presentation";
import { componentAvailability, energyActivityUnknown, energyView, improvingFields, tradeOffs, weekStructure, exerciseWeek, foodDay, medicationFoodNotes, habitRows, mealRows, nutrientRows, planNotes, weekNotes,
  planStatusKind, safetyMessages, stopCriteria, todayRows, todaySafety, wellnessRows, withheldComponent, type Lang,
  type MissingField, type PlanComponent } from "./plan";
import MissingInformation from "./MissingInformation";
import { Button, Card, Chip, COLORS, s } from "./ui";

function Nutrients({ n, lang }: { n: Record<string, unknown> | null; lang: Lang }) {
  return <>{nutrientRows(n as never).map(r => (
    <Text key={r.key} style={s.muted}>{translate(`v3.nutrients.${r.key}`, { defaultValue: r.key })}: {nutrientLine(r.value, r.unit, lang)}</Text>))}</>;
}

/** REC13B (D1): why a component has no content, in the user's language: missing information lists the exact fields
 * with a button to the health-profile field; a clinical restriction keeps its safety wording; specialists are named
 * only when a specialist sign-off is the actual reason. */
function Withheld({ plan, c, lang, onOpenProfile }: { plan: Record<string, any>; c: PlanComponent; lang: Lang;
  onOpenProfile?: (field: MissingField) => void }) {
  const a = componentAvailability(plan, c, lang);
  if (!a) return null;
  const headline = a.status === "withheld_failed_validation" ? translate("rec18.notes.failedCheck") : a.state === "clinical_restriction"
    ? translate(`v3.plan.withheldStatus.${a.status}`, { defaultValue: translate("v3.plan.availability.clinical_restriction") })
    : translate(`v3.plan.availability.${a.state}`, { defaultValue: translate("v3.plan.withheldStatus.withheld") });
  return <>
    <Text testID={`plan-${c}-availability`} style={s.text}>{headline}</Text>
    {a.missing.length > 0 && <>
      <Text style={s.label}>{translate("v3.plan.availability.missingTitle")}</Text>
      <MissingInformation prefix={`plan-${c}`} rows={a.missing} onOpen={onOpenProfile} />
    </>}
    {a.state !== "information_required" && lang === "en" && a.reason ? <Text style={s.muted}>{a.reason}</Text> : null}
    {a.state === "specialist_review" && a.specialists.length > 0 && <Text style={s.muted}>{translate("v3.plan.specialistsPending",
      { list: a.specialists.map(x => translate(`v3.specialists.${x}`, { defaultValue: x.replace(/_/g, " ") }))
          .join(lang === "ar" ? "، " : ", ") })}</Text>}
  </>;
}

/** REC19-A: questions whose answers would change a part that is already shown. */
function Improve({ plan, c, lang, onOpenProfile }: { plan: Record<string, any>; c: PlanComponent; lang: Lang; onOpenProfile?: (field: MissingField) => void }) {
  const rows = improvingFields(plan, c, lang);
  return rows.length ? <View testID={`plan-${c}-improve`} style={{ marginTop: 8 }}><Text style={s.label}>{translate("rec19a.improve")}</Text>
    <MissingInformation prefix={`plan-${c}-improve`} rows={rows} onOpen={onOpenProfile} /></View> : null;
}

export default function PlanView({ data, lang, onRefresh, onOpenProfile }: { data: PlanResponse; lang: Lang; onRefresh: () => void;
  onOpenProfile?: (field: MissingField) => void }) {
  const [chosen, setChosen] = useState(0);
  const kind = planStatusKind(data);
  if (kind !== "generated_test" && kind !== "production")
    return (
      <Card tone="notice">
        <Text style={s.h2}>{translate("v3.plan.title")}</Text>
        <Text style={s.text}>{translate("v3.plan.withheld")}</Text>
        {kind === "other" && <Text style={s.muted}>{planStatusText(data.status, null, lang)}</Text>}
      </Card>);
  const plan = data.plan!;
  const mealPlans = (plan?.food?.plans ?? []).length as number;
  const index = chosen < mealPlans ? chosen : 0;
  const day = foodDay(plan, index);
  const medNotes = medicationFoodNotes(plan, lang, index);
  const notes = planNotes(plan, lang, index), week = weekNotes(plan, lang);
  const ex = exerciseWeek(plan, lang);
  const changed = data.changed_components ?? [];
  const production = kind === "production";
  const off = (c: PlanComponent) => production && withheldComponent(plan, c) !== null;
  const stops = stopCriteria(plan, lang);
  const safety = production ? safetyMessages(plan) : [];
  const today = production ? todaySafety(plan, lang) : null;
  const energy = energyView(plan, lang), structure = weekStructure(plan, lang), between = production ? tradeOffs(plan, lang) : [];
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
      {medNotes.length > 0 && <Card tone="soft">
        <Text style={s.h2}>{translate("v3.plan.medicationFoodTitle")}</Text>
        {medNotes.map((m, i) => <Text key={i} style={s.text}>• {m}</Text>)}
      </Card>}
      <Card tone="notice">
        {/* REC13B-W: one plan heading for every account; no pilot, test or review-process banner */}
        <Text style={s.h2}>{translate("v3.plan.title")}</Text>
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
        {off("food") ? <Withheld plan={plan} c="food" lang={lang} onOpenProfile={onOpenProfile} /> : <>
        {day.status && day.status !== "generated" && <Text style={s.muted}>{planStatusText(day.status, day.reason, lang)}</Text>}
        {energy && <View testID="plan-energy" style={{ gap: 2, marginTop: 6 }}>
          <Text style={s.label}>{translate("rec19a.energy.title")}</Text>
          {energy.rows.map(r => <Text key={r.key} testID={`plan-energy-${r.key}`} style={s.text}>{r.text}</Text>)}
          <Text testID="plan-energy-reason" style={s.muted}>{energy.reason}</Text>
          <Text style={s.caption}>{energy.uncertainty}</Text>
        </View>}
        {energyActivityUnknown(plan) && <>
          <Text testID="plan-energy-activity-unknown" style={s.muted}>{translate("v3.plan.palUnknown")}</Text>
          {onOpenProfile && <Button kind="ghost" testID="plan-answer-activity" label={translate("v3.plan.answerActivity")}
            onPress={() => onOpenProfile({ key: "nasem_activity_category", field: "nasem_activity_category", section: "activity",
                                          text: translate("nasemActivity.question") })} />}
        </>}
        {mealPlans > 1 && <View style={[s.row, { marginTop: 6 }]}>{Array.from({ length: mealPlans }, (_, i) => (
          <Chip key={i} testID={`plan-meals-option-${i + 1}`} label={translate("v3.plan.option", { n: i + 1 })} active={index === i} onPress={() => setChosen(i)} />))}</View>}
        {mealRows(plan, lang, index).map(m => (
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
        {notes.length > 0 && <View testID="plan-meal-notes" style={{ gap: 4, marginTop: 6 }}>
          <Text style={s.label}>{translate("rec18.notes.plan")}</Text>{notes.map((n, i) => <Text key={i} style={s.muted}>• {n}</Text>)}</View>}
        {between.length > 0 && <View testID="plan-trade-offs" style={{ gap: 4, marginTop: 6 }}><Text style={s.label}>{translate("rec19a.tradeOffs")}</Text>
          {between.map((n, i) => <Text key={i} style={s.muted}>• {n}</Text>)}</View>}
        <Improve plan={plan} c="food" lang={lang} onOpenProfile={onOpenProfile} />
        </>}
      </Card>
      <Card>
        <Text style={s.h2}>{translate("v3.plan.exercise")}</Text>
        {off("exercise") ? <Withheld plan={plan} c="exercise" lang={lang} onOpenProfile={onOpenProfile} /> : <>
        {ex.status !== "generated" && <Text testID="plan-exercise-status" style={s.muted}>{ex.status === "incomplete" && ex.sessions.length > 0
          ? translate("v3.plan.belowGoal") : planStatusText(ex.status, ex.reason, lang)}</Text>}
        {ex.sessions.map((x, i) => (
          <Text key={i} style={s.text}>• {x.day}: {x.status==='postponed_today'?`${translate('v3.status.postponedToday')} · `:''}{x.name}
            {x.status!=='postponed_today'&&x.minutes !== null ? ` · ${translate("v3.plan.minutes", { n: x.minutes })}` : ""}
            {x.status!=='postponed_today'&&x.intensity ? ` · ${x.intensity}` : ""}
            {x.status!=='postponed_today'&&x.dayTotal ? ` · ${translate("v3.plan.dayTotal", { n: x.dayTotal })}` : ""}</Text>))}
        {structure.parts.length > 0 && <View testID="plan-week-structure" style={{ gap: 4, marginTop: 6 }}>
          <Text style={s.label}>{translate("rec19a.week.title")}</Text>
          {structure.parts.map(p => <View key={p.key} testID={`plan-week-${p.key}-${p.status}`}><Text style={s.text}>{p.line}</Text><Text style={s.muted}>{p.text}</Text></View>)}
        </View>}
        {week.today && <Text testID="plan-week-today" style={[s.text, !week.allowed && { color: COLORS.amber, fontWeight: "700" }]}>{translate("rec18.notes.todayTitle")}: {week.today}</Text>}
        {!!structure.later && <Text testID="plan-later-days" style={s.muted}>{structure.later}</Text>}
        <Improve plan={plan} c="exercise" lang={lang} onOpenProfile={onOpenProfile} />
        {week.preferences.length > 0 && <Text style={s.label}>{translate("rec18.notes.preferences")}</Text>}
        {week.preferences.map((n, i) => <Text key={"p" + i} testID="plan-preference-note" style={s.muted}>• {n}</Text>)}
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
        {off("daily_habits") && <Withheld plan={plan} c="daily_habits" lang={lang} onOpenProfile={onOpenProfile} />}
        {habitRows(plan, lang).map((h, i) => <Text key={i} style={s.text}>• {h.time ?? h.slot}: {h.text}</Text>)}
      </Card>
      <Card>
        <Text style={s.h2}>{translate("v3.plan.wellness")}</Text>
        {off("wellness") && <Withheld plan={plan} c="wellness" lang={lang} onOpenProfile={onOpenProfile} />}
        {wellnessRows(plan, lang).map((w, i) => (
          <Text key={i} testID={`plan-wellness-day-${i}`} style={w.kind === "unavailable" ? s.muted : s.text}>• {w.day}: {w.kind === "rest_day"
            ? `${translate("v3.plan.wellnessDay.rest_day")} · ` : ""}{w.title}. {w.text}</Text>))}
      </Card>
      <Button kind="ghost" label={translate("v3.plan.refresh")} onPress={onRefresh} />
    </View>
  );
}
