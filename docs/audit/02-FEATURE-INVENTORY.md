# Feature inventory and test ledger

> This report records the audit snapshot. See [remediation status](08-REMEDIATION-STATUS.md) for subsequent code changes, verification and open gates.

Snapshot: 2026-11-19, commit `5059269a300704f82e711ab69d2db291d65ac2b7` plus uncommitted work. Status describes evidence collected, not production availability. PASS applies only to the stated check; code presence is not a functional pass.

## Architecture

Expo/React Native app → Supabase Auth, Postgres/RLS, storage and Edge Functions; partner React/Vite console → partner functions and MFA-scoped data; Astro website → waitlist and inquiry functions. Edge functions call configurable AI, push/SMS and public information sources. `ml/` contains experimental forecasting and ingestion pipelines. `supabase/migrations/` is the canonical migration ledger; `db/migrations/` is historical. Deployment configuration includes `website/vercel.json`, `partner-console/vercel.json`, `supabase/config.toml`, and `.github/workflows/`.

## Feature matrix

| Surface / capability | Evidence | Status and test result |
| --- | --- | --- |
| Welcome, sign-in, registration, profile completion, recovery, guest mode | `mobile-expo/src/navigation/RootNavigator.tsx`, `screens/SignInScreen.tsx`, `screens/SignUp*.tsx` | Implemented paths; **NOT TESTED** end-to-end. Typecheck PASS only. |
| Home, area selection, warnings and action guide | `screens/HomeScreen.tsx`, `screens/UpdatesScreen.tsx`, `hooks/CholeraPathwayContext.tsx` | Partial verification: navigation contracts and domain tests PASS; full mobile journey NOT TESTED. |
| Cholera urgency, response points, handoff and community report | `screens/CareScreen.tsx`, `screens/CommunityReportScreen.tsx`, `services/choleraPathway.ts` | Domain and isolated pathway pgTAP tests PASS, including emergency and exact-area rules; network, full consent-to-acknowledgement and device flow NOT TESTED. Training-only clinical content is not live clinical validation. |
| My Health, check-ins, profile, medications, cycle and wellness | `screens/MyHealthScreen.tsx`, `screens/ProfileScreen.tsx`, `screens/CycleTrackerScreen.tsx` | Contracts/typecheck PASS; persistence, isolation and native features NOT TESTED. Profile has medication text lists, not a verified drug database. |
| AI chat and emergency routing | `supabase/functions/chat/index.ts`, `_shared/chat-safety.ts`, `screens/ChatbotScreen.tsx` | Existing unit tests PASS; synthetic isolated emergency wording test FAIL (A15). Configured live AI response and medication safety NOT TESTED. |
| Alerts, maps, research and forecasts | `screens/AlertsScreen.tsx`, `screens/MapScreen.tsx`, `screens/ResearchLabScreen.tsx`, `ml/` | Contracts protect selected paths; runtime, forecasts and map accuracy NOT TESTED. Forecasts remain experimental. |
| Health News list/detail, ingestion and notifications | `screens/HealthNewsScreen.tsx`, `screens/HealthPostScreen.tsx`, `functions/ingest-health-news/index.ts`, `services/notificationRouting.ts` | Partial/disconnected: screen registered and notification route exists; normal home entry is unmounted (A04). Ingestion, actual feed, push and SMS NOT TESTED end-to-end. |
| Partner console and MFA | `partner-console/src/App.tsx`, `functions/partner-pathway/` | Typecheck/build and domain tests PASS. Synthetic local password login and TOTP enrollment reached the training-organization dashboard and warnings screen. Other roles, mutations, isolation and deployed MFA remain NOT TESTED. |
| Public website and forms | `website/src/pages/`, `functions/join-waitlist/`, `functions/submit-website-inquiry/` | Website build/content contracts and validation tests PASS; homepage shell rendered. Real form submissions, mobile visual review, and delivery NOT TESTED. |
| Push, SMS, USSD | `functions/notify-area/`, `dispatch-*`, `ussd/` | Unit contracts PASS; provider delivery, opt-out, receipts and native notifications NOT TESTED. |
| Medication search, OCR/scanning, interaction checking, reminders | Search of `mobile-expo/src/screens` and `services`; `chat/index.ts` medication intent | No dedicated implementation established by this audit. **NOT TESTED**; do not market as verified. Chat-generated information is not a validated interaction database. |
| Database policies, migrations and storage | `supabase/migrations/`, `supabase/tests/` | Isolated migration replay and selected pgTAP tests ran; overall suite FAIL due to A13, with 104/105 assertions passing. Selected deployed policy metadata inspected; authenticated isolation and storage remain unverified. |

