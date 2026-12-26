// Mi Fitness (Xiaomi): what My Health says about a source app that shares its records through the phone's health
// platform. There is no Xiaomi connection of its own: Mi Fitness writes to Health Connect (Android) or Apple Health
// (iPhone), and the existing reader, checks and upload treat its records like those of any other app.
import { sourceAppKey, sourceAppName } from "./sourceName";
import type { HistoryRow } from "./sleepStages";

export type MiFitnessStatus = "received" | "supported" | "unverified" | "unavailable";
export const MI_FITNESS_STATUSES: MiFitnessStatus[] = ["received", "supported", "unverified", "unavailable"];
export const MI_FITNESS_TYPES = ["steps", "distance", "energy", "workout", "sleep", "pulse", "resting", "oxygen", "weight",
  "bloodPressure", "glucose"] as const;

// Measurements that Xiaomi's own support pages name for each platform (read 26 December 2026). Google Play and Xiaomi say
// "fitness and health data" for Health Connect without a full list, so everything else stays "unverified" until a record
// of that type really arrives. Sources: docs/mi_fitness_integration.md.
const DOCUMENTED: Record<string, readonly string[]> = { health_connect: ["workout"], healthkit: ["pulse", "oxygen", "sleep"] };
// Xiaomi: its bands and watches and Mi Fitness do not measure blood pressure; no glucose measurement is offered.
const NOT_MEASURED: readonly string[] = ["bloodPressure", "glucose"];

// Label key of a stored record type; values VeLora derives from a session (active minutes, walking) are not listed.
const labelKey = (type: string): string | null => type === "systolic" || type === "diastolic" ? "bloodPressure"
  : type === "sleepSession" ? "sleep" : type === "activity" || type === "walking" ? null : type;

/** Status of every measurement for Mi Fitness; a record that really arrived outranks what the documents say. */
export function miFitnessStatuses(history: HistoryRow[] | null | undefined, provider: string | null):
  Record<MiFitnessStatus, string[]> {
  const received = new Set((history ?? []).filter(r => sourceAppKey(r.record.source) === "miFitness").map(r => labelKey(r.record.type)));
  const out: Record<MiFitnessStatus, string[]> = { received: [], supported: [], unverified: [], unavailable: [] };
  for (const type of MI_FITNESS_TYPES)
    out[received.has(type) ? "received" : DOCUMENTED[provider ?? ""]?.includes(type) ? "supported"
      : NOT_MEASURED.includes(type) ? "unavailable" : "unverified"].push(type);
  return out;
}

/** The apps that recorded the synchronised measurements and what came from each (names only, never a package name). */
export function sourceSummary(history: HistoryRow[] | null | undefined): { app: string; types: string[] }[] {
  const apps = new Map<string, Set<string>>();
  for (const { record } of history ?? []) {
    const type = labelKey(record.type);
    if (!type || !record.source) continue;
    const app = sourceAppName(record.source);
    apps.set(app, (apps.get(app) ?? new Set()).add(type));
  }
  return [...apps].map(([app, types]) => ({ app, types: MI_FITNESS_TYPES.filter(x => types.has(x)) as string[] }))
    .sort((a, b) => b.types.length - a.types.length || a.app.localeCompare(b.app));
}
