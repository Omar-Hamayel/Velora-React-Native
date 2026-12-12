// STEP 5E: personalised recommendations in four categories from the direct recommendation engine (v3).
// Everything shown comes from the Backend: names, descriptions, reasons, restrictions, FITT-VP values set by approved
// rules, precautions and missing information. Nothing clinical is computed on the device.
// Under each category the verified general education for the recorded conditions is shown (never in place of the
// clinical status), and the Plan tab shows the generated lifestyle plan or why it is withheld.
import React, { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, ScrollView, TouchableOpacity, View } from "react-native";
import { useTranslation } from "react-i18next";
import { Ionicons } from "@expo/vector-icons";
import { Text } from "../components/LocalizedText";
import LocalizedView from "../components/LocalizedView";
import ErrorBanner from "../components/ErrorBanner";
import { translate } from "../localization/core";
import { ApiError } from "../api/authApi";
import { CATEGORIES, getEducationV3, getPlanV3, getRecommendationsV3, sendRecommendationFeedback, tokenHasRole, type Category,
  type EducationResponse, type FeedbackAction, type PlanResponse, type RecommendationItem, type RecommendationsResponse } from "../api/v3Api";
import EducationSection from "../v3/EducationSection";
import PlanView from "../v3/PlanView";
import ResearchView from "../v3/ResearchView";
import { situationLine } from "../v3/plan";
import { categoryMessageKey, dataRequestLabel, directTodaySafety, fittRows, itemDescription, itemName, precautions, reasons, stopCriteria, type Lang } from "../v3/display";
import { Button, Card, Chip, COLORS, Header, s } from "../v3/ui";

const ICON: Record<Category, keyof typeof Ionicons.glyphMap> = {
  food: "restaurant-outline", exercise: "walk-outline", daily_habits: "repeat-outline", wellness: "moon-outline" };

function ItemCard({ item, lang, onFeedback }: { item: RecommendationItem; lang: Lang; onFeedback: (a: FeedbackAction, rating?: number) => Promise<void> }) {
  const [sent, setSent] = useState<string | null>(null);
  const why = reasons(item, lang);
  const care = precautions(item, lang);
  const stops = stopCriteria(item, lang);
  const fitt = fittRows(item).filter(r => !r.pending);
  const pendingFitt = fittRows(item).some(r => r.pending);
  const send = async (a: FeedbackAction, rating?: number) => { await onFeedback(a, rating); setSent(a); };
  return (
    <Card>
      <Text style={s.h2}>{itemName(item, lang)}</Text>
      {!!itemDescription(item, lang) && <Text style={s.text}>{itemDescription(item, lang)}</Text>}
      {item.test_only && <Text style={[s.muted, { color: COLORS.amber }]}>{translate("v3.testOnly")}</Text>}
      {why.length > 0 && <><Text style={s.label}>{translate("v3.why")}</Text>{why.map((r, i) => <Text key={i} style={s.muted}>• {r}</Text>)}</>}
      {fitt.length > 0 && <><Text style={s.label}>{translate("v3.fitt.title")}</Text>
        {fitt.map(r => <Text key={r.key} style={s.text}>{translate(`v3.fitt.${r.key}`)}: {r.value}</Text>)}</>}
      {item.category === "exercise" && pendingFitt && <Text style={s.muted}>{translate("v3.fitt.pending")}</Text>}
      {care.length > 0 && <><Text style={s.label}>{translate("v3.precautions")}</Text>{care.map((r, i) => <Text key={i} style={s.text}>• {r}</Text>)}</>}
      {stops.length > 0 && <><Text style={s.label}>{translate("v3.plan.stopCriteria")}</Text>{stops.map((r, i) => <Text key={i} style={s.text}>• {r}</Text>)}</>}
      {(item.missing_information ?? []).length > 0 && <><Text style={s.label}>{translate("v3.missingTitle")}</Text>
        {item.missing_information!.map((m, i) => <Text key={i} style={s.muted}>• {translate(dataRequestLabel(m).key, { defaultValue: m })}</Text>)}</>}
      <Text style={[s.muted, { fontSize: 11 }]}>{translate("v3.scoreMeaning")}</Text>
      <View style={[s.row, { marginTop: 6 }]}>
        <Chip label={translate("v3.feedback.accept")} active={sent === "accepted"} onPress={() => void send("accepted")} />
        <Chip label={translate("v3.feedback.done")} active={sent === "completed"} onPress={() => void send("completed")} />
        <Chip label={translate("v3.feedback.decline")} active={sent === "declined"} onPress={() => void send("declined")} />
        {[1, 2, 3, 4, 5].map(n => (
          <TouchableOpacity key={n} accessibilityLabel={translate("v3.feedback.rate", { n })} onPress={() => void send("rated", n)}>
            <Ionicons name={sent === "rated" ? "star" : "star-outline"} size={18} color={COLORS.amber} />
          </TouchableOpacity>))}
      </View>
    </Card>
  );
}

