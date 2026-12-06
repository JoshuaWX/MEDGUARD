# Cholera pathway release readiness

Date: 2026-09-10. Scope: local historical-training build only.

## Delivery status

| Plan area | Status | Evidence or remaining work |
| --- | --- | --- |
| Honest four-destination app shell | Implemented locally | Home, Updates, Care, My Health; secondary Account menu and Research Lab. |
| Exact historical Kwara replay | Implemented locally | WHO 2017 source and five affected LGAs are seeded as `training`. |
| Reviewed warning and guide model | Implemented locally | Database constraints, RLS, publication policy, and partner commands. |
| Deterministic cholera urgency | Implemented locally | Four outcomes, rule version, source-grounded actions, and non-diagnostic possible-cause explanation. |
| Verified response-point discovery | Implemented locally | Only active cholera capability is returned; generic map results remain unverified. |
| Consented minimal handoff | Implemented locally | Verified account, explicit consent, expiry, referral code, audit event, and owner isolation. |
| Invite-only partner console | Implemented locally | MFA, organization roles, warning review, source/guide review, response-point status, handoff queue, report queue, and member controls. |
| Private community-report review | Implemented locally | Reports never self-publish; review and response acknowledgement are separate. |
| Official-source candidate adapter | Implemented locally | Secret-authenticated bounded intake with check/failure status; no live feed schedule is claimed. |
| Public notification isolation | Implemented locally | Reviewed live warnings only; training and Research Lab output cannot notify. |
| SMS/USSD operational delivery | Gated | Code fails closed unless the pilot flag and provider are configured. Gateway, sender, short code, budget, consent, and partner ownership are not approved. |
| English clinical/public-health review | Required | The seeded guide and urgency rules are training material pending independent review. |
| First local language | Required | Discovery interviews choose it; an independent reviewer must approve clinical wording. |
| Response partner and points | Required | Training organization and response point are synthetic and cannot become live through the console. |
| 15 discovery interviews | Required field work | Use the discovery guide; do not count internal demos as participant research. |
| Eight-household / three-operator exercise | Required field work | Run only after content and operating procedures are approved. |
| Data-protection and safeguarding review | Required | Complete before a live referral or community-reporting pilot. |
| Public website alignment | Implemented locally | Public narrative describes the historical training path and current-versus-gated capabilities. |
| Warning and response-point authoring | Implemented locally | Permitted partner roles can create scoped warning drafts and unverified capability-specific response points; publication and verification remain separate actions. |
| Operating and exercise procedures | Drafted | See `docs/operations/`; partner, clinical, public-health, privacy, and safeguarding approval is still required. |

## Automated evidence

Local verification completed on 2026-09-10:

- `npm run verify` passed the mobile typecheck, 18 mobile runtime contracts, partner-console typecheck/build, notification/chat safety tests, all pathway domain/auth/policy tests, pathway Edge checks, website-form tests/checks, 11 website content contracts, and the Astro production check/build. The final partner hardening pass brings the focused pathway suite to 16 passing tests, including immutable training replays and terminal warning-state transitions.
- Browser review passed at 375, 390, 768, 1024, and 1440 pixels with no horizontal overflow. Mobile and tablet requested no Three.js bundle; the public forms passed with controlled responses; the partner sign-in and organization-scoped operational screens render at desktop and mobile sizes without new browser console errors.
- The production-built HTML contains the headline, all-state atlas semantics, WHO training source, care path, Android download, and both forms without requiring client JavaScript.
- `supabase db reset --local --yes` completed from a clean database after correcting the restrictive-policy declaration order in the new pathway migration.
- `supabase test db --local supabase/tests/cholera_pathway_test.sql` passed all 28 pgTAP assertions.
- `supabase db lint --local --schema public,private --level warning --fail-on error` reported no application-schema errors. Whole-database lint still reports defects inside Supabase's bundled `extensions`/pgTAP functions, so the application lint is intentionally scoped to `public` and `private`.
- Local HTTP smoke tests returned the historical warning for Ilorin West with `lga_in_scope`, one training response point, an emergency danger-sign result with 112, and a 401 response for a guest handoff.
- The partner console now has an HTML boot fallback, a React render boundary, and an explicit auth-bootstrap failure state. Its production-built sign-in shell and deliberate JavaScript-load failure fallback both render without a blank page.
- A real local partner login completed TOTP enrollment, reached AAL2, and loaded the organization-scoped dashboard. The Edge authorization path now verifies the bearer token with Supabase Auth before accepting its AAL2 claim; browser-session helpers are not used inside the function runtime.
- The historical WHO replay is read-only in partner operations. Live warning records follow forward-only draft, review, publish, withdraw, and expire transitions; terminal records cannot be silently reopened.
- The mobile console menu hides inactive controls from navigation, traps focus while open, closes on Escape, restores focus, locks page scroll, and has zero horizontal overflow at 390 pixels.
- `partners.medguardng.me` does not currently resolve in DNS. The local console is code-complete, but the public hostname remains intentionally undeployed until the partner access, incident, privacy, and safeguarding gates have accountable owners.

Run from the repository root:

```powershell
npm run mobile:typecheck
npm run mobile:test:contracts
npm run partners:build
npm run edge:test:pathway
npm run edge:check:pathway
npm run website:test:content
npm run website:build
```

The database checks require Docker Desktop with the Linux engine running:

```powershell
npx supabase db reset --local --yes
npx supabase test db --local supabase/tests/cholera_pathway_test.sql
npx supabase db lint --local --schema public,private --level warning --fail-on error
```

## Training acceptance targets

- At least 80% of household participants correctly identify whether the warning concerns their selected area.
- At least 80% find the publisher, date, evidence type, and current action without coaching.
- Every scripted danger-sign case produces the reviewed urgent-care route.
- Every displayed response point has current partner verification.
- Every training handoff is traceable from consent to acknowledgement or explicit failure.
- Zero unsupported diagnosis, authority-alerted, live SMS/USSD, safe-area, or public-forecast claims.

## Release decision

This build is suitable for a controlled historical training demonstration. It is not suitable for a live community pilot until every required gate above has an accountable owner and documented approval.

Use the [operating procedures](operations/cholera-pathway-operating-procedures.md), [historical exercise](operations/historical-kwara-training-exercise.md), and [live-pilot gates](operations/live-pilot-gates.md) when preparing the next review.
