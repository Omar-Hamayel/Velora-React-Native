// Home "Today" on Agent v3 (owner request, 29 November 2026): the same engine as the Personalized Recommendations
// screen and the Plan tab. Per category it shows the v3 status with its reason, any recommendation the engine returned
// (with explanations and Done / Like / Not for me feedback), today's part of the generated plan when one is available,
// and one verified general-education statement. Nothing falls back to the legacy daily plan: a withheld category says
// why. The local situation the context used (time period, consented weather, outdoor availability) is shown, and
// weather sharing reuses the existing consent flow. EXPO_PUBLIC_HOME_RECOMMENDATIONS=legacy restores the legacy list.
import React, { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, AppState, TouchableOpacity, View } from "react-native";
import { useTranslation } from "react-i18next";
import { Ionicons } from "@expo/vector-icons";
import { Text } from "../components/LocalizedText";
import { translate } from "../localization/core";
import { ApiError, getWeatherConsent, setWeatherConsent } from "../api/authApi";
import { rememberedWeatherConsent, rememberWeatherConsent, shareWeatherLocation, WeatherLocationError } from "../context/weather";
import { CATEGORIES, getEducationV3, getPlanV3, getRecommendationsV3, sendRecommendationFeedback, type Category,
  type EducationResponse, type FeedbackAction, type PlanResponse, type RecommendationsResponse } from "../api/v3Api";
import { categoryMessageKey, itemName, reasons } from "./display";
import { educationText, planStatusKind, situationLine, todayRows, type Lang } from "./plan";
import { Button, Card, Chip, COLORS, s } from "./ui";

const ICON: Record<Category, keyof typeof Ionicons.glyphMap> = {
  food: "restaurant-outline", exercise: "walk-outline", daily_habits: "repeat-outline", wellness: "moon-outline" };
const KIND_OF: Record<string, Category> = { meal: "food", exercise: "exercise", habit: "daily_habits", wellness: "wellness" };


