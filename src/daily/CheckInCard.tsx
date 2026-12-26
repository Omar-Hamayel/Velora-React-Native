// REC19: "How do you feel today?" Symptoms use the signed safety rules at once; tiredness, soreness and stress only change
// which of today's suggestions come first. The answer is for today only.
import React, { useState } from "react";
import { View } from "react-native";
import { Text } from "../components/LocalizedText";
import { translate } from "../localization/core";
import { clearCheckIn, saveCheckIn, type CheckIn } from "../api/dailyApi";
import { Choices } from "../profile/parts";
import { Button, Card, Chip, COLORS, s } from "../v3/ui";
import { FEELING, STRESS, SYMPTOMS } from "./view";

const t = (k: string, o?: Record<string, unknown>) => translate("rec19.checkIn." + k, o);

export default function CheckInCard({ answer, onDone, onCancel }: { answer: CheckIn | null; onDone: () => void; onCancel: () => void }) {
  const [well, setWell] = useState<"yes" | "no" | null>(answer ? (answer.symptoms.length ? "no" : "yes") : null);
  const [symptoms, setSymptoms] = useState<string[]>(answer?.symptoms ?? []);
  const [tiredness, setTiredness] = useState<string | null>(answer?.tiredness ?? null);
  const [soreness, setSoreness] = useState<string | null>(answer?.soreness ?? null);
  const [stress, setStress] = useState<string | null>(answer?.stress ?? null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const act = async (fn: () => Promise<unknown>) => { setBusy(true); setError(null); try { await fn(); onDone(); } catch (e) { setError((e as Error).message); } finally { setBusy(false); } };
  const ready = well === "yes" || (well === "no" && symptoms.length > 0);
  return (
    <Card>
      <View testID="daily-check-in" style={{ gap: 4 }}>
        <Text style={s.h2}>{t("title")}</Text>
        <Text style={s.caption}>{t("hint")}</Text>
        <Choices testID="check-in-well" label={t("symptoms")} options={["yes", "no"] as const} value={well} text={v => t(v === "yes" ? "noSymptoms" : "hasSymptoms")} onChange={setWell} />
        {well === "no" && <View style={[s.row, { marginTop: 8 }]}>{SYMPTOMS.map(x => <Chip key={x} testID={`symptom-${x}`} label={t(`symptom.${x}`)} active={symptoms.includes(x)}
          onPress={() => setSymptoms(l => (l.includes(x) ? l.filter(y => y !== x) : [...l, x]))} />)}</View>}
        <Choices testID="check-in-tiredness" label={t("tiredness")} options={FEELING} value={tiredness} text={v => t(`feeling.${v}`)} onChange={setTiredness} />
        <Choices testID="check-in-soreness" label={t("soreness")} options={FEELING} value={soreness} text={v => t(`feeling.${v}`)} onChange={setSoreness} />
        <Choices testID="check-in-stress" label={t("stress")} options={STRESS} value={stress} text={v => t(`stressLevel.${v}`)} onChange={setStress} />
        {!!error && <Text style={[s.caption, { color: COLORS.error }]}>{error}</Text>}
        <View style={{ gap: 8, marginTop: 12 }}>
          <Button testID="check-in-save" label={t("save")} disabled={!ready} busy={busy} onPress={() => void act(() => saveCheckIn({ symptoms: well === "no" ? symptoms : [], tiredness, soreness, stress }))} />
          <View style={{ flexDirection: "row", gap: 8 }}>
            <View style={{ flex: 1 }}><Button kind="ghost" label={translate("common.cancel")} disabled={busy} onPress={onCancel} /></View>
            {answer && <View style={{ flex: 1 }}><Button kind="ghost" testID="check-in-clear" label={t("clear")} disabled={busy} onPress={() => void act(clearCheckIn)} /></View>}
          </View>
        </View>
      </View>
    </Card>);
}
