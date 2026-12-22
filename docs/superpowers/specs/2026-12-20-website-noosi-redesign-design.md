# MedGuard website redesign — Noosi-inspired premium UI

Date: 2026-12-20
Status: Approved approach (A), design awaiting user approval

## Intent and why

The current MedGuard website (`website/`, Astro 7, deployed at `https://medguardng.me`) is functional but looks like a data dashboard. The user wants the site to feel premium and branded like noosihealth.com, which they supplied screenshots of: full-bleed graded photography/video, a floating pill header, one confident accent colour, large tight display type, and scroll choreography (stacked step cards, a sticky timeline, a roadmap progress bar, animated counters, an accordion FAQ, a dark rounded footer with a photo card). The site must keep MedGuard's honest, early-stage positioning (historical 2017 Kwara cholera training replay, not a live outbreak tool) and its existing forms/endpoints.

## Goals

- Homepage rebuilt in Noosi's rhythm, adapted to MedGuard's content and stage.
- Every existing page restyled with the same header, footer, typography, cards and photography: `how-it-works`, `pilot`, `safety`, `privacy`, `terms`, `404`.
- New SEO surface: unique keyword-targeted titles/descriptions per page, FAQ accordion with `FAQPage` structured data, `Organization` structured data, sitemap/robots kept.
- Use the local media in `website/public/media/` (32 photos, 11 videos) via an optimised derivative pipeline.
- Keep `npm run test:content` passing, keep forms (`join-waitlist`, `submit-website-inquiry`) and their validation untouched.

## Non-goals / anti-goals

- No new backend, no analytics, no trackers.
- No claims beyond product truth: no "live outbreak alerts", no "predicts outbreaks", no "nationwide", no invented partners, no invented metrics. Stats must be dated and sourced (reuse EvidencePanel facts).
- No Google Search Console work in this change (user will do it afterwards; include a short how-to in the docs/README or final message only).
- No paid fonts, no third-party font CDNs (fonts stay self-hosted via @fontsource).
- Do not serve the raw multi-MB media files to browsers.

## Decisions already made with the user

| Topic | Decision |
|---|---|
| Approach | **A — reskin in place** in `website/`. Routes/content may change where it suits the Noosi structure. |
| Colour | Keep MedGuard palette: teal base (`--signal #0b7c8c`, `--signal-deep #075965`, `--signal-bright #58d3dd`, `--deep #061a1e`), Bamboo-style deep confident look. No lime. The bright teal is the single accent, used sparingly (primary CTA, one highlighted phrase, active roadmap column). |
| Fonts | Keep Schibsted Grotesk (display) + Inter (body), already self-hosted. |
| Media source | `website/public/media/*.jpg` and `website/public/media/Videos/*.mp4`. Originals stay in place; optimised derivatives go in `website/public/media/opt/`. |
| Video | Autoplay muted looping background video where it adds life (hero + at most 2–3 sections), lazy-loaded via IntersectionObserver, poster image, static poster fallback for `prefers-reduced-motion`, `Save-Data`, and small screens/low-end devices. |
| Copy/CTAs | Keep MedGuard's stage-accurate wording and existing CTA labels ("Join the prototype", "Explore a pilot", "Download Android prototype", "Share a suggestion"). |
| Social links | None supplied — footer shows contact email and legal links only. |
| SEO | Titles/descriptions/schema/FAQ in code now; Search Console steps documented for the user afterwards. |

## Media assessment (already reviewed)

