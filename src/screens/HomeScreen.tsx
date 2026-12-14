// REC-12B Home: a compact greeting header that clears the notch, then weather, "For you" (per-category counts,
// top picks, today's plan), the health overview from connected health data, medication reminders and upcoming
// measurements, and quick actions. Every section reads the signed-in user's real records; nothing is fictional.
// EXPO_PUBLIC_HOME_RECOMMENDATIONS=legacy still restores the legacy daily list (rollback).
import React, { useCallback, useState, useEffect } from "react";
import { ScrollView, StatusBar, StyleSheet, TouchableOpacity, View } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { Ionicons } from "@expo/vector-icons";
import { useTranslation } from "react-i18next";
import { translate } from "../localization/core";
import { Text } from "../components/LocalizedText";
import RecommendationList from "../components/RecommendationList";
import BottomNav, { type AddAction } from "../components/BottomNav";
import type { ScreenPoint } from "./OnboardingScreen";
import type { RecommendationsTab } from "./RecommendationsV3Screen";
import { getCurrentUser, type ReminderKind } from "../api/authApi";
import type { RecommendationsResponse } from "../api/v3Api";
import { getDeploymentInfo } from "../api/v3Api";
import WeatherCard from "../home/WeatherCard";
import RecommendationsSummary from "../home/RecommendationsSummary";
import HealthOverview from "../home/HealthOverview";
import UpcomingCard from "../home/UpcomingCard";
import QuickActions, { type QuickAction } from "../home/QuickActions";
import { COLORS, useTopInset } from "../v3/ui";

const HOME_LEGACY = process.env.EXPO_PUBLIC_HOME_RECOMMENDATIONS === "legacy";
const MAX_CONTENT_WIDTH = 520;
const ORIGIN: ScreenPoint = { x: 30, y: 60 };

function greetingKey(now = new Date()) {
  const h = now.getHours();
  return h < 5 ? "evening" : h < 12 ? "morning" : h < 18 ? "afternoon" : "evening";
}

