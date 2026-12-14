// REC-12C: the Developer rule inspector. A fictional profile, optional measurement and profile changes, Top-5 to All,
// and for that profile: the recommendations (pilot labelling), what a real user would receive (production decision),
// which rules fired and how, the thresholds used, missing measurements and every withheld candidate with its reason.
// Developer accounts on the local development stack only; nothing is read from or written to a user's records.
import React, { useEffect, useState } from "react";
import { ActivityIndicator, TextInput, View } from "react-native";
import { Text } from "../components/LocalizedText";
import { translate } from "../localization/core";
import { CATEGORIES, getRuleInventory, inspectRules, TOP_CHOICES, type Category, type DemoScenario,
  type InspectResponse, type RuleCounts, type TopChoice } from "../api/v3Api";
import type { Lang } from "./display";
import { categoryView } from "./experience";
import RecommendationBoard from "./RecommendationBoard";
import { CATEGORY_ICON } from "./RecommendationCard";
import { buildInspectBody, CONDITIONS, formatThreshold, MEASUREMENT_FIELDS, traceGroups, withheldByReason } from "./inspectorModel";
import { Button, Card, Chip, COLORS, Pill, s, SectionHeader } from "./ui";

const input = { borderWidth: 1, borderColor: COLORS.border, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 6,
  minWidth: 84, color: COLORS.black, backgroundColor: COLORS.white } as const;

function Counts({ c }: { c: RuleCounts }) {
  const rows: [string, number][] = [["total", c.total], ["activeReal", c.active_real_users],
    ["categoryWithheld", c.active_category_withheld], ["conditional", c.conditional], ["notActive", c.not_active],
    ["owner", c.needs_owner_decision], ["clinical", c.needs_clinical_confirmation], ["notImplemented", c.not_implemented],
    ["legacy", c.legacy_frozen], ["superseded", c.superseded]];
  return (
    <Card>
      <Text style={s.h3}>{translate("experience.inspector.countsTitle")}</Text>
      {rows.map(([k, v]) => <Text key={k} style={s.text}>{translate(`experience.inspector.count.${k}`)}: {v}</Text>)}
    </Card>);
}

