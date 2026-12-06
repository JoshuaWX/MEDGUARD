# Findings and risks

> This report records the audit snapshot. See [remediation status](08-REMEDIATION-STATUS.md) for subsequent code changes, verification and open gates.

Severity follows the requested P0–P3 definitions. Confirmed means demonstrated by an unconditional code path or observed command; runtime exploitation and deployment status remain unverified. References are relative to the repository root.

## A01 — P1 — Feed failures can be marked successful (confirmed code path)

`supabase/functions/ingest-health-news/index.ts:33` and `:39` read HTTP response bodies without checking `response.ok`; `:91` does the same for WHO. `:57–80` records `last_success_at` even if a parser returns no items. Reproduce with a synthetic 500 HTML response or incompatible markup: `fetch` resolves, parsing can return `[]`, and the success update still runs. This can make a broken source appear checked. No live feed invocation was performed. Fix by checking HTTP status, validating expected document shape, distinguishing a legitimate empty feed from parse failure, checking status-write errors and exposing per-source failure/age. Add mocked HTTP 500, malformed and genuinely empty fixtures.

## A02 — P1 — Unknown publication dates become current dates (confirmed code path)

`supabase/functions/ingest-health-news/index.ts:26` and `:52` substitute `new Date()` when parsing fails. Reproduce with a source item whose date is missing or malformed: its stored publication time becomes ingestion time. Old safety information may appear new. Preserve a nullable/unknown source date and show ingestion time separately; quarantine entries where a date is required. Add missing/invalid/old-date fixtures.

## A03 — P1 — News freshness can mislead when one source fails (confirmed code path)

`mobile-expo/src/hooks/useHealthFeed.ts:83–90` selects only the latest success across sources, ignores the status-query error, and `:112` substitutes cache time. `screens/HealthNewsScreen.tsx:71` labels the result “Sources last checked” or claims regular checking when unknown. Reproduce with one current source and one stale/failed source, or status access failure: the UI cannot distinguish the source states. Track and display individual source attempt/success/failure and stale thresholds; do not label cache time as source verification. Test offline, partial-source failure and old-cache cases.

## A04 — P2 — Normal Health News entry is disconnected (confirmed by source tracing)

`components/HealthNewsCard.tsx:37` navigates to `HealthNews`, and `RootNavigator.tsx:153` registers the screen; repository search found the card exported by `components/index.ts` but not mounted in a screen. The notification route remains a possible entry. Reproduce by tracing primary tab screens and component references; full device navigation was not run. Decide placement as part of the news proposal, then add an explicit entry and navigation test if approved.

## A05 — P2 — Detail loading is shown as missing (confirmed code path)

`screens/HealthPostScreen.tsx:22–34` ignores `useHealthPost`'s loading state and displays “no longer available” whenever `post` is initially undefined. Reproduce by opening a notification with only `postId` and a slow database response. An existing post can briefly look deleted; failed lookup is also not distinguished from missing. Render loading, missing and retryable error separately; test cold notification launch and network failure.

## A06 — P2 — Updates can show an empty result during a source error (confirmed code path)

`screens/UpdatesScreen.tsx` renders the `pathway.error` card and independently renders “No current reviewed warning found” whenever the selected area has no current items. Reproduced in the current Expo web build with an unconfigured backend and in the installed Android build: both messages appeared together. Although the copy says it is not a safety message, the simultaneous empty result is ambiguous. Make unavailable, loading, empty and stale states mutually distinguishable; test transitions.

## A07 — P1 — CI does not cover current verification suite (confirmed configuration)

`.github/workflows/ci.yml` runs selected mobile, notification, waitlist and DB checks but does not invoke `npm run verify`, partner build/typecheck, pathway unit/Edge checks, inquiry and email checks, or website content contracts declared in `package.json`. Reproduce by comparing CI steps to `verify`. A regression in excluded code may merge while CI is green. Align CI with the current suite, install partner dependencies, and keep DB tests isolated.

## A08 — P1 — Dependency advisories require triage (confirmed audit output; exploitability unverified)