- **Good photos**: `pexels-ayo-adams-988619507-20198649.jpg` (mother & baby, warm), `pexels-gabby-k-7114420.jpg` (Black mother & baby laughing), `pexels-joseph-oti-nyametease-2148147873-29941469.jpg` (Black family on sofa), `pexels-cardoso-lopes-lopes-2017574706-40592838.jpg` (mother carrying child in street), `pexels-karola-g-7195041.jpg` (family on sofa), `pexels-speakmediauganda-34185202.jpg` (community health workers), `pexels-ninthgrid-2149521550-30678215.jpg` (hands with pills), `pexels-1dera-37249314.jpg` (pills and water glass), `pexels-gilbert-anthony-5537624-5953149.jpg` (hands passing pills), `ninthgrid-aSur4FAk3dg-unsplash.jpg` (Black family group), `ninthgrid-BsboLMESZg8-unsplash.jpg` (doctor with patient), `pexels-darkshadephotos-30921146.jpg` (carrying child), `pexels-polina-tankilevitch-3873170.jpg` (woman holding water + pills), `pexels-towfiqu-barbhuiya-3440682-10994728.jpg` (hand with capsules), `pexels-seyhmuskino-30253167.jpg` (rural home with mother & child), `pexels-kampus-7551633.jpg` (nurse with child), `pexels-darina-belonogova-7208638.jpg` (health worker with IV), `fairpharma-person-8320937_1920.jpg` (hand pouring syrup), `geralt-nurse-8803545_1920.jpg` (nurse), `hosnysalah-doctor-8264060_1920.jpg` (pharmacist), `pexels-mk_photoz-*` (three clinic scenes), `pexels-karola-g-5207337.jpg` (mother & baby B/W), `pexels-august-de-richelieu-4262410.jpg` (family), `pexels-samuel-konika-*` (family), `pexels-taiyesalawu-*` (children), `pexels-seyhmuskino-30253169.jpg` (rural hut), `pexels-mk_photoz-33127693/33127835/33132346` (clinic scenes), `polina-koroleva-*` (mother & child).
- **Videos that fit**: `12245702_3840_2160_24fps.mp4` (African child in village), `4360-178617258_medium.mp4` (African family, bright), `855397-uhd_3840_2160_25fps.mp4` (hands washing with soap), `6581952-uhd_3840_2160_25fps.mp4` (hands under tap), `49808-458438856_medium.mp4` (doctor with child, stethoscope), `9692411-uhd_2160_3840_30fps.mp4` (African children drawing), `313948_medium.mp4` (city skyline), `135000-760679976_medium.mp4` (pharmacy cross at night), `197486-905015022_medium.mp4` (lab).
- **Videos to avoid**: `133945-*` (Nigeria flag), `237643_medium.mp4` (heart graphic), `313948` skyline is optional.
- **Raw sizes are too large** (photos 0.3–13 MB, videos 3–71 MB, several 4K). Build a derivative pipeline:
  - **Originals move out of `public/`** to `website/media-src/` (photos at `media-src/photos/`, videos at `media-src/videos/`) because Astro copies everything in `public/` into `dist/` and Vercel would publish the 275 MB of raw 4K files. `public/media/` then contains only the optimised derivatives that the site references. The optimise script reads `media-src/` and writes `public/media/opt/`. Moving the user's files is safe and reversible; the originals are kept in the repo (git) untouched.
  - Photos: `opt/<name>-<width>.webp` + `.jpg` at widths 640/1024/1600 (hero 1920), quality ~78, stripped metadata.
  - Videos: `opt/<name>.mp4` (H.264, 1280×720 or 1600×900 max, 24 fps, no audio, CRF ~30, faststart) target ≤ 2.5 MB each, plus `opt/<name>.jpg` poster. If a clip cannot get under ~3 MB at 720p, shorten it to ~8 s.
  - Pipeline is a committed script `website/scripts/optimise-media.mjs` (calls ffmpeg/ffprobe) so it is repeatable; the generated `opt/` files are committed because the build is static and `vercel.json` CSP is `self` only.
  - Check whether `vercel.json` CSP needs `media-src 'self'` added for `<video>` (currently no `media-src`, so `default-src 'self'` applies — self-hosted video is allowed; verify).
  - **Credits**: add `website/media-src/CREDITS.md` listing each source filename, platform (Pexels/Unsplash) and author parsed from the filename, and a footer line "Photography from Pexels and Unsplash contributors, used under their licences; illustrative only — not MedGuard partners, participants or outcomes." Alt text and captions must never imply the people shown are MedGuard users, partners or residents. Existing Wikimedia photos on `/pilot` keep their per-image attribution.

## Design system (new tokens in `global.css`)

- **Surfaces**: warm paper `#fbfdfd`; soft aqua mist `#eefafb`; deep teal panel `#075965` → `#0b7c8c`; near-black `#061a1e` for footer and dark cards; white cards.
- **Accents**: `--signal-bright #58d3dd` for highlighted words and the active roadmap column; `--signal #0b7c8c` primary buttons (white text); on dark panels primary button is bright teal with deep ink text, or white pill with deep text.
- **Radius**: pills 999px; cards 24–32px (`--radius-md 1.5rem`, `--radius-lg 2.4rem` already exist).
- **Type**: display Schibsted Grotesk 500–600 weight for big headings (Noosi uses a lighter weight than the current 800 — set headings to ~560–620, tighter tracking `-0.04em`), body Inter 400.
- **Layout**: full-bleed sections with `border-radius: 2rem` inset by ~0.75rem like Noosi's rounded panels; `.shell` stays `min(1320px, 100% - 2.5rem)`.

## Page structure — homepage (`src/pages/index.astro`)

