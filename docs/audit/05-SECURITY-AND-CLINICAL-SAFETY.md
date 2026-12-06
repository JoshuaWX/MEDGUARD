# Security, privacy and clinical safety

> This report records the audit snapshot. See [remediation status](08-REMEDIATION-STATUS.md) for subsequent code changes, verification and open gates.

## Release-critical review

- **A15, P0:** Synthetic local tests showed that standalone “I cannot breathe” bypasses deterministic emergency routing. The local response was an error; deployed behavior was not tested. This is a safety release blocker requiring clinical review and regression coverage.
- **A14:** The deployed inventory lacks the pathway functions, migration and selected pathway tables. Authenticated RLS and partner isolation remain untested.
- **A17:** The deployed legacy risk-change notification schedule is active even though the working tree retires it. Whether any alerts were delivered is unknown; an operator should investigate urgently.
- **A09:** The documented live-pilot gates require named clinical, public-health, privacy, safeguarding and operational approvals. Independent review of urgency rules and guidance, verified services, local language and the training exercise are prerequisites to live use; no clinical validation is established here.
- **A10:** Chat includes medication information and interactions in a model prompt. Prompt instructions and deterministic clear-emergency routing are safeguards, not proof of safe medical answers. Test synthetic drug names, strengths, allergies, multiple medicines, pregnancy, red flags, ambiguous symptoms and prompt injection with clinical review; record model/version, prompt, sources and uncertainty.
- **A11:** The chat path assembles profile conditions, allergies and medications for AI context. Determine the configured provider, actual transmitted fields, notices, legal basis, retention and deletion behavior before live use. Direct provider tests used only a synthetic non-clinical prompt; no patient data was used.
- **A01–A03:** False freshness and fabricated dates can undermine trust in health information. Correct and test before relying on news for safety decisions.
- **A08:** Dependency advisories are confirmed by npm audit; application exploitability, deployed versions and whether vulnerable paths are reachable remain unverified.

## Controls observed and limitations

The canonical pathway migration declares RLS and explicit grants, and partner logic includes role/MFA checks. Tests cover selected domain policies, clear emergencies, exact-area matching and consent boundaries. After Docker became available, a fresh isolated local database applied the canonical migrations; the pathway and personal-health pgTAP files passed, and application-schema lint found no errors. The full suite failed one obsolete schedule assertion (A13). Deployed metadata shows RLS enabled and owner-based select/insert/update policies for profiles and health check-ins; push devices has RLS enabled and no direct policies. These observations do not prove authenticated deployed isolation, all storage permissions, organization isolation, token revocation, app-to-provider access or resilience.

Website deployment configuration includes CSP, framing, content-type and referrer headers (`website/vercel.json`); actual deployed headers were not checked. Partner configuration only shows a rewrite (`partner-console/vercel.json`); headers may be set elsewhere and require runtime verification. A targeted search found no raw HTML sinks in application source, which is not a complete penetration test. Credentials were used without printing their values.

## Before a real pilot

Run isolated role-matrix and cross-tenant tests; inspect function grants, `SECURITY DEFINER`, storage and logging; review provider contracts and retention/deletion; verify incident ownership, source monitoring and failure fallback; perform device and usability tests; then obtain independent clinical, public-health, privacy and safeguarding approval. Verify the actual deployment and migration history rather than assuming the local tree is deployed. Supabase's [Data API exposure change](https://supabase.com/changelog/45329-breaking-change-tables-not-exposed-to-data-and-graphql-api-automatically) makes deployed grants and exposure settings particularly important to check.
