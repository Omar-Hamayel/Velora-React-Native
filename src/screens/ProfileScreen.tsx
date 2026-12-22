// The account page: who is signed in, the way into the Health Profile and the health records, and the app settings.
// REC18: health answers are viewed and edited in one place only, the Health Profile; this page had a second form for the
// same height, weight and activity, which could show or save older values.
import React, { useEffect, useState } from "react";
import { ActivityIndicator, ScrollView, StatusBar, StyleSheet, TouchableOpacity, View } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { Ionicons } from "@expo/vector-icons";
import { i18n, translate } from "../localization/core";
import { Text } from "../components/LocalizedText";
import LanguageSelector from "../components/LanguageSelector";
import BottomNav from "../components/BottomNav";
import type { ScreenPoint } from "./OnboardingScreen";
import { clearSession, getCurrentUser, getUserHealthProfile, type UserHealthProfileRecord } from "../api/authApi";
import { isoToDdmmyyyy } from "../components/dateText";
import { dateLabel } from "../v3/timing";
import { presentationLabel } from "../localization/presentation";
import { Card, COLORS, s, SectionHeader, useTopInset, type IconName } from "../v3/ui";
import { Fact, LinkRow } from "../profile/parts";

type Go = (origin: ScreenPoint) => void;
export default function ProfileScreen({ onGoToHome, onGoToLabResults, onGoToBloodPressure, onGoToMedication, onGoToExerciseSafety, onGoToReminders, onLogout, onGoToMyHealth,
  onGoToRecommendationsV3, onGoToFoodCamera, onGoToHealthProfile }: {
  onGoToHome?: Go; onGoToLabResults?: Go; onGoToBloodPressure?: Go; onGoToMedication?: Go; onGoToReminders?: Go; onLogout?: () => void; onGoToMyHealth?: Go;
  /** Passed when EXERCISE_SAFETY_CHECK_ENABLED is true (on in the normal app since REC13B-W). */
  onGoToExerciseSafety?: Go; onGoToRecommendationsV3?: Go; onGoToFoodCamera?: Go; onGoToHealthProfile?: Go }) {
  const user = getCurrentUser(), lang = i18n.language === "ar" ? "ar" : "en", topInset = useTopInset(10);
  const [body, setBody] = useState<UserHealthProfileRecord | null>(null);
  const [leaving, setLeaving] = useState(false);
  useEffect(() => { let on = true; void getUserHealthProfile().then(r => on && setBody(r)).catch(() => undefined); return () => { on = false; }; }, []);

  const logout = async () => { if (leaving) return; setLeaving(true); await clearSession(); setLeaving(false); onLogout?.(); };
  const at: ScreenPoint = { x: 30, y: 200 };
  const row = (icon: IconName, title: string, go: Go | undefined, value?: string, testID?: string) => go && <LinkRow key={title} testID={testID} icon={icon} title={title} value={value} onPress={() => go(at)} />;
  const unit = (u: string) => presentationLabel("unit", u, lang);

  return (
    <View style={styles.outer} testID="profile-screen">
      <StatusBar barStyle="light-content" />
      <View style={styles.column}>
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 36 }}>
          <LinearGradient colors={["#0DB9AB", "#56BB54"]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={[styles.header, { paddingTop: topInset }]}>
            <View style={styles.avatar}><Ionicons name="person" size={32} color={COLORS.teal} /></View>
            <Text style={styles.name}>{user?.fullName || "—"}</Text>
            <Text style={styles.email}>{user?.email || ""}</Text>
          </LinearGradient>
          <View style={styles.body}>
            <Card>
              {row("clipboard-outline", translate("rec18.profile.title"), onGoToHealthProfile, body ? [`${body.heightCm} ${unit("cm")}`, `${body.weightKg} ${unit("kg")}`].join(" · ")
                : translate("rec18.profile.intro"), "profile-open-health")}
              {!!user?.gender && <Fact label={translate("screens.Profile.gender")} value={translate(`enums.${user.gender === "male" ? "Male" : "Female"}`)} />}
              {!!user?.dateOfBirth && <Fact label={translate("screens.Profile.dateOfBirth")} value={dateLabel(isoToDdmmyyyy(user.dateOfBirth), lang)} />}
            </Card>
            <SectionHeader title={translate("screens.Profile.healthRecords")} />
            <Card>
              {row("flask-outline", translate("screens.Profile.labResults"), onGoToLabResults, undefined, "profile-labs")}
              {row("heart-outline", translate("screens.Profile.bloodPressure"), onGoToBloodPressure, undefined, "profile-bp")}
              {row("medkit-outline", translate("rec18.med.title"), onGoToMedication, undefined, "profile-medication")}
              {row("alarm-outline", translate("reminders.appointments"), onGoToReminders, undefined, "profile-reminders")}
              {row("shield-checkmark-outline", translate("screens.ExerciseSafety.healthRecordsRow"), onGoToExerciseSafety)}
              {row("watch-outline", translate("wearables.homeEntry"), onGoToMyHealth)}
            </Card>
            <SectionHeader title={translate("screens.Profile.settings")} />
            <Card><LanguageSelector />{row("notifications-outline", translate("screens.Profile.notifications"), onGoToReminders)}</Card>
            <TouchableOpacity accessibilityRole="button" testID="profile-logout" style={styles.logout} onPress={() => void logout()} disabled={leaving}>
              {leaving ? <ActivityIndicator color={COLORS.gray} /> : <><Ionicons name="log-out-outline" size={18} color={COLORS.gray} /><Text style={styles.logoutText}>{translate("screens.Profile.logOut")}</Text></>}
            </TouchableOpacity>
          </View>
        </ScrollView>
        <BottomNav activeKey="profile" bottomInset={10}
          addActions={[{ key: "meal", icon: "camera-outline", onPress: onGoToFoodCamera }, { key: "bloodPressure", icon: "speedometer-outline", onPress: onGoToBloodPressure },
            { key: "lab", icon: "flask-outline", onPress: onGoToLabResults }, { key: "medication", icon: "medkit-outline", onPress: onGoToMedication }]}
          onNavigate={(key, origin) => { if (key === "home") onGoToHome?.(origin); if (key === "plan") onGoToRecommendationsV3?.(origin); if (key === "progress") onGoToMyHealth?.(origin); }} />
      </View>
    </View>);
}

const styles = StyleSheet.create({
  outer: { flex: 1, backgroundColor: COLORS.background }, column: { flex: 1, width: "100%", maxWidth: 430, alignSelf: "center" },
  header: { paddingBottom: 26, paddingHorizontal: 20, alignItems: "center", borderBottomLeftRadius: 28, borderBottomRightRadius: 28 },
  avatar: { width: 72, height: 72, borderRadius: 36, backgroundColor: COLORS.white, alignItems: "center", justifyContent: "center" },
  name: { width: "100%", textAlign: "center", marginTop: 12, fontSize: 19, fontWeight: "700", color: COLORS.white },
  email: { width: "100%", textAlign: "center", marginTop: 3, fontSize: 12.5, color: "rgba(255,255,255,0.9)" },
  body: { padding: 20, gap: 14 },
  logout: { minHeight: 48, flexDirection: "row", gap: 8, alignItems: "center", justifyContent: "center", borderRadius: 15, borderWidth: 1.5, borderColor: COLORS.border, backgroundColor: COLORS.white },
  logoutText: { fontSize: 13.5, fontWeight: "700", color: COLORS.gray },
});