Registered secondary routes also include Account, Settings, Profile, BrainReport, CycleTracker, HealthNews/HealthPost, ResearchLab, ExperimentalMap, GeneralMap and CommunityReport; see `RootNavigator.tsx`. The primary tabs are Home, Updates, Care and Health (`TabNavigator.tsx`). Individual secondary screens were not all run or visually inspected.

## Reproducible test ledger

| Check | Result | Evidence / limit |
| --- | --- | --- |
| `npm run verify` | FAIL | Stopped at `edge:test:pathway`: JSR `@std/assert` manifest download failed. Later individual retry passed; aggregate not rerun. |
| `npm run mobile:typecheck`, `mobile:test:contracts` | PASS | 18 contracts; typecheck is not a device test. |
| `partners:typecheck`, `partners:build` | PASS | Vite production build completed. |
| `edge:test:notifications` | PASS | 5 tests. |
| `edge:test:pathway` | PASS on retry | 16 tests, after initial network-related failure. |
| `edge:check:pathway`, `edge:check:waitlist`, `edge:check:inquiry` | PASS | Type checking only. |
| `edge:test:waitlist`, `edge:test:website-origin`, `edge:test:inquiry`, `edge:test:website-email` | PASS | 6, 2, 5 and 2 tests respectively. |
| `website:test:content`, `website:build` | PASS | 11 tests; Astro: 0 errors/warnings/hints; build emitted a >500 kB chunk warning. |
| Isolated Supabase migration replay | PASS | After Docker started, a uniquely named temporary local project applied the canonical migrations. Existing project containers and data were not reset. |
| `supabase test db --local` | FAIL | Eight files, 105 assertions; one failure in `notifications_pipeline_test.sql` expecting a retired schedule (A13). Other seven files passed. |
| `supabase db lint --local --schema public,private --level warning --fail-on error` | PASS | No application-schema errors found in the isolated database; warnings would not fail this command. |
| Playwright local homepage and partner sign-in shell | PASS, limited | DOM snapshots; no console errors at observed points. No submission or authenticated operation. |
| Android installed APK | PARTIAL PASS / FAIL | Android 16, installed v1.1.0 build 5: Home, Updates, Care and Health opened. A06 reproduced in Updates. APK was installed in September and may differ from the current working tree. No user data cleared or submitted. |
| Expo web | PARTIAL PASS / FAIL | Current tree in offline, unconfigured mode: guest entry, area picker and navigation to Updates/Care worked; A06 reproduced. Connected web backend and full journeys not tested. |
| Synthetic local partner | PASS, limited | Local auth password + TOTP enrollment reached the training admin dashboard and warnings. Not deployed verification. |
| Isolated pathway API | PASS, limited | Synthetic Osun returned no training warning; Kwara/Ilorin West returned one training item; unconscious-person urgency returned `emergency`. |
| Isolated chat emergency controls | FAIL | “I cannot breathe” returned HTTP 500 without an emergency response; “I have chest pain and cannot breathe” and “I am unconscious” returned 200 with emergency flag. See A15. |
| Deployed anonymous read-only probes | PARTIAL | Configured project: `health_posts` 200; `health_checkins`, `profiles`, `push_devices` returned 401/42501; three pathway tables returned 404/PGRST205. Both pathway function GET probes returned 404/NOT_FOUND; chat GET returned 405. No writes or authenticated RLS tests. See A14. |
| Deployed management metadata | FAIL / PARTIAL | Read-only CLI management query: pathway migration and three pathway functions absent; two website migration names exist under different versions; selected owner policies inspected. Active legacy risk-change schedule remains (A17). Migration names and function inventories do not prove source-code equivalence. Direct database connection timed out; Management API query succeeded. |
| Direct live providers, synthetic prompt | PASS / FAIL / BLOCKED | Groq `openai/gpt-oss-20b` returned HTTP 200 and nonempty output. Gemini `gemini-2.5-flash` and `gemini-2.5-flash-lite` completion requests returned 404; `gemini-flash-latest` produced no HTTP status. Model listing succeeded. This does not test the configured deployed model, chat safety, fallback or the app. |
| Connected Expo web backend | BLOCKED | An automatic approval review rejected the attempted local-backend launch command without providing a reason. The offline web run succeeded; this does not establish connected web behavior. |
| iOS, screen readers, real pushes and end-to-end journeys | NOT TESTED | No isolated device/backend/provider setup established for those flows. |
| `npm audit --omit=dev` | FAIL for mobile and website | Registry advisories; counts and caveats in executive summary. Root and partner: PASS, zero entries. |

No regression tests were added: reproducing the identified news defects properly requires extracting injectable ingestion/clock boundaries; duplicating the implementation in a test would not prove behavior. No application fixes were made.
