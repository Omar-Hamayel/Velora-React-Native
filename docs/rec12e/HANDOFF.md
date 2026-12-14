# REC-12E — isolated localization handoff

Date: 2026-12-14, Asia/Hebron. **Implemented and tested independently; not integrated, pushed or deployed.**

## Isolation and pinned baselines

| Repository | Committed baseline inspected | REC-12E location / disposition |
|---|---|---|
| Mobile | `1f951cf6ca8ce76705357fe4c699f050949c1512` | `C:/Users/Qusay/.codex/worktrees/rec12e/mobile`, branch `feature/rec12e-localization`; implementation and tests committed locally |
| Agent | `24fe60bacf527fc8711081c27f896f76970f62f5` | `C:/Users/Qusay/.codex/worktrees/rec12e/agent-verification`, branch `feature/rec12e-localization`; verification only, no tracked changes or new Agent commit |
| Backend | `f2d03a76cbafe2c33a431a92af29c3ce044c9ed1` | Read-only inspection of committed language/context mapping; no changes or additional worktree needed |

These were the latest local committed snapshots when REC-12E began. Claude's uncommitted REC-12D implementation was not copied into these baselines. Creating worktrees changes Git's administrative metadata; no original working files were edited. Active original directories, their uncommitted work and database were left alone. No merge, rebase, cherry-pick or push was performed.

Local implementation commits:

- `cddf5541d0cad65e2f90bcddba5402d57bb78e3c` — isolated Arabic presentation and ordinary-view metadata cleanup.
- `d7a110147b187e33c779b9db42c50f5c83910a33` — Arabic portion fallback, expanded tests and pinned-engine parity runner/fictional fixtures.
- This handoff and evidence are in a subsequent documentation-only local commit; `git log -3 --oneline` identifies it.

## Resulting behavior

- Dedicated `rec12e.en.json` / `rec12e.ar.json` resources localize meal/routine slots, weekdays, exercise intensity labels, statuses and unit labels. Existing main locale files were not edited, reducing overlap with REC-12D.
- Arabic cards establish their own RTL layout; multiline text aligns right and icon/text rows follow direction. English stays LTR. All five rating stars now wrap together.
- Plan ingredient grams, nutrients, session minutes and missing values retain the server's quantities. Supplied Arabic portion descriptions are used; unknown medical units are preserved verbatim. No unit conversion is inferred.
- Missing-information prompts use readable measurement labels, with a neutral localized fallback for unknown internal fields. A restriction without wording displays a precaution-unavailable notice instead of its internal code. Existing human-readable precautions and stop criteria remain intact.
- Measurement timestamps remain intact in the response and are formatted for display. Date-only values keep their calendar date; ambiguous timestamps are not assigned a guessed timezone. `measured_at` is recognized alongside the existing `date` field.
- Missing Arabic source wording is explicitly identified as English fallback. No new translation of clinical instructions or thresholds was generated. Existing Arabic validation notices and production gates remain in force.
- Ordinary recommendation/plan views no longer display rule-version/approval-count footers, plan-version captions or an explanation of a score that is not shown. All original response fields and stable item IDs remain intact. Developer inspector/research tools retain their technical metadata.

No endpoint, authentication, feedback action, profile persistence, algorithm, clinical rule, threshold, release decision, ranking, native health integration, computer vision or database schema was changed.

## Actual verification

| Check | Actual result |
|---|---|
| `npm.cmd ci --ignore-scripts --no-audit --no-fund` | Exit 0; dependencies installed inside the new mobile worktree |
| `npm.cmd run typecheck` | Exit 0 |
| `npm.cmd test -- --reporter=dot` | Exit 0; **284 tests passed in 23 files** |
| `node scripts/rec12e-preview-build.cjs` | Exit 0; actual Expo web export of fictional preview; original app entry restored byte-for-byte |
| `node scripts/rec12e-browser-check.mjs` | Exit 0; Arabic/English at 320 and 393 px, 4/4 cases; no page errors or unexpected requests |
| Pinned engine locale runner below | Exit 0; **16/16 actual profile pairs**, all 16 disease combinations, production and pilot policies; 107.59 seconds |
| `git diff --check` | Exit 0 |
| Agent verification worktree `git status --short` | Empty after execution |

Environment: Windows, Node v24.21.0, npm 11.19.0, Expo SDK 58, headless Microsoft Edge through Playwright; existing `D:/Velora/.venv/Scripts/python.exe` reused read-only for offline engine execution. Fresh mobile dependencies were installed locally instead of sharing a mutable `node_modules` with Claude.

The initial unit run exposed two expected obsolete assertions for the old untranslated labels; they were updated. The new API parity test initially compared request-specific `AbortSignal` object identity. It now verifies that a signal exists and compares the actual URL, headers, method and body independently of the fresh timeout object. Final results above are from the passing runs.

### Language invariance

The unit suite includes both locales across all 16 synthetic disease-combination fixtures. Deep-frozen response objects detect mutation. Tests compare IDs/order/ranking scores/eligibility retained in the full payload, category counts, meal IDs, grams, nutrients including nulls, and session types/minutes. Mocked authenticated recommendation and plan requests have identical URLs, headers, method and body in both languages. These transport tests do not claim live HTTP integration.

Separately, the unchanged committed Agent was actually executed for the first existing fictional profile in every disease combination, changing only raw `locale` between `en` and `ar`. This produced 32 profile/locale executions, 64 direct recommendation policy views, 32 internal plan generations and 64 released plan policy views. All 16 pairs had equal recommendation IDs, candidate IDs, ranks, scores, item eligibility, category status, session status, internal plan signatures and released plan quantities/statuses. Signatures include food IDs/grams/nutrients, meal IDs, exercise IDs/durations/intensity, habit IDs/times, wellness IDs/days and integrated item IDs/times.

