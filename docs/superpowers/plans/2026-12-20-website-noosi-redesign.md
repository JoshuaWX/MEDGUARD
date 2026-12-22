# Website Noosi-Inspired Redesign — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Rebuild the MedGuard Astro website (`website/`) into a premium, Noosi-rhythm experience in MedGuard's teal palette across all pages, with compressed local media, scroll choreography, and SEO metadata/schema.

**Architecture:** Reskin in place inside the existing Astro 7 static site. Keep forms, Supabase endpoints, URL routes, and the content-contract test suite. Replace `global.css` with a new token-based stylesheet; add focused homepage section components under `src/components/home/`; restyle shared header/footer/PageHero; move raw media to `website/media/` (git-ignored) and generate optimised derivatives into `website/public/media/opt/` via a committed ffmpeg script.

**Tech Stack:** Astro 7, TypeScript, plain CSS (custom properties, no framework), vanilla TS/JS progressive enhancement, ffmpeg/ffprobe for media, Node test runner for content contracts, Playwright for visual verification.

**Spec:** `docs/superpowers/specs/2026-12-20-website-noosi-redesign-design.md`

## Global Constraints

- Palette stays MedGuard teal: `--signal #0b7c8c`, `--signal-deep #075965`, `--signal-bright #58d3dd`, `--deep #061a1e`; no lime/neon accent.
- Fonts stay Schibsted Grotesk (display) + Inter (body), self-hosted via `@fontsource-variable/*`; no external font CDNs.
- Copy must stay honest to MedGuard's stage: historical 2017 Kwara cholera training replay; no "live outbreak", "predicts outbreaks", "validated" for the Done column, no invented partners/metrics/times; acknowledgement labelled synthetic.
- Keep all required homepage phrases visibly rendered (see spec "Content contract"): "Starting with cholera in Kwara", "From a health warning", "to the right care.", "MedGuard closes the gap between an infectious-disease warning and appropriate care.", "Historical Android training prototype", "See the training prototype", "Explore a pilot", "Share a suggestion", "Prototype · Awareness only · Not diagnosis", "Implemented locally", "Required before live use", "15 discovery interviews", "Clinical and public-health review", "The next milestone", "80%", "SMS and USSD".
- Keep legacy anchors: `/#waitlist`, `/#inquiry`, `/#download`, `/#prototype`, `/#why`, `#inquiry-form`; keep the Android download link `https://drive.google.com/drive/folders/1_7eQvcWuw3TwA6MQvGofCgl22solBN65`.
- Keep `scripts/content-contracts.test.mjs` passing unmodified (except where a test reads a restyled file and the phrase moves — then keep the phrase in that file or the rendered page; prefer not editing tests).
- Forms keep existing endpoints (`join-waitlist`, `submit-website-inquiry`), validation, honeypot and status elements unchanged.
- Raw media (`website/media/`) is git-ignored; only optimised derivatives under `website/public/media/opt/` are committed. Photos ≤ ~300 KB at 1600w, videos ≤ ~2.5 MB each at ≤ 1280×720, no audio, `-movflags +faststart`.
- CSP in `website/vercel.json` must allow self-hosted media (`media-src 'self'`).
- Commit messages: no AI attribution trailer (user memory rule).
- Work on branch `website-noosi-redesign` off `main`.

## Review Focus

1. **Reduced motion / Save-Data users**: videos must not autoplay or download; poster image shows; timeline/steps still readable statically.
2. **Slow mobile connections**: no layout shift from media (explicit width/height or aspect-ratio), videos lazy-loaded only when near viewport, `preload="none"` + poster.
3. **Keyboard and screen-reader use**: pill header mobile menu traps focus and closes on Escape; FAQ accordion uses buttons with `aria-expanded`; signup tabs use `role="tablist"` with arrow keys; timeline active state also conveyed by text/order.
4. **Legacy anchors from other pages**: `/#download`, `/#prototype`, `/#inquiry`, `/#waitlist`, `/#why` from `how-it-works.astro`, `pilot.astro`, `PrototypeDownload.astro`, `SiteFooter.astro` all scroll to the right section.
5. **CSP/blocked requests**: no inline `style=` video sources from external hosts; everything from `/media/opt/` and `/prototype/` passes `default-src 'self'`; check browser console for CSP violations.

---

