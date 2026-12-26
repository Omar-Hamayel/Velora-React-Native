// REC19: optional import after registration. When a connected app holds a newer weight than the Health Profile, the user sees
// both values with source and date and accepts, corrects or keeps their own. Nothing is copied without that answer.
import React, { useEffect, useState } from "react";
import { View } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useTranslation } from "react-i18next";
import { Text } from "../components/LocalizedText";
import { translate } from "../localization/core";
import { getCurrentUser, getUserHealthProfile, patchUserHealthProfile } from "../api/authApi";
import { latest, type Overview } from "../wearables/useHealthOverview";
import { sourceAppName } from "../wearables/sourceName";
import { Button, Card, COLORS, s } from "../v3/ui";
import { importOffer } from "./view";

const t = (k: string, o?: Record<string, unknown>) => translate("rec19." + k, o);
const KEY = () => `velora.weightImport.answered.${getCurrentUser()?.userId ?? ""}`;

export default function WeightImport({ overview, onChanged, onEnter }: { overview: Overview | null; onChanged: () => void; onEnter?: () => void }) {
  const lang = useTranslation().i18n.language === "ar" ? "ar" : "en";
  const [profile, setProfile] = useState<number | null>(null);
  const [answered, setAnswered] = useState<string | null | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const w = latest(overview, "weight");
  useEffect(() => {
    if (!w) return;
    let on = true;
    void Promise.all([getUserHealthProfile().catch(() => null), AsyncStorage.getItem(KEY()).catch(() => null)]).then(([p, a]) => { if (on) { setProfile(p?.weightKg ?? null); setAnswered(a); } });
    return () => { on = false; };
  }, [w?.end, w?.value]);
  const offer = answered === undefined ? null : importOffer(w, profile, answered);
  if (!offer) return message ? <Card tone="soft"><Text style={s.text}>{message}</Text></Card> : null;
  const kg = (v: number) => t("kg", { value: v.toLocaleString(lang, { maximumFractionDigits: 1 }) });
  const answer = async (accept: boolean) => {
    setBusy(true); setMessage(null);
    try {
      if (accept) await patchUserHealthProfile({ weightKg: offer.value });
      await AsyncStorage.setItem(KEY(), offer.id).catch(() => undefined);
      setAnswered(offer.id);
      if (accept) { setProfile(offer.value); setMessage(t("import.done")); onChanged(); }
    } catch (e) { setMessage((e as Error).message); } finally { setBusy(false); }
  };
  return (
    <Card tone="soft">
      <View testID="weight-import" style={{ gap: 6 }}>
        <Text style={s.h3}>{t("import.title", { source: sourceAppName(w!.source) })}</Text>
        <Text style={s.caption}>{t("import.text", { old: kg(profile!), value: kg(offer.value), date: new Date(w!.end).toLocaleDateString(lang, { day: "numeric", month: "long" }) })}</Text>
        <Button testID="weight-import-accept" label={t("import.accept", { value: kg(offer.value) })} busy={busy} onPress={() => void answer(true)} />
        <Button testID="weight-import-keep" kind="ghost" label={t("import.keep")} disabled={busy} onPress={() => void answer(false)} />
        {onEnter && <Text accessibilityRole="button" style={[s.link, { paddingVertical: 8, textAlign: "center" }]} onPress={onEnter}>{t("import.correct")}</Text>}
        {!!message && <Text style={[s.caption, { color: COLORS.error }]}>{message}</Text>}
      </View>
    </Card>);
}
