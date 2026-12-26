// REC18: answers the user can pick instead of typing. The stored word is the catalog word the recommendation engine knows;
// the user reads it in the app's language. A word typed earlier, in any language, is kept and shown as it was typed.
import { i18n, translate } from "../localization/core";

export const VOCABULARY = {
  activity: ["walking", "running", "cycling", "swimming", "football", "basketball", "tennis", "resistance", "yoga", "pilates", "stretching", "dancing",
    "aerobics", "tai chi", "hiking", "stairs"],
  equipment: ["gym", "treadmill", "stationary bike", "bicycle", "dumbbells", "resistance band", "kettlebell", "elliptical trainer", "rowing machine",
    "swimming pool", "court or field", "ball", "jump rope", "mat"],
  limitation: ["knee_pain", "hip_pain", "lower_back_pain", "balance_problems", "limited_mobility", "wheelchair_user"],
  allergy: ["peanut", "tree nuts", "milk", "egg", "wheat", "soy", "fish", "shellfish", "sesame"],
} as const;
export type VocabularyKind = keyof typeof VOCABULARY;

const key = (kind: VocabularyKind, word: string) => `rec18.words.${kind}.${word.trim().toLowerCase().replace(/[ _]+/g, "_")}`;
// spelling differences that do not change the word: letter case, the Arabic article, ة/ه, ى/ي and the forms of alef
const plain = (w: string) => w.trim().toLowerCase().replace(/_/g, " ").replace(/[أإآ]/g, "ا").replace(/ة/g, "ه").replace(/ى/g, "ي")
  .replace(/(^|\s)ال(?=[\u0600-\u06ff]{3})/g, "$1");
/** The catalog word a typed word stands for ("سباحه" -> "swimming"), or null. Only exact names in either language count. */
export function knownWord(kind: VocabularyKind, word: string): string | null {
  const w = plain(word);
  return VOCABULARY[kind].find(k => plain(k) === w || ["en", "ar"].some(lng => plain(i18n.getFixedT(lng)(key(kind, k))) === w)) ?? null;
}
export const wordLabel = (kind: VocabularyKind, word: string): string => {
  const known = knownWord(kind, word);
  return known ? translate(key(kind, known)) : word;
};
const same = (a: string, b: string, kind?: VocabularyKind) => plain((kind && knownWord(kind, a)) || a) === plain((kind && knownWord(kind, b)) || b);
export const hasWord = (list: string[], word: string, kind?: VocabularyKind) => list.some(x => same(x, word, kind));
export const toggleWord = (list: string[], word: string, kind?: VocabularyKind) => hasWord(list, word, kind) ? list.filter(x => !same(x, word, kind)) : [...list, word];
/** Typed text (one or several separated by commas) -> the new list; a typed label of a known word is stored as that word. */
export function addWords(kind: VocabularyKind, list: string[], text: string): string[] {
  let out = list;
  for (const t of text.split(/[,،]/).map(x => x.trim()).filter(Boolean)) {
    const word = knownWord(kind, t) ?? t;
    if (!hasWord(out, word, kind)) out = [...out, word];
  }
  return out;
}

export const SECTIONS = ["personal", "conditions", "measurements", "medications", "nutrition", "activity", "lifestyle", "connected"] as const;
export type SectionKey = (typeof SECTIONS)[number];
/** Where a missing piece of information is entered (the ``section`` names come from the Agent). */
export function sectionFor(section: string | undefined, field?: string): SectionKey | null {
  if (field === "weight" || field === "height" || field === "waist_circumference") return "personal";
  switch (section) {
    case "medications": return "medications";
    case "clearance": case "complications": return "conditions";
    case "weight_goal": return "personal";            // REC19-A
    case "exercise": case "activity": return "activity";
    case "kidney_labs": case "lab_results": case "blood_pressure": case "glucose": return "measurements";
    case "measurements": return "personal";            // REC19: height and weight
    case "sleep": case "lifestyle": return "lifestyle";
    default: return null;
  }
}
