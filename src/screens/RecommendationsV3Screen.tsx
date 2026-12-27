// Personalised recommendations in four categories from the v3 engine (STEP 5E), redesigned for REC-12B:
// - category tabs with the actual number of recommendations returned for this user;
// - per category its own status and reasons (specialist sign-off, missing information, today's safety decision), the
//   returned count out of the eligible candidates (never the catalog size), and full recommendation cards;
// - the time the recommendations were computed and an explicit refresh (recomputes from the current health record);
// - the generated plan and the user's activity history as further tabs;
// - verified general education only when a category has no personalised item (no generic paragraphs otherwise).
// Developer research views moved to Profile > Developer settings.
import React, { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, RefreshControl, ScrollView, View } from "react-native";
import { useTranslation } from "react-i18next";
import { Text } from "../components/LocalizedText";
import LocalizedView from "../components/LocalizedView";
import ErrorBanner from "../components/ErrorBanner";
import { translate } from "../localization/core";
import { arabicDisplayText } from "../localization/catalogArabic";
import { rec13fCatalogText } from "../localization/rec13fCatalog";
import { userFacingText } from "../localization/technicalText";
import { useMeasurementsChanged } from "../wearables/useMeasurementsChanged";
import { ApiError } from "../api/authApi";
import { CATEGORIES, getEducationV3, getFeedbackHistoryV3, getPlanV3, getRecommendationsV3, latestFeedback, sendRecommendationFeedback,
  type Category, type EducationResponse, type FeedbackAction, type FeedbackEntry, type PlanResponse, type RecommendationItem,
  type RecommendationsResponse } from "../api/v3Api";
import EducationSection from "../v3/EducationSection";
import PlanView from "../v3/PlanView";
import RecommendationBoard from "../v3/RecommendationBoard";
import { CATEGORY_ICON } from "../v3/RecommendationCard";
import { situationLine, type MissingField } from "../v3/plan";
import { categoryCounts, updatedLine } from "../v3/experience";
import type { Lang } from "../v3/display";
import { planWait, planWaitText } from "../v3/generation";
import { Button, Card, Chip, COLORS, Header, IconButton, s } from "../v3/ui";

export type RecommendationsTab = Category | "plan" | "activity";

/** REC-10: completed, accepted, declined and rated recommendations, from the server, newest first. */
function ActivityList({ entries, lang }: { entries: FeedbackEntry[] | null; lang: Lang }) {
  if (entries === null) return <Text style={s.muted}>{translate("v3.activity.unavailable")}</Text>;
  if (entries.length === 0) return <Card><Text style={s.text}>{translate("v3.activity.empty")}</Text></Card>;
  return (
    <Card>
      <Text style={s.h2}>{translate("v3.activity.title")}</Text>
      {entries.map((e, i) => (
        <View key={`${e.item_id}-${e.recorded_at}-${i}`} style={{ gap: 1, marginTop: 6 }}>
          <Text style={s.text}>{userFacingText(lang === "ar" ? arabicDisplayText(rec13fCatalogText(e.name_en, e.name_ar, lang) ?? "") : e.name_en)}</Text>
          <Text style={s.muted}>{translate(`v3.categories.${e.category}`)} · {translate(`v3.activity.actions.${e.action}`,
            { n: e.rating ?? "" })} · {new Date(e.recorded_at).toLocaleString(lang)}</Text>
        </View>))}
    </Card>);
}

