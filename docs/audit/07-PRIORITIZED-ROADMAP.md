# Prioritized roadmap

> This report records the audit snapshot. See [remediation status](08-REMEDIATION-STATUS.md) for subsequent code changes, verification and open gates.

## Immediately: establish a safe baseline

1. Block real-user use of chat pending clinical review and correction of deterministic emergency wording (A15). Keep the rest in historical training mode; obtain current evidence for each live-pilot gate (A09).
2. Fix and test source failure, dates and freshness (A01–A03); limit any news delivery until the owner can identify stale, withdrawn and failed sources.
3. Urgently investigate the active deployed legacy risk notification schedule and potential delivery (A17); reconcile missing deployed pathway resources and differing migration versions with the project owner (A14). Update the stale database schedule assertion without re-enabling research alerts (A13), align CI (A07), triage dependency advisories (A08), and expand isolated database/RLS coverage.
4. Evaluate medication chat and external data handling with clinical and privacy reviewers (A10–A11). Avoid claiming interaction checking, OCR or medication safety validation without a verified implementation and evidence.

## Before a bounded pilot

Complete end-to-end synthetic tests across mobile, partner, website, database and providers; test offline, stale, authorization, retry and notification failures. Verify deployment and device behavior. Complete discovery, independently review guidance and translations, verify response points and run the documented household/operator exercise. Resolve A04–A06 and A12 based on observed usability; keep clinical actions distinct from general news.

Establish a clearly identified non-production Supabase project with test-only data, synthetic user accounts across at least two organizations, partner roles and MFA; compare the staging and production schema and function versions before testing. Connect an Android test device and, separately, an iOS device; capture native permission, offline/recovery and accessibility results. For real delivery, configure a staging push device and SMS provider with an explicitly designated test recipient and inspect delivery and failure receipts. Run synthetic chat through the staging application with the approved models, including unavailable-provider and fallback cases. To test deployed RLS without changing production data, use authorized existing test identities and non-sensitive test records, or first obtain a separately approved production test-data plan. Record independent named clinical, public-health, privacy, safeguarding and operational sign-offs; automated checks do not substitute for them.

## Next product work

Improve the reviewed warning → exact area → action → urgency → verified care → consented handoff loop first. After an accountable editorial operation exists, extend the existing news feed according to the [proposal](06-NEWS-FEATURE-PROPOSAL.md). Consider medication search, scanning, reminders or interaction checks only after user research, authoritative local data licensing, clinical ownership, privacy design and validation. Keep experimental forecasts in research until independently validated; remove or simplify disconnected surfaces only after confirming their intended use.

Fixes require a separate approved branch and focused regression tests. This report does not assert that every issue has been found; see the inventory for untested areas.
