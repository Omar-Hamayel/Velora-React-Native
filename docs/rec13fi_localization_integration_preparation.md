# REC13F-I Mobile integration checkpoint

This is an isolated preparation branch, `codex/rec13fi-localization-integration`, based on REC13B-W `b894df1775478dbabced3006817a1917795edc5c`. It includes the accepted REC13F checkpoint `a1e0f7e03d6ab9b807d2ecb69e0a493d825d46fa`. It has not been merged into the main application or deployed.

The exact-source Arabic resource is now connected to the existing display and plan selectors, Home summary and history. English fallbacks remain unchanged. Meal titles are composed from documented ingredient labels, while IDs, numeric quantities, nutrients, rankings, safety and the original English stay unchanged. Unknown clinical English still produces the existing fallback notice.

Full evidence, 44 before/after screenshots, terminology provenance, bundle/startup measurements, limitations and integration instructions are in the sibling Agent preparation checkout:

`C:/Users/Qusay/.codex/worktrees/rec13fi/agent/docs/ml/v2/rec13f_i_localization_integration_preparation.md`

Verification: `npm test` (315 passed, one skipped), `npm run typecheck` (exit 0), actual Expo web and Android Hermes exports (exit 0). These are not a new APK build or physical-phone acceptance.

## Reproduce fictional rendering

Use this isolated checkout only. Do not run the baseline exporter in another agent's working directory: it temporarily replaces five presentation files in this checkout and restores their bytes in `finally`.

```powershell
node scripts/rec13fi-build-baseline.cjs
$env:CI='1'
$env:EXPO_OFFLINE='1'
$env:EXPO_PUBLIC_API_BASE_URL='http://127.0.0.1:18797'
$env:EXPO_PUBLIC_ALLOW_LOCAL_HTTP='true'
npx expo export --platform web --output-dir .qa/rec13fi/integrated-app
npx expo export --platform android --output-dir .qa/rec13fi/integrated-android
node scripts/rec13fi-preview-server.mjs C:/Users/Qusay/.codex/worktrees/rec13fi/agent/docs/ml/v2/rec13fi/mobile-render-fixtures.json
```

Open `http://127.0.0.1:18795/?lang=ar` (REC13B-W presentation) or `http://127.0.0.1:18796/?lang=ar` (integrated); replace `ar` with `en` for English. These are the real exported App.tsx with a loopback-only fictional DTO server. No real login, SQL records, health permissions, remote service or wearable synchronization is involved. Test bootstrap/session values are deliberately invalid outside the fixture server. Wait for `launch-splash` and `navigation-transition` to detach before taking screenshots.

The resource is eagerly bundled in English too. Measured bundle/startup overhead is documented, not claimed to be zero. The recursive `rec13fCatalogPresentation` utility is not applied to whole API responses or continuation summaries; active presentation uses the specific selectors. Retain that boundary during future integration.

## Future REC13C reconciliation

After owner authorization and a committed REC13C checkpoint, use a new worktree based on that checkpoint. Merge this prepared branch there with `--no-commit --no-ff`; reconcile overlapping display/plan/Screen/Home changes narrowly. Preserve REC13C meal validation, documented portions, safety, release policies and wearable integration. Do not replace those files wholesale. Re-run both languages and all plan selectors against REC13C's actual final response shapes. No merge, rebase, cherry-pick or push is authorized by this preparation checkpoint.
