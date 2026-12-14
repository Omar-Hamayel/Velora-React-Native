// REC-12D: the entry to the Research profiles screen on Home. Shown only when the stack serves the graduation_research
// research profiles (the Backend answers 404 otherwise, and the card stays hidden). The probe runs once per app session.
import React, { useEffect, useState } from "react";
import { TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { Text } from "../components/LocalizedText";
import { translate } from "../localization/core";
import { getResearchProfiles } from "../api/v3Api";
import { Card, COLORS, IconBadge, s } from "../v3/ui";

let available: boolean | null = null;
/** Test hook: forget the probe result (a new sign-in or stack restart). */
export function resetResearchProbe() { available = null; }

export default function ResearchEntryCard({ onOpen }: { onOpen: () => void }) {
  const [show, setShow] = useState<boolean>(available === true);
  useEffect(() => {
    if (available !== null) return;
    getResearchProfiles().then(() => { available = true; setShow(true); }).catch(() => { available = false; });
  }, []);
  if (!show) return null;
  return (
    <TouchableOpacity accessibilityRole="button" testID="home-research-entry" onPress={onOpen}>
      <Card>
        <View style={{ flexDirection: "row", gap: 12, alignItems: "center" }}>
          <IconBadge icon="flask-outline" color={COLORS.amber} background={COLORS.amberTint} />
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={s.h3}>{translate("experience.research.entryTitle")}</Text>
            <Text style={s.caption}>{translate("experience.research.entrySubtitle")}</Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color={COLORS.grayLight} />
        </View>
      </Card>
    </TouchableOpacity>);
}
