// REC18: the date and time of a measurement. New records start at now; the time can be removed when it is not known.
import React from "react";
import { TouchableOpacity, View } from "react-native";
import { Text } from "./LocalizedText";
import DateInput from "./DateInput";
import TimeInput from "./TimeInput";
import { translate } from "../localization/core";
import { changeDate, dateText as today, nowFields, whenProblem, type When } from "../v3/timing";
import { s } from "../v3/ui";

export default function WhenFields({ value, timeChosen, onChange, dateText, timeText, hint }: { value: When; timeChosen: boolean;
  onChange: (w: When, timeChosen: boolean) => void; dateText: string; timeText: string; hint?: string }) {
  const problem = whenProblem(value.measuredAt, value.time);
  const now = nowFields(), isNow = value.measuredAt === now.measuredAt && value.time === now.time;
  return (
    <View>
      <DateInput label={dateText} value={value.measuredAt} maximumDate={new Date()} testID="when-date" invalid={!!problem}
        errorMessage={translate(`rec18.when.${problem ?? "missing"}`)} onChangeText={d => onChange(changeDate({ measuredAt: value.measuredAt, time: value.time }, d, timeChosen), timeChosen)} />
      <TimeInput label={timeText} value={value.time} optional testID="when-time" onChange={t => onChange({ measuredAt: value.measuredAt, time: t }, t !== "")}
        hint={!value.time && value.measuredAt !== today(new Date()) ? translate("rec18.when.timeUnknown") : hint} />
      {!isNow && <TouchableOpacity testID="when-now" accessibilityRole="button" onPress={() => onChange(nowFields(), false)} style={{ minHeight: 44, justifyContent: "center", alignSelf: "flex-start" }}>
        <Text style={s.link}>{translate("rec18.when.now")}</Text></TouchableOpacity>}
    </View>);
}
