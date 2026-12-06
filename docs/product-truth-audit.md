# MedGuard product truth audit

Date: 2026-09-10. Status: implementation audit after the local cholera-pathway rebuild.

## Verdict

The repository now contains a truthful, runnable vertical slice of the proposed warning-to-care pathway. It is a **training product**, not a live public-health service. The remaining risk is no longer that the code has no coherent path; it is that clinical review, partner capacity, field research, and live operations have not yet validated that path.

## What is implemented locally

| Capability | Current truth | Release treatment |
| --- | --- | --- |
| Four-part community app | Home, Updates, Care, and My Health are the primary destinations. Profile, settings, notifications, and Research Lab are secondary. | Keep. Test with residents and caregivers. |
| Reviewed-warning domain | Warnings require a source, publisher, evidence type, state/LGA scope, reviewed guide, reviewer, validity period, and explicit status. | Use the historical scenario until an accountable partner approves live publication. |
| Historical Kwara replay | The repository seeds a WHO-documented 2017 Kwara training warning for Asa, Ilorin East, Ilorin South, Ilorin West, and Moro. | Display as historical training material everywhere. Never notify it through live channels. |
| Cholera action guide | A versioned English training guide contains prevention, immediate-care, danger-sign, escalation, source, and review metadata. | Obtain independent clinical/public-health review before a live exercise. |
| Structured urgency check | Deterministic rules return monitor, same-day, urgent, or emergency outcomes. AI cannot lower the result. | Training only until the rule set is reviewed and usability-tested. |
| Response points | The public interface returns only current, capability-specific verified or training response points. Generic map listings remain labelled unverified. | A partner must verify every live destination and its operating period. |
| Consented handoff | A verified account can consent to a minimal, expiring referral containing the selected point, urgency result, relevant answers, referral code, and optional approved callback number. | Training only until a partner, retention policy, and safeguarding process are approved. |
| Partner console | An invite-only console enforces organization membership, role permissions, MFA, RLS, audit logs, review commands, response-point status, referral handling, community-report review, and member management. | Run against local/training data. Do not expose as an operational partner service yet. |
| Community reports | Observations enter a private review queue and cannot publish themselves. Review and response acknowledgement are separate actions. | Enable only where a named organization owns review and failure handling. |
| Source intake | A secret-authenticated adapter stores bounded official or partner candidates, fetch status, and failure state. A human must accept a candidate before publication. | Connect actual source monitors only after ownership and cadence are agreed. |
| Notifications | Reviewed live warnings can notify only matching areas. Training warnings and Research Lab output cannot notify. | Production delivery still needs operational verification. |
| SMS and USSD | Code exists, but both paths require `SMS_PILOT_LIVE=true`; missing provider configuration fails closed. USSD does not claim that authorities were alerted. | Not a live service. Select and approve a non-app channel through field research. |
| My Health | Steps, cycle, BMI, check-ins, scores, and records remain owner-scoped. | Keep, but never use them to publish warnings, detect community events, or change care urgency. |
| Chat | The hardened assistant remains available without forecast or wellness context. Deterministic emergency handling remains outside model control. | Continue narrowing it toward source-aware explanation and care navigation. |
| Forecasts and risk maps | Existing model code and screens remain accessible only through Research Lab. Risk-push dispatch is a no-op. | Research only; require prospective validation before public forecasting. |

## What is deliberately not claimed

- No current outbreak is declared by MedGuard.
- No clinical diagnosis or treatment is provided.
- No response point is assumed capable because it appears on a map.
- No SMS or USSD message is presented as sent when the provider is disabled or unavailable.
- No community observation is called a case, warning, or authority acknowledgement.
- No pilot, partnership, reviewed local-language clinical content, lives saved, outbreaks prevented, or national impact is claimed.
- No existing personal data or wellness feature has been deleted; those tools are separated from the pathway.

## Remaining gates before any live pilot

1. Complete approximately 15 discovery interviews in an accessible Kwara community and with relevant operators.
2. Identify a qualified response partner and a named failure-response owner.
3. Obtain clinical and public-health review of the action guide and urgency rules.
4. Verify the destination, capabilities, availability window, contact path, and escalation owner for every response point.
5. Select the delivery channel from field evidence; configure consent, opt-out, receipts, retries, cost controls, and monitoring.
6. Complete data-protection, retention, safeguarding, incident-response, and partner operating procedures.
7. Independently review any local-language clinical content before it appears in a pilot.
8. Run the historical training exercise and meet the acceptance targets in the release-readiness document.

## Verification status

Mobile TypeScript, all 18 mobile behavior contracts, partner-console typecheck/production build, all 16 pathway domain, authorization, and policy tests, Edge Function checks, and the website content/build checks pass locally. A clean local Supabase reset also passes, followed by all 28 pgTAP assertions and a clean `public`/`private` schema lint. Local HTTP smoke tests confirm the historical-warning, exact-LGA, response-point, deterministic-emergency, and guest-handoff boundaries through the running Edge Function. A real local invite-only login also completed TOTP enrollment and loaded the organization-scoped console at AAL2; the production build and its no-JavaScript boot fallback render without a blank screen. The historical replay is immutable, and live warning state changes are forward-only.

See [release readiness](./cholera-pathway-release-readiness.md), [strategy](./strategy.md), [product focus](./product-focus.md), [discovery guide](./pilot-discovery-guide.md), and [domain language](../CONTEXT.md).