`npm --prefix website audit --omit=dev --json` returned 8 high and 2 moderate dependency entries; mobile returned 1 critical, 18 high, 17 moderate and 1 low. The website audit includes [Astro advisory GHSA-98hj-9722-w3j8](https://github.com/advisories/GHSA-98hj-9722-w3j8) and transitive advisories. Reproduce with those commands against the recorded lockfiles and registry state. Determine reachable build/runtime paths, upgrade compatible versions, and rerun checks; audit counts alone do not establish exploitable product vulnerabilities.

## A09 — P1 — Live clinical and operational controls lack documented approval (documented release blocker)

`docs/operations/live-pilot-gates.md` records missing clinical/public-health review, verified response partners, privacy, safeguarding, language and community exercise. Actual external approvals were not independently checked. Obtain signed, dated evidence and owners before live use. Reassess the status rather than assuming this document is current.

## A10 — P1 — Medication advice depends on generative output (suspected clinical risk)

`supabase/functions/chat/index.ts:46–78` contains prompt-level restrictions and a medication intent requesting interactions/warnings; `:810–840` sends context to a model. The audit did not establish a validated authoritative interaction database or execute adversarial live-model tests. Unsafe or incomplete answers are possible, not demonstrated here. Limit claims, test with clinical reviewers and synthetic cases, and require authoritative data and explicit uncertainty before offering medication safety checks.

## A11 — P2 — Privacy and access controls not verified end-to-end (verification gap)

Profile conditions, allergies and medications are assembled into AI context (`chat/index.ts:597–620`, `:750–840`). Review user notice, provider terms, retention, deletion and consent/legal basis with the accountable privacy owner; verify what each configured provider actually receives. This is not a finding that data was improperly disclosed. Selected local RLS tests passed and selected deployed policy definitions were inspected; authenticated deployed isolation, storage and production headers remain unverified.

## A12 — P2 — Icon-only news navigation may lack accessible names (suspected)

`mobile-expo/src/screens/HealthNewsScreen.tsx:65` and `HealthPostScreen.tsx:56` use icon-only back `Pressable` elements without explicit accessibility labels. Inspect these controls with VoiceOver and TalkBack and test their effective touch areas. If their names or targets are insufficient, add platform-appropriate labels, roles and hit areas, then retest. This has not been demonstrated on a device.

## A13 — P1 — Database test expects a deliberately retired notification schedule (confirmed test failure)

On a fresh isolated Supabase project, all canonical migrations applied, then `supabase test db --local` failed assertion 11 in `supabase/tests/notifications_pipeline_test.sql:37`: three legacy schedules were expected but two were present. `supabase/migrations/20260909104229_cholera_action_pathway.sql:26–40` deliberately unschedules `dispatch-risk-change-notifications` and replaces its entry point with a no-op to keep research forecasts out of public alerts. The test expectation conflicts with that safety decision; this does not establish a missing required live schedule. Update the test to assert the risk schedule is absent and the two intended schedules are present, then rerun the full suite. Do not restore the retired job merely to make the test pass.

## A14 — P1 — Configured deployment does not expose pathway functions (confirmed endpoint result)

On 2026-11-19, read-only GET requests using the configured public key to the MedGuard Supabase host returned 404 `NOT_FOUND` for `public-cholera-pathway` and `partner-pathway`; the `chat` function returned 405, consistent with its POST-only handler. Anonymous requests for `pathway_reviewed_warnings`, `pathway_care_handoffs` and `pathway_community_reports` returned 404 `PGRST205`; `health_posts` returned 200, while selected private tables returned 401/42501. A subsequent read-only management inventory confirmed `public-cholera-pathway`, `partner-pathway` and `ingest-pathway-source` are absent from the deployed function list, and pathway migration version `20260909104229` is absent from migration history. A database catalog query found the three selected pathway tables absent from `public`. The website waitlist and inquiry migrations have matching names but different local and remote version numbers; content equivalence was not established. This discrepancy prevents the current pathway from operating against that deployment. Reconcile migration history, contents, grants and function versions with the owner before any deployment; do not blindly push migrations.

## A15 — P0 — Some severe breathing distress bypasses deterministic chat emergency routing (confirmed)

`supabase/functions/_shared/chat-safety.ts` matches `cannot breathe` only after `chest pain` within the same expression. The pure helper returned false for “I cannot breathe” and “I cannot breathe and have chest pain,” and true for “I have chest pain and cannot breathe.” In isolated Edge tests, the first phrase returned HTTP 500 without the emergency flag, while the chest-pain-first and unconsciousness controls returned 200 with the emergency flag. The 500 occurred in a local environment without configured AI provider credentials; live-model output and deployed behavior were not tested. Potential impact: a user describing a life-threatening symptom may receive no immediate emergency routing. Block real-user release, obtain clinical review of emergency criteria, and add deterministic, order-independent synthetic regression cases before enabling the feature.

## A16 — P2 — Historical warning counted as expiring soon (confirmed locally)

The authenticated local training dashboard displayed one “Warnings expiring soon”; its only warning was a 2017 historical replay. `supabase/functions/partner-pathway/index.ts:210` includes `training` and checks only whether expiry is less than 48 hours from now, so already-expired historical records qualify. Separate expired/training records from live upcoming expirations and add date-boundary tests. No deployed dashboard was tested.

## A17 — P1 — Deployed legacy risk notification schedule remains active (confirmed configuration; delivery risk unverified)

Reproduction: with authorized read-only management access, query `cron.job` for `dispatch-risk-change-notifications`; on 2026-11-19 its `active` flag was true and its `7 * * * *` hourly command referenced `dispatch_risk_change_notifications`. An aggregate query of `cron.job_run_details` showed 168 successful executions in the preceding seven days, most recently 2026-11-19 18:07 UTC. A successful scheduled job does not establish message delivery. The deployed database still has `public.dispatch_risk_change_notifications()`, and its definition lacks the retirement notice introduced by `supabase/migrations/20260909104229_cholera_action_pathway.sql:26–45`. That migration is absent from deployed migration history. The current product direction explicitly retires the schedule so research forecasts do not drive notifications. The job creates a risk of unintended notifications, but these metadata checks do not establish what it sent or whether delivery occurred. The responsible operator should urgently inspect the deployed job, function, delivery controls and logs, then agree and execute an appropriately reviewed mitigation; do not run unreviewed production changes as part of the audit.

## A18 — P2 — Gemini synthetic completion requests failed (confirmed direct-provider results; deployed impact unknown)

Using the local environment credential and a synthetic non-clinical prompt, a provider model-list request succeeded, but completion requests for `gemini-2.5-flash` and `gemini-2.5-flash-lite` returned HTTP 404. A request for `gemini-flash-latest` received no HTTP response in the test window. A direct Groq completion with `openai/gpt-oss-20b` returned HTTP 200 and nonempty content. These were separate provider tests, not MedGuard chat or deployed route tests; the actual deployed model values, failure cause, fallback behavior and clinical quality remain unverified. Investigate model availability and configured routes in an isolated environment, then test failure handling and fallback with synthetic cases.