English and Arabic wording, language notices, opaque computation identifiers and timing diagnostics are not required to match. This is behavioral equality over these profiles, not an exhaustive proof for every input. No REC-12D uncommitted engine code was tested or integrated.

The engine runner sets one thread for native math libraries and runs serially. A Python audit hook blocks filesystem mutations outside its own output directory; bytecode writes are disabled. It reads the existing public nutrition/reference caches and FDC SQLite reference dataset, not the original application/production database. Raw paired fictional outputs remain locally under `.qa/engine-locale/`; concise results are committed under `evidence/`.

### Reproduction

From the isolated mobile worktree:

```powershell
npm.cmd ci --ignore-scripts --no-audit --no-fund
npm.cmd run typecheck
npm.cmd test -- --reporter=dot
node scripts/rec12e-preview-build.cjs
node scripts/rec12e-browser-check.mjs
$env:PYTHONDONTWRITEBYTECODE='1'
$env:PYTHONHASHSEED='0'
& 'D:/Velora/.venv/Scripts/python.exe' -B scripts/rec12e-engine-parity.py --snapshot 'C:/Users/Qusay/.codex/worktrees/rec12e/agent-verification' --profiles 'D:/Velora-Evaluation-Workspace/independent-accuracy/expert_profiles.json' --output .qa/engine-locale
```

That is the actual engine command used. For a portable replay, `--profiles tests/fixtures/rec12e_engine_profiles.json` contains the same selected 16 fictional profiles with unchanged raw data. The original 100-profile file SHA-256 was `1974e5ac091f2cd7409a7bda0d6bc378ad095b3655b1c01bcc2eebe4c29bd658`. The runner requires the recorded Agent commit and its existing reference artifacts/dependencies. It fails rather than silently rebuilding an external cache or changing the engine.

The preview build temporarily changes only this worktree's `package.json` entry inside a `try/finally`, restoring its exact contents. It exports to ignored `.qa/rec12e-web`. The browser runner opens a temporary loopback server on port 18126 and closes it and the browser in `finally`. All preview health values are explicitly fictional; no account, real backend or application database is used.

## Overlap and integration boundary

**Observed direct overlap: `src/v3/RecommendationCard.tsx`.** Claude's active REC-12D changes add research-item types/imports, a `research` prop, rank/experimental pills, experimental-rule details and different read-only behavior. REC-12E changes nearby imports/title/description/details and the rating-star group. These import and expanded-details hunks may conflict. When the owner authorizes integration after REC-12D finishes, retain Claude's research prop, badges, experimental-rule details and feedback/read-only behavior while applying the display-only changes. Do not overwrite the file wholesale with either version.

REC-12D was also changing `App.tsx`, `src/api/v3Api.ts`, the main Arabic/English locale JSON files, `HomeScreen.tsx`, `RecommendationBoard.tsx` and new research screens/model/tests. REC-12E did not edit those files except the separate ordinary `RecommendationsV3Screen.tsx` listed below; `RecommendationBoard.tsx` itself is unchanged in this branch. New REC-12E resources avoid a direct merge hunk in the main locale files.

Potential future semantic overlap: REC-12D may start using `PlanView.tsx`, `plan.ts`, `experience.ts`, `display.ts`, shared `ui.tsx` or the same card layout. Recompute the overlap against the completed REC-12D commit before integrating. Do not assume today's observed file intersection is final. Re-run locale parity against that completed snapshot without altering its policies to make it pass.

## Changed-file inventory

- Presentation resources/helper: `src/localization/locales/rec12e.en.json`, `src/localization/locales/rec12e.ar.json`, `src/localization/presentation.ts`.
- Ordinary views: `src/screens/RecommendationsV3Screen.tsx`, `src/v3/RecommendationCard.tsx`, `src/v3/PlanView.tsx`, `src/v3/EducationSection.tsx`.
- Display helpers/layout: `src/v3/display.ts`, `src/v3/experience.ts`, `src/v3/plan.ts`, `src/v3/ui.tsx`.
- Regression tests/fixtures: `tests/rec12e.test.ts`, `tests/v3-plan.test.ts`, `tests/fixtures/rec12e_engine_profiles.json`.
- Reproducible visual/offline checks: `tests/preview/rec12e.tsx`, `scripts/rec12e-preview-build.cjs`, `scripts/rec12e-browser-check.mjs`, `scripts/rec12e-engine-parity.py`.
- Handoff and concise evidence: `docs/rec12e/`.

## Evidence and remaining checks

- [Browser assertions](evidence/browser-results.json), [actual engine locale results](evidence/engine-locale-results.json).
- [Arabic recommendation screenshot](evidence/ar-recommendations.png), [English screenshot](evidence/en-recommendations.png), [Arabic plan screenshot](evidence/ar-plan.png).
- Full command logs, all 320/393 px screenshots and paired fictional native outputs remain locally under ignored `.qa/`.

Independent REC-12E implementation is tested. **REC-12D integration remains intentionally unexecuted.** Actual Android/iPhone rendering, native RTL restart behavior, VoiceOver/TalkBack and long-text behavior with system font enlargement still need device acceptance. Browser results are not claimed as physical-phone evidence. Untranslated source clinical wording stays English with a notice; this work does not establish clinical-language validation. No original database or real account was used, and no native health synchronization or deployment success is claimed.
