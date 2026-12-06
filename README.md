# MedGuard

MedGuard is a Nigeria-first outbreak-guidance and care-navigation prototype. It is being designed to connect reviewed local health warnings to understandable prevention, non-diagnostic urgency checks, and appropriate care. It supports existing public-health and clinical services; it is not a diagnosis, emergency service, surveillance authority, or substitute for a clinician.

## Product status

The product path is the Expo mobile app, an invite-only partner console, the static public website, and a Supabase backend. A historical 2017 Kwara training replay demonstrates the complete warning-to-care path. It is not a live outbreak declaration or pilot. See [the strategy](docs/strategy.md), [product focus](docs/product-focus.md), [product truth audit](docs/product-truth-audit.md), and [release readiness](docs/cholera-pathway-release-readiness.md).

## Repository map

| Path | Purpose |
| --- | --- |
| `mobile-expo/` | Expo/React Native Android and iOS application |
| `website/` | Astro/TypeScript public product website and prototype waitlist |
| `partner-console/` | Invite-only React/Vite console for accountable partner workflows |
| `supabase/migrations/` | Canonical, timestamped production migration ledger |
| `supabase/functions/` | Authenticated Edge Functions, notification jobs, intel and news ingestion |
| `ml/` | Weekly state-level risk forecast pipelines |
| `docs/` | Setup, security, and legacy-prototype notes |

`db/migrations/` is historical source material only. Do not replay it or add new migrations there.

## Architecture

```text
Expo app ───── Public + authenticated pathway APIs ── Supabase Auth/Postgres/Storage
   │                                                ├─ reviewed warnings + guides
   │                                                ├─ verified response points
   └─ reviewed-warning notifications                └─ consented handoffs + audit events

Partner console ─ organization membership + MFA ─ review and response commands

Astro website ─ POST /join-waitlist Edge Function ─ server-only RLS table
```

Personal records are protected by grants and row-level security. The app receives personal data only for the signed-in user; reviewed public information is separately scoped and labelled. Experimental model output must not be treated as a reviewed health warning.

The focused community journey is:

```text
reviewed warning → exact area relevance → action guide → deterministic urgency
→ verified response point → explicit consent → minimal handoff → acknowledgement
```

## Local setup

Prerequisites: Node.js 20+, Expo tooling, Docker (for local Supabase), and the Supabase CLI.

```bash
npm ci
cd mobile-expo && npm ci
npx expo start
```

To run the public website:

```bash
npm ci --prefix website
npm --prefix website run dev
```

To run the partner console:

```bash
npm ci --prefix partner-console
npm --prefix partner-console run dev
```

Create `mobile-expo/.env` from `.env.example` with Expo-safe public values only:

```ini
EXPO_PUBLIC_SUPABASE_URL=https://YOUR_PROJECT.supabase.co
EXPO_PUBLIC_SUPABASE_ANON_KEY=YOUR_ANON_KEY
```

Never put service-role, AI-provider, database, or notification secrets in the mobile app or Git.

## Verification

```bash
npm run verify
supabase start
supabase db reset
supabase test db
```

`npm run verify` runs the mobile TypeScript check, runtime contracts, Edge tests, and the website production build. Use a native Expo build—not Expo Go—for Health Connect, background location, and remote push validation.

The local database suite requires Docker Desktop with its Linux engine running. A missing Docker engine is a blocked check, never a passing result.

## Supabase workflow

The canonical workflow is:

```bash
supabase migration new <description>
supabase db reset
supabase test db
supabase functions deploy <function-name>
```

Review the migration and linked project state before production deployment. Do not use `supabase db push` while migration history is being reconciled.

## Safety and privacy

- Weather and experimental model outputs do not confirm an outbreak and are not a substitute for reviewed public-health information.
- Official news keeps its source URL, publisher, and publication time.
- Location sharing, notifications, background location, and step access are opt-in and user-scoped.
- Personal-health tables use RLS; free-text symptoms and notes are not included in dashboard caches.

Read [SECURITY.md](SECURITY.md) before contributing. MedGuard is proprietary; see [LICENSE.md](LICENSE.md).

## Roadmap

The local training pathway is implemented. The [operating procedures](docs/operations/cholera-pathway-operating-procedures.md), [historical exercise](docs/operations/historical-kwara-training-exercise.md), and [live-pilot gates](docs/operations/live-pilot-gates.md) make the remaining human approvals explicit. Next work is human and operational: 15 discovery interviews, independent guide/rule review, one accountable response partner, verified live destinations, privacy and safeguarding review, a rehearsed historical exercise, and only then a bounded community pilot.
