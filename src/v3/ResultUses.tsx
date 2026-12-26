// REC19-A: what each saved result does in one list, and what it does not do. Closed until the user asks; every sentence comes
// from the Agent, which describes only results it really reads.
import React, { useState } from "react";
import { TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { Text } from "../components/LocalizedText";
import { translate } from "../localization/core";
import type { ResultUse } from "./experience";
import { Card, COLORS, s } from "./ui";

export default function ResultUses({ rows, category }: { rows: ResultUse[]; category: string }) {
  const [open, setOpen] = useState(false);
  if (!rows.length) return null;
  const group = (used: boolean) => rows.filter(r => r.used === used);
  return (
    <Card>
      <TouchableOpacity testID={`result-uses-${category}`} accessibilityRole="button" accessibilityState={{ expanded: open }} onPress={() => setOpen(o => !o)}
        style={{ flexDirection: "row", alignItems: "center", gap: 8, minHeight: 44 }}>
        <Ionicons name="help-circle-outline" size={20} color={COLORS.teal} />
        <Text style={[s.h3, { flex: 1 }]}>{translate("rec19a.uses.title")}</Text>
        <Ionicons name={open ? "chevron-up" : "chevron-down"} size={18} color={COLORS.gray} />
      </TouchableOpacity>
      {open && <View testID={`result-uses-${category}-rows`} style={{ gap: 8 }}>
        {[true, false].map(used => group(used).length > 0 && (
          <View key={String(used)} style={{ gap: 6 }}>
            <Text style={s.label}>{translate(used ? "rec19a.uses.used" : "rec19a.uses.notUsed")}</Text>
            {group(used).map(r => <View key={r.name}><Text style={s.text}>{r.label}: {r.value}</Text><Text style={s.caption}>{r.text}</Text></View>)}
          </View>))}
      </View>}
    </Card>);
}
