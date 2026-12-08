// Home "Today" on Agent v3 (owner requests, 29 November 2026): the same engine as the Personalized Recommendations
// screen and the Plan tab, with no fallback to the legacy daily plan.
// - Ordinary accounts: per category the v3 status in one line, any returned item (Done / Like / Not for me), today's part
//   of the plan when available, and one verified general-education statement.
// - Developer accounts on the local development stack (research testing, owner request): the actual research
//   candidates of the health-aware engine for the profile values the developer typed (top 3 per category, more on the
//   Recommendations screen) and today's part of the generated plan, under ONE research indicator. Approval counts and
//   exclusion statistics are not shown here. The developer confirms once that the profile holds fictional values; the
//   Backend enforces the role, the development environment and that confirmation.
// The local situation the context used (time period, consented weather, outdoor availability and why) is shown, and
// weather sharing reuses the existing consent flow. EXPO_PUBLIC_HOME_RECOMMENDATIONS=legacy restores the legacy list.
import React, { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, AppState, TouchableOpacity, View } from "react-native";
import { useTranslation } from "react-i18next";
import { Ionicons } from "@expo/vector-icons";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Text } from "../components/LocalizedText";
import { translate } from "../localization/core";
import { ApiError, getCurrentUser, getWeatherConsent, setWeatherConsent } from "../api/authApi";
import { rememberedWeatherConsent, rememberWeatherConsent, shareWeatherLocation, WeatherLocationError } from "../context/weather";
import { CATEGORIES, getEducationV3, getPlanV3, getRecommendationsV3, getResearchInspection, sendRecommendationFeedback,
  tokenHasRole, type Category, type EducationResponse, type FeedbackAction, type PlanResponse, type RecommendationsResponse,
  type ResearchInspection } from "../api/v3Api";
import { categoryMessageKey, itemName, reasons } from "./display";
import { educationText, planStatusKind, researchCandidateLine, situationLine, todayRows, type Lang } from "./plan";
import { Card, Chip, COLORS, s } from "./ui";

const ICON: Record<Category, keyof typeof Ionicons.glyphMap> = {
  food: "restaurant-outline", exercise: "walk-outline", daily_habits: "repeat-outline", wellness: "moon-outline" };
const KIND_OF: Record<string, Category> = { meal: "food", exercise: "exercise", habit: "daily_habits", wellness: "wellness" };
const confirmKey = () => `velora.research.fictional.${getCurrentUser()?.userId ?? "anon"}`;

