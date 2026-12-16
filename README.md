# VeLora existing mobile app

## Team handoff (3 December 2026)

Branch `feature/ai-v2-rebuild`, tag `velora-team-handoff-2026-12-03` (do not push local `main`). The full guide is
`docs/TEAM_HANDOFF.md` in the Agent repository (https://github.com/Omar-Hamayel/Velora_Agent, same branch).

- Expo SDK 58, React Native 0.88, Node.js 24; `npm ci`.
- Copy `.env.example` to `.env.local` and set `EXPO_PUBLIC_API_BASE_URL` (the Backend, never the Agent). For a phone
  with Expo Go, `node scripts/start-local.cjs` (or the Agent's `deployment/local-dev-stack/start-stack.ps1`) sets it to
  `http://<LAN IP>:5218`.
- Checks: `npx tsc --noEmit` (clean) and `npx vitest run` (158 passed on 3 December 2026).
- Not yet confirmed on a physical device: the iPhone photo upload fix (`e0fc438`) and the newer v3 screens.

22 November light-activity update: current local recommendations can show limited gentle activities for an inactive T2D user after the complete current screening permits that branch. exerciseDecision.activityScope=light_daily_activity displays a bilingual notice explaining the limited scope; caution remains visible. Symptoms, concerning readings, restrictions or unresolved information still prevent release. This does not certify clinical suitability. APIs/model weights are unchanged apart from the optional v2 response scope metadata; see the Agent policy/evidence document. TypeScript and 126 mobile tests pass; four bilingual form/scope UI fixtures pass. Existing diagnosed T2D is shown from the owned health profile for review in a new check; the medication question is explicit, unselected, and sent through the existing supported DTO. Old answers are not rewritten.


## Home and reminder usability follow-up — 22 November 2026

Arabic Home greeting places the avatar on the right and the right-aligned greeting/name to its left. Health Records on Home and Profile include Scheduled reminders directly below Medication, with consistent dividers before the safety row. Medication has a styled reminder entry even when no medication is recorded. Glucose, BP and lab schedules are available independently of medication; recorded diagnoses only prioritize their order.

Weather stores only an account-scoped consent bit on the device, never coordinates. On opening/resuming and the existing 15-minute foreground refresh, prior consent plus current OS permission allows a silent coarse-position refresh, including after server context is lost. Denial/revocation does not trigger an automatic permission prompt. Disable under Weather settings records false and stops automatic renewal.

On native devices, the notification action reflects actual OS permission and the saved per-account/device switch: Turn off notifications on this device cancels VeLora pending/presented notifications, keeps server schedules, and prevents later automatic sync from re-enabling them. Explicit Enable resumes scheduling; saving a schedule does not undo the switch. Foreground notification banners/list delivery are enabled; phone settings still control presentation. Permission state is checked again when returning from system settings. Remote push delivery was not added.

Verification: TypeScript passed; 122 unit/API tests passed. Nine affected bilingual/browser fixtures passed (weather denial/retry, silent consent recovery/revocation, reminders, medication save and Home/direct entry); the final Home/Profile navigation refinement was checked separately in both languages. Native Expo Go notification delivery and GPS remain physical-device checks. Backend and Agent interfaces, model weights and database schema were unchanged in this UI follow-up. Local services remain running; no push or server deployment.


## Reminders, model connection and current weather — 22 November 2026

`npm start`, `npm run web`, `npm run android` and `npm run ios` now use the same local Backend/Agent path as `npm run start:local`. `npm run start:configured` explicitly uses the environment-configured API for hosted-service work. This avoids an old .env.local domain silently selecting earlier server inference while developing locally.

The Home bell and Profile reminders entry open user-chosen measurement and medication schedules. Health onboarding asks about schedules after profile persistence; saving a new medication offers its reminder. Choose every 1/2/3/7 or 1–365 days, a first date and HH:mm. No clinical measurement frequency or medication dose is inferred. Permission is requested only through explicit saving/enabling. Expo58 local notifications work independently of a remote push server; physical-device delivery still needs verification. The device queues the next 60 occurrences and refreshes on reopening/resuming, foreground checks and saves. Keep opening VeLora regularly. Same-date entered readings remove their missing-reading prompt and pending notifications; medication end/deletion and logout are respected. Lock-screen text omits medication names and measurements.

After weather consent, the main card shows provider weather, Celsius temperature, daylight/night and local time. Revocation remains under Weather settings. Nighttime clear weather uses a moon and Clear, rather than calling it Sunny. Exercise holds now explain the actual cause; current complete screening and compatible measurements/limitations remain required. The later exercise training follow-up uses cs_5caa366442be, a single forest now covering all four catalog categories. Exercise receives bounded learned ranking after existing screening/safety gates. It is trained on weak rule labels, not real comfort outcomes; the catalog still has ten distinct exercises. Existing mobile APIs and feedback actions are unchanged.

## Current weather and bilingual layout fix

The local launcher includes the updated weather flow. Expo Go checks foreground permission and device location services, uses a recent bounded cached position when available, and limits a new position request to 20 seconds. Permission/services errors offer a settings action; each failure has an English/Arabic explanation and warning appearance. Consent already saved is retained if plan generation fails. Browser location requests work without permissions.query; phone browsers on plain LAN HTTP must use Expo Go or HTTPS. The Backend obtains verified weather from Open-Meteo and keeps the existing optional-context fallback when the provider is unavailable.

Weather cards, exercise safety form/header/review rows and measurement notices use left-side icons and right-aligned wrapped Arabic text. English stays left-aligned. Current TypeScript and 97 unit/API tests pass. Actual Expo Go GPS/settings interaction still needs a physical-device check. Local exercise is conditionally enabled through screening, as described below; historical verification counts/gates later in this README describe their original dates.

## All-local run and team checkout

Use Node.js with npm, run `npm ci`, start the existing Backend with its lan profile (5218) and Agent with deployment/run_local.py (8000), then run `npm run start:local` here. This launcher calculates the PC's LAN address, points Expo at the local Backend, and enables the screening entry points. Optional VELORA_LAN_IP and VELORA_BACKEND_ORIGIN select a different private interface/Backend. Open http://localhost:8081 on the PC or scan the Expo Go QR code on a phone on the same network.

Log out/in once to refresh older sessions that lack account gender. Open Health Records → Exercise safety check, answer about current symptoms and fatigue, and save. Same-UTC-day complete answers are required for this local feature. Restrictions, symptoms or clearance requirements can keep exercise unavailable, with a visible explanation. No answer is preselected or treated as “no” when missing. Saving a changed check queues regeneration through the existing Backend workflow.

The standard hosted API configuration is still available for deployments. The explicit start:local command overrides it for this session so the phone and PC use the same current local services. This private team checkout includes application source, assets, lockfile, shared configuration examples and test sources. node_modules, native build caches, local environment overrides and test reports are ignored. Backend private service keys have no place in the mobile bundle.

Measurement notices, 21 November 2026. Saving a lab or blood-pressure reading displays optional server-provided adult reference comparisons above the form/list, with the actual measurement date and units, localized in English and Arabic. This is an in-app notice, with no background push delivery. Plan details expose the stored model version so the deployed and local paths can be distinguished. The local backend is configured for v2; the phone's hosted service uses its deployed configuration until manually updated. Lab/BP saving already queues an idempotent refresh. A distinct generation can retain appropriate prior items, especially because the experimental forest approximates existing rule scores. No randomized rotation or new clinical model was introduced.

Location/weather update, 21 November 2026. The recommendation screen now shows an explicit location consent action before plan details. Tapping it requests the OS foreground permission and sends coarse coordinates to the authenticated context endpoint. Existing consent permits a fresh foreground position at most every 15 minutes, with no repeated permission prompt. Denial/revocation prevents acquisition. Opening/returning to the app, using Refresh, and a 15-minute foreground timer call the existing idempotent ensure endpoint. The server uses its clock and the device IANA time zone, caches verified provider weather, and generates again only when the plan hash changes. Changing numeric temperature alone keeps the plan stable. A location failure retains the optional-context fallback. Deployment requires the context endpoint and Backend v2 settings. Exercise output is still blocked by the existing Agent and Backend release gates, so exercise context unit tests demonstrate ranking policy only. Native phone GPS/permission testing remains outstanding.

Existing Expo58/ReactNative0.88 app, with its original navigation/screens and visual style. en/ar localization and actual local ASP.NET recommendation/feedback integration are implemented. Overall readiness PARTIAL: browser E2E passes, native device/RTL and Arabic medical review remain.

Start with [local setup](LOCAL_END_TO_END_SETUP.md), [readiness](LOCALIZATION_READINESS.md), [API mapping](docs/MOBILE_API_MAPPING.md), [tests](MOBILE_LOCALIZATION_TEST_RESULTS.md) and [translation review](ARABIC_TRANSLATION_REVIEW.md).

`npm ci`, then configure EXPO_PUBLIC_API_BASE_URL from .env.example (required: there is no default backend, so a session never reaches a backend by accident). Use existing `npm start`/`npm run web`/`npm run android`; local exported web tests use explicit loopback settings. `npm run typecheck`, `npm test`, `npx playwright test` (requires the isolated fixture: `VELORA_MOBILE_EVIDENCE` and `VELORA_E2E_BACKEND`; each spec verifies read-only that the backend serves the fixture's `Velora_Mobile_*` LocalDB before writing). No FastAPI URL or private service secret belongs in the mobile bundle.

Language is presentation-only: changing it preserves medical IDs, units and recommendation semantics. Historical localization-only evidence below predates the Stage 20/21 model integration described above. No deployment is part of this local handoff.

## SDK 58 upgrade — 31 October 2026

Current Expo SDK 58.0.22/React Native 0.88.1/React19.3.0. See [upgrade evidence](SDK58_UPGRADE.md). Typecheck,42 existing tests,2 SDK browser smoke tests,20 Expo Doctor checks and all-platform JS exports pass. Restart Metro with `npm run web -- --port 18082 --localhost --clear`; rebuild custom development clients for SDK58. Native installed-app/device checks remain outstanding.

## Profile, dates and sign-in — 1 November 2026

The profile now has a **My health conditions** section. It reads the authenticated user's `/api/User/UserDisease` records separately from the shared catalog, marks saved conditions, and offers the remaining supported choices. Add, edit diagnosis date and confirmed removal reuse the existing POST/PUT/DELETE routes. Older entries are shown for review and are never automatically converted into a specific diagnosis. No patient account was changed during development.

The shared date input now opens a month/year/day calendar on all platforms while keeping manual DD/MM/YYYY entry and ISO API dates. Sign-up uses the same control with its existing minimum-age restriction. **Remember me** is an explicit sign-in choice: unchecked sessions stay in memory, checked sessions use the existing session store, onboarding token refresh respects the choice, and passwords are never persisted. Existing stored sessions remain compatible. Profile sections use consistent spacing.

Verification: `npm test -- --reporter=dot` — 51 passed; `npm run typecheck` — exit 0; `npm run test:sdk-upgrade` — 6 passed against a loopback Metro at port 18083. Browser API calls are intercepted with synthetic data and do not reach production. Run that isolated server with `npm start -- --localhost --port 18083`; `VELORA_PRESENTATION_URL` optionally selects a different test origin. Native Expo Go touch/keyboard checks and real-server write verification remain separate from the demonstrated browser tests.

## Daily plan update — 3 November 2026

Home now separates remaining/completed tasks and owned paged history, with completion undo and update timestamps. Daily/profile-versioned generation uses durable post-commit jobs, time-zone-aware day boundaries, debounce and bounded retries. Stale plans are hidden. Completion is a cooldown exclusion; Like is a ranking signal. Backend schema migration and the coordinated Python/backend update are required before using the new mobile flow. See the backend `docs/integration/DAILY_RECOMMENDATION_LIFECYCLE.md`. Historical baseline notes above describe their original verification dates. No production migration/deployment was performed.

## Compatibility follow up 21 November 2026

Stage 20/21 adds optional trained-model metadata on the existing recommendation read DTOs, a localized preliminary-model explanation, and explicit foreground consent for coarse-location weather. Server-side provider data is authoritative; denied/missing location keeps recommendations available. Coarse coordinates are not persisted on the phone; server retention is memory-only for at most 24 hours. Weather controls remain hidden when the new Backend endpoint is unavailable. Expo remains SDK 58, with the compatible expo-location module. Current verification: TypeScript, 81 unit/API cases, 14 browser fixtures and a focused final weather/Arabic case pass. Physical-phone GPS/permissions remain a separate check; no production domain was changed.

Applied Expo's recommended SDK 58 patch set (Expo 58.0.26) and updated the lockfile; React and React Native versions remain unchanged. `expo install --check`, TypeScript and 77 unit/API tests pass; all 13 SDK browser fixtures pass after the update. A compatible npm audit fix patched node-forge; three moderate Expo/fingerprint/minimatch audit entries remain, and no forced downgrade to SDK 52 was applied. These browser cases use controlled synthetic API fixtures; the current full Backend HTTP/SQL test gate is blocked by Windows Application Control and live physical-device/full-stack acceptance is not claimed. See Backend docs/integration/PRE_STAGE20_READINESS_2026_11_21.md.
