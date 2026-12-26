// Exact public catalog presentation overlay. Deliberately not connected to shared REC13B-W files.
// Never mutates input, translates identifiers, applies fuzzy matches or changes ranking / safety / quantities.
import resource from './locales/rec13f.catalog.ar.json';
import corrections from './locales/rec19a.names.ar.json';

const labels: Readonly<Record<string, string>> = { ...resource.labels, ...corrections.labels };      // REC19-A: same corrected names as the Agent
export const REC13F_CATALOG_VERSION = resource.version;
export const REC13F_SOURCE_AGENT_COMMIT = resource.source_agent_commit;
export function rec13fHasCatalogLabel(source: string | undefined | null): boolean {
  return typeof source === 'string' && Object.hasOwn(labels, source);
}

export function rec13fCatalogText(
  sourceEnglish: string | undefined | null,
  existingArabic: string | undefined | null,
  locale: string,
): string | undefined {
  if (!/^ar(?:[-_]|$)/i.test(locale)) return sourceEnglish ?? existingArabic ?? undefined;
  // A nonempty old generic Arabic name must not mask a full exact-source translation.
  return (sourceEnglish && Object.hasOwn(labels, sourceEnglish) ? labels[sourceEnglish] : undefined)
    ?? existingArabic ?? sourceEnglish ?? undefined;
}

export function rec13fCatalogPresentation<T>(value: T): T {
  function walk(input: unknown): unknown {
    if (Array.isArray(input)) return input.map(walk);
    if (input === null || typeof input !== 'object') return input;
    const original = input as Record<string, unknown>;
    const result = Object.fromEntries(Object.entries(original).map(([key, child]) => [key, walk(child)]));
    for (const [key, source] of Object.entries(original)) {
      if (key.endsWith('_en') && typeof source === 'string' && Object.hasOwn(labels, source)) {
        result[`${key.slice(0, -3)}_ar`] = labels[source];
      }
    }
    if (typeof original.en === 'string' && Object.hasOwn(labels, original.en)) result.ar = labels[original.en];
    if (typeof original.description === 'string' && Object.hasOwn(labels, original.description)) {
      result.description_ar = labels[original.description];
    }
    return result;
  }
  return walk(value) as T;
}
