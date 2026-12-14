// REC-12B: medication reminders and upcoming measurements on Home, from the user's saved reminder schedules. Due
// measurements (not yet recorded today) come first, then the next scheduled reminders in the next 24 hours. Nothing is
// shown when the user has no reminders; a single action opens the reminder settings.
import React, { useEffect, useState } from "react";
import { AppState, TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useTranslation } from "react-i18next";
import { Text } from "../components/LocalizedText";
import { translate } from "../localization/core";
import type { ReminderKind } from "../api/authApi";
import { upcomingRows, type Row } from "./upcoming";
import { refreshDeviceReminders, subscribeReminders } from "../reminders/sync";
import { Card, COLORS, s, SectionHeader, type IconName } from "../v3/ui";

const KIND_ICON: Record<ReminderKind, IconName> = { medication: "medkit-outline", blood_pressure: "speedometer-outline",
  glucose: "water-outline", lab: "flask-outline" };

export default function UpcomingCard({ onOpenReminders, onOpenKind }: { onOpenReminders: () => void; onOpenKind: (kind: ReminderKind) => void }) {
  const { i18n } = useTranslation();
  const lang = i18n.language === "ar" ? "ar" : "en";
  const [rows, setRows] = useState<Row[] | null>(null);

  useEffect(() => {
    let mounted = true;
    const refresh = async () => {
      try {
        const data = await refreshDeviceReminders();
        if (data && mounted) setRows(upcomingRows(data.rows, data.history, data.medications, new Date(), lang));
      } catch { /* Reminders are optional; Home never blocks on them. */ }
    };
    void refresh();
    const unsubscribe = subscribeReminders(() => void refresh());
    const sub = AppState.addEventListener("change", st => { if (st === "active") void refresh(); });
    const timer = setInterval(() => { if (AppState.currentState === "active") void refresh(); }, 5 * 60 * 1000);
    return () => { mounted = false; unsubscribe(); sub.remove(); clearInterval(timer); };
  }, [lang]);

  return (
    <View style={{ gap: 10 }} testID="home-upcoming">
      <SectionHeader title={translate("experience.home.upcoming")} action={translate("experience.home.manage")} onAction={onOpenReminders} />
      <Card style={{ paddingVertical: 8, gap: 0 }}>
        {rows === null || rows.length === 0
          ? <Text style={[s.caption, { paddingVertical: 6 }]}>{rows === null ? translate("experience.home.loading") : translate("experience.home.noUpcoming")}</Text>
          : rows.map((r, i) => (
            <TouchableOpacity key={r.key} accessibilityRole="button" onPress={() => r.kind === "medication" ? onOpenReminders() : onOpenKind(r.kind)}
              style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 9,
                borderBottomWidth: i < rows.length - 1 ? 1 : 0, borderBottomColor: "#F0F2F2" }}>
              <View style={{ width: 32, height: 32, borderRadius: 10, alignItems: "center", justifyContent: "center",
                backgroundColor: r.due ? COLORS.amberTint : COLORS.tealTint }}>
                <Ionicons name={KIND_ICON[r.kind]} size={16} color={r.due ? COLORS.amber : COLORS.teal} />
              </View>
              <Text style={[s.text, { flex: 1, fontSize: 13.5 }]} numberOfLines={1}>{r.title}</Text>
              <Text style={[s.caption, { fontWeight: "700", color: r.due ? COLORS.amber : COLORS.tealDark }]}>{r.when}</Text>
            </TouchableOpacity>))}
      </Card>
    </View>
  );
}
