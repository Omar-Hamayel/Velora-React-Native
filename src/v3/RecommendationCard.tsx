// REC-12B: one personalised recommendation. Compact by default (name, category, short description, the first reason,
// pills for "changed today" and restrictions); "Details" opens why it was selected, the relevant stored measurements and
// recorded conditions, practical instructions (effort, minutes, portion, timing), precautions, stop criteria and missing
// information. Feedback (done, like, not for me, rating) is recorded on the server; a failed send is never shown as sent.
// Every text comes from the Backend; nothing clinical is computed here.
import React, { useEffect, useState } from "react";
import { TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { Text } from "../components/LocalizedText";
import { translate } from "../localization/core";
import type { Category, FeedbackAction, RecommendationItem, ResearchItem } from "../api/v3Api";
import { scoreText } from "./researchModel";
import { itemDescription, itemName, precautions, reasons, stopCriteria, type Lang } from "./display";
import { hasEnglishFallback, measurementDateLabel, missingInformationText, presentationText } from "../localization/presentation";
import { conditionLabels, instructions, relevantMeasurements } from "./experience";
import { Card, COLORS, IconBadge, Pill, s, type IconName } from "./ui";

export const CATEGORY_ICON: Record<Category, IconName> = {
  food: "nutrition-outline", exercise: "walk-outline", daily_habits: "repeat-outline", wellness: "leaf-outline" };
export const CATEGORY_COLOR: Record<Category, [string, string]> = {
  food: ["#FFF3E6", "#C05621"], exercise: [COLORS.tealTint, COLORS.tealDark], daily_habits: [COLORS.blueTint, COLORS.blue],
  wellness: [COLORS.purpleTint, COLORS.purple] };

export default function RecommendationCard({ item, lang, previous, onFeedback, readOnly, initiallyOpen, research, transient }: {
  item: RecommendationItem; lang: Lang; previous?: FeedbackAction | null; readOnly?: boolean; initiallyOpen?: boolean;
  onFeedback?: (a: FeedbackAction, rating?: number) => Promise<boolean>;
  /** REC-12D research profiles: show rank, ranking score and whether a signed or an experimental rule produced it. */
  research?: boolean; transient?: boolean }) {
  const [open, setOpen] = useState(!!initiallyOpen);
  const [sent, setSent] = useState<FeedbackAction | null>(previous ?? null);
  const [rating, setRating] = useState<number | null>(null);
  useEffect(() => { if (previous) setSent(previous); }, [previous]);
  const why = reasons(item, lang);
  const care = precautions(item, lang);
  const stops = stopCriteria(item, lang);
  const steps = instructions(item, lang);
  const values = relevantMeasurements(item, lang);
  const conditions = conditionLabels(item);
  const description = itemDescription(item, lang);
  const name = itemName(item, lang);
  const [bg, fg] = CATEGORY_COLOR[item.category];
  const send = async (a: FeedbackAction, r?: number) => {
    if (!onFeedback || readOnly) return;
    if (await onFeedback(a, r)) { setSent(a); if (r) setRating(r); }
  };
  const fb = (a: FeedbackAction, icon: IconName, label: string) => (
    <TouchableOpacity key={a} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ selected: sent === a }}
      disabled={readOnly} onPress={() => void send(a)}
      style={{ flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 14,
               backgroundColor: sent === a ? COLORS.teal : "#F3F6F5", opacity: readOnly ? 0.5 : 1 }}>
      <Ionicons name={icon} size={14} color={sent === a ? COLORS.white : COLORS.tealDark} />
      <Text style={{ fontSize: 12, fontWeight: "600", color: sent === a ? COLORS.white : COLORS.tealDark }}>{label}</Text>
    </TouchableOpacity>);

  return (
    <Card>
      <TouchableOpacity testID={`recommendation-card-toggle-${item.candidate_id}`} accessibilityRole="button" accessibilityState={{ expanded: open }} onPress={() => setOpen(!open)}
        style={{ flexDirection: "row", gap: 12, alignItems: "flex-start" }}>
        <IconBadge icon={CATEGORY_ICON[item.category]} background={bg} color={fg} size={40} />
        <View style={{ flex: 1, gap: 3 }}>
          <Text style={[s.caption, { color: fg, fontWeight: "700" }]}>{translate(`v3.categories.${item.category}`)}</Text>
          <Text style={s.h3} contentDirection={lang === "ar" && !/[\u0600-\u06ff]/.test(name) ? "ltr" : undefined}>{name}</Text>
          {!!description && description !== name && <Text style={s.muted} numberOfLines={open ? undefined : 2}
            contentDirection={lang === "ar" && !/[\u0600-\u06ff]/.test(description) ? "ltr" : undefined}>{description}</Text>}
          <View style={[s.row, { gap: 6, marginTop: 2 }]}>
            {research && <Pill tone="blue" label={translate("experience.research.rankScore", { rank: item.rank, score: scoreText(item.ranking_score) })} />}
            {research && (item as ResearchItem).evidence_tier === "experimental"
              && <Pill tone="amber" icon="flask-outline" label={translate("experience.research.experimental")} />}
            {item.today_status === "modified" && <Pill tone="amber" icon="time-outline" label={translate("experience.changedToday")} />}
            {care.length > 0 && <Pill tone="amber" icon="shield-checkmark-outline" label={translate("experience.precautionsCount", { count: care.length })} />}
            {conditions.slice(0, 2).map(c => <Pill key={c} tone="teal" label={c} />)}
          </View>
        </View>
        <Ionicons name={open ? "chevron-up" : "chevron-down"} size={18} color={COLORS.grayLight} />
      </TouchableOpacity>

      {!open && why.length > 0 && <Text style={s.caption} numberOfLines={2}>{why[0]}</Text>}
      {lang === "ar" && hasEnglishFallback(item) && <Text style={s.caption}>{presentationText("fallbackNotice", lang)}</Text>}

      {open && (
        <View style={{ gap: 4 }}>
          {why.length > 0 && <><Text style={s.label}>{translate("v3.why")}</Text>{why.map((r, i) => <Text key={i} style={s.muted}>• {r}</Text>)}</>}
          {values.length > 0 && <>
            <Text style={s.label}>{translate("experience.relevantMeasurements")}</Text>
            <View style={[s.row, { gap: 6 }]}>
              {values.map(v => (
                <View key={v.name} style={{ backgroundColor: "#F5F8F7", borderRadius: 10, paddingHorizontal: 10, paddingVertical: 6 }}>
                  <Text style={s.caption}>{v.label}</Text>
                  <Text style={[s.h3, { fontSize: 13 }]} contentDirection={lang === "ar" ? "rtl" : "ltr"}>{v.value}</Text>
                  {!!v.date && <Text style={[s.caption, { fontSize: 11 }]}>{measurementDateLabel(v.date, lang)}</Text>}
                </View>))}
            </View></>}
          {conditions.length > 0 && <>
            <Text style={s.label}>{translate("experience.relevantConditions")}</Text>
            <Text style={s.muted}>{conditions.join(translate("experience.listSeparator"))}</Text></>}
          {steps.length > 0 && <><Text style={s.label}>{translate("experience.howTo")}</Text>{steps.map((r, i) => <Text key={i} style={s.text}>• {r}</Text>)}</>}
          {care.length > 0 && <><Text style={s.label}>{translate("v3.precautions")}</Text>{care.map((r, i) => <Text key={i} style={s.text}>• {r}</Text>)}</>}
          {stops.length > 0 && <><Text style={s.label}>{translate("v3.plan.stopCriteria")}</Text>{stops.map((r, i) => <Text key={i} style={s.text}>• {r}</Text>)}</>}
          {(item.missing_information ?? []).length > 0 && <><Text style={s.label}>{translate("v3.missingTitle")}</Text>
            {item.missing_information!.map((m, i) => <Text key={i} style={s.muted}>• {missingInformationText(m, lang)}</Text>)}</>}
          {research && ((item as ResearchItem).experimental_rules ?? []).length > 0 && (
            <Text style={[s.caption, { color: COLORS.amber }]}>{translate("experience.research.experimentalRules",
              { rules: (item as ResearchItem).experimental_rules!.join(", ") })}</Text>)}
        </View>)}

      {!readOnly && (
        <View style={[s.row, { gap: 6, marginTop: 4, alignItems: "center" }]}>
          {fb("completed", "checkmark-circle-outline", translate("v3.feedback.done"))}
          {fb("accepted", "thumbs-up-outline", translate("v3.feedback.accept"))}
          {fb("declined", "close-circle-outline", translate("v3.feedback.decline"))}
          {open && <View style={{ flexDirection: "row", gap: 4, flexShrink: 0 }}>{[1, 2, 3, 4, 5].map(n => (
            <TouchableOpacity key={n} accessibilityLabel={translate("v3.feedback.rate", { n })} onPress={() => void send("rated", n)} hitSlop={4}>
              <Ionicons name={sent === "rated" && rating !== null && n <= rating ? "star" : "star-outline"} size={18} color={COLORS.amber} />
            </TouchableOpacity>))}</View>}
        </View>)}
      {readOnly && !research && !transient && <Text style={[s.caption, { color: COLORS.amber }]}>{translate("experience.demo.noFeedback")}</Text>}
    </Card>
  );
}
