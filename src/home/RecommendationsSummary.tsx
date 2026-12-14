// REC-12B: Home "For you" section and "Today's plan". Per category: the actual number of personalised
// recommendations returned for this user, or that category's own status (specialist sign-off, information needed,
// today's safety decision); then the top picks with a one-line reason and quick feedback, and today's plan from the
// generated plan. "View all" opens the Recommendations screen on a category. The time of computation and an explicit
// refresh are shown; the Backend recomputes only when the user's data changed (or on refresh).
import React, { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, AppState, TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useTranslation } from "react-i18next";
import { Text } from "../components/LocalizedText";
import { translate } from "../localization/core";
import { ApiError } from "../api/authApi";
import { useEvaluation, clearEvaluation } from "../api/evaluationSession";
import { CATEGORIES, getPlanV3, getRecommendationsV3, sendRecommendationFeedback, type Category, type FeedbackAction,
  type PlanResponse, type RecommendationsResponse } from "../api/v3Api";
import { itemName, reasons, type Lang } from "../v3/display";
import { categoryView, homePicks, todayMessages, updatedLine } from "../v3/experience";
import { planStatusKind, todayRows } from "../v3/plan";
import { CATEGORY_COLOR, CATEGORY_ICON } from "../v3/RecommendationCard";
import { Card, COLORS, IconButton, Pill, s, SectionHeader } from "../v3/ui";

const KIND_ICON: Record<string, string> = { meal: "nutrition-outline", exercise: "walk-outline", habit: "repeat-outline",
  wellness: "leaf-outline", sleep: "moon-outline" };

