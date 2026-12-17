import { describe, expect, it } from 'vitest';
import { userFacingText } from '../src/localization/technicalText';
describe('REC13FM presentation-only citation cleanup', () => {
  it('removes catalogue citations without removing an instruction or a measurement', () => {
    expect(userFacingText('Walking for pleasure (Taylor Code 010)')).toBe('Walking for pleasure');
    expect(userFacingText('المشي للمتعة (تايلور كود 010)')).toBe('المشي للمتعة');
    expect(userFacingText('One set in the first two weeks (signed decision Q08); rest periods are not given'))
      .toBe('One set in the first two weeks; rest periods are not given');
    for (const text of ['Walking 2.8 mph, -5% incline', 'Glucose below 70 mg/dL', '15 g then 15 minutes', '3–4 on a 0–10 scale'])
      expect(userFacingText(text)).toBe(text);
  });
});
