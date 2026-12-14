// REC-12D: Research profiles in the normal VeLora interface (no Developer role). The complete recommendation engine runs
// on fictional research profiles under the graduation_research policy: all four categories with explanations, ranking
// scores and counts, the complete plans on request, the real-user decision for the same values, the experimental rules
// that acted, and a before-and-after comparison every time a value is changed. One compact research-prototype notice
// replaces the specialist-pending messages. Nothing is read from or written to the signed-in user's records.
import React, { useEffect, useRef, useState } from "react";
import { ActivityIndicator, ScrollView, TextInput, View } from "react-native";
import { useTranslation } from "react-i18next";
import { Text } from "../components/LocalizedText";
import { translate } from "../localization/core";
import { ApiError } from "../api/authApi";
import { CATEGORIES, evaluateResearchProfile, getResearchProfiles, TOP_CHOICES, type Category, type PlanResponse,
  type RecommendationsResponse, type ResearchProfilesResponse, type ResearchResponse, type TopChoice } from "../api/v3Api";
import { pick, type Lang } from "../v3/display";
import { categoryView } from "../v3/experience";
import { CONDITIONS, MEASUREMENT_FIELDS } from "../v3/inspectorModel";
import PlanView from "../v3/PlanView";
import RecommendationBoard from "../v3/RecommendationBoard";
import { CATEGORY_ICON } from "../v3/RecommendationCard";
import { buildResearchBody, changed, compareRuns, type ResearchState } from "../v3/researchModel";
import { Button, Card, Chip, COLORS, Header, IconBadge, Pill, s, SectionHeader, useBottomInset } from "../v3/ui";

const input = { borderWidth: 1, borderColor: COLORS.border, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 6,
  minWidth: 84, color: COLORS.black, backgroundColor: COLORS.white } as const;

const EMPTY = { values: {}, preExercise: false, conditions: null, allergies: "", temperature: "", mscoff: "", paid5: "" };

