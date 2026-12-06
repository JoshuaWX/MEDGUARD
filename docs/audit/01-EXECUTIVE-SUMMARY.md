# MedGuard audit — executive summary

> This report records the audit snapshot. See [remediation status](08-REMEDIATION-STATUS.md) for subsequent code changes, verification and open gates.

Audit date: 2026-11-19; database follow-up after Docker was started. Baseline: commit `5059269a300704f82e711ab69d2db291d65ac2b7` plus the existing modified and untracked working tree. This is a bounded audit, not certification: see the inventory and test ledger for what was and was not examined. Prior reports are historical evidence, not current test results.

## Release decision

**Do not release for live community care or alerting yet.** The repository's own [live-pilot gates](../operations/live-pilot-gates.md) list missing clinical and public-health review, a response partner, verified response points, privacy and safeguarding approvals, language review, community discovery, and a rehearsed exercise. These are documented gaps, not independently verified current organizational status. Selected local database authorization tests passed, but deployed authorization, native-device behavior, real integrations and end-to-end journeys remain unverified. Clinical safety cannot be established by software tests alone.

**P0 clinical safety blocker (A15):** in isolated synthetic testing, chat did not route “I cannot breathe” or “I cannot breathe and have chest pain” through its deterministic emergency response; ordering chest pain first did trigger it. The local service returned HTTP 500 for the first phrase, and live-model behavior was not tested. The rule needs urgent clinical review and regression coverage before real-user use.

The deployed project lacks the current pathway migration and functions (A14). Its legacy risk-change notification schedule remains active despite the current working tree's explicit retirement of that schedule (A17); actual delivery was not established. Other issues include inaccurate health-news freshness and publication dates (A01–A03), a disconnected news entry point (A04), an incomplete CI gate (A07), and dependency advisories (A08). These are not evidence that production has been compromised or that every alert is incorrect.

## Evidence collected

- **PASS:** mobile TypeScript, 18 runtime contracts, partner typecheck/build, five notification/chat unit tests, 16 pathway/auth/policy/source tests on retry, 11 website content contracts, website Astro check/build, Edge pathway and website-form type checks, and website validation/origin/email unit tests. These are scoped checks, not proof of complete journeys.
- **FAIL then PASS:** `npm run verify` stopped at a JSR manifest download error; `npm run edge:test:pathway` subsequently passed after dependencies became available. The aggregate command was not rerun to completion.
- **FAIL, isolated database suite:** after Docker started, a fresh temporary Supabase project applied all canonical migrations; 104 of 105 pgTAP assertions passed. One schedule assertion expects a legacy risk notification job deliberately retired by a later migration (A13). Application-schema database lint passed. The existing local project was not reset.
- **PASS, limited:** installed Android 1.1.0 build 5 opened Home, Updates, Care and Health; local partner password login and MFA reached the training dashboard. Local API returned a training warning for synthetic Kwara, no training warning for Osun, and emergency for a synthetic unconscious-person assessment. These do not validate a current APK build, real-world response or a clinical rule.
- **FAIL:** the chat emergency wording controls above (A15); Android and web reproduced the simultaneous source-error and empty-warning UI (A06). The deployed pathway function endpoints returned 404 (A14).
- **PASS, limited:** a direct synthetic Groq provider request returned a nonempty response using `openai/gpt-oss-20b`. This did not exercise MedGuard chat or establish the deployed model configuration.
- **FAIL / BLOCKED, limited:** direct Gemini completion requests for two listed models returned HTTP 404; another request had no HTTP response within the test window. Cause and deployed chat impact are unverified.
- **NOT TESTED:** actual push/SMS delivery, live AI through MedGuard, authenticated deployed RLS, and complete native and provider journeys. Read-only deployed metadata and anonymous checks are detailed in the inventory.
- **PASS, limited:** Playwright loaded the local public homepage and the partner sign-in shell; no browser console errors were reported in those observations. Sign-in, submissions, accessibility conformance, and other pages were not end-to-end tested.
- Website production audit: 10 dependency entries (8 high, 2 moderate); mobile production audit: 37 (1 critical, 18 high, 17 moderate, 1 low). Root and partner production audits reported zero. Counts are dependency findings, not demonstrated application exploits; assess affected code paths and runtime/build exposure.

The seven reports are: [inventory](02-FEATURE-INVENTORY.md), [findings](03-BUGS-AND-RISKS.md), [UI/UX](04-UI-UX-REVIEW.md), [security and clinical safety](05-SECURITY-AND-CLINICAL-SAFETY.md), [news proposal](06-NEWS-FEATURE-PROPOSAL.md), and [roadmap](07-PRIORITIZED-ROADMAP.md).