1. **Header** (floating pill, fixed/sticky): logo left, centre nav links (How it works, The app, Safety, For partners, Pilot brief), right "Explore a pilot" outline pill + "Join the prototype" bright-teal pill with circular arrow. Transparent/glass over hero; switches to solid light pill on scroll (like Noosi's screenshots). Mobile: logo + CTA pill + round hamburger opening a full-screen menu with large links and two bottom buttons.
2. **Hero**: full-bleed video (or poster image) with dark teal gradient overlay, rounded bottom corners. Eyebrow "Starting with cholera in Kwara", H1 "From a health warning / to the right care." (second line in bright teal), lede, two pill buttons ("Join the prototype" → `#waitlist`, "See how it works" → `#how-it-works`), and a 3-column fact row on the right/bottom: "2017 · WHO-documented Kwara outbreak replayed as a training scenario", "Android · Working training prototype", "5 LGAs · Exact warning scope". Mobile stacks facts as a list.
3. **Why MedGuard** (deep teal rounded panel, like Noosi's "Why Noosi"): centred eyebrow "Why MedGuard", H2 "A credible warning can still fail the household it is meant to help.", subline, then a large rounded photo/video card with overlay kinetic questions ("Does this concern my area?", "What should I do now?", "Where can I get appropriate help?", "Is this warning still current?") and a closing line "The questions are simple. Getting the answer shouldn't be hard." with highlighted phrase. Bottom stats row with animated counters from EvidencePanel facts (41%, 27%, 10,837) with sources and the disclaimer line.
4. **How MedGuard works**: light gradient background, H2 "How MedGuard works", six stacked numbered cards (Step 01–06) in alternating tints (bright teal tint, aqua, lavender-ish neutral, deep teal for the final one) each with icon circle, "Step 0N", title, one-line description, and an image (use prototype screens or photos). Cards overlap/stack slightly with sticky positioning on desktop; simple vertical stack on mobile. The six steps: 01 Reviewed warning, 02 Exact area relevance, 03 Versioned action guide, 04 Deterministic urgency check, 05 Verified response point, 06 Consented handoff.
5. **One warning, end to end** (a "day with" equivalent): light lime-free tinted panel (pale aqua), H2 "One warning, end to end." Subtitle: "Follow the historical 2017 Kwara replay — the same path a household would take." Sticky scroll timeline: left column of **stage labels only** (Warning published, Area checked, Guide read, Danger signs checked, Response point chosen, Referral acknowledged — **synthetic training acknowledgement**), no invented clock times or dates; the active stage is highlighted in bright teal; right side a large photo card that changes with the active stage, with title, caption and a small info chip. A disclaimer line: "Historical 2017 training replay. The acknowledgement comes from a synthetic training response point, not a real partner." On mobile: simple stacked cards.
6. **Built, tested, next to pilot** (deep teal panel, roadmap): H2 "Built, tested, next to pilot." right-side line "No live pilot yet. The prototype is open for testing." A horizontal progress bar with bright-teal fill, four columns using the existing honest labels: "Done — Implemented locally" (2017 replay, Android app, urgency rules, consent handoff), "Now — Open prototype" (highlighted bright-teal card: Android APK on Google Drive, waitlist open, partner inquiries open), "Next — Required before live use" (15 discovery interviews, clinical and public-health review, a qualified response partner, verified response points), "Later — Scale" (field-selected SMS/USSD, another reviewed disease pathway, approved integrations). Do **not** use the word "Validated" for the done column. Mobile: vertical timeline with the bright line on the left (as in Noosi mobile). Followed inside the same section (or an adjacent band) by **"The next milestone"** with the four 80% acceptance measures (area understanding, source and action, safety, response) — keeping the existing content-contract phrases visible.
7. **The MedGuard app + download**: light panel, H2 "The MedGuard app", left feature list (Today/Updates, Urgency check, Verified response points, Care handoff, Research Lab outlook) with one highlighted card at a time (scroll or click), right a phone mockup built with CSS showing the `public/prototype/home.png` screen inside a rounded phone frame on a deep teal gradient background. Keep the existing `PrototypeDownload` block (Google Drive CTA, install steps, "Prototype · Awareness only · Not diagnosis" label) on the homepage with `id="download"`; keep a "See the training prototype" button and `id="prototype"` anchor.
8. **Work with MedGuard** (for partners): light gradient panel, H2 "Work with MedGuard", black/deep pill "Explore a pilot", three photo cards: Communities (community health workers photo), Clinical reviewers (nurse/doctor photo), Response partners (pharmacy/clinic photo), each with a "Planned"/"Needed" chip, title, one-liner. Honest: "MedGuard has no formal institutional partners yet."
9. **Safety band**: compact panel with three cards (Not a diagnosis; No warning is not "safe"; Emergencies — call 112) and link to `/safety`.
10. **Before you join** (FAQ accordion): 6–7 questions grounded in real answers: "What is MedGuard?", "Is MedGuard a live outbreak alert?", "What does the Kwara training replay show?", "Who is MedGuard for?", "Does MedGuard diagnose illness?", "How do I try the Android prototype?", "How can my organisation get involved?". First item open, lime-like bright-teal-tinted active card (Noosi style), plus/minus circular button. Emits `FAQPage` JSON-LD.
11. **Signup section** (`#waitlist`, `#inquiry`): light panel with photo card left (app/device or family photo) and right white card with tabs "Join the prototype" / "Explore a pilot" switching between existing `WaitlistForm` and `InquiryForm` components. Keep both IDs/anchors working for links from other pages (`/#waitlist`, `/#inquiry`).
12. **Footer**: dark rounded panel: left photo card ("Test the prototype with us" + "Join the prototype" bright button), columns "MedGuard" (How it works, The app, Safety, Pilot brief, FAQ), "Get involved" (Explore a pilot, Partner brief, Share a suggestion, Contact), newsletter-style email line linking to `#waitlist`, base row © 2026 MedGuard + Privacy + Terms, photo credit note kept.

## Secondary pages

- **Shared header/footer/PageHero** restyled to the new system: photo-hero pages with rounded bottom, deep overlay, eyebrow + H1 + lede.
- `how-it-works`: keep the six process steps and the two closing bands, restyled as Noosi-style stacked cards and dark panels.
- `pilot`: keep all required content (ledger columns, acceptance criteria, funding, contact), restyle ledger as roadmap-like columns and criteria as numbered cards.
- `safety`: keep all content, restyle emergency card + sections in cards.
- `privacy`, `terms`: keep text verbatim, restyle container/typography.
- `404`: restyle.
- Optional new `/faq` route not needed — FAQ lives on homepage; nav "FAQ" anchors `/#faq`.

## SEO plan (in code)

- `BaseLayout` gains `title`, `description`, `canonicalPath`, `ogImage`, optional `jsonLd` array. Homepage title: "MedGuard — From a health warning to the right care | Cholera guidance prototype Nigeria". Each page gets a unique 50–60 char title and 150–160 char description with target phrases (cholera warning Nigeria, Kwara cholera training, outbreak guidance, urgency check, verified response points).
- `Organization` + `WebSite` JSON-LD sitewide; `FAQPage` on homepage; `SoftwareApplication` kept on homepage (Android).
- Keep `robots.txt`, sitemap integration. Add `og:image` from a hero photo derivative (1200×630 crop) if feasible, else keep existing.
- Search Console steps written up for the user in the final message (verify domain, submit sitemap, request indexing).

## Content contract

Keep `scripts/content-contracts.test.mjs` passing. All currently required homepage phrases must remain **visibly rendered on the homepage** (not merely present in unused source files): "Starting with cholera in Kwara", "From a health warning", "to the right care.", "MedGuard closes the gap between an infectious-disease warning and appropriate care.", "Historical Android training prototype", "See the training prototype", "Explore a pilot", "Share a suggestion", "Prototype · Awareness only · Not diagnosis", "Implemented locally", "Required before live use", "15 discovery interviews", "Clinical and public-health review", "The next milestone", "80%", "SMS and USSD". Prohibited claims list stays enforced.

## Legacy anchors to preserve

`/#waitlist`, `/#inquiry`, `/#download`, `/#prototype`, `/#why` (the hero or Why section carries `id="why"`), and `#inquiry-form`. Header nav includes "How it works", "The app", "Safety", "Pilot brief" (or "For partners"), and "Download Android" reachable via the app/download section.

## Builder check resolutions (calls made in the design)

- Originals moved to `website/media-src/` so `public/` only holds optimised media (avoids publishing 275 MB raw).
- Required phrases stay visible; roadmap column keeps "Implemented locally"/"Required before live use" wording; "The next milestone" 80% measures kept in the roadmap section.
- Credits manifest + footer attribution line; no implied association in captions.
- Timeline uses stage labels, not invented times; acknowledgement explicitly labelled synthetic.
- Download section kept on homepage with `#download`; all legacy anchors preserved.

## Build order

1. Media pipeline script + generate `public/media/opt/*` (photos, videos, posters).
2. Design tokens + base CSS rewrite (keep old class names used by secondary pages working until restyled, or restyle in same pass).
3. Header + footer + Brand + PageHero.
4. Homepage sections (new components in `src/components/`), FAQ JSON-LD, forms tab switch.
5. Secondary pages restyle.
6. SEO metadata per page.
7. Run `npm run build`, `npm run test:content`, visual check via Playwright at desktop + mobile widths.

## Open items (builder may decide)

- Exact video/photo assignment per section.
- Whether to keep old unused components (SignalAtlas, SignalGlobe, OrbitField, HeroAtmosphere, ProductShowcase, PrototypeProof, HumanContext, EvidencePanel) — keep files if tests reference them; remove from homepage where superseded. `EvidencePanel`, `ProductShowcase`, `HumanContext`, `PrototypeProof` are referenced by tests, so keep files (can restyle or keep unused in build).