export default function TodayV3({ onOpenDetails }: { onOpenDetails?: () => void }) {
  const { i18n } = useTranslation();
  const lang: Lang = i18n.language === "ar" ? "ar" : "en";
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

  const load = useCallback(async (refresh = false) => {
    setLoading(true); setError(null);
    try {
      const consent = await getWeatherConsent().catch(() => null);
      if (mounted.current && consent) setWeatherOn(consent.weatherConsent);
      if ((consent?.weatherConsent || await rememberedWeatherConsent()) && Date.now() - lastShare.current > 15 * 60 * 1000) {
        lastShare.current = Date.now();
        await shareWeatherLocation(undefined, false).then(r => mounted.current && setWeatherOn(r.weatherConsent)).catch(() => undefined);
      }
      const [r, p, e] = await Promise.all([
        getRecommendationsV3(CATEGORIES, refresh),
        getPlanV3(refresh).catch(err => (err instanceof ApiError && err.status === 404 ? null : Promise.reject(err))),
        getEducationV3().catch(() => null)]);
      if (!mounted.current) return;
      setRecs(r); setPlan(p); setEdu(e);
    } catch (e) { if (mounted.current) setError((e as Error).message); }
    finally { if (mounted.current) setLoading(false); }
  }, []);

  useEffect(() => {
    mounted.current = true; void load();
    const sub = AppState.addEventListener("change", st => { if (st === "active") void load(); });
    const timer = setInterval(() => void load(), 15 * 60 * 1000);      // a new time period or weather is a new context
    return () => { mounted.current = false; sub.remove(); clearInterval(timer); };
  }, [load]);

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
  const today = kind === "generated_test" ? todayRows(plan!.plan, lang) : [];
  return (
    <View style={{ gap: 10 }}>
      <View style={[s.row, { alignItems: "center", justifyContent: "space-between" }]}>
        <Text style={s.h2}>{translate("v3.today.title")}</Text>
        <Chip label={translate(weatherOn ? "v3.today.weatherOnChip" : "v3.today.weatherOffChip")} active={!!weatherOn} onPress={() => void toggleWeather()} />
      </View>
      {!!sit && <Text style={s.muted}>{translate("v3.today.situation", { text: sit })}</Text>}
      {!!notice && <Text style={s.muted}>{notice}</Text>}
      {loading && <ActivityIndicator color={COLORS.teal} />}
      {!!error && <Text style={[s.text, { color: COLORS.error }]}>{error}</Text>}
      {kind === "generated_test" && today.length > 0 && (
        <Card tone="notice">
          <Text style={[s.label, { color: COLORS.amber }]}>{translate("v3.plan.testBanner")}</Text>
          {today.map((t, i) => <Text key={i} style={s.text}>• {t.slot}: {t.title}</Text>)}
        </Card>)}
      {recs && CATEGORIES.map(cat => {
        const c = recs.categories[cat];
        const msg = categoryMessageKey(c);
        const firstEdu = edu?.categories[cat]?.items?.[0];
        const planItems = today.filter(t => KIND_OF[t.kind] === cat).length;
        return (
          <Card key={cat}>
            <View style={{ flexDirection: "row", gap: 8, alignItems: "center" }}>
              <Ionicons name={ICON[cat]} size={18} color={COLORS.teal} />
              <Text style={s.h2}>{translate(`v3.categories.${cat}`)}</Text>
            </View>
            {(c?.items ?? []).slice(0, 3).map(item => (
              <View key={item.id} style={{ gap: 2, marginTop: 4 }}>
                <Text style={s.text}>{itemName(item, lang)}</Text>
                {item.test_only && <Text style={[s.muted, { color: COLORS.amber }]}>{translate("v3.testOnly")}</Text>}
                {reasons(item, lang).slice(0, 2).map((r, i) => <Text key={i} style={s.muted}>• {r}</Text>)}
                <View style={[s.row, { marginTop: 2 }]}>
                  <Chip label={translate("v3.feedback.done")} active={sent[item.id] === "completed"} onPress={() => void feedback(item.id, "completed")} />
                  <Chip label={translate("v3.feedback.accept")} active={sent[item.id] === "accepted"} onPress={() => void feedback(item.id, "accepted")} />
                  <Chip label={translate("v3.feedback.decline")} active={sent[item.id] === "declined"} onPress={() => void feedback(item.id, "declined")} />
                </View>
              </View>))}
            {!!msg && <Text style={s.muted}>{translate(msg)}</Text>}
            {planItems > 0 && <Text style={s.muted}>{translate("v3.today.inPlan", { n: planItems })}</Text>}
            {firstEdu && (() => { const e = educationText(firstEdu, lang); return (
              <View style={{ marginTop: 4, gap: 2 }}>
                <Text style={s.label}>{translate("v3.education.title")}</Text>
                <Text style={s.text}>{e.text}</Text>
                {e.englishOnly && <Text style={[s.muted, { fontSize: 11 }]}>{translate("v3.education.englishOnly")}</Text>}
                {!!e.population && <Text style={[s.muted, { fontSize: 11 }]}>{translate("v3.education.population", { population: e.population })}</Text>}
                {e.translationPending && <Text style={[s.muted, { fontSize: 11 }]}>{translate("v3.education.translationPending")}</Text>}
                <Text style={[s.muted, { fontSize: 11 }]}>{lang === "ar" ? firstEdu.presentation.ar : firstEdu.presentation.en}</Text>
              </View>); })()}
          </Card>);
      })}
      {recs && <Text style={[s.muted, { fontSize: 11 }]}>{translate("v3.today.engine", { rules: recs.clinical_rule_version, approved: recs.approved_rule_count })}</Text>}
      <View style={s.row}>
        {onOpenDetails && <Button kind="ghost" label={translate("v3.today.details")} onPress={onOpenDetails} />}
        <TouchableOpacity onPress={() => void load(true)} accessibilityRole="button"><Text style={[s.muted, { color: COLORS.teal }]}>{translate("v3.refresh")}</Text></TouchableOpacity>
      </View>
    </View>
  );
}