export default function RecommendationsV3Screen({ onBack, onOpenProfile, initialTab, updating }: { onBack: () => void;
  onOpenProfile: (focus?: MissingField, tab?: RecommendationsTab | null) => void; initialTab?: RecommendationsTab | null; updating?: boolean }) {
  const { i18n } = useTranslation();
  const lang: Lang = i18n.language === "ar" ? "ar" : "en";
  const [tab, setTab] = useState<RecommendationsTab | null>(initialTab ?? null);
  const [activity, setActivity] = useState<FeedbackEntry[] | null>(null);
  const [data, setData] = useState<RecommendationsResponse | null>(null);
  const [education, setEducation] = useState<EducationResponse | null>(null);
  const [plan, setPlan] = useState<PlanResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [planLoading, setPlanLoading] = useState(false);

  const load = useCallback(async (refresh = false) => {
    if (refresh) setRefreshing(true); else setLoading(true);
    setError(null);
    // Education is independent of the clinical status: a failure or a disabled flag (404) never hides recommendations.
    void getEducationV3().then(setEducation).catch(() => setEducation(null));
    void getFeedbackHistoryV3().then(r => setActivity(r.feedback)).catch(() => setActivity(null));
    try {
      const r = await getRecommendationsV3(CATEGORIES, refresh);
      setData(r);
      // open the first category with recommendations unless the caller chose one
      setTab(t => t ?? (CATEGORIES.find(c => (r.categories[c]?.items ?? []).length > 0) ?? "daily_habits"));
    } catch (e) { setError(e instanceof ApiError && e.status === 404 ? translate("v3.status.unavailable") : (e as Error).message); }
    finally { setLoading(false); setRefreshing(false); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  // REC19-B: the plan has its own loading state, so the lists stay usable while it is made. Only the newest request may show its result.
  const planRequest = useRef(0), planAsked = useRef(false);
  useEffect(() => () => { planRequest.current++; planAsked.current = false; }, []);
  const loadPlan = useCallback(async (refresh = false) => {
    const mine = ++planRequest.current;
    setPlanLoading(true); setPlan(null); setError(null);
    try {
      const p = await getPlanV3(refresh, state => { if (mine !== planRequest.current) return false; setPlan(state); });
      if (mine === planRequest.current) setPlan(p);
    } catch (e) { if (mine === planRequest.current) setError(e instanceof ApiError && e.status === 404 ? translate("v3.status.unavailable") : (e as Error).message); }
    finally { if (mine === planRequest.current) setPlanLoading(false); }
  }, []);
  // REC18: coming back after saving a requested value needs no forced generation: the changed record has a new fingerprint,
  // so the server computes once and every other reader of the same record gets that result.
  useEffect(() => { if (tab === "plan" && !planAsked.current) { planAsked.current = true; void loadPlan(); } }, [tab, loadPlan]);
  // REC13B-W: synchronised measurements that changed the recommendation context reload this screen's content.
  useMeasurementsChanged(() => { void load(); if (plan) void loadPlan(); });

  const marks: Record<string, FeedbackAction> = Object.fromEntries(
    Object.entries(latestFeedback(activity ?? [])).map(([k, v]) => [k, v.action as FeedbackAction]));
  const feedback = async (item: RecommendationItem, a: FeedbackAction, rating?: number) => {
    try {
      await sendRecommendationFeedback(item.id, a, rating);
      setActivity(list => [{ item_id: item.id, category: item.category, candidate_id: item.candidate_id, name_en: item.name_en,
        name_ar: item.name_ar, action: a, rating: rating ?? null, recorded_at: new Date().toISOString() }, ...(list ?? [])]);
      return true;
    } catch (e) { setError((e as Error).message); return false; }
  };
  const wait = planWait(plan?.status, plan?.generation);
  const counts = categoryCounts(data);
  const updated = updatedLine(data?.requested_at, lang);
  const sit = situationLine(data?.situation);
  const isCategory = tab !== null && tab !== "plan" && tab !== "activity";
  return (
    <LocalizedView style={s.screen}>
      <Header title={translate("v3.title")} onBack={onBack}
        right={<IconButton icon="refresh" label={translate("v3.refresh")} busy={refreshing}
          onPress={() => tab === "plan" ? void loadPlan(true) : void load(true)} />} />
      <ScrollView contentContainerStyle={s.body}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void load(true)} tintColor={COLORS.teal} />}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingVertical: 2 }}>
          {CATEGORIES.map(c => <Chip key={c} icon={CATEGORY_ICON[c]} label={translate(`v3.categories.${c}`)} active={c === tab}
            count={data ? counts[c] ?? 0 : null} onPress={() => setTab(c)} />)}
          <Chip testID="recommendations-plan-tab" icon="calendar-outline" label={translate("v3.categories.plan")} active={tab === "plan"} onPress={() => setTab("plan")} />
          <Chip icon="time-outline" label={translate("v3.activity.tab")} active={tab === "activity"} onPress={() => setTab("activity")} />
        </ScrollView>
        {(!!updated || !!sit) && (
          <Text style={s.caption} testID="recommendations-updated">{[updated, data?.cached ? translate("experience.cachedNote") : null, sit]
            .filter(Boolean).join(" · ")}</Text>)}
        {tab === "plan" && (planLoading || !!wait) && <Card><View style={{ gap: 8, paddingVertical: 4 }}>
          {planLoading && <ActivityIndicator color={COLORS.teal} accessibilityLabel={translate("common.loading")} />}
          {!!wait && <Text testID={`plan-generation-${wait}`} style={[s.text, { textAlign: "center" }]}>{planWaitText(wait)}</Text>}
          {!planLoading && <Button kind="ghost" icon="refresh-outline" label={translate("common.retry")} onPress={() => void loadPlan(true)} />}</View></Card>}
        {loading && tab !== "plan" && <View style={{ gap: 8, paddingVertical: 12 }}><ActivityIndicator color={COLORS.teal} accessibilityLabel={translate("common.loading")} />
          {updating && <Text testID="recommendations-updating" style={[s.caption, { textAlign: "center" }]}>{translate("rec18.missing.updating")}</Text>}</View>}
        {error && <ErrorBanner message={error} />}
        {tab === "activity" && <ActivityList entries={activity} lang={lang} />}
        {tab === "plan" && plan && !wait && <PlanView data={plan} lang={lang} onRefresh={() => void loadPlan(true)} onOpenProfile={f => onOpenProfile(f, "plan")} />}
        {!loading && isCategory && data && (
          <RecommendationBoard data={data} category={tab as Category} lang={lang} marks={marks} onFeedback={feedback}
            onOpenProfile={f => onOpenProfile(f, tab)} />)}
        {!loading && isCategory && data && (data.categories[tab as Category]?.items ?? []).length === 0 &&
          <EducationSection data={education?.categories[tab as Category]} lang={lang} />}
        {!!data && <Text style={s.caption}>{translate("v3.disclaimer")}</Text>}
      </ScrollView>
    </LocalizedView>
  );
}