### Task 1: Media optimisation pipeline

**Files:**
- Create: `website/scripts/optimise-media.mjs`
- Create: `website/media/CREDITS.md`
- Modify: `.gitignore` (add `website/media/`)
- Modify: `website/vercel.json` (add `media-src 'self'` to CSP)
- Output: `website/public/media/opt/*.webp`, `*.jpg`, `*.mp4`

**Interfaces:**
- Produces: optimised files named `opt/<slug>-<width>.webp|.jpg` for photos and `opt/<slug>.mp4|.jpg` for videos; slugs listed in the script manifest and used by later tasks.

- [ ] **Step 1:** Create branch `website-noosi-redesign`. Add `website/media/` to root `.gitignore` (raw sources stay local). Add `media-src 'self'` to the CSP string in `website/vercel.json`.
- [ ] **Step 2:** Write `website/scripts/optimise-media.mjs`: manifest of selected photos (slug → source filename, role) and videos (slug → source filename, `start`, `duration` ≤ 10 s, `maxWidth` 1280, `crf` 30). For photos run ffmpeg twice (webp `-q:v 78`, jpg `-q:v 4`) at widths 640, 1024, 1600 with `-vf scale=<w>:-2` and `-map_metadata -1`; skip existing outputs unless `--force`. For videos run `ffmpeg -ss <start> -t <duration> -i src -an -vf scale='min(<maxWidth>,iw)':-2 -r 24 -c:v libx264 -preset slow -crf <crf> -pix_fmt yuv420p -movflags +faststart out.mp4` and extract poster `-ss 1 -frames:v 1 -vf scale=1280:-2 out.jpg`. Print final sizes and fail if any video > 3.5 MB (retry with shorter duration/crf 32 noted in output).
- [ ] **Step 3:** Manifest assignments (photo slugs): `hero-poster` (video poster), `family-sofa` = pexels-joseph-oti-nyametease-2148147873-29941469, `mother-baby-warm` = pexels-ayo-adams-988619507-20198649, `mother-baby-laugh` = pexels-gabby-k-7114420, `mother-street` = pexels-cardoso-lopes-lopes-2017574706-40592838, `family-home` = pexels-karola-g-7195041, `chw-team` = pexels-speakmediauganda-34185202, `hands-pills` = pexels-ninthgrid-2149521550-30678215, `water-pills` = pexels-polina-tankilevitch-3873170, `pharmacist` = hosnysalah-doctor-8264060_1920, `doctor-patient` = ninthgrid-BsboLMESZg8-unsplash, `family-group` = ninthgrid-aSur4FAk3dg-unsplash, `rural-home` = pexels-seyhmuskino-30253167, `nurse-child` = pexels-kampus-7551633, `health-worker-iv` = pexels-darina-belonogova-7208638, `children-village` = pexels-taiyesalawu-36450260, `clinic-desk` = pexels-mk_photoz-2149411980-33127835, `clinic-pharmacy` = pexels-mk_photoz-2149411980-33132346, `hand-capsules` = pexels-towfiqu-barbhuiya-3440682-10994728. Video slugs: `hero-family` = 4360-178617258_medium.mp4 (start 2, dur 10), `why-child` = 12245702_3840_2160_24fps.mp4 (start 1, dur 9), `step-handwash` = 855397-uhd_3840_2160_25fps.mp4 (start 1, dur 8), `step-pharmacy` = 135000-760679976_medium.mp4 (start 3, dur 9), `step-doctor` = 49808-458438856_medium.mp4 (start 1, dur 9), `timeline-tap` = 6581952-uhd_3840_2160_25fps.mp4 (start 2, dur 8), `city-skyline` = 313948_medium.mp4 (start 1, dur 8), `children-drawing` = 9692411-uhd_2160_3840_30fps.mp4 (start 1, dur 8).
- [ ] **Step 4:** Write `website/media/CREDITS.md` from filenames (platform + author), note illustrative use.
- [ ] **Step 5:** Run `node scripts/optimise-media.mjs`; verify `ls -la public/media/opt` sizes and that total ≤ ~25 MB. Verify `npm run build` still succeeds. Commit script, credits, gitignore, vercel.json, and `public/media/opt/` (not raw `media/`).

### Task 2: Design system stylesheet rewrite

