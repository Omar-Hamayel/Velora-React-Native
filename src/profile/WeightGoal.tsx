// REC19-A: the weight goal and, only for somebody who wants to lose weight, the safety questions of the signed energy rule.
// "Not sure" is stored as no answer, never as "no". Until every question is answered the meal plan keeps the present weight.
import React from "react";
import { View } from "react-native";
import { Text } from "../components/LocalizedText";
import { translate } from "../localization/core";
import { s } from "../v3/ui";
import { Choices } from "./parts";
import { screenQuestions, WEIGHT_GOALS, type ScreenAnswer, type ScreenKey, type WeightGoal, type WeightScreen } from "./weight";

const t = (k: string) => translate("rec19a.weight." + k);

export default function WeightGoalFields({ goal, screen, sex, age, onGoal, onScreen }: { goal: WeightGoal | null; screen: WeightScreen; sex?: string | null; age?: number | null;
  onGoal: (g: WeightGoal | null) => void; onScreen: (s: WeightScreen) => void }) {
  const answer = (k: ScreenKey, v: ScreenAnswer) => onScreen({ ...screen, [k]: v });
  return (
    <View testID="weight-goal" style={{ marginTop: 6 }}>
      <Choices testID="weight-goal" label={t("title")} hint={t("hint")} options={WEIGHT_GOALS} value={goal} text={g => t(`goal.${g}`)} onChange={g => onGoal(goal === g ? null : g)} />
      {goal === "lose" && <View testID="weight-screen">
        <Text style={[s.h3, { marginTop: 14 }]}>{t("questions")}</Text>
        <Text style={s.caption}>{t("why")}</Text>
        {screenQuestions(sex, age).map(k => k === "eating_disorder_screen"
          ? <Choices key={k} testID={`screen-${k}`} label={t(`ask.${k}`)} options={["negative", "positive", "unknown"] as const} value={(screen[k] as string | null | undefined) ?? "unknown"}
              text={v => t(`eating.${v}`)} onChange={v => answer(k, v === "unknown" ? null : v)} />
          : <Choices key={k} testID={`screen-${k}`} label={t(`ask.${k}`)} options={["no", "yes", "unknown"] as const} value={screen[k] == null ? "unknown" : screen[k] ? "yes" : "no"}
              text={v => t(`answer.${v}`)} onChange={v => answer(k, v === "unknown" ? null : v === "yes")} />)}
      </View>}
    </View>);
}
