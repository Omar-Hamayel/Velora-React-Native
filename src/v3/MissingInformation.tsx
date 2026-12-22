// REC18: a missing piece of information, why it is needed, and one button to the screen that holds it.
import React from "react";
import { View } from "react-native";
import { Text } from "../components/LocalizedText";
import { translate } from "../localization/core";
import { missingTarget, type MissingField } from "./plan";
import { Button, s } from "./ui";

const ICON = { labs: "flask-outline", date: "calendar-outline", bp: "heart-outline", profile: "create-outline" } as const;

export default function MissingInformation({ rows, onOpen, prefix }: { rows: MissingField[]; onOpen?: (m: MissingField) => void; prefix: string }) {
  // one button per screen: potassium and eGFR are entered together
  const targets = rows.filter((m, i) => m.section && rows.findIndex(x => missingTarget(x) === missingTarget(m)) === i);
  return (
    <View style={{ gap: 6, marginTop: 6 }}>
      {rows.map(m => (
        <View key={m.key}>
          <Text testID={`${prefix}-missing-${m.key}`} style={s.text}>• {m.text}</Text>
          {!!m.why && <Text style={s.caption}>{translate("rec18.missing.why", { reason: m.why })}</Text>}
        </View>))}
      {onOpen && targets.map(m => { const t = missingTarget(m); return (
        <Button key={t} testID={t === "profile" ? `${prefix}-open-profile` : `${prefix}-open-${t}`} kind={targets[0] === m ? "primary" : "ghost"} icon={ICON[t]}
          label={translate(t === "profile" ? "v3.plan.availability.addInProfile" : `rec18.missing.${t}`)} onPress={() => onOpen(m)} />); })}
    </View>);
}
