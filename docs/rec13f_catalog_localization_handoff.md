# REC13F isolated catalog presentation handoff

Baseline Mobile commit: `cf1a5aef0f806b49e48ed42321147a32c7cb9e75`.
Baseline Agent commit: `f653090a8efc7a82472cec2972cd388ea0d81181` (completed REC13B).
Branch: `feature/rec13f-catalog-localization`.
Worktree: `C:/Users/Qusay/.codex/worktrees/rec13f/mobile`.

This delivery adds **new files only**. It intentionally does not connect shared Home, plan, API or wearable files while REC13B-W is active. No application configuration, package versions, authentication, database or native integration was changed. No merge/push occurred.

`src/localization/locales/rec13f.catalog.ar.json` is a byte-identical copy of the Agent's exact-source presentation resource: 12,747 labels covering 9,181 standalone foods, 2,825 ingredients, all 324 exercise entries (285 recommendable, 39 references), 112 habits, 54 wellness records and 36 food-class labels. It includes full guidance action/description companions. The English source, IDs and numeric fields remain authoritative and unchanged. Complete Arabic presence is not a claim of independently certified semantic accuracy; the Agent report lists 29 terminology cases awaiting human review.

## Required shared-file hooks — owner integration only

1. In `src/v3/display.ts` item-name selection, use `rec13fCatalogText(item.name_en, item.name_ar, lang)` **before** the old generic Arabic fallback. Looking up only `item.name_ar` cannot recover preparation, brand or fat-level distinctions already lost in a stored name.
2. In `src/v3/plan.ts` bilingual name/action selection, use the same exact-English lookup; alternatively apply `rec13fCatalogPresentation(payload)` once to the **presentation copy** of the fetched response, before it reaches the board/plan components. Never translate a request, ranking input or provider record.
3. `src/localization/presentation.ts` should continue to hide ordinary technical metadata and respect existing safety/release decisions. A legitimate brand or scientific identifier inside a translated Arabic description is not an untranslated English description. Use the reviewed Agent exceptions for QA, not a general Latin-text deletion rule.
4. Do not append this 12,747-entry table to the old `arabicDisplayText()` substring loop. The new lookup is exact and constant-time; fuzzy matching can borrow another food's qualifiers.
5. Do not change `src/wearables`, native Health Connect / HealthKit configuration, clinical eligibility or release policies as part of these hooks.

Potential overlap with REC13B-W: `src/v3/plan.ts`, `src/v3/RecommendationCard.tsx`, `src/v3/PlanView.tsx`, `src/v3/RecommendationBoard.tsx`, `src/screens/HomeScreen.tsx`, `src/screens/RecommendationsV3Screen.tsx` and general localization resources. None was edited here. Reconcile narrowly after owner approval; do not replace those files wholesale.

## Verification

In this isolated checkout, installed dependencies from the original checkout were read without modifying them. Vite writes its cache under this worktree's ignored `.qa/rec13f`.

```powershell
$env:REC13F_NODE_MODULES='D:/Velora-React-Native-main/node_modules'
node D:/Velora-React-Native-main/node_modules/vitest/vitest.mjs run --config vitest.rec13f.config.mjs
node D:/Velora-React-Native-main/node_modules/typescript/lib/tsc.js --project tsconfig.rec13f.json
```

Both exited 0: **4 tests passed**, dedicated strict TypeScript check passed. Tests iterate every label and verify original English, exact fallback, existing-wrong-name replacement, stable IDs/order/scores/safety/allergens/evidence and plan quantities. The initial Vitest attempt failed because Expo's base tsconfig could not resolve in the dependency-free worktree; the dedicated config fixes this without editing shared tsconfig or package files.

A fresh checkout with its normal dependencies installed can run:

```powershell
npx vitest run --config vitest.rec13f.config.mjs
npx tsc --project tsconfig.rec13f.json
```

No native APK rebuild, physical-phone visual acceptance or real-account persistence is claimed. After authorized integration, verify Home, all four categories and plans in Arabic/English on the existing Android build; also check RTL wrapping/icons. The Agent handoff contains the resource SHA, full audit, exact runtime invariance results and remaining terminology cases.

The final Agent/Mobile resource SHA-256 is `79905baa43a9ce0084c584978da53f9fa2e9efac9f55bbe94483d1abd685d8db`. A new scoped `src/localization/locales/.gitattributes` forces LF only for this resource. The Agent builder also writes LF explicitly, preserving reproducible digests on Windows and Linux. No shared root attributes file or existing locale resource was modified.
