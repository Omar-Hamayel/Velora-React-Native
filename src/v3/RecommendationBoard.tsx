// REC-12B: one category of a recommendations response: today's exercise safety (exercise only), the category status
// with its own reasons (never one generic sentence for every category), the counts (returned of eligible), the
// Arabic-validation notice, and the recommendation cards. Shared by the Recommendations screen and the developer
// demonstration (read-only there).
import React from "react";
import { View } from "react-native";
import { translate } from "../localization/core";
import { Text } from "../components/LocalizedText";
import type { Category, FeedbackAction, RecommendationItem, RecommendationsResponse } from "../api/v3Api";
import { directTodaySafety, type Lang } from "./display";
import { categoryView, resultUses } from "./experience";
import MissingInformation from "./MissingInformation";
import type { MissingField } from "./plan";
import ResultUses from "./ResultUses";
import RecommendationCard, { CATEGORY_COLOR, CATEGORY_ICON } from "./RecommendationCard";
import { Button, Card, COLORS, IconBadge, Pill, s } from "./ui";

export default function RecommendationBoard({ data, category, lang, marks, onFeedback, onOpenProfile, readOnly }: {
  data: RecommendationsResponse; category: Category; lang: Lang; marks?: Record<string, FeedbackAction>;
  onFeedback?: (item: RecommendationItem, a: FeedbackAction, rating?: number) => Promise<boolean>; onOpenProfile?: (field?: MissingField) => void;
  readOnly?: boolean }) {
  const c = data.categories[category];
  const view = categoryView(c, lang);
  const today = category === "exercise" ? directTodaySafety(data, lang) : null;
  const [bg, fg] = CATEGORY_COLOR[category];
  return (
    <View style={{ gap: 10 }}>
      {today && (today.messages.length > 0 || today.before.length > 0) && (
        <Card tone={today.allowed && today.before.length === 0 ? "soft" : "notice"}>
          <Text style={s.h3}>{translate("v3.plan.todaySafetyTitle")}</Text>
          {today.messages.map((m, i) => <Text key={i} style={s.text}>• {m}</Text>)}
          {today.allowed && today.before.length > 0 && <Text style={s.label}>{translate("v3.plan.beforeStarting")}</Text>}
          {today.allowed && today.before.map((m, i) => <Text key={"b" + i} style={s.text} testID="today-before-starting">• {m}</Text>)}
        </Card>)}
      <Card tone={view.kind === "available" ? "default" : view.kind === "safety" ? "notice" : "default"}>
        <View style={{ flexDirection: "row", gap: 12, alignItems: "center" }}>
          <IconBadge icon={CATEGORY_ICON[category]} background={bg} color={fg} size={40} />
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={s.h2}>{translate(`v3.categories.${category}`)}</Text>
            <Text style={[s.muted, view.kind !== "available" && { color: view.kind === "safety" ? COLORS.amber : COLORS.gray }]}
              testID={`category-status-${category}`}>{view.kind === "available"
                ? translate("experience.count", { count: view.returned }) : view.headline}</Text>
          </View>
        </View>
        {view.details.map((d, i) => <Text key={i} style={s.muted}>• {d}</Text>)}
        {!!view.notice && <Pill tone="blue" icon="language-outline" label={view.notice} />}
        {!!view.missing?.length && <MissingInformation prefix={`category-${category}`} rows={view.missing} onOpen={readOnly ? undefined : onOpenProfile} />}
        {!view.missing?.length && view.action === "profile" && onOpenProfile && (
          <Button kind="ghost" icon="create-outline" label={translate("v3.updateProfile")} onPress={() => onOpenProfile()} />)}
      </Card>
      <ResultUses rows={resultUses(c, lang)} category={category} />
      {(c?.items ?? []).map(item => (
        <RecommendationCard key={item.id} item={item} lang={lang} previous={marks?.[item.id] ?? null} readOnly={readOnly}
          onFeedback={onFeedback ? (a, r) => onFeedback(item, a, r) : undefined} />))}
    </View>
  );
}