export default function RecommendationsSummary({ onOpen, onRecs }: { onOpen: (tab?: Category | "plan") => void;
  onRecs?: (r: RecommendationsResponse | null) => void }) {
  const { i18n } = useTranslation();
  const lang: Lang = i18n.language === "ar" ? "ar" : "en";
  const evaluation = useEvaluation();
  const [recs, setRecs] = useState<RecommendationsResponse | null>(null);
  const [plan, setPlan] = useState<PlanResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState<Record<string, FeedbackAction>>({});
  const mounted = useRef(true);

  const load = useCallback(async (refresh = false) => {
    if (refresh) setRefreshing(true);
    setError(null);
    try {
      const [r, p] = await Promise.all([
        getRecommendationsV3(CATEGORIES, refresh),
        getPlanV3(refresh).catch(err => (err instanceof ApiError && err.status === 404 ? null : null))]);
      if (!mounted.current) return;
      setRecs(r); setPlan(p); onRecs?.(r);
    } catch (e) { if (mounted.current) setError((e as Error).message); }
    finally { if (mounted.current) { setLoading(false); setRefreshing(false); } }
  }, [onRecs, evaluation]);

  useEffect(() => {
    mounted.current = true;
    void load();
    const sub = AppState.addEventListener("change", st => { if (st === "active") void load(); });
    const timer = setInterval(() => void load(), 15 * 60 * 1000);
    return () => { mounted.current = false; sub.remove(); clearInterval(timer); };
  }, [load]);

  const quick = async (id: string, a: FeedbackAction) => {
    try { await sendRecommendationFeedback(id, a); setSent(x => ({ ...x, [id]: a })); } catch (e) { setError((e as Error).message); }
  };

  const picks = homePicks(recs);
  const kind = planStatusKind(plan);
  const today = kind === "generated_test" || kind === "production" ? todayRows(plan!.plan, lang) : [];
  const safety = todayMessages(recs, lang);
  const updated = updatedLine(recs?.requested_at, lang);

  return (
    <View style={{ gap: 10 }}>
      {evaluation && <Card tone="notice"><Text testID="evaluation-preview-notice" style={s.text}>{lang === "ar"?'معاينة مدخلات اختبار فقط؛ النتائج غير محفوظة وليست للقرارات الصحية.':'Test-input preview only. Results are unsaved and not for health decisions.'}</Text>
        <TouchableOpacity testID="evaluation-exit" onPress={clearEvaluation}><Text style={s.label}>{lang==='ar'?'العودة إلى توصياتي':'Return to my recommendations'}</Text></TouchableOpacity></Card>}
      {!evaluation && recs?.testing_deployment && <Text style={s.caption} testID="testing-build-notice">{lang === "ar"
        ? "نسخة خاصة لاختبار مشروع التخرج. استخدم بيانات صحية للاختبار فقط؛ ليست نصيحة طبية."
        : "Private graduation testing build. Test health records only; not clinical advice."}</Text>}
      {!evaluation && Object.values(recs?.categories ?? {}).some(c=>c?.release_label==='general_lifestyle_guidance') && <Text style={s.caption}>
        {lang==='ar'?'اقتراحات عامة لنمط الحياة تراعي فحوص السلامة المسجّلة؛ وليست خطة علاجية.':'General lifestyle ideas screened against your recorded safety information; not a treatment plan.'}</Text>}
      <SectionHeader title={translate("experience.home.forYou")} subtitle={updated}
        right={<IconButton icon="refresh" label={translate("v3.refresh")} busy={refreshing} onPress={() => void load(true)} />}
        action={translate("experience.viewAll")} onAction={() => onOpen()} />
      {loading && <ActivityIndicator color={COLORS.teal} />}
      {!!error && <Text style={[s.caption, { color: COLORS.error }]}>{error}</Text>}
      {recs && (
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }} testID="home-category-grid">
          {CATEGORIES.map(c => {
            const v = categoryView(recs.categories[c], lang);
            const [bg, fg] = CATEGORY_COLOR[c];
            return (
              <TouchableOpacity key={c} accessibilityRole="button" onPress={() => onOpen(c)} testID={`home-category-${c}`}
                style={{ width: "48%", flexGrow: 1, backgroundColor: COLORS.white, borderRadius: 16, padding: 12, gap: 6,
                         borderWidth: 1, borderColor: "#EDF0EF" }}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                  <View style={{ width: 30, height: 30, borderRadius: 10, backgroundColor: bg, alignItems: "center", justifyContent: "center" }}>
                    <Ionicons name={CATEGORY_ICON[c]} size={17} color={fg} />
                  </View>
                  <Text style={[s.h3, { flex: 1 }]} numberOfLines={1}>{translate(`v3.categories.${c}`)}</Text>
                </View>
                {v.kind === "available"
                  ? <View style={{ flexDirection: "row", alignItems: "baseline", gap: 4 }}>
                      <Text style={{ fontSize: 22, fontWeight: "800", color: fg }}>{v.returned}</Text>
                      <Text style={s.caption} numberOfLines={1}>{translate("experience.home.suggestions")}</Text>
                    </View>
                  : <Pill tone={v.kind === "safety" ? "amber" : v.kind === "withheld" ? "gray" : "blue"}
                      icon={v.kind === "safety" ? "warning-outline" : v.kind === "withheld" ? "hourglass-outline" : "information-circle-outline"}
                      label={translate(`experience.home.short.${v.kind}`)} />}
                {v.kind !== "available" && <Text style={[s.caption, { fontSize: 11 }]} numberOfLines={2}>
                  {v.details[0] ?? v.headline}</Text>}
              </TouchableOpacity>);
          })}
        </View>)}
      {safety.length > 0 && (
        <Card tone="notice" style={{ paddingVertical: 10 }}>
          <View style={{ flexDirection: "row", gap: 8, alignItems: "flex-start" }}>
            <Ionicons name="shield-checkmark-outline" size={18} color={COLORS.amber} />
            <Text style={[s.caption, { flex: 1, color: COLORS.black }]} numberOfLines={3}>{safety[0]}</Text>
          </View>
        </Card>)}
      {picks.length > 0 && (
        <Card style={{ paddingVertical: 6, gap: 0 }}>
          {picks.map((item, i) => {
            const [bg, fg] = CATEGORY_COLOR[item.category];
            const why = reasons(item, lang)[0];
            return (
              <View key={item.id} style={{ flexDirection: "row", gap: 10, alignItems: "center", paddingVertical: 10,
                borderBottomWidth: i < picks.length - 1 ? 1 : 0, borderBottomColor: "#F0F2F2" }}>
                <TouchableOpacity accessibilityRole="button" onPress={() => onOpen(item.category)} style={{ flex: 1, flexDirection: "row", gap: 10, alignItems: "center" }}>
                  <View style={{ width: 34, height: 34, borderRadius: 11, backgroundColor: bg, alignItems: "center", justifyContent: "center" }}>
                    <Ionicons name={CATEGORY_ICON[item.category]} size={17} color={fg} />
                  </View>
                  <View style={{ flex: 1, gap: 1 }}>
                    <Text style={s.h3} numberOfLines={1}>{itemName(item, lang)}</Text>
                    {!!why && <Text style={s.caption} numberOfLines={1}>{why}</Text>}
                  </View>
                </TouchableOpacity>
                <TouchableOpacity accessibilityRole="button" accessibilityLabel={translate("v3.feedback.done")} hitSlop={6}
                  disabled={!!evaluation} onPress={() => void quick(item.id, "completed")}>
                  <Ionicons name={sent[item.id] === "completed" ? "checkmark-circle" : "checkmark-circle-outline"} size={24}
                    color={sent[item.id] === "completed" ? COLORS.green : COLORS.grayLight} />
                </TouchableOpacity>
              </View>);
          })}
        </Card>)}

      <SectionHeader title={translate("experience.home.todayPlan")} action={today.length ? translate("experience.viewPlan") : undefined}
        onAction={() => onOpen("plan")} />
      <Card style={{ paddingVertical: 8, gap: 0 }}>
        {today.length === 0
          ? <Text style={[s.caption, { paddingVertical: 6 }]}>{plan ? translate("experience.home.noPlanToday") : translate("experience.home.planUnavailable")}</Text>
          : today.slice(0, 5).map((r, i) => (
            <View key={i} style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 8,
              borderBottomWidth: i < Math.min(today.length, 5) - 1 ? 1 : 0, borderBottomColor: "#F0F2F2" }}>
              <Text style={[s.caption, { width: 64, fontWeight: "700", color: COLORS.tealDark }]} numberOfLines={1}>
                {translate(`experience.slots.${r.slot}`, { defaultValue: r.slot })}</Text>
              <Ionicons name={(KIND_ICON[r.kind] ?? "ellipse-outline") as any} size={16} color={COLORS.grayLight} />
              <Text style={[s.text, { flex: 1, fontSize: 13 }]} numberOfLines={1}>{r.title}</Text>
            </View>))}
        {today.length > 5 && <Text style={[s.caption, { paddingTop: 6 }]}>{translate("experience.home.more", { count: today.length - 5 })}</Text>}
      </Card>
    </View>
  );
}