**Files:**
- Modify: `website/src/styles/global.css` (replace contents with new system)

**Interfaces:**
- Produces tokens: `--signal`, `--signal-deep`, `--signal-bright`, `--deep`, `--paper`, `--mist`, `--ink`, `--muted`, `--line`, `--white`, `--radius-sm/md/lg`, `--shell`, `--display`, `--body`, `--ease-signal`; utility classes `.shell`, `.eyebrow`, `.button`, `.button--primary` (teal fill, white text), `.button--bright` (bright teal fill, deep text), `.button--ghost-light` (transparent white border for dark/photo panels), `.button--dark` (deep fill, white text), `.pill-arrow` (button with circular arrow), `.panel` (full-bleed rounded section inset `width: min(1400px, calc(100% - 1rem)); margin: .5rem auto; border-radius: 2rem`), `.panel--deep`, `.panel--mist`, `.panel--gradient`, `.panel--dark`, `.section` padding, form field styles preserved for `.field`, `.consent`, `.form-status`, `.form-footnote`, `.honeypot`.
- Heading scale: display weight 560–620, letter-spacing -0.04em, h1 clamp(3rem, 7vw, 6.8rem), h2 clamp(2.3rem, 4.8vw, 4.6rem).

- [ ] **Step 1:** Rewrite `global.css` sections: tokens, base, controls/forms (same class names), panels, header pill (`.site-header`, `.site-rail`, `.site-dock`, `.site-rail__cta`, `.menu-button`, `.mobile-nav*`), footer (`.site-footer*`), page hero (`.page-hero*`), prose (`.prose*`, `.emergency-card`, `.prose-callout`), download section (`.prototype-download*`), process list (`.process-step*`), pilot ledger (`.pilot-ledger*`, `.pilot-questions*`), roadmap/columns (`.roadmap*`), FAQ, timeline, steps, app, partner cards, signup tabs, reveal utilities (`[data-reveal]` initial hidden only when `.js-motion` on html). Keep `.brand`, `.skip-link`, `.sr-only`, `[hidden]`.
- [ ] **Step 2:** Run `npm run build`; expected PASS (old components render with new base styles; some legacy classes unused but harmless).
- [ ] **Step 3:** Commit `style: new teal design system stylesheet`.

### Task 3: Shared header, footer, brand, page hero, layout metadata

**Files:**
- Modify: `website/src/components/SiteHeader.astro`, `SiteFooter.astro`, `Brand.astro`, `PageHero.astro`, `website/src/layouts/BaseLayout.astro`
- Create: `website/src/components/home/Video.astro` (shared responsive `<video>`/poster component with lazy autoplay + reduced-motion/Save-Data fallback)

**Interfaces:**
- `Video.astro` props: `{ src: string; poster: string; class?: string; eager?: boolean; label?: string }` — renders `<video muted loop playsinline preload="none" poster=... data-lazy-video>` and a `<script>` (once per page via module) that loads `src` when in view if `!prefers-reduced-motion && !navigator.connection?.saveData && matchMedia('(min-width: 700px)')`, else leaves poster. Poster always rendered as `<img>` underneath for no-JS/reduced motion.
- `BaseLayout.astro` props add `jsonLd?: Record<string, unknown>[]`, `ogImage?: string`, `noindex?: boolean`. Emits `Organization` + `WebSite` JSON-LD sitewide, plus per-page `jsonLd`. `PageHero.astro` props `{ eyebrow, title, description, image?, video?, slug? }` renders photo/video hero panel with dark gradient overlay and white text.
- Header: fixed floating pill; links "How it works" `/how-it-works`, "The app" `/#app`, "Safety" `/safety`, "Pilot brief" `/pilot`, "FAQ" `/#faq`; right "Explore a pilot" outline + "Join the prototype" bright pill with arrow; transparent over hero (`body[data-header="overlay"]`) then solid on scroll (`data-scrolled`); mobile: logo + CTA + round menu button, full-screen menu with large links and two bottom buttons.
- Footer: dark rounded panel with photo card (`family-sofa`), columns MedGuard / Get involved / Legal, credit line, © year.

- [ ] **Step 1:** Implement `Video.astro`, header/footer/brand/pagehero/layout.
- [ ] **Step 2:** `npm run build && npm run test:content`; expect content tests still pass (Brand keeps `medguard-splash.png`; layout keeps `operatingSystem: 'Android'` and does not contain `Android, iOS`).
- [ ] **Step 3:** Commit `feat(website): pill header, dark footer, photo page heroes, shared video component`.

