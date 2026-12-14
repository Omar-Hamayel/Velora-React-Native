// REC-12B developer settings (Developer accounts only, reached from Profile). Two tools, both off for normal users:
//  - Demonstration: fictional, clearly labelled profiles run through the current recommendation engine under the
//    physician-signed pilot release. Nothing is read from or written to the signed-in user's records; the Backend
//    serves it only on the local development stack with AiV3:DemoScenariosEnabled and a Developer token.
//  - Rule inspector (REC-12C): the same fictional profiles with measurement changes, Top-5..All, the real-user decision
//    and the rule trace (which rules fired, thresholds used, every withheld candidate with its reason).
//  - Research inspection: the earlier developer research view (only when the Agent runs in a research mode).
import React, { useEffect, useState } from "react";
import { ActivityIndicator, ScrollView, View } from "react-native";
import { useTranslation } from "react-i18next";
import { Text } from "../components/LocalizedText";
import { translate } from "../localization/core";
import { ApiError } from "../api/authApi";
import { CATEGORIES, getDemoRecommendations, getDemoScenarios, type Category, type DemoRecommendations,
  type DemoScenario } from "../api/v3Api";
import type { Lang } from "../v3/display";
import { categoryView } from "../v3/experience";
import RecommendationBoard from "../v3/RecommendationBoard";
import ResearchView from "../v3/ResearchView";
import RuleInspector from "../v3/RuleInspector";
import { CATEGORY_ICON } from "../v3/RecommendationCard";
import { Card, Chip, COLORS, Header, IconBadge, Pill, s, SectionHeader, useBottomInset } from "../v3/ui";

type Mode = "demo" | "inspector" | "research";

export default function DeveloperScreen({ onBack }: { onBack: () => void }) {
  const { i18n } = useTranslation();
  const lang: Lang = i18n.language === "ar" ? "ar" : "en";
  const bottom = useBottomInset();
  const [mode, setMode] = useState<Mode>("demo");
  const [scenarios, setScenarios] = useState<DemoScenario[] | null>(null);
  const [off, setOff] = useState<string | null>(null);
  const [selected, setSelected] = useState<number | null>(null);
  const [data, setData] = useState<DemoRecommendations | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [category, setCategory] = useState<Category>("food");

  useEffect(() => {
    getDemoScenarios().then(r => setScenarios(r.scenarios)).catch(e => {
      setScenarios([]);
      setOff(e instanceof ApiError && (e.status === 404 || e.status === 403) ? translate(`experience.demo.off${e.status}`) : (e as Error).message);
    });
  }, []);

  const open = async (n: number) => {
    setSelected(n); setBusy(true); setError(null); setData(null);
    try { setData(await getDemoRecommendations(n)); } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  };

  return (
    <View style={{ flex: 1, backgroundColor: COLORS.background }}>
      <Header title={translate("experience.developer.title")} onBack={onBack} />
      <ScrollView contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: 24 + bottom }}>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          <Chip label={translate("experience.developer.demo")} icon="people-outline" active={mode === "demo"} onPress={() => setMode("demo")} />
          <Chip label={translate("experience.developer.inspector")} icon="git-network-outline" active={mode === "inspector"} onPress={() => setMode("inspector")} />
          <Chip label={translate("experience.developer.research")} icon="flask-outline" active={mode === "research"} onPress={() => setMode("research")} />
        </View>

        {mode === "inspector" && (off ? <Card><Text style={s.text}>{off}</Text></Card>
          : scenarios === null ? <ActivityIndicator color={COLORS.teal} />
          : <RuleInspector scenarios={scenarios} lang={lang} />)}

        {mode === "research" && (
          <View style={{ gap: 10 }}>
            <Card tone="notice"><Text style={s.caption}>{translate("experience.developer.researchNote")}</Text></Card>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
              {CATEGORIES.map(c => <Chip key={c} label={translate(`v3.categories.${c}`)} icon={CATEGORY_ICON[c]}
                active={category === c} onPress={() => setCategory(c)} />)}
            </View>
            <ResearchView category={category} lang={lang} />
          </View>)}

        {mode === "demo" && (
          <View style={{ gap: 12 }}>
            <Card tone="notice">
              <View style={{ flexDirection: "row", gap: 10, alignItems: "center" }}>
                <IconBadge icon="warning-outline" color={COLORS.amber} background={COLORS.amberTint} />
                <Text style={[s.caption, { flex: 1, color: COLORS.black }]}>{translate("experience.demo.notice")}</Text>
              </View>
            </Card>
            {scenarios === null && <ActivityIndicator color={COLORS.teal} />}
            {off && <Card><Text style={s.text}>{off}</Text></Card>}
            {(scenarios ?? []).map(sc => (
              <Card key={sc.scenario} style={selected === sc.scenario ? { borderWidth: 1.5, borderColor: COLORS.teal } : undefined}>
                <View style={{ flexDirection: "row", gap: 10, alignItems: "center" }}>
                  <IconBadge icon="person-circle-outline" />
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text style={s.h3}>{translate("experience.demo.profile", { n: sc.scenario })} · {sc.title}</Text>
                    <Text style={s.caption} numberOfLines={2}>
                      {[sc.age !== null ? translate("experience.demo.age", { age: sc.age }) : null, sc.sex,
                        ...sc.conditions.map(c => translate(`experience.conditions.${c}`, { defaultValue: c }))].filter(Boolean).join(" · ")}</Text>
                  </View>
                  <Pill tone="amber" label={translate("experience.demo.fictional")} />
                </View>
                <Chip label={translate("experience.demo.run")} icon="play-outline" active={selected === sc.scenario} onPress={() => void open(sc.scenario)} />
              </Card>))}
            {busy && <ActivityIndicator color={COLORS.teal} />}
            {!!error && <Text style={[s.caption, { color: COLORS.error }]}>{error}</Text>}
            {data && (
              <View style={{ gap: 10 }} testID="demo-results">
                <SectionHeader title={translate("experience.demo.results", { n: data.scenario })}
                  subtitle={translate("experience.demo.referenceDate", { date: data.reference_date ?? "" })} />
                <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
                  {CATEGORIES.map(c => {
                    const v = categoryView(data.categories[c], lang);
                    return <Chip key={c} label={translate(`v3.categories.${c}`)} icon={CATEGORY_ICON[c]} active={category === c}
                      count={v.kind === "available" ? v.returned : undefined} onPress={() => setCategory(c)} />;
                  })}
                </View>
                <RecommendationBoard data={data} category={category} lang={lang} readOnly />
              </View>)}
          </View>)}
      </ScrollView>
    </View>
  );
}