export default function ResearchProfilesScreen({ onBack }: { onBack: () => void }) {
  const { i18n } = useTranslation();
  const lang: Lang = i18n.language === "ar" ? "ar" : "en";
  const bottom = useBottomInset();
  const [list, setList] = useState<ResearchProfilesResponse | null>(null);
  const [off, setOff] = useState<string | null>(null);
  const [st, setSt] = useState<ResearchState>({ profileId: "", top: "10", includePlans: false, ...EMPTY });
  const [data, setData] = useState<ResearchResponse | null>(null);
  const [previous, setPrevious] = useState<ResearchResponse | null>(null);
  const [category, setCategory] = useState<Category>("food");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const lastProfile = useRef<string | null>(null);

  useEffect(() => {
    getResearchProfiles().then(r => {
      setList(r);
      if (r.profiles[0]) void run({ ...st, profileId: r.profiles[0].profile_id });
    }).catch(e => setOff(e instanceof ApiError && e.status === 404 ? translate("experience.research.off") : (e as Error).message));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  async function run(next: ResearchState) {
    setSt(next); setBusy(true); setError(null);
    try {
      const r = await evaluateResearchProfile(buildResearchBody(next));
      // before-and-after only within the same profile; a new profile starts a new comparison
      setPrevious(lastProfile.current === next.profileId ? data : null);
      lastProfile.current = next.profileId;
      setData(r);
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }

  const profile = list?.profiles.find(p => p.profile_id === st.profileId) ?? null;
  const activeConditions = st.conditions ?? profile?.conditions ?? [];
  const changes = compareRuns(previous, data).filter(changed);
  const set = (patch: Partial<ResearchState>) => setSt(x => ({ ...x, ...patch }));
  const plan: PlanResponse | null = data?.plan ? { run_id: "research", requested_at: "", cached: false, mode: "production",
    test_only: false, approved_rule_count: 0, plan: data.plan,
    status: data.plan.release?.status === "released" ? "generated" : String(data.plan.release?.status ?? "other") } : null;
  const decision = data?.production_decision?.[category];
  const cat = data?.categories[category];

  return (
    <View style={{ flex: 1, backgroundColor: COLORS.background }}>
      <Header title={translate("experience.research.title")} onBack={onBack} />
      <ScrollView contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: 24 + bottom }} testID="research-profiles">
        {off && <Card><Text style={s.text}>{off}</Text></Card>}
        {!off && list === null && <ActivityIndicator color={COLORS.teal} />}
        {list && (
          <Card tone="notice">
            <View style={{ flexDirection: "row", gap: 10, alignItems: "center" }}>
              <IconBadge icon="flask-outline" color={COLORS.amber} background={COLORS.amberTint} />
              <Text style={[s.caption, { flex: 1, color: COLORS.black }]} testID="research-notice">{pick(list.notice, lang)}</Text>
            </View>
          </Card>)}
        {list && (
          <Card>
            <Text style={s.h3}>{translate("experience.research.engineTitle")}</Text>
            <Text style={s.text}>{translate("experience.research.engineRules", { modern: list.inventory.modern,
              executed: list.inventory.executed_in_research, experimental: list.inventory.research_evaluation })}</Text>
            <Text style={s.caption}>{translate("experience.research.engineReal", { real: list.inventory.active_real_users,
              conditional: list.inventory.conditional_real_users, legacy: list.inventory.legacy_frozen + list.inventory.superseded })}</Text>
          </Card>)}

        {list && <SectionHeader title={translate("experience.research.profiles")} />}
        {list && (
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
            {list.profiles.map(p => <Chip key={p.profile_id} label={`${p.profile_id} · ${p.title}`} active={st.profileId === p.profile_id}
              onPress={() => void run({ ...st, ...EMPTY, profileId: p.profile_id })} />)}
          </View>)}

        {profile && (
          <Card>
            <View style={{ flexDirection: "row", gap: 10, alignItems: "center" }}>
              <IconBadge icon="person-circle-outline" />
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={s.h3}>{profile.profile_id} · {profile.title}</Text>
                <Text style={s.caption}>{[profile.age !== null ? translate("experience.demo.age", { age: profile.age }) : null, profile.sex,
                  ...profile.conditions.map(c => translate(`experience.conditions.${c}`, { defaultValue: c })),
                  ...profile.allergies.map(a => translate("experience.research.allergy", { name: a }))].filter(Boolean).join(" · ")}</Text>
                {!!profile.summary && <Text style={s.caption}>{profile.summary}</Text>}
              </View>
              <Pill tone="amber" label={translate("experience.demo.fictional")} />
            </View>
            <Chip label={translate(editing ? "experience.research.hideEditor" : "experience.research.edit")} icon="create-outline"
              active={editing} onPress={() => setEditing(e => !e)} />
            {editing && (
              <View style={{ gap: 8 }}>
                <Text style={s.label}>{translate("experience.inspector.conditions")}</Text>
                <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
                  {CONDITIONS.map(c => <Chip key={c} label={translate(`experience.conditions.${c}`, { defaultValue: c })}
                    active={activeConditions.includes(c)}
                    onPress={() => set({ conditions: activeConditions.includes(c) ? activeConditions.filter(x => x !== c) : [...activeConditions, c] })} />)}
                </View>
                <Text style={s.label}>{translate("experience.inspector.measurements")}</Text>
                <Text style={s.caption}>{translate("experience.inspector.measurementHint")}</Text>
                {MEASUREMENT_FIELDS.map(f => {
                  const cur = profile.measurements.find(m => m.name === f.name);
                  return (
                    <View key={f.name} style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                      <Text style={[s.text, { flex: 1 }]}>{translate(`experience.inspector.var.${f.name}`, { defaultValue: f.name })}
                        {f.unit ? ` (${f.unit})` : ""}{cur ? ` · ${cur.value}` : ` · ${translate("experience.inspector.none")}`}</Text>
                      <TextInput testID={`research-${f.name}`} style={input} value={st.values[f.name] ?? ""} keyboardType="numbers-and-punctuation"
                        placeholder={cur ? String(cur.value) : "-"} onChangeText={t => set({ values: { ...st.values, [f.name]: t } })} />
                    </View>);
                })}
                <Chip label={translate("experience.inspector.preExercise")} icon="time-outline" active={st.preExercise}
                  onPress={() => set({ preExercise: !st.preExercise })} />
                <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                  <Text style={[s.text, { flex: 1 }]}>{translate("experience.inspector.allergies")}</Text>
                  <TextInput style={[input, { minWidth: 150 }]} value={st.allergies} onChangeText={t => set({ allergies: t })}
                    placeholder={profile.allergies.join(", ") || "wheat, milk"} />
                </View>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                  <Text style={[s.text, { flex: 1 }]}>{translate("experience.inspector.temperature")}</Text>
                  <TextInput style={input} value={st.temperature} onChangeText={t => set({ temperature: t })} keyboardType="numbers-and-punctuation" placeholder="°C" />
                </View>
                <Text style={s.label}>{translate("experience.research.questionnaires")}</Text>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                  <Text style={[s.text, { flex: 1 }]}>{translate("experience.research.mscoff")}</Text>
                  <TextInput testID="research-mscoff" style={input} value={st.mscoff} onChangeText={t => set({ mscoff: t })} keyboardType="number-pad"
                    placeholder={profile.questionnaires.mscoff_yes !== undefined ? String(profile.questionnaires.mscoff_yes) : "0-5"} />
                </View>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                  <Text style={[s.text, { flex: 1 }]}>{translate("experience.research.paid5")}</Text>
                  <TextInput testID="research-paid5" style={input} value={st.paid5} onChangeText={t => set({ paid5: t })} keyboardType="number-pad"
                    placeholder={profile.questionnaires.paid5_total !== undefined ? String(profile.questionnaires.paid5_total) : "0-20"} />
                </View>
              </View>)}
            <Text style={s.label}>{translate("experience.inspector.top")}</Text>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
              {TOP_CHOICES.map(t => <Chip key={t} label={t === "all" ? translate("experience.inspector.all") : t} active={st.top === t}
                onPress={() => set({ top: t as TopChoice })} />)}
              <Chip label={translate("experience.research.includePlans")} icon="calendar-outline" active={st.includePlans}
                onPress={() => set({ includePlans: !st.includePlans })} />
            </View>
            <View style={{ flexDirection: "row", gap: 8 }}>
              <Button label={translate("experience.research.run")} icon="play-outline" onPress={() => void run(st)} busy={busy} />
              <Button kind="ghost" label={translate("experience.inspector.reset")} icon="refresh-outline"
                onPress={() => void run({ ...st, ...EMPTY })} />
            </View>
          </Card>)}

        {busy && <ActivityIndicator color={COLORS.teal} />}
        {!!error && <Text style={[s.caption, { color: COLORS.error }]}>{error}</Text>}

        {data && (
          <View style={{ gap: 10 }} testID="research-results">
            <SectionHeader title={translate("experience.research.results", { id: data.profile_id })}
              subtitle={translate("experience.research.totals", { count: data.total_returned, seconds: data.seconds })} />
            <Card>
              <Text style={s.h3}>{translate("experience.research.countsTitle")}</Text>
              {CATEGORIES.map(c => {
                const n = data.counts[c];
                const d = data.production_decision?.[c];
                return (
                  <View key={c} style={{ gap: 1 }}>
                    <Text style={s.text} testID={`research-count-${c}`}>{translate(`v3.categories.${c}`)}: {translate("experience.research.countLine",
                      { returned: n?.returned ?? 0, eligible: n?.eligible_total ?? 0, withheld: n?.withheld_total ?? 0,
                        experimental: n?.experimental ?? 0 })}</Text>
                    {d && <Text style={s.caption}>{translate(d.released ? "experience.research.realReleased" : "experience.research.realWithheld")}</Text>}
                  </View>);
              })}
            </Card>
            {changes.length > 0 && (
              <Card tone="soft">
                <Text style={s.h3}>{translate("experience.research.changesTitle")}</Text>
                {changes.map(c => (
                  <View key={c.category} style={{ gap: 1 }}>
                    <Text style={s.text}>{translate(`v3.categories.${c.category}`)}: {translate("experience.research.changeLine",
                      { before: c.before, after: c.after, eligibleBefore: c.eligibleBefore, eligibleAfter: c.eligibleAfter })}</Text>
                    {c.added.slice(0, 5).map(n => <Text key={"a" + n} style={[s.caption, { color: COLORS.tealDark }]}>+ {n}</Text>)}
                    {c.removed.slice(0, 5).map(n => <Text key={"r" + n} style={[s.caption, { color: COLORS.error }]}>− {n}</Text>)}
                  </View>))}
              </Card>)}
            {previous && changes.length === 0 && <Text style={s.caption}>{translate("experience.research.noChange")}</Text>}
            {data.experimental_rules_applied.length > 0 && (
              <Card>
                <Text style={s.h3}>{translate("experience.research.experimentalTitle")}</Text>
                {data.experimental_rules_applied.map(x => (
                  <View key={x.rule_id} style={{ gap: 1 }}>
                    <Text style={s.label}>{x.rule_id}{x.question ? ` (${x.question})` : ""}</Text>
                    {!!x.assumption && <Text style={s.caption}>{x.assumption}</Text>}
                    {x.details.slice(0, 2).map((d, i) => <Text key={i} style={[s.caption, { fontSize: 11 }]}>• {d}</Text>)}
                  </View>))}
              </Card>)}
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
              {CATEGORIES.map(c => {
                const v = categoryView(data.categories[c] as never, lang);
                return <Chip key={c} label={translate(`v3.categories.${c}`)} icon={CATEGORY_ICON[c]} active={category === c}
                  count={v.kind === "available" ? v.returned : undefined} onPress={() => setCategory(c)} />;
              })}
            </View>
            {decision && !decision.released && (
              <Text style={s.caption}>{translate("experience.research.realUserNote")}</Text>)}
            <RecommendationBoard data={data as unknown as RecommendationsResponse} category={category} lang={lang} readOnly research />
            {(cat?.withheld_examples ?? []).length > 0 && (
              <Card>
                <Text style={s.h3}>{translate("experience.research.withheldTitle", { n: cat?.counts?.withheld_total ?? 0 })}</Text>
                {(cat?.withheld_examples ?? []).map(w => <Text key={w.candidate_id} style={s.caption}>• {w.name_en}: {w.reason}</Text>)}
              </Card>)}
            {plan && <PlanView data={plan} lang={lang} onRefresh={() => void run({ ...st, includePlans: true })} />}
          </View>)}
      </ScrollView>
    </View>
  );
}
