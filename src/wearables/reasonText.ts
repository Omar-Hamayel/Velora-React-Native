// REC-10: the Backend explains each "Used in recommendations" decision with a short English sentence
// (WearableContextProjection). The screen shows a translated text for every known sentence and falls back to the
// Backend's English text for an unknown one, so a new reason is never hidden.
import { translate } from "../localization/core";

const REASONS: Record<string, string> = {
  "complete local days with recorded steps": "stepsDays",
  "no complete day with recorded steps": "noStepsDay",
  "the last 7 complete days are not yet fully covered by consent and a later sync": "activityNotCovered",
  "activity minutes not shared": "activityNotShared",
  "7 complete days covered by consent and a later sync": "activityCovered",
  "nights with recorded asleep stages": "sleepNights",
  "no recorded asleep stage in the last 7 nights": "noSleep",
  "used": "used",
  "used; conflicting readings left out": "usedConflicts",
  "conflicting readings left out": "conflicts",
  "no reading in the last 30 days": "noReading30",
  "paired readings from a confirmed upper-arm cuff": "bpConfirmed",
  "readings are not paired systolic/diastolic records": "bpUnpaired",
  "source not confirmed as an upper-arm cuff: dashboard only": "bpNotConfirmed",
  "readings from a confirmed glucose meter": "glucoseConfirmed",
  "source not confirmed as a glucose meter: dashboard only": "glucoseNotConfirmed",
  "dashboard and monitoring only": "dashboardOnly",
  "no activity sample from Apple Health, which does not reveal denied access": "appleActivityUnknown",
};
const NOT_USED_NOW = "not used now: ";

export function reasonKey(reason: string): string | null {
  return REASONS[reason.trim()] ?? null;
}

export function reasonText(reason: string | null | undefined): string {
  if (!reason) return "";
  const text = reason.trim();
  if (text.startsWith(NOT_USED_NOW)) {
    const code = text.slice(NOT_USED_NOW.length).trim().replace(/ /g, "_");
    return translate("wearables.reasons.notUsedNow", {
      reason: translate("wearables.blocked." + code, { defaultValue: text.slice(NOT_USED_NOW.length) }),
    });
  }
  const key = reasonKey(text);
  return key ? translate("wearables.reasons." + key) : text;
}