### Task 4: Homepage hero + Why panel

**Files:**
- Create: `website/src/components/home/Hero.astro`, `website/src/components/home/WhyPanel.astro`
- Modify: `website/src/pages/index.astro` (begin new structure)

**Interfaces:**
- Hero: `id="top"`, full-bleed panel with `Video` (`hero-family`, poster `hero-family.jpg`), overlay, eyebrow "Starting with cholera in Kwara", h1 `From a health warning<br><em>to the right care.</em>`, lede exactly "MedGuard closes the gap between an infectious-disease warning and appropriate care.", buttons "Join the prototype" (`#waitlist`, bright pill w/ arrow) + "See how it works" (`#how-it-works`, ghost-light), 3 fact items: "2017 — WHO-documented Kwara outbreak, replayed as a training scenario", "Android — Working training prototype", "5 LGAs — Exact warning scope". Hidden/visible line "Historical Android training prototype" and "Prototype · Awareness only · Not diagnosis" chip.
- WhyPanel: `id="why"`, deep teal panel, eyebrow "Why MedGuard", h2 "A credible warning can still fail the household it is meant to help.", subline "A state-wide notice rarely answers the three questions a household actually has.", large card with `Video` (`why-child`) and overlay kinetic lines ("Does this concern my area?", "What should I do now?", "Where can I get appropriate help?", "Is this warning still current?") and closing "The questions are simple. <em>Getting the answer shouldn't be hard.</em>", then 3 sourced stat tiles from EvidencePanel facts (41%, 27%, 10,837) with sources links and disclaimer "Public-context facts — not MedGuard activity, forecasts or impact results.", animated count-up on first reveal when motion allowed (respect reduced motion; final values in HTML for no-JS).

- [ ] **Step 1:** Implement both components; temporary `index.astro` renders only Hero + WhyPanel (other sections added in later tasks) while keeping phrase requirements in mind (tests checked at Task 8).
- [ ] **Step 2:** `npm run build`; expected PASS.
- [ ] **Step 3:** Commit `feat(website): video hero and why panel`.

### Task 5: How it works steps + warning timeline

**Files:**
- Create: `website/src/components/home/Steps.astro`, `website/src/components/home/Timeline.astro`

**Interfaces:**
- Steps: `id="how-it-works"`, gradient light panel, eyebrow "One accountable pathway", h2 "How MedGuard works", six sticky-stacking cards `data-step-card` tints: 01 Reviewed warning (image `chw-team`), 02 Exact area relevance (prototype `/prototype/outlook.webp`), 03 Versioned action guide (Video `step-handwash`), 04 Deterministic urgency check (prototype `/prototype/signals.webp`), 05 Verified response point (Video `step-pharmacy`), 06 Consented handoff (Video `step-doctor`). Each card: icon circle, "Step 01", h3, one-line copy (from existing how-it-works content), link "Explore the full approach" → `/how-it-works` after cards. Mobile: stacked cards without sticky overlap.
- Timeline: `id="replay"`, pale aqua panel, eyebrow "Historical 2017 training replay", h2 "One warning, end to end.", sub "Follow the historical 2017 Kwara replay — the same path a household would take.", disclaimer "Historical 2017 training replay. The acknowledgement comes from a synthetic training response point, not a real partner." Six stages `data-timeline-stage`: "Warning published" (photo `children-village`), "Area checked" (photo `rural-home`), "Guide read" (photo `mother-baby-laugh`), "Danger signs checked" (photo `water-pills`), "Response point chosen" (photo `pharmacist`), "Referral acknowledged — synthetic training" (photo `doctor-patient`). Desktop: sticky left stage list with active highlight in bright teal + right large image card that swaps on scroll (IntersectionObserver); mobile: stacked cards each with own image.

- [ ] **Step 1:** Implement components + scripts.
- [ ] **Step 2:** `npm run build`; PASS.
- [ ] **Step 3:** Commit `feat(website): stacked how-it-works steps and warning timeline`.

### Task 6: Roadmap + next milestone, App section, Partners

