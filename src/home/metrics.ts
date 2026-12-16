// REC-12B: metric tiles built from the server health dashboard (imported observations only). Values are formatted,
// never derived: a day with no observation stays "No data", a recorded zero stays 0. REC13B-W: no source app, package
// or device identifier is shown; provenance stays on the server.
import { translate } from "../localization/core";
import type { Overview } from "../wearables/useHealthOverview";
import { dailyTotal, latest } from "../wearables/useHealthOverview";
import { COLORS, type IconName } from "../v3/ui";

export type MetricKey = "steps" | "activity" | "walking" | "distance" | "energy" | "workout" | "pulse" | "resting" | "sleep" | "weight"
  | "bloodPressure" | "glucose" | "oxygen";
export type Metric = { key: MetricKey; icon: IconName; color: string; background: string; label: string; value: string | null;
  unit: string | null; time: string | null; note: string | null; source: string | null };

const STYLE: Record<MetricKey, [IconName, string, string]> = {
  steps: ["footsteps-outline", COLORS.tealDark, COLORS.tealTint],
  activity: ["flame-outline", "#C05621", "#FFF3E6"],
  walking: ["map-outline", COLORS.blue, COLORS.blueTint],
  distance: ["navigate-outline", COLORS.blue, COLORS.blueTint],
  workout: ["barbell-outline", "#C05621", "#FFF3E6"],
  oxygen: ["water-outline", COLORS.red, COLORS.redTint],
  energy: ["flash-outline", "#B7791F", "#FFF6E5"],
  pulse: ["heart-outline", COLORS.red, COLORS.redTint],
  resting: ["pulse-outline", COLORS.red, COLORS.redTint],
  sleep: ["moon-outline", COLORS.purple, COLORS.purpleTint],
  weight: ["scale-outline", COLORS.tealDark, COLORS.tealTint],
  bloodPressure: ["speedometer-outline", COLORS.red, COLORS.redTint],
  glucose: ["water-outline", COLORS.blue, COLORS.blueTint],
};
const t = (k: string, o?: Record<string, unknown>) => translate("wearables." + k, o);

export function formatNumber(v: number, lang: "en" | "ar", digits = 1) {
  return new Intl.NumberFormat(lang === "ar" ? "ar" : "en", { maximumFractionDigits: digits }).format(v);
}

function when(iso: string | null | undefined, lang: "en" | "ar", now = new Date()): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  const loc = lang === "ar" ? "ar" : "en";
  return d.toDateString() === now.toDateString() ? d.toLocaleTimeString(loc, { hour: "2-digit", minute: "2-digit" })
    : d.toLocaleDateString(loc, { day: "numeric", month: "short" });
}

export function metric(key: MetricKey, o: Overview | null | undefined, lang: "en" | "ar"): Metric {
  const [icon, color, background] = STYLE[key];
  const base = { key, icon, color, background, label: t(key), value: null as string | null, unit: null as string | null,
    time: null as string | null, note: null as string | null, source: null as string | null };
  if (!o) return base;
  if (key === "steps" || key === "activity" || key === "walking" || key === "energy" || key === "distance") {
    const digits = key === "steps" || key === "activity" || key === "energy" ? 0 : 1;
    const total = dailyTotal(o, key);
    if (total && total.value != null)
      return { ...base, value: formatNumber(total.value, lang, digits),
        unit: key === "steps" ? null : t("units." + total.unit, { defaultValue: total.unit }), time: t("today"),
        note: total.partial ? translate("experience.partialShort") : null };
    // REC13B-W: nothing recorded yet today: the most recent recorded day of the last week, with its date (never 0)
    const series = (o as Record<string, unknown>)[key] as { day: string; value: number | null; unit: string; partial: boolean }[] | undefined;
    const last = [...(series ?? [])].reverse().find(d => d.value != null);
    if (!last) return base;
    return { ...base, value: formatNumber(last.value!, lang, digits),
      unit: key === "steps" ? null : t("units." + last.unit, { defaultValue: last.unit }),
      // a past day is complete: its total counts observed intervals only, but "partial day" would misread as unfinished
      time: new Date(last.day + "T12:00:00").toLocaleDateString(lang, { weekday: "short", day: "numeric", month: "short" }) };
  }
  if (key === "sleep") {
    const night = [...(o.sleep ?? [])].reverse().find(n => n.minutes != null);
    if (!night) return base;
    return { ...base, value: formatNumber(night.minutes! / 60, lang, 1), unit: t("units.h"),
      time: new Date(night.night + "T12:00:00").toLocaleDateString(lang, { weekday: "short", day: "numeric", month: "short" }) };
  }
  if (key === "bloodPressure") {
    const bp = o.bloodPressure;
    if (!bp) return base;
    return { ...base, value: `${formatNumber(bp.systolic, lang, 0)}/${formatNumber(bp.diastolic, lang, 0)}`, unit: t("units.mmHg"),
      time: when(bp.end, lang) };
  }
  const r = latest(o, key);
  if (!r || r.value == null) return base;
  return { ...base, value: formatNumber(r.value, lang, key === "weight" ? 1 : 0), unit: t("units." + r.unit, { defaultValue: r.unit }),
    time: when(r.end, lang), note: r.stale ? t("stale") : null };
}