export default function TodayV3({ onOpenDetails }: { onOpenDetails?: () => void }) {
  const { i18n } = useTranslation();
  const lang: Lang = i18n.language === "ar" ? "ar" : "en";
  const developer = tokenHasRole("Developer");
  const [research, setResearch] = useState<ResearchInspection | null>(null);
  const [confirmed, setConfirmed] = useState<boolean | null>(developer ? null : false);
  const [recs, setRecs] = useState<RecommendationsResponse | null>(null);
  const [plan, setPlan] = useState<PlanResponse | null>(null);
  const [edu, setEdu] = useState<EducationResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [weatherOn, setWeatherOn] = useState<boolean | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [sent, setSent] = useState<Record<string, FeedbackAction>>({});
  const lastShare = useRef(0);
  const mounted = useRef(true);

  useEffect(() => {
    if (developer) void AsyncStorage.getItem(confirmKey()).then(v => mounted.current && setConfirmed(v === "true")).catch(() => setConfirmed(false));
  }, [developer]);

  const load = useCallback(async (refresh = false) => {
    setLoading(true); setError(null);
    try {
      const consent = await getWeatherConsent().catch(() => null);
      if (mounted.current && consent) setWeatherOn(consent.weatherConsent);
      if ((consent?.weatherConsent || await rememberedWeatherConsent()) && Date.now() - lastShare.current > 15 * 60 * 1000) {
        lastShare.current = Date.now();
        await shareWeatherLocation(undefined, false).then(r => mounted.current && setWeatherOn(r.weatherConsent)).catch(() => undefined);
      }
      const [r, p, e, x] = await Promise.all([
        getRecommendationsV3(CATEGORIES, refresh),
        getPlanV3(refresh).catch(err => (err instanceof ApiError && err.status === 404 ? null : Promise.reject(err))),
        getEducationV3().catch(() => null),
        developer && confirmed ? getResearchInspection(CATEGORIES, 5, 0, false).catch(() => null) : Promise.resolve(null)]);
      if (!mounted.current) return;
      setRecs(r); setPlan(p); setEdu(e); setResearch(x);
    } catch (e) { if (mounted.current) setError((e as Error).message); }
    finally { if (mounted.current) setLoading(false); }
  }, [developer, confirmed]);

  useEffect(() => {
    mounted.current = true;
    if (confirmed === null) return;
    void load();
    const sub = AppState.addEventListener("change", st => { if (st === "active") void load(); });
    const timer = setInterval(() => void load(), 15 * 60 * 1000);      // a new time period or weather is a new context
    return () => { mounted.current = false; sub.remove(); clearInterval(timer); };
  }, [load, confirmed]);

  const confirmResearch = async () => { await AsyncStorage.setItem(confirmKey(), "true").catch(() => undefined); setConfirmed(true); };
  const toggleWeather = async () => {
    setNotice(null);
    try {
      const r = weatherOn ? await setWeatherConsent(false) : await shareWeatherLocation();
      await rememberWeatherConsent(r.weatherConsent);
      setWeatherOn(r.weatherConsent);
      setNotice(translate(r.weatherConsent ? "v3.today.weatherShared" : "recommendationUi.weatherOff"));
      lastShare.current = Date.now();
      await load(true);
    } catch (e) {
      setNotice(e instanceof WeatherLocationError ? translate(`recommendationUi.weatherErrors.${e.code}`) : (e as Error).message);
    }
  };
  const feedback = async (id: string, action: FeedbackAction) => {
    try { await sendRecommendationFeedback(id, action); setSent(x => ({ ...x, [id]: action })); }
    catch (e) { setError((e as Error).message); }
  };

  const sit = situationLine((recs as any)?.situation);
  const kind = planStatusKind(plan);
  const today = kind === "generated_test" || kind === "production" ? todayRows(plan!.plan, lang) : [];
  const researchOn = developer && confirmed === true && !!research;
  return (
    <View style={{ gap: 8 }}>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
        <Text style={s.h2}>{translate("v3.today.title")}</Text>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
          <Chip label={translate(weatherOn ? "v3.today.weatherOnChip" : "v3.today.weatherOffChip")} active={!!weatherOn} onPress={() => void toggleWeather()} />
          <TouchableOpacity accessibilityRole="button" accessibilityLabel={translate("v3.refresh")} onPress={() => void load(true)} style={{ padding: 6 }}>
            <Ionicons name="refresh" size={20} color={COLORS.teal} />
          </TouchableOpacity>
        </View>
      </View>
      {!!sit && <Text style={s.muted}>{translate("v3.today.situation", { text: sit })}</Text>}
      {!!notice && <Text style={s.muted}>{notice}</Text>}
      {developer && confirmed === false && (
        <Card tone="notice">
          <Text style={s.text}>{translate("v3.today.researchAsk")}</Text>
          <Chip label={translate("v3.research.confirm")} onPress={() => void confirmResearch()} />
        </Card>)}
      {researchOn && <Text style={[s.label, { color: COLORS.amber }]}>{translate("v3.today.researchIndicator")}</Text>}
      {loading && <ActivityIndicator color={COLORS.teal} />}
      {!!error && <Text style={[s.text, { color: COLORS.error }]}>{error}</Text>}
      {today.length > 0 && (
        <Card>
          <Text style={s.label}>{translate("v3.today.fromPlan")}</Text>
          {today.slice(0, 8).map((t, i) => <Text key={i} style={s.text}>• {t.slot}: {t.title}</Text>)}
        </Card>)}
      {recs && CATEGORIES.map(cat => {
        const c = recs.categories[cat];
        const rc = research?.categories[cat];
        const firstEdu = edu?.categories[cat]?.items?.[0];
        return (
          <Card key={cat}>
            <View style={{ flexDirection: "row", gap: 8, alignItems: "center" }}>
              <Ionicons name={ICON[cat]} size={18} color={COLORS.teal} />
              <Text style={s.h2}>{translate(`v3.categories.${cat}`)}</Text>
            </View>
            {researchOn ? (rc?.candidates ?? []).slice(0, 3).map(x => {
              const line = researchCandidateLine(x, lang);
              return (
                <View key={`${x.candidate_id}-${x.rank}`} style={{ gap: 1 }}>
                  <Text style={s.text}>{line.title}</Text>
                  {!!line.why && <Text style={[s.muted, { fontSize: 12 }]}>{line.why}</Text>}
                  {/* REC-01 (B5): feedback on research candidates (test-only items, never real patient history) */}
                  {!!x.item_id && (
                    <View style={s.row}>
                      <Chip label={translate("v3.feedback.done")} active={sent[x.item_id] === "completed"} onPress={() => void feedback(x.item_id!, "completed")} />
                      <Chip label={translate("v3.feedback.accept")} active={sent[x.item_id] === "accepted"} onPress={() => void feedback(x.item_id!, "accepted")} />
                      <Chip label={translate("v3.feedback.decline")} active={sent[x.item_id] === "declined"} onPress={() => void feedback(x.item_id!, "declined")} />
                    </View>)}
                </View>);
            }) : <>
              {(c?.items ?? []).slice(0, 3).map(item => (
                <View key={item.id} style={{ gap: 2 }}>
                  <Text style={s.text}>{itemName(item, lang)}</Text>
                  {reasons(item, lang).slice(0, 1).map((r, i) => <Text key={i} style={s.muted}>• {r}</Text>)}
                  <View style={s.row}>
                    <Chip label={translate("v3.feedback.done")} active={sent[item.id] === "completed"} onPress={() => void feedback(item.id, "completed")} />
                    <Chip label={translate("v3.feedback.accept")} active={sent[item.id] === "accepted"} onPress={() => void feedback(item.id, "accepted")} />
                    <Chip label={translate("v3.feedback.decline")} active={sent[item.id] === "declined"} onPress={() => void feedback(item.id, "declined")} />
                  </View>
                </View>))}
              {(c?.items ?? []).length === 0 && !!categoryMessageKey(c) && <Text style={[s.muted, { fontSize: 12 }]}>{translate(categoryMessageKey(c)!)}</Text>}
              {firstEdu && (() => { const e = educationText(firstEdu, lang); return (
                <Text style={[s.muted, { fontSize: 12 }]}>{translate("v3.education.title")}: {e.text}</Text>); })()}
            </>}
            {today.filter(t => KIND_OF[t.kind] === cat).length > 0 && (
              <Text style={[s.muted, { fontSize: 11 }]}>{translate("v3.today.inPlan", { n: today.filter(t => KIND_OF[t.kind] === cat).length })}</Text>)}
          </Card>);
      })}
      {onOpenDetails && (
        <TouchableOpacity accessibilityRole="button" onPress={onOpenDetails} style={{ alignSelf: "flex-start", paddingVertical: 4 }}>
          <Text style={[s.text, { color: COLORS.teal }]}>{translate("v3.today.details")}</Text>
        </TouchableOpacity>)}
    </View>
  );
}