export default function RuleInspector({ scenarios, lang }: { scenarios: DemoScenario[]; lang: Lang }) {
  const [scenario, setScenario] = useState<number | null>(scenarios[0]?.scenario ?? null);
  const [top, setTop] = useState<TopChoice>("10");
  const [values, setValues] = useState<Record<string, string>>({});
  const [preExercise, setPreExercise] = useState(false);
  const [conditions, setConditions] = useState<string[] | null>(null);
  const [allergies, setAllergies] = useState("");
  const [temperature, setTemperature] = useState("");
  const [counts, setCounts] = useState<RuleCounts | null>(null);
  const [data, setData] = useState<InspectResponse | null>(null);
  const [category, setCategory] = useState<Category>("food");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showAll, setShowAll] = useState(false);

  useEffect(() => { getRuleInventory().then(r => setCounts(r.counts)).catch(() => setCounts(null)); }, []);
  const current = scenarios.find(x => x.scenario === scenario) ?? null;
  const activeConditions = conditions ?? current?.conditions ?? [];

  const run = async () => {
    if (scenario === null) return;
    setBusy(true); setError(null);
    try {
      setData(await inspectRules(buildInspectBody({ scenario, top, values, preExercise, conditions, allergies, temperature })));
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  };
  const reset = () => { setValues({}); setConditions(null); setAllergies(""); setTemperature(""); setPreExercise(false); };
  const cat = data?.categories[category];
  const decision = data?.production_decision?.[category];
  const withheld = cat?.withheld_all ?? [];

  return (
    <View style={{ gap: 12 }} testID="rule-inspector">
      <Card tone="notice"><Text style={s.caption}>{translate("experience.inspector.notice")}</Text></Card>
      {counts && <Counts c={counts} />}

      <SectionHeader title={translate("experience.inspector.profile")} />
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        {scenarios.map(sc => <Chip key={sc.scenario} label={`${sc.scenario} · ${sc.title}`} active={scenario === sc.scenario}
          onPress={() => { setScenario(sc.scenario); reset(); setData(null); }} />)}
      </View>
      {current && (
        <Card>
          <Text style={s.h3}>{translate("experience.inspector.conditions")}</Text>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
            {CONDITIONS.map(c => <Chip key={c} label={translate(`experience.conditions.${c}`, { defaultValue: c })}
              active={activeConditions.includes(c)}
              onPress={() => setConditions(activeConditions.includes(c) ? activeConditions.filter(x => x !== c) : [...activeConditions, c])} />)}
          </View>
          <Text style={s.h3}>{translate("experience.inspector.measurements")}</Text>
          <Text style={s.caption}>{translate("experience.inspector.measurementHint")}</Text>
          {MEASUREMENT_FIELDS.map(f => {
            const cur = current.measurements.find(m => m.name === f.name);
            return (
              <View key={f.name} style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                <Text style={[s.text, { flex: 1 }]}>{translate(`experience.inspector.var.${f.name}`, { defaultValue: f.name })}
                  {f.unit ? ` (${f.unit})` : ""}{cur ? ` · ${cur.value}` : ` · ${translate("experience.inspector.none")}`}</Text>
                <TextInput testID={`inspector-${f.name}`} style={input} value={values[f.name] ?? ""} keyboardType="numbers-and-punctuation"
                  placeholder={cur ? String(cur.value) : "-"} onChangeText={t => setValues(v => ({ ...v, [f.name]: t }))} />
              </View>);
          })}
          <Chip label={translate("experience.inspector.preExercise")} icon="time-outline" active={preExercise}
            onPress={() => setPreExercise(p => !p)} />
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <Text style={[s.text, { flex: 1 }]}>{translate("experience.inspector.allergies")}</Text>
            <TextInput style={[input, { minWidth: 150 }]} value={allergies} onChangeText={setAllergies} placeholder="wheat, milk" />
          </View>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <Text style={[s.text, { flex: 1 }]}>{translate("experience.inspector.temperature")}</Text>
            <TextInput style={input} value={temperature} onChangeText={setTemperature} keyboardType="numbers-and-punctuation" placeholder="°C" />
          </View>
        </Card>)}

      <SectionHeader title={translate("experience.inspector.top")} />
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        {TOP_CHOICES.map(t => <Chip key={t} label={t === "all" ? translate("experience.inspector.all") : t} active={top === t}
          onPress={() => setTop(t)} />)}
      </View>
      <View style={{ flexDirection: "row", gap: 8 }}>
        <Button label={translate("experience.inspector.run")} icon="play-outline" onPress={() => void run()} busy={busy} disabled={scenario === null} />
        <Button kind="ghost" label={translate("experience.inspector.reset")} icon="refresh-outline" onPress={reset} />
      </View>
      {busy && <ActivityIndicator color={COLORS.teal} />}
      {!!error && <Text style={[s.caption, { color: COLORS.error }]}>{error}</Text>}

      {data && (
        <View style={{ gap: 10 }} testID="inspector-results">
          <Card>
            <Text style={s.h3}>{translate("experience.inspector.traceTitle")}</Text>
            {Object.entries(data.rule_trace.profile_counts).map(([k, v]) =>
              <Text key={k} style={s.text}>{translate(`experience.inspector.state.${k}`, { defaultValue: k })}: {v}</Text>)}
            {traceGroups(data).map(g => (
              <View key={g.key} style={{ gap: 2 }}>
                <Text style={s.label}>{translate(`experience.inspector.effect.${g.key}`)} ({g.ids.length})</Text>
                <Text style={s.caption}>{g.ids.join(", ")}</Text>
              </View>))}
          </Card>
          {data.rule_trace.thresholds_used.length > 0 && (
            <Card>
              <Text style={s.h3}>{translate("experience.inspector.thresholds")}</Text>
              {data.rule_trace.thresholds_used.slice(0, 60).map((t, i) =>
                <Text key={i} style={s.caption}>{t.rule_id} · {formatThreshold(t)}</Text>)}
            </Card>)}
          {data.rule_trace.missing_measurements.length > 0 && (
            <Card tone="notice">
              <Text style={s.h3}>{translate("experience.inspector.missing")}</Text>
              {data.rule_trace.missing_measurements.map((m, i) =>
                <Text key={i} style={s.caption}>• {m.item}{m.required_by ? ` (${m.required_by})` : ""}</Text>)}
            </Card>)}
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
            {CATEGORIES.map(c => {
              const v = categoryView(data.categories[c], lang);
              return <Chip key={c} label={translate(`v3.categories.${c}`)} icon={CATEGORY_ICON[c]} active={category === c}
                count={v.kind === "available" ? v.returned : undefined} onPress={() => setCategory(c)} />;
            })}
          </View>
          {decision && (
            <Card tone={decision.released ? "soft" : "notice"}>
              <Text style={s.h3}>{translate("experience.inspector.realUser")}</Text>
              <Pill tone={decision.released ? "green" : "amber"}
                label={translate(decision.released ? "experience.inspector.released" : "experience.inspector.withheld")} />
              {decision.withheld_because.map((w, i) =>
                <Text key={i} style={s.caption}>• {w.type}{w.specialist ? `: ${w.specialist.replace(/_/g, " ")}` : ""}
                  {w.questions?.length ? ` (${w.questions.join(", ")})` : ""}{w.item ? `: ${w.item}` : ""}</Text>)}
            </Card>)}
          {withheld.length > 0 && (
            <Card>
              <Text style={s.h3}>{translate("experience.inspector.withheldTitle", { n: withheld.length })}</Text>
              {withheldByReason(withheld).map(r => <Text key={r.reason} style={s.caption}>• {r.reason}: {r.count}</Text>)}
              <Chip label={translate(showAll ? "experience.inspector.hide" : "experience.inspector.showAll")} active={showAll}
                onPress={() => setShowAll(x => !x)} />
              {showAll && withheld.slice(0, 200).map(w =>
                <Text key={w.candidate_id} style={s.caption}>{w.name_en} · {w.status} · {w.reason}</Text>)}
            </Card>)}
          <RecommendationBoard data={data} category={category} lang={lang} readOnly />
        </View>)}
    </View>
  );
}
