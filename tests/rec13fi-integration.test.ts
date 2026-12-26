import { expect, it } from 'vitest';
import { itemName, itemDescription, pick } from '../src/v3/display';
import { mealRows, exerciseWeek, habitRows, wellnessRows } from '../src/v3/plan';
import { hasEnglishFallback, planHasEnglishFallback } from '../src/localization/presentation';
import base from '../src/localization/locales/rec13f.catalog.ar.json';
import corrections from '../src/localization/locales/rec19a.names.ar.json';
const resource = { labels: { ...base.labels, ...corrections.labels } };     // REC19-A: corrected names
import type { RecommendationItem } from '../src/api/v3Api';

it('uses exact catalog labels for Home/cards/details even when cached Arabic is nonempty and generic', () => {
  for (const [en, ar] of Object.entries(resource.labels)) {
    const item = { name_en: en, name_ar: 'قديم', description_en: en, description_ar: 'قديم' } as RecommendationItem;
    expect(itemName(item, 'en')).toBe(en);
    expect(itemName(item, 'ar'), en).toBe(ar);
    expect(itemDescription(item, 'ar'), en).toBe(ar);
    // REC13FM deliberately removes the standalone catalogue citation only at user-facing boundaries.
    // Raw item/resource identity above stays exact; clinical numbers and instructions are not removed.
    expect(pick({ en, ar: 'قديم' }, 'ar'), en).toBe(ar.replace(/\s*\((?:تايلور كود|Taylor Code)\s*\d+\)/gi, ''));
  }
});
it('preserves empty/missing English fallback behavior', () => {
  expect(pick({ en: '', ar: 'سابق' }, 'en')).toBe('سابق');
  expect(itemDescription({ description_en: '', description_ar: 'سابق' } as RecommendationItem, 'en')).toBe('سابق');
});
it('uses the resource for all four plan types and keeps numerical quantities', () => {
  const plan = {
    food: { plans: [{ meals: [{ meal_id: 'meal-1', meal_type: 'breakfast', name_en: 'Generated meal title', name_ar: 'قديم',
      ingredients: [{ name_en: 'Bread, potato', name_ar: 'خبز', grams: 45 }, { name_en: 'Nuts, almonds', name_ar: 'مكسرات', grams: 23.5 }], nutrients: { energy_kcal: 100 } }] }] },
    exercise: { plans: [{ week: [{ day: 'Mon', sessions: [{ name_en: 'Hatha yoga (gentle)', name_ar: 'يوغا', duration_min: 20, intensity: 'light' }] }] }] },
    daily_habits: { daily_schedule: [{ slot: 'morning', action_en: 'Bread, potato', action_ar: 'قديم' }] },
    wellness: { week: [{ day: 'Mon', focus: { title_en: 'Nuts, almonds', title_ar: 'قديم', action_en: 'Bread, potato', action_ar: 'قديم' } }] },
  };
  const frozen = structuredClone(plan);
  expect(mealRows(plan, 'ar')[0].name).toContain('بطاطا');
  expect(mealRows(plan, 'ar')[0].ingredients[1]).toContain('لوز');
  expect(mealRows(plan, 'ar')[0].ingredients[1]).toContain('23.5');
  expect(exerciseWeek(plan, 'ar').sessions[0].name).not.toBe('يوغا');
  expect(exerciseWeek(plan, 'ar').sessions[0].minutes).toBe(20);
  expect(habitRows(plan, 'ar')[0].text).toContain('بطاطا');
  expect(wellnessRows(plan, 'ar')[0].title).toContain('لوز');
  expect(mealRows(plan, 'en')[0].name).toBe('Generated meal title');
  expect(plan).toEqual(frozen);
});
it('retains unknown clinical fallback notices while recognising known catalog translations', () => {
  expect(hasEnglishFallback({ name_en: 'Bread, potato' })).toBe(false);
  expect(hasEnglishFallback({ name_en: 'Unknown future clinical statement' })).toBe(true);
  expect(planHasEnglishFallback({ food: { plans: [{ meals: [{ name_en: 'Bread, potato', ingredients: [] }] }] } })).toBe(false);
});
