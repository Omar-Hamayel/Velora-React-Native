// REC13B-W: a recognisable app name for a health-platform source (never the package name or a device identifier).
// The raw source stays on the server for validation, source confirmation and synchronisation.
import { translate } from "../localization/core";

const KNOWN: [RegExp, string][] = [
  [/^com\.sec\.android\.app\.shealth/i, "samsung"],
  [/^com\.(google\.)?android\.healthconnect\.phone/i, "phone"],
  [/^com\.google\.android\.apps\.fitness/i, "googleFit"],
  [/^com\.apple\.health/i, "appleHealth"],
  [/^com\.fitbit/i, "fitbit"],
  [/^com\.garmin/i, "garmin"],
  [/^com\.withings/i, "withings"],
  [/^(jp\.co|com)\.omron/i, "omron"],
];

export function sourceAppKey(source: string | null | undefined): string {
  if (!source) return "other";
  return KNOWN.find(([pattern]) => pattern.test(source))?.[1] ?? "other";
}

export function sourceAppName(source: string | null | undefined): string {
  return translate("wearables.apps." + sourceAppKey(source));
}
