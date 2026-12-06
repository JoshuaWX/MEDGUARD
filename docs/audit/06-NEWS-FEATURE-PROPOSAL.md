# Health News and Safety Alerts — MVP proposal

> This report records the audit snapshot. See [remediation status](08-REMEDIATION-STATUS.md) for subsequent code changes, verification and open gates.

## Current state

The repository already has a `HealthNewsScreen`, detail screen, `health_posts` and feed-status tables, NCDC/WHO ingestion, caching, and push/SMS delivery code. The home card is currently unmounted (A04); runtime and production scheduling were not verified. Fix A01–A03 and A05 before treating the feed as reliable. The reviewed warning-to-care pathway has a distinct publication and review model and must remain distinct from general news.

## MVP experience

Keep the four primary tabs. Put a clearly labelled **Health news** entry under Updates, below reviewed local warnings; a compact optional Home item can link there without presenting an article as an actionable local alert. Provide source, jurisdiction, publication date or “date unknown,” last checked, category, original link and stale/unavailable indicators. Separate reviewed local warnings, official safety notices, research and general news. Start with category filters and article details; add search and account-scoped bookmarks only after core reliability and privacy requirements are met. No feed or navigation changes are made in this audit.

## Source and editorial model

- [NCDC situation reports](https://www.ncdc.gov.ng/diseases/sitreps) and [WHO outbreak communications](https://www.who.int/emergencies/alert-and-response) are relevant for public-health updates. [NAFDAC recalls and alerts](https://nafdac.gov.ng/consumer-safety/) are the first choice for Nigerian medicine notices; establish a permitted, reliable feed or an accountable manual intake.
- [FDA MedWatch RSS](https://www.fda.gov/safety/medwatch-fda-safety-information-and-adverse-event-reporting-program/subscribe-medwatch-safety-alerts) and [openFDA drug endpoints](https://open.fda.gov/apis/drug/) are useful for US notices, explicitly labelled by jurisdiction and not assumed to apply in Nigeria.
- Verify feed terms, API availability, rate limits, licensing, source retention, attribution and update rights with each publisher before automation. A public page or RSS endpoint is not by itself a grant to republish full articles. Store minimal metadata and link to originals unless permission is established.
- Ingest into a candidate queue; validate source URL, dates, language, geographic scope and status; deduplicate on canonical identifiers; record corrections and withdrawals. A named editor reviews medical claims and classifications before publication. Never turn automated news or model output into a reviewed local warning.

## Operations and dependencies

Track last attempt, last successful validated parse, failures, per-source age, item counts and queue lag. Surface unknown/stale separately from empty. Use bounded retries and alert an owner on failures; preserve original timestamps and do not invent dates. Notifications should be opt-in, rate-limited, non-alarmist, geographically explicit, and restricted to reviewed items with a clear correction path.

**Estimated complexity:** medium-to-large: roughly 2–4 engineering weeks for a narrow, reviewed two-source MVP after source agreements and editorial ownership are available; this is a planning estimate, not a commitment. Clinical/editorial review, source permissions, operational ownership, isolated testing, monitoring and a migration are dependencies. Search, bookmarks, additional publishers and multilingual content add separate work.