**Files:**
- Create: `website/src/components/home/Roadmap.astro`, `website/src/components/home/AppShowcase.astro`, `website/src/components/home/Partners.astro`

**Interfaces:**
- Roadmap: `id="roadmap"`, deep teal panel, h2 "Built, tested, next to pilot.", side line "No live pilot yet. The prototype is open for testing." Progress bar (bright fill ~35%). Four columns: chip "Done" + label "Implemented locally" (list: 2017 Kwara replay, Android training app, Deterministic urgency rules, Versioned action guide, Consented minimal handoff), chip "Now" + "Open prototype" highlighted bright-teal card (Android APK on Google Drive, Waitlist open, Partner inquiries open), chip "Next" + "Required before live use" (15 discovery interviews, Clinical and public-health review, A qualified response partner, Verified response points, Privacy and safeguarding), chip "Later" + "Scale" (Field-selected SMS or USSD, Another reviewed disease pathway, Approved integrations). Mobile vertical line timeline. Below: "The next milestone" block with four 80% measures: "80% area understanding", "80% source and action finding", "100% danger-sign routing", "100% operational trace" and the phrase "SMS and USSD". Link "Explore a pilot" → `#inquiry`, "Read the pilot brief" → `/pilot`.
- AppShowcase: `id="app"`, light panel, eyebrow "The MedGuard app", h2 "The MedGuard app", sub "Your warning, your area, your next step — in one place.", feature list buttons (role=tablist): Today (Every reviewed update for your area, one tap to read), Urgency check (Danger signs checked with fixed rules; AI cannot lower urgency), Verified response points (Prepared places separate from generic map listings), Care handoff (A minimal, consented summary — only after you sign in and consent), Research Lab outlook (Experimental, clearly labelled and never a warning). Right: deep-teal gradient card with CSS phone frame showing `/prototype/home.webp` (switch image per selected tab using `news.webp`, `signals.webp`, `care.webp`, `outlook.webp`; keyboard arrows). Includes anchor `id="prototype"` on section and button "See the training prototype" linking `#download`.
- Partners: `id="partners"`, light gradient panel, eyebrow "For partners", h2 "Work with MedGuard", button "Explore a pilot" (dark pill → `#inquiry`), three photo cards: "Communities" chip "Needed" (photo `chw-team`) "Define trust, language and access.", "Clinical reviewers" chip "Needed" (photo `clinic-desk`) "Approve guidance, danger signs and escalation.", "Response partners" chip "Needed" (photo `clinic-pharmacy`) "Verify services and own failure response." Note: "MedGuard has no formal institutional partners yet. Telecom participation is needed only if field evidence selects SMS or USSD."

- [ ] **Step 1:** Implement components.
- [ ] **Step 2:** `npm run build`; PASS.
- [ ] **Step 3:** Commit `feat(website): roadmap, app showcase and partner cards`.

### Task 7: Safety band, FAQ, signup tabs, download section, footer

**Files:**
- Create: `website/src/components/home/SafetyBand.astro`, `website/src/components/home/Faq.astro`, `website/src/components/home/SignupTabs.astro`
- Modify: `website/src/components/PrototypeDownload.astro` (restyle to panel; keep required strings/URL/rel)
- Modify: `website/src/components/WaitlistForm.astro`, `InquiryForm.astro` only if markup needs button class change (keep data attributes, endpoints, validation strings, consent wording)

**Interfaces:**
- SafetyBand: `id="safety"`, mist panel, eyebrow "Safety is part of the interface", h2 "Awareness has boundaries.", three cards: "Not a diagnosis", "No warning is not safe" (body: “No current reviewed warning” never means your area is safe), "Emergencies need immediate care" (call 112), link `/safety`.
- Faq: `id="faq"`, accordion `<details>`-free buttons with `aria-expanded` and `aria-controls`, first open, active card tinted pale bright-teal, circular +/× button. 7 Q&As (What is MedGuard? / Is MedGuard a live outbreak alert? / What does the Kwara training replay show? / Who is MedGuard for? / Does MedGuard diagnose illness? / How do I try the Android prototype? / How can my organisation get involved?). Exports `faqJsonLd()` data for page head.
- SignupTabs: `id="waitlist"` section containing white card with `role="tablist"` tabs "Join the prototype" / "Explore a pilot"; panel 1 wraps `<WaitlistForm />`, panel 2 wraps `<InquiryForm />` (keep `#inquiry-form`). Wrapper `div id="inquiry"` anchor on the section so `/#inquiry` lands here. Left photo card (`family-home`).
- PrototypeDownload: keep `id="download"`, `Download Android prototype`, `Android APK`, `Google Drive`, `Prototype · Awareness only · Not diagnosis`, exact Drive URL, `target="_blank" rel="noopener noreferrer"`, install steps.

