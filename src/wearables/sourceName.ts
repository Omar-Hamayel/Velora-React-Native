// REC13B-W: a recognisable app name for a health-platform source (never the package name or a device identifier).
// The raw source stays on the server for validation, source confirmation and synchronisation.
import { translate } from "../localization/core";

const KNOWN: [RegExp, string][] = [
  [/^com\.sec\.android\.app\.shealth/i, "samsung"],
  // Mi Fitness (Xiaomi): Google Play com.xiaomi.wearable, App Store com.xiaomi.miwatch.pro. Exact names only, so another
  // Xiaomi app or a look-alike package is never labelled as Mi Fitness.
  [/^com\.xiaomi\.(wearable|miwatch\.pro)$/i, "miFitness"],
  [/^(com\.xiaomi\.hm\.health|HM\.wristband)$/i, "zeppLife"],
  [/^com\.xiaomi\.mihome$/i, "xiaomiHome"],
  // Health Connect's own step counter: a per-phone name since June 2026, plain "android" before
  [/^(com\.(google\.)?android\.healthconnect\.phone.*|android)$/i, "phone"],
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
