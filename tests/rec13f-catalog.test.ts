import { describe, expect, it } from 'vitest';
import { rec13fCatalogPresentation, rec13fCatalogText, REC13F_SOURCE_AGENT_COMMIT } from '../src/localization/rec13fCatalog';
import base from '../src/localization/locales/rec13f.catalog.ar.json';
import corrections from '../src/localization/locales/rec19a.names.ar.json';
// REC19-A: corrected names are laid over the compiled catalog
const resource = { labels: { ...base.labels, ...corrections.labels } };

function protectedFields(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(protectedFields);
  if (value === null || typeof value !== 'object') return value;
  return Object.fromEntries(Object.entries(value).filter(([key]) => key !== 'ar' && !key.endsWith('_ar'))
    .map(([key, child]) => [key, protectedFields(child)]));
}

describe('REC13F isolated exact catalog overlay', () => {
  it('has full resource parity and Arabic letters in every label', () => {
    expect(REC13F_SOURCE_AGENT_COMMIT).toBe('f653090a8efc7a82472cec2972cd388ea0d81181');
    // REC13FM: 12,747 catalog/guidance labels + 14 restrictions + six canonical bilingual safety sentences.
    expect(Object.keys(resource.labels)).toHaveLength(12767);
    expect(Object.keys(resource.labels).filter(x => x.startsWith('precaution: '))).toHaveLength(20);
    for (const [en, ar] of Object.entries(resource.labels)) {
      expect(ar, en).toMatch(/[\u0621-\u064a\u066e-\u06d3]/);
      expect(rec13fCatalogText(en, 'قديم', 'ar'), en).toBe(ar);
      expect(rec13fCatalogText(en, 'قديم', 'en'), en).toBe(en);
    }
  });
  it('replaces a wrong nonempty old label using original English, without borrowing variants', () => {
    expect(rec13fCatalogText('Bread, potato', 'خبز', 'ar-PS')).toContain('بطاطا');
    expect(rec13fCatalogText('Bread, potato, invented variant', 'سابق', 'ar')).toBe('سابق');
    expect(rec13fCatalogText('unknown', undefined, 'ar')).toBe('unknown');
    expect(rec13fCatalogText(undefined, undefined, 'ar')).toBeUndefined();
    expect(rec13fCatalogText(undefined, 'سابق', 'ar')).toBe('سابق');
  });
  it('keeps IDs, ranks, scores, safety, allergens, evidence and plan quantities exactly', () => {
    const input = {
      recommendations: [{ id: 'stable-item', catalog_id: 'stable-food', name_en: 'Bread, potato', name_ar: 'خبز',
        rank: 1, score: 0.835, eligibility: 'allowed', safety_status: 'allowed_with_precautions',
        nutrients: { carbohydrate_g: 22.8 }, allergens: ['wheat'], evidence_ids: ['EV-1'], portion_g: 45 }],
      plan: { meal: { food_name_en: 'Bread, potato', food_name_ar: 'خبز', grams: 45, kcal: 111 },
        sessions: [{ id: 'EX-A', minutes: 20, MET: 3.4 }] },
    };
    const snapshot = structuredClone(input);
    const translated = rec13fCatalogPresentation(input);
    expect(input).toEqual(snapshot);
    expect(protectedFields(translated)).toEqual(protectedFields(snapshot));
    expect(translated.plan.meal.food_name_ar).toContain('بطاطا');
    expect(translated.recommendations[0].name_ar).toContain('بطاطا');
  });
  it('handles bilingual and guidance fields without changing English', () => {
    const input = { en: 'Bread, whole wheat', ar: 'خبز', description: 'Bread, potato' };
    const translated = rec13fCatalogPresentation(input) as typeof input & {description_ar: string};
    expect(translated.en).toBe(input.en);
    expect(translated.ar).toContain('قمح');
    expect(translated.description).toBe(input.description);
    expect(translated.description_ar).toContain('بطاطا');
  });
});