- [ ] **Step 1:** Implement components and restyle download.
- [ ] **Step 2:** `npm run build`; PASS.
- [ ] **Step 3:** Commit `feat(website): safety band, FAQ accordion, tabbed signup, restyled download`.

### Task 8: Assemble homepage, SEO metadata, content tests, visual check

**Files:**
- Modify: `website/src/pages/index.astro` (import all home sections in order: Hero, WhyPanel, Steps, Timeline, Roadmap, AppShowcase, PrototypeDownload, Partners, SafetyBand, Faq, SignupTabs)
- Modify: `website/src/layouts/BaseLayout.astro` or index head for title/description/FAQ JSON-LD

**Interfaces:**
- Homepage `<BaseLayout title="MedGuard — From a health warning to the right care" description="MedGuard connects reviewed cholera warnings to clear local guidance, safe urgency checks, verified response points and consented referrals. Historical 2017 Kwara training prototype for Android." jsonLd={[softwareApplication, faqPage]} ogImage="/media/opt/hero-family.jpg">` (title/description keyword-targeted, ~60/155 chars).

- [ ] **Step 1:** Assemble page; run `npm run build && npm run test:content`; fix any missing required phrases or prohibited claims (prohibited list includes "predicts outbreaks", "best solution", "real-time nationwide alerts", "life-saving", "proven impact", "proven surveillance", "helps authorities respond before diseases spread").
- [ ] **Step 2:** Start `npm run preview` (or dev) and use Playwright to screenshot desktop 1440×900 and mobile 390×844 full page; check header overlay, videos load, FAQ toggle, tabs switch, no horizontal overflow, console has no CSP errors.
- [ ] **Step 3:** Commit `feat(website): new homepage with SEO metadata and FAQ schema`.

### Task 9: Secondary pages restyle + metadata

**Files:**
- Modify: `website/src/pages/how-it-works.astro`, `pilot.astro`, `safety.astro`, `privacy.astro`, `terms.astro`, `404.astro`

**Interfaces:**
- Each uses `<PageHero>` with a photo (how-it-works `health-worker-iv`, pilot `rural-home`, safety `water-pills`, privacy `family-sofa`, terms `hands-pills`, 404 `children-village`), unique SEO title/description, and panels/cards using new system.
- `how-it-works`: six process steps kept verbatim as Noosi-style numbered cards; closing two bands kept; keep `/#prototype` and `/#inquiry` links.
- `pilot`: keep all required pilot phrases (`what works locally, what needs validation, and what requires a partner`, `medguard has no formal institutional partners yet`, `in the prototype`, `to validate`, `requires collaboration`, `what funding unlocks`, `15 discovery interviews`, `100% danger-sign routing`); ledger as three roadmap-like cards; acceptance criteria as numbered cards; keep `<PrototypeDownload />` and `<HumanContext />` (test reads HumanContext file; rendering is optional — keep rendering if styled acceptably or drop from page while keeping file).
- `safety`, `privacy`, `terms`: content verbatim, new container/prose styling.

- [ ] **Step 1:** Restyle pages.
- [ ] **Step 2:** `npm run build && npm run test:content`; PASS.
- [ ] **Step 3:** Playwright screenshots of each page desktop + mobile; fix overflow/CSP issues.
- [ ] **Step 4:** Commit `feat(website): restyle secondary pages with new system and SEO metadata`.

### Task 10: Final verification

- [ ] Run `npm run build`, `npm run test:content`; both pass.
- [ ] Check dist total size and largest assets; confirm no raw media in `dist/media`.
- [ ] Playwright pass on all routes at 390px and 1440px: no horizontal scroll, menu open/close, FAQ, tabs, timeline active state, videos not loaded when `prefers-reduced-motion` emulated.
- [ ] `git status` clean except intended files; summarize Search Console steps for the user in the final message.
- [ ] Commit any fixes.
