// Requested REC13FM microbenchmark: warm exact-source lookup, not clinical accuracy or native startup.
import { it, expect } from 'vitest';
import { mkdirSync, writeFileSync } from 'node:fs';
import { rec13fCatalogText } from '../src/localization/rec13fCatalog';
import resource from '../src/localization/locales/rec13f.catalog.ar.json';
it('records warm lookup latency over the actual catalogue', () => {
  const keys = Object.keys(resource.labels); const samples = []; let characters = 0;
  for (let batch = 0; batch < 5; batch++) {
    const start = performance.now();
    for (let i = 0; i < 100_000; i++) characters += rec13fCatalogText(keys[i % keys.length], undefined, 'ar')!.length;
    samples.push(performance.now() - start);
  }
  expect(characters).toBeGreaterThan(0);
  mkdirSync('.qa/rec13fm', { recursive: true });
  writeFileSync('.qa/rec13fm/lookup-performance.json', JSON.stringify({ iterations_per_batch: 100_000, batches: 5,
    samples_ms: samples, median_nanoseconds_per_lookup: [...samples].sort((a,b)=>a-b)[2] * 1e6 / 100_000,
    method: 'Warm imported resource and actual presentation helper; not resource parsing, DOM rendering or phone latency.' }, null, 2));
});