export default function RecommendationsV3Screen({ onBack, onOpenProfile }: { onBack: () => void; onOpenProfile: () => void }) {
  const { i18n } = useTranslation();
  const lang: Lang = i18n.language === "ar" ? "ar" : "en";
  const [category, setCategory] = useState<Category | "plan">("exercise");
  const [data, setData] = useState<RecommendationsResponse | null>(null);
  const [education, setEducation] = useState<EducationResponse | null>(null);
  const [plan, setPlan] = useState<PlanResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const developer = tokenHasRole("Developer");
  const [research, setResearch] = useState(developer);          // developers see the research results first

  const load = useCallback(async (refresh = false) => {
    setLoading(true); setError(null);
    // Education is independent of the clinical status: a failure or a disabled flag (404) never hides recommendations.
    void getEducationV3().then(setEducation).catch(() => setEducation(null));
    try { setData(await getRecommendationsV3(CATEGORIES, refresh)); }
    catch (e) { setError(e instanceof ApiError && e.status === 404 ? translate("v3.status.unavailable") : (e as Error).message); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const loadPlan = useCallback(async (refresh = false) => {
    setLoading(true); setError(null);
    try { setPlan(await getPlanV3(refresh)); }
    catch (e) { setError(e instanceof ApiError && e.status === 404 ? translate("v3.status.unavailable") : (e as Error).message); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { if (category === "plan" && !plan) void loadPlan(); }, [category, plan, loadPlan]);

  const current = category === "plan" ? undefined : data?.categories[category];
  const message = categoryMessageKey(current);
  const today = category === "exercise" ? directTodaySafety(data, lang) : null;
  return (
    <LocalizedView style={s.screen}>
      <Header title={translate("v3.title")} onBack={onBack} />
      <ScrollView contentContainerStyle={s.body}>
        <View style={s.row}>
          {CATEGORIES.map(c => <Chip key={c} label={translate(`v3.categories.${c}`)} active={c === category} onPress={() => setCategory(c)} />)}
          <Chip label={translate("v3.categories.plan")} active={category === "plan"} onPress={() => setCategory("plan")} />
          {developer && <Chip label={translate("v3.research.toggle")} active={research} onPress={() => setResearch(!research)} />}
        </View>
        {!!situationLine(data?.situation) && <Text style={s.muted}>{translate("v3.today.situation", { text: situationLine(data?.situation) })}</Text>}
        {loading && <ActivityIndicator color={COLORS.teal} />}
        {error && <ErrorBanner message={error} />}
        {research && category !== "plan" && <ResearchView key={category} category={category} lang={lang} />}
        {!loading && category === "plan" && plan && <PlanView data={plan} lang={lang} onRefresh={() => void loadPlan(true)} />}
        {!loading && today && today.messages.length > 0 && (
          <Card tone={today.allowed ? "default" : "notice"}>
            <Text style={s.h2}>{translate("v3.plan.todaySafetyTitle")}</Text>
            {today.messages.map((m, i) => <Text key={i} style={s.text}>• {m}</Text>)}
          </Card>)}
        {!loading && category !== "plan" && current?.release_label && <Text style={[s.muted, { color: COLORS.amber }]}>{translate("v3.plan.pilotBanner")}</Text>}
        {!loading && category !== "plan" && message && (
          <Card tone="notice">
            <View style={{ flexDirection: "row", gap: 8, alignItems: "center" }}>
              <Ionicons name={ICON[category]} size={18} color={COLORS.amber} />
              <Text style={s.h2}>{translate(message)}</Text>
            </View>
            {lang === "en" && !!current?.reason && current.status !== "withheld_test_only" && <Text style={s.muted}>{current.reason}</Text>}
            {(current?.data_requests ?? []).map((d, i) => {
              const label = dataRequestLabel(d.item);
              return <Text key={i} style={s.muted}>• {translate(label.key, { defaultValue: label.detail })}</Text>;
            })}
            {current?.status === "information_required" && <Button kind="ghost" label={translate("v3.updateProfile")} onPress={onOpenProfile} />}
          </Card>)}
        {!loading && category !== "plan" && current?.items.map(item => (
          <ItemCard key={item.id} item={item} lang={lang}
            onFeedback={async (a, rating) => { try { await sendRecommendationFeedback(item.id, a, rating); } catch (e) { setError((e as Error).message); } }} />))}
        {!loading && category !== "plan" && <EducationSection data={education?.categories[category]} lang={lang} />}
        {!!data && <Text style={s.muted}>{translate("v3.disclaimer")}</Text>}
        {!!data && <Text style={[s.muted, { fontSize: 11 }]}>{translate("v3.versions", { rules: data.clinical_rule_version, approved: data.approved_rule_count })}</Text>}
        {category !== "plan" && <Button kind="ghost" label={translate("v3.refresh")} onPress={() => void load(true)} />}
      </ScrollView>
    </LocalizedView>
  );
}