export default function HomeScreen({
  onGoToProfile,
  onGoToLabResults,
  onGoToBloodPressure,
  onGoToMedication,
  onGoToExerciseSafety,
  onGoToReminders,
  onGoToRecommendationsV3,
  onOpenRecommendations,
  onGoToFoodCamera,
  onGoToHealthProfileV3,
  onGoToMyHealth,
  onGoToResearchProfiles,
  onEvaluateInputs,
}: {
  onEvaluateInputs?:()=>void;
  onGoToProfile?: (origin: ScreenPoint) => void;
  onGoToLabResults?: (origin: ScreenPoint) => void;
  onGoToBloodPressure?: (origin: ScreenPoint) => void;
  onGoToMedication?: (origin: ScreenPoint) => void;
  onGoToExerciseSafety?: (origin: ScreenPoint) => void;
  onGoToReminders?: (origin: ScreenPoint) => void;
  onGoToRecommendationsV3?: (origin: ScreenPoint) => void;
  /** Opens Recommendations on one category or the plan ("View all" and the category tiles). */
  onOpenRecommendations?: (tab?: RecommendationsTab) => void;
  onGoToFoodCamera?: (origin: ScreenPoint) => void;
  onGoToHealthProfileV3?: (origin: ScreenPoint) => void;
  onGoToMyHealth?: (origin: ScreenPoint) => void;
  /** REC-12D: fictional research profiles (shown only when the stack serves them). */
  onGoToResearchProfiles?: (origin: ScreenPoint) => void;
}) {
  const { i18n } = useTranslation();
  const lang = i18n.language === "ar" ? "ar" : "en";
  const top = useTopInset(10);
  const user = getCurrentUser();
  const firstName = (user?.fullName ?? "").trim().split(/\s+/)[0] || null;
  const [situation, setSituation] = useState<Record<string, unknown> | null>(null);
  const [recsKey, setRecsKey] = useState(0);
  const [evaluationAvailable,setEvaluationAvailable]=useState(false);
  useEffect(()=>{void getDeploymentInfo().then(x=>setEvaluationAvailable(!!x.evaluation_available)).catch(()=>setEvaluationAvailable(false));},[]);
  const onRecs = useCallback((r: RecommendationsResponse | null) => setSituation(r?.situation ?? null), []);
  const openRecs = (tab?: RecommendationsTab) =>
    onOpenRecommendations ? onOpenRecommendations(tab) : onGoToRecommendationsV3?.(ORIGIN);
  const at = (fn?: (o: ScreenPoint) => void) => (fn ? () => fn(ORIGIN) : undefined);
  const today = new Date().toLocaleDateString(lang, { weekday: "long", day: "numeric", month: "long" });

  const quick: QuickAction[] = [
    { key: "medication", icon: "medkit-outline", color: COLORS.teal, background: COLORS.tealTint, onPress: at(onGoToMedication) },
    { key: "nutrition", icon: "nutrition-outline", color: "#2F855A", background: COLORS.greenTint, onPress: onGoToRecommendationsV3 && (() => openRecs("food")) },
    { key: "exercise", icon: "walk-outline", color: COLORS.blue, background: COLORS.blueTint, onPress: onGoToRecommendationsV3 && (() => openRecs("exercise")) },
    { key: "habits", icon: "repeat-outline", color: COLORS.amber, background: COLORS.amberTint, onPress: onGoToRecommendationsV3 && (() => openRecs("daily_habits")) },
    { key: "wellness", icon: "leaf-outline", color: COLORS.purple, background: COLORS.purpleTint, onPress: onGoToRecommendationsV3 && (() => openRecs("wellness")) },
    { key: "plan", icon: "calendar-outline", color: COLORS.tealDark, background: COLORS.tealTint, onPress: onGoToRecommendationsV3 && (() => openRecs("plan")) },
    { key: "labs", icon: "flask-outline", color: COLORS.blue, background: COLORS.blueTint, onPress: at(onGoToLabResults) },
    { key: "bloodPressure", icon: "speedometer-outline", color: COLORS.red, background: COLORS.redTint, onPress: at(onGoToBloodPressure) },
    { key: "healthProfile", icon: "clipboard-outline", color: COLORS.tealDark, background: COLORS.tealTint, onPress: at(onGoToHealthProfileV3) },
    { key: "exerciseSafety", icon: "shield-checkmark-outline", color: COLORS.teal, background: COLORS.tealTint, onPress: at(onGoToExerciseSafety) },
    { key: "reminders", icon: "alarm-outline", color: COLORS.amber, background: COLORS.amberTint, onPress: at(onGoToReminders) },
  ];
  const addActions: AddAction[] = [
    { key: "meal", icon: "camera-outline", onPress: onGoToFoodCamera },
    { key: "bloodPressure", icon: "speedometer-outline", onPress: onGoToBloodPressure },
    { key: "lab", icon: "flask-outline", onPress: onGoToLabResults },
    { key: "medication", icon: "medkit-outline", onPress: onGoToMedication },
  ];
  const openKind = (kind: ReminderKind) => (kind === "blood_pressure" ? onGoToBloodPressure : onGoToLabResults)?.(ORIGIN);

  return (
    <View style={styles.outer}>
      <StatusBar barStyle="light-content" />
      <View style={styles.column}>
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scrollContent}>
          <LinearGradient colors={[COLORS.gradientStart, COLORS.gradientEnd]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}
            style={[styles.header, { paddingTop: top }]}>
            <View style={styles.headerRow}>
              <TouchableOpacity testID="home-avatar" accessibilityRole="button" accessibilityLabel={translate("screens.BottomNav.profile")}
                onPress={at(onGoToProfile)} style={styles.avatar}>
                {firstName ? <Text style={styles.avatarText}>{firstName.charAt(0).toUpperCase()}</Text>
                  : <Ionicons name="person" size={20} color={COLORS.teal} />}
              </TouchableOpacity>
              <View testID="home-greeting" style={{ flex: 1 }}>
                <Text style={styles.greeting} numberOfLines={1}>
                  {firstName ? translate(`experience.home.greeting.${greetingKey()}`, { name: firstName })
                    : translate(`experience.home.greetingNoName.${greetingKey()}`)}</Text>
                <Text style={styles.date} numberOfLines={1}>{today}</Text>
              </View>
              {onGoToReminders && (
                <TouchableOpacity accessibilityRole="button" accessibilityLabel={translate("reminders.title")} style={styles.headerButton}
                  onPress={at(onGoToReminders)}>
                  <Ionicons name="notifications-outline" size={19} color={COLORS.white} />
                </TouchableOpacity>)}
            </View>
          </LinearGradient>

          <View style={styles.body}>
            {evaluationAvailable && onEvaluateInputs && <TouchableOpacity testID="home-evaluate-inputs" accessibilityRole="button" onPress={onEvaluateInputs}
              style={{padding:12,borderRadius:14,backgroundColor:'#E3F7F1'}}><Text style={{textAlign:lang==='ar'?'right':'left',color:COLORS.tealDark,fontWeight:'700'}}>
                {lang==='ar'?'تقييم مدخلات اختبار دون تعديل ملفي':'Evaluate test inputs without changing my profile'}</Text></TouchableOpacity>}
            <WeatherCard situation={situation} onChanged={() => setRecsKey(k => k + 1)} />
            {HOME_LEGACY ? <RecommendationList />
              : onGoToRecommendationsV3 && <RecommendationsSummary key={recsKey} onOpen={tab => openRecs(tab)} onRecs={onRecs} />}
            {onGoToMyHealth && <HealthOverview onOpen={() => onGoToMyHealth(ORIGIN)} />}
            <UpcomingCard onOpenReminders={() => onGoToReminders?.(ORIGIN)} onOpenKind={openKind} />
            <QuickActions actions={quick} />
          </View>
        </ScrollView>
        <BottomNav
          activeKey="home"
          addActions={addActions}
          onNavigate={(key, origin) => {
            if (key === "profile") onGoToProfile?.(origin);
            if (key === "plan") onOpenRecommendations ? onOpenRecommendations() : onGoToRecommendationsV3?.(origin);
            if (key === "add") onGoToFoodCamera?.(origin);
            if (key === "progress") onGoToMyHealth?.(origin);
          }}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  outer: { flex: 1, backgroundColor: COLORS.background },
  column: { flex: 1, width: "100%", maxWidth: MAX_CONTENT_WIDTH, alignSelf: "center" },
  scrollContent: { paddingBottom: 28 },
  header: { paddingBottom: 18, paddingHorizontal: 18, borderBottomLeftRadius: 24, borderBottomRightRadius: 24 },
  headerRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  avatar: { width: 42, height: 42, borderRadius: 21, backgroundColor: COLORS.white, alignItems: "center", justifyContent: "center" },
  avatarText: { fontSize: 18, fontWeight: "800", color: COLORS.teal },
  greeting: { fontSize: 17, fontWeight: "700", color: COLORS.white },
  date: { marginTop: 2, fontSize: 12.5, color: "rgba(255,255,255,0.88)" },
  headerButton: { width: 38, height: 38, borderRadius: 19, backgroundColor: "rgba(255,255,255,0.2)", alignItems: "center", justifyContent: "center" },
  body: { paddingHorizontal: 16, paddingTop: 16, gap: 22 },
});
