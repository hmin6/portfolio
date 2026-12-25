# System design: harrisonmin.vercel.app

Date: 2026-12-05 · Reviewed at commit `dbaab18` (main, after #40) · Updated for #14 (discovery: metadata, preview image, icons, robots, sitemap), #43 (Node version pinned), #44 (painter failures isolated), and #45 (failed stills)

This document describes the portfolio as a system: what it is today ("as-is"), what it
should become for v1 and the first runtime dependency ("target"), and the decisions
behind both ("trade-offs"). It is sized to the numbers in [Requirements and
numbers](#requirements-and-numbers), so several sections end with "not needed, because...".

Scope: this repository only. Aurora is a separate project; only the feed the portfolio
would read from it is designed here.

**Tags.** *[verified: path]* means checked in the code, the build output, or the GitHub
API. *[inferred]* means reasoned from docs or platform behavior and not tested here.
*[unknown]* means it couldn't be determined.

---

## Requirements and numbers

### Functional

| | Feature | Status |
|---|---|---|
| F1 | Home page `/`: the live painted hero (Night, Golden hour, Day; lanterns; site-wide Pause motion), name, intro, GitHub and Resume links | Built *[verified: src/app/page.tsx]* |
| F2 | The Collection: projects from one typed file; painting or study derived from status; Medium placard; links only once their targets exist | Built *[verified: src/app/projects.ts]* |
| F3 | About: bio, skills, off the clock | Built |
| F4 | Shared layout: header and nav (inline, or Menu when it doesn't fit), skip link, footer contact (email, GitHub, LinkedIn, resume), string dividers | Built |
| F5 | `/work/[slug]` liner notes in MDX, statically generated, with status and changelog; unknown slugs 404 (#10). Waits for Aurora's "First light" | v1, committed |
| F6 | Custom 404 page (#16) | v1, committed |
| F7 | Hero aurora intensity driven by Aurora's live Kp and forecast | Future runtime dependency |
| F8 | Logbook: a guestbook where each signature floats a lantern | Possible, not committed |
| F9 | Discovery (#14): title and description, canonical URL, Open Graph and Twitter card with a preview image captured from the hero (ADR-011), icons, `robots.txt`, `sitemap.xml`, JSON-LD Person | Built *[verified: build output, rendered `<head>`]* |

### Non-functional

| Quality | Target | Measured today |
|---|---|---|
| Hero text contrast | Lightest 1% of pixels behind each line ≥ 4.5:1, 3 modes × 7 viewports (ADR-007) | Worst: heading 5.19:1 (320px, Night) *[verified: ADR-007, devlog #7]* |
| Focus ring, pill edges | ≥ 3:1 against the painting (WCAG 1.4.11) | 3.91:1 ring, **3.18:1 edges** (6% margin, the tightest bar) |
| Resume pill | Same bars | Text 16.46, edge 8.84, ring 12.61 *[verified: devlog #13]* |
| Touch targets | ≥ 44px | `min-h-11`/`min-h-12` *[verified: PaintedHero.tsx, page.tsx]* |
| Reduced motion | No intermediate frame ever reaches the screen; 0 loops while paused | Still ready 0.24 s desktop, 0.31 s phone, 0.71 s phone at 4× CPU *[verified: ADR-008]* |
| Frame budget | Stroke pass 6–12 ms of a 16.7 ms frame; 300–1800 strokes; DPR capped at 1.5; still slices ≈ 8 ms, no long task (>50 ms) from painting | Controller in code *[verified: strokes.ts `StrokeBudget`, layout.ts `MAX_DPR`]* |
| Page weight, first visit | Proposed: ≤ 500 KB compressed, JS ≤ 200 KB gzip | ≈ 390 KB: HTML 62 KB, CSS 7.5 KB, JS 190 KB (8 files), fonts 116 KB (2 preloaded), favicon 15 KB *[verified: local build]*. Since #14 the icons are `icon.svg` 1.3 KB and `favicon.ico` 1.6 KB; the preview image (101 KB) is fetched only by link-preview crawlers, not visitors |
| Core Web Vitals (mobile, p75) | Proposed from #16's "Lighthouse ≥ 90": LCP ≤ 2.5 s, CLS ≤ 0.1, INP ≤ 200 ms | Not measured in the field; Speed Insights is off. The LCP element is probably the server-rendered `<h1>`, since a canvas isn't an LCP candidate *[inferred]* |
| Availability | As available as Vercel's CDN; no origin server to fail | No monitoring |
| Freshness | Content: live within minutes of a merge. Resume: immediate (Drive "Manage versions", no deploy). Future Kp: tolerate data up to 6 h old | Local build ≈ 5 s *[verified]*; Vercel build time *[unknown]* |
| Cost | $0, no card on any host (ADR-002) | $0 |
| Privacy | No cookies, analytics, or third-party requests on page load | Fonts self-hosted; no third-party scripts *[verified: layout.tsx, no `fetch` in src/]* |

**Out of scope:** Aurora itself (its ledger, models, API); accounts, auth, comments, a
CMS, i18n; analytics; the logbook (until committed); a WebGL renderer (ADR-004, later);
hackathon projects.

### Back-of-envelope

Assumptions (round hard):
- **Normal:** 100 visits a day during application season (generous; 10–20 is likely).
- **Spike:** one viral post about the painted hero, 50,000 visits in a day, 20% of them
  in the peak hour.
- **A first visit is ≈ 15 requests** (1 HTML, 1 CSS, 8 JS, 2 fonts, favicon, plus a
  prefetch) **and ≈ 0.4 MB.** A repeat visit is 1–3 requests, because hashed assets are
  cached.
- **1 day ≈ 100,000 s.**

| | Normal | Spike day |
|---|---|---|
| Requests/day | 100 × 15 = 1,500 | 50,000 × 15 = 750,000 |
| Average req/s | 0.015 | 7.5 |
| Peak req/s | ≈ 0 | 10,000 × 15 / 3,600 ≈ 42 |
| Bandwidth | 40 MB/day ≈ 1.2 GB/month | 20 GB in one day |

**Against Vercel Hobby** (1M edge requests and 100 GB fast data transfer per month; at
the limit a feature can stay paused for up to 30 days, per Vercel's docs *[inferred:
pricing pages, not in ADR-002]*):
- **Normal load** uses about 4.5% of requests and 1.2% of bandwidth.
- **The request count binds first.** 1M ÷ 15 ≈ 66,000 first visits a month (≈ 2,200 a
  day). Bandwidth would allow 250,000. One spike day uses 75% of the month's requests.
  Two spike days pause the site.
- **The quota is shared.** Hobby limits are per account, so Aurora's site would share
  this quota *[inferred]*.

**Storage:** about 1 MB of build output. There is no data.

**Future backends (ADR-002):**
- **Render free:** sleeps after 15 min idle; cold start ≈ 1 min; 750 instance-hours a
  month, enough to keep one service awake (720 h) but not two.
  - **How often would a visit find it asleep?** This is a model, not a measurement.
    Treat visits as a Poisson process: independent, at a steady average rate. Then
    the gap before each visit is exponentially distributed.
    - Average gap: 1,440 min/day ÷ 100 visits/day = 14.4 min.
    - P(gap > 15 min) = e^(−15 / 14.4) = e^(−1.04) ≈ 0.35.
    - So **about a third of visits** (≈ 35 a day) would wait about a minute for a cold
      start.
  - **Where the model is wrong:** real visits cluster by time of day. Daytime gaps are
    shorter than average, so fewer daytime visits would be cold. The long overnight
    gap makes the first visit of each morning cold almost every time. The 35% is a
    rough figure that shows the size of the problem.
  - **What it means:** even the model's "only a third" means dozens of one-minute
    waits a day. At low traffic a sleeping backend is at its worst, which is why
    ADR-002 says the frontend must never wait on one.
- **Neon free:** 1 GB per project; writes fail at the limit rather than bill.
  - The logbook at 2% of 100 visits ≈ 2 writes/day × 300 B ≈ 0.2 MB/year, so storage
    is irrelevant. Spam is the real risk.

---

## As-is

### Components and data flow

- **Rendering.**
  - **Routes:** `/` and the default `/_not-found`, both prerendered at build time
    (`○ Static`) *[verified: build output]*. Since #14, also the metadata files
    `/robots.txt`, `/sitemap.xml`, `/opengraph-image.jpg`, `/icon.svg`, and
    `/apple-icon.png`, all static too. There are no API routes, other route handlers,
    server actions, or middleware.
  - **Server Components:** layout, page, header, footer, Collection (with SVG artwork
    drawn from a seeded RNG, ADR-010), About.
  - **Client Components:** five of them: `PaintedHero`, `Painting` and `PaintingBoundary`
    inside it (#44), `SiteNav`, `StringDivider`
    *[verified: `git grep "use client"`]*.
- **Data.**
  - All content is two typed TypeScript modules compiled into the build: `SITE` and
    `NAV` in `src/app/site.ts`, and `PROJECTS` in `src/app/projects.ts`. There is no
    database, CMS, or MDX yet.
  - The type checker acts as the schema validator: `kindOf(status)`, `https://` link
    types, and a slug union.
- **Client state.** Mode is React state. Pause motion is a module store read with
  `useSyncExternalStore` (`src/components/motion.ts`). Nothing is persisted.
- **Painter.**
  - `createPainter()` (`src/components/painter/engine.ts`) owns 3 canvases and a
    `requestAnimationFrame` loop (ADR-006). Each frame:
    1. Draw a small hidden scene, 360 or 220 scene pixels wide.
    2. Read it back with `getImageData`.
    3. Paint N strokes sampled from it.
    4. Redraw the glow layer.
  - `StrokeBudget` adjusts N: down 8% when the stroke pass took over 12 ms, up 4% when
    it took under 6 ms, within 300 to a 900–1800 ceiling set by screen area
    *[verified: strokes.ts]*. It backs off fast and recovers slowly, like TCP
    congestion control. Unlike TCP's AIMD (additive increase, multiplicative
    decrease), it is multiplicative both ways.
  - The loop sleeps when the hero is off screen, the tab is hidden, or motion is paused.
  - While paused, stills are painted off screen in ≈ 8 ms slices and swapped in whole
    (ADR-008).
- **External links:** GitHub, LinkedIn, `mailto:`, and the resume on Google Drive
  (`SITE.resume`, a `/view` link, from the hero and footer) *[verified: site.ts]*.

```mermaid
flowchart LR
  subgraph Build["Build and deploy path"]
    Dev[Developer] -->|PR| GH[GitHub]
    GH -->|"CI: npm ci, lint, build (required check)"| CI[GitHub Actions]
    GH -->|"preview per PR; main = production (builds on its own)"| VB[Vercel build]
    VB -->|"prerendered HTML + RSC, hashed JS/CSS/fonts"| CDN[(Vercel CDN)]
  end
  subgraph Read["Read path (every visit)"]
    B[Browser] -->|"GET / and assets, ~15 requests, ~0.4 MB"| CDN
    B --> H[Hydrate 5 Client Components]
    H --> P["Painter engine (main thread)"]
    P --> C1[hidden scene canvas] --> P
    P --> C2[paint + lights canvases]
  end
  B -. "click (leaves site)" .-> X["GitHub, LinkedIn, Google Drive resume"]
```

There is no write path: visitors submit nothing, and nothing is stored.

### Routes

| Method and path | Input | Output | Notes |
|---|---|---|---|
| `GET /` | none | 200 `text/html`, static | The RSC payload is inlined. The SVG artwork is sent twice (ADR-010) |
| `GET /_next/static/*` | none | 200, content-hashed JS, CSS, fonts | Immutable; cached by browsers and the CDN *[inferred]* |
| `GET /favicon.ico`, `/icon.svg`, `/apple-icon.png` | none | 200, static | Made by `scripts/make-icons.mjs` (#14). Linked with a content hash in the URL |
| `GET /opengraph-image.jpg` | none | 200 `image/jpeg`, 1200×630, static | The link-preview image (ADR-011). Its URL in `og:image` carries a content hash, so a new image busts preview caches |
| `GET /robots.txt`, `/sitemap.xml` | none | 200, static | Generated from `SITE.url` and `PROJECTS` (#14). Preview deploys also send `X-Robots-Tag: noindex` and sit behind Vercel's login *[verified: curl on a preview URL]* |
| `GET /<anything else>` | none | 404, the default Next.js page | |
| `/#collection`, `/#about`, `/#contact` | none | No request: in-page scroll | Same-page clicks are handled in `onNavigate` (devlog #7) |
| External: `drive.google.com/file/d/<id>/view` | none | Drive's viewer page, not the raw PDF | If sharing changes, Drive shows a sign-in or "request access" page, not a 404 |

There's no server API, so there's nothing to judge against REST conventions. The page
routes are nouns. The planned `/work/[slug]` fits that.

### Building blocks

| Block | Now | Right for the numbers? |
|---|---|---|
| APIs and communication | Static HTML from a CDN; no runtime API | **Yes.** At 0.015 req/s nothing needs a server. |
| Data model | TypeScript modules; written only at deploy (read:write effectively ∞) | **Yes.** It's 3 records, written by one author through PRs, and the compiler validates them. SQL or NoSQL would be over-engineering. |
| Scaling | CDN, so horizontal by default. Rendering is done by each visitor's device, so the server-side cost of the hero is zero | **Yes** on the server side. The real scaling axis is **device speed**, handled by `StrokeBudget` (a feedback controller that sheds load: it backs off fast and recovers slowly, like TCP congestion control, but multiplicative both ways) and the DPR cap. |
| Reliability | **Graceful paths:** any painter failure, including no 2D context or a failed still → `PaintingBoundary` → dark hero with working text and links (#44, #45) *[verified: forced throws in the production build]*; HTML readable without JS; `display: swap` fonts. **Gaps:** no page-level `error.tsx` or `global-error.tsx` *[verified: src/app]*; no monitoring; Vercel deploys main without waiting for CI | **Partly.** Painter failures are isolated. No failure is visible to me: a caught one is only written to the visitor's own console. |
| Async processing | Still painted in slices with `scheduler.yield()` (`MessageChannel` fallback); the loop sleeps when it isn't needed; artwork computed at build time | **Yes.** Moving the per-frame work to a Worker with `OffscreenCanvas` is not needed while the budget holds 12 ms (agree with ADR-008's deferral). |
| Search and ranking | Since #14: title template, description, canonical, Open Graph and Twitter card with a preview image, JSON-LD Person, `robots.txt`, and `sitemap.xml` *[verified: rendered `<head>`]* | **Ranking isn't relevant** for 3 projects; what matters is a good link preview when a recruiter shares the URL (ADR-011). The sitemap adds little for one page, but it costs nothing and lists `/work/<slug>` pages from `PROJECTS` automatically once #10 adds them. |

---

## Target

### v1 additions (committed)

- **`/work/[slug]`** (#10):
  - `generateStaticParams` from `PROJECTS` filtered to those with `links.linerNotes`, and
    `dynamicParams = false`, so unknown slugs 404 and every page is prerendered (the
    pattern in Next's MDX guide for this version).
  - **One source of truth:** status, Medium, and links stay in `projects.ts`. The MDX
    file holds prose and the changelog. Frontmatter must not repeat status, or the two
    will drift.
  - Each page is ≈ 20–50 KB of HTML *[inferred]*. That adds no meaningful load.
- **Custom 404** (`not-found.tsx`, #16): static, links back to Work and home.
- **Error isolation:**
  - Wrap the painting (not the text or links) in an error boundary, so a painter bug
    falls back to the dark hero instead of taking down the page. Done in #44, for setup
    and for everything the engine runs later except a still being painted (next item).
  - Catch a failed still in `startStill`. Done in #45: a still that fails takes the same
    path to the dark hero, and one that was replaced or cancelled is ignored. This needs
    an exception inside painting to happen; it has only been forced, never observed.
- **Deploy safety:**
  - Pin the Node version for both CI and Vercel. Done in #43: `.nvmrc` for CI,
    `engines.node` for Vercel (README, "Upgrading Node").
  - Require PR branches to be up to date before merge (the ruleset's strict status
    checks are off today *[verified: gh api]*), so two separately green PRs can't merge
    into a broken main that Vercel then deploys.

### Future runtime dependency: Aurora's Kp feed (F7)

**Contract.** Aurora owns and publishes it.

`GET https://<aurora-site>/v1/hero.json` is a static file, regenerated by Aurora's
scheduled job, served from Aurora's CDN, never from a sleeping Render service.

```json
{
  "schema": 1,
  "issuedAt": "2026-12-05T03:00:00Z",
  "kpNow": 4.3,
  "kpMax24h": 6.0,
  "source": "NOAA SWPC"
}
```

- `200 application/json`, with `Cache-Control: public, max-age=300` and
  `Access-Control-Allow-Origin` set to the portfolio's production origin.
- Versioned in the path (`/v1/`). Readers ignore unknown fields.
- Preview deploys aren't allowed by CORS, so they show the fallback. That's a free,
  permanent test of degradation.

**Consumer** (portfolio, client side):
1. Start the fetch when the painter starts, without blocking first paint or LCP.
2. `AbortSignal.timeout(3000)`.
3. Validate: `schema === 1`, `0 ≤ kp ≤ 9`, `issuedAt` within 6 h.
4. Pass the result to the engine through its handle (for example
   `setAuroraIntensity(x)`), keeping ADR-006's one-way data flow. The intensity eases in
   like the palette blend.
5. **Any failure, including timeout, bad JSON, stale data, or CORS, means the default
   intensity, which is today's painting.** The site never shows an error for it.
6. While paused, a late result can be applied at the next still rather than causing an
   extra swap. Whether reduced-motion visitors should get a second swap is an open
   choice; ADR-008 allows one change per event.
7. Label the data honestly in the canvas's text alternative, for example "aurora
   strength from Aurora's Kp 4.3, issued 03:00 UTC", matching the projects' "prove it"
   identity.

**Why not the alternatives:**
- **Client calls Aurora's Spring Boot API per visit:** about a third of visits would
  wait about a minute for a cold start (a Poisson model; see the back-of-envelope).
- **Server Component with `'use cache'` + `cacheLife('hours')`:** puts the portfolio's
  build and revalidation on Aurora's critical path, turns `/` from pure static into a
  revalidated page with function invocations, and a caught failure would be cached as
  the fallback for the cache's lifetime.

```mermaid
flowchart LR
  subgraph Aurora["Aurora (out of scope)"]
    J["Scheduled job (GitHub Actions)"] -->|"writes every 15-60 min"| S[("/v1/hero.json on Aurora's CDN")]
  end
  B[Browser] -->|"1. GET / (static)"| CDN[(Portfolio CDN)]
  B -->|"2. after start: GET hero.json, 3 s timeout"| S
  B -->|"3. valid and fresh: intensity; otherwise default"| P[Painter engine]
  B -. "possible: POST /api/v1/signatures" .-> L["Logbook API (Spring Boot on Render)"] -.-> DB[("Neon Postgres")]
```

### Possible: the logbook (F8, not committed)

Sketch only, to show it fits:
- **API:**
  - `POST /api/v1/signatures` with `{ name ≤ 40, message ≤ 140, captchaToken }` →
    `201 Created` with `Location`; `400` on validation; `429` when rate-limited.
  - `GET /api/v1/signatures?limit=50&before=<cursor>` →
    `200 { items, nextCursor }`, using keyset pagination.
- **Data:** Postgres table `signature(id bigserial, name, message, created_at, ip_hash,
  hidden bool)`, with an index on `(created_at desc, id)`. Writes ≈ 2/day, so a single
  table with no caching and no queue.
- **Sleeping backend:** the lantern floats immediately (optimistic), the POST is sent in
  the background with retry, and the list loads after first paint. The page never waits
  on Render (ADR-002's rule).

---

## Trade-offs

| Decision | Alternatives | Why | ADR |
|---|---|---|---|
| Next.js | Astro | Industry relevance, room to grow. **Measured cost:** 190 KB gzip of JS on `/`, mostly the framework, for 3 Client Components. ADR-001 predicted this as "Harder"; the number should be recorded there | ADR-001 (add the measured number) |
| Free stack: Vercel, Render, Neon | Fly, Koyeb, Render Postgres | No card; pause rather than bill | ADR-002 |
| Fully static `/` on a CDN | SSR, revalidated pages | Nothing on the page changes per request; zero origin to fail | Implied by ADR-006/010; **new ADR when F7 lands** (static plus client-fetched feed) |
| Painting generated in code, Canvas 2D | Scanned or AI image; WebGL | Animatable, free, shows skill; WebGL later | ADR-003, ADR-004 |
| Imperative engine behind a thin component | State in React; a canvas library | No re-render per frame; one `destroy()` | ADR-006 |
| Scrim attached to the text, two-tone focus ring | Panel, shadow only, per-mode colors | Passes in every mode and size; measured | ADR-007 |
| Still painted off screen, in slices | Pre-rendered image; one long task; Worker | No bytes, never stale, no long task | ADR-008 |
| Header above the painting; Pause not persisted | Header over the painting; `localStorage` | Contrast guaranteed; no hydration gap | ADR-009 |
| Server-drawn SVG artwork; kind derived from status | Live canvases; images; stored `kind` | No JS; tokens followed; rule enforced by types | ADR-010 |
| Content in TypeScript modules | CMS, database, JSON | 3 records, one author, compiler checks | Not needed |
| Resume on Google Drive | PDF in `public/` | Private version history, updates without a deploy. **Cost:** a third party, and a permission change fails silently (a 200 sign-in page, not a 404) | **New ADR** (only in devlog #13 today) |
| Vercel builds on its own; CI gates PRs | Deploy only from CI; Vercel waits for checks | Vercel's own `next build` is the same gate as CI's build, so the only ungated check is lint. The real gap is semantic merge conflicts, closed by strict status checks | **New ADR, or an update to ADR-005** |
| No analytics or monitoring | Speed Insights, error reporting | Privacy and simplicity; the cost is that client crashes on unknown devices are invisible | **New ADR** (deliberate, so record it) |
| Preview image captured from the hero as a static JPEG, with a contrast and size check | Drawn in code with `next/og`; the painting plus text via `next/og` (PNG, 1.19 MB) | Looks like the site, ≈ 100 KB, no fonts or image code in the build. **Cost:** re-run `--og-image` when the painting or text changes | ADR-011 |
| Kp feed as a static snapshot, fetched by the client | Per-visit API call; `'use cache'` on the server | See [Target](#future-runtime-dependency-auroras-kp-feed-f7) | **New ADR** when built |

I agree with every existing ADR. The only change I'd ask for is recording the measured
JS cost under ADR-001.

---

## Bottlenecks and failures

**Weakest link until #44: an exception in the painter.** It's the most complex code, and
it runs on devices nobody has tested. Before #44, a throw during setup replaced the whole
page with Next's "This page couldn't load" screen, taking the Resume link with it. So did
a mode change while paused and a pause during the opening reveal, since both run in React
effects *[verified: forced throws in the production build, #44]*. Now only the painting
is lost. With no monitoring, nobody would know that it was.

**Capacity bottleneck:** Vercel's 1M edge requests a month, at ≈ 66,000 first visits.
**Performance bottleneck:** the main thread on low-end phones. At the 300-stroke floor,
the budget is saturated, and the scene render, `getImageData`, and glow layer aren't
timed by the budget *[verified: engine.ts, `paintWholeCanvas`]*. The opening reveal and "finished
painting" are counted in frames (90 and 110), so at 10 fps they take 9 s and 11 s.

| If this breaks | What happens | What we do |
|---|---|---|
| Painter throws during setup | Dark hero; text, links, and Pause motion work; the time-of-day and lantern controls are hidden *[verified: #44]* | Done in #44. No retry button: reloading the page is the retry |
| Painter throws later (a frame, resize, mode change, pause, or lantern) | The engine destroys itself; same dark hero *[verified: #44]* | Done in #44. The last frame isn't kept: it can be half painted, and a resize would leave the text over a stretched painting whose contrast was never measured |
| A still fails partway (paused or reduced motion) | The engine destroys itself; same dark hero, and lanterns waiting for the still go with it *[verified: #45]* | Done in #45. No retry: before, choosing another mode could start a still that worked; now one failure ends the painting until a reload, as in #44 |
| Slow device (10×) | Budget falls from 1,100 to its 300 floor in ≈ 16 frames; lower fps; reveal stretches | Accept; consider time-based reveal and filled thresholds; add a perf smoke run |
| Large screen memory | The effective DPR is min(devicePixelRatio, 1.5) *[verified: layout.ts `MAX_DPR`]*. At 2560×1440, one canvas is ≈ 15 MB at DPR 1 (2560 × 1440 × 4 B) and ≈ 33 MB on a high-DPI screen at the 1.5 cap (3840 × 2160 × 4 B), the worst case. At the peak there are 4 such canvases (2 visible, +1 copy during a resize, +1 still): ≈ 59 MB at DPR 1, ≈ 133 MB at the cap. Caching two more stills (#27) adds ≈ 30 MB or ≈ 66 MB | Size #27 with both figures; any DPR above 1.5 costs the same as 1.5 |
| No 2D context | Same dark hero, by the same path *[verified: #44]* | Done in #44 |
| JavaScript fails to load | Text, links, and inline nav work; hero is dark; buttons do nothing | Accept |
| Vercel outage | Site down | Accept; nothing in this repo can help |
| Vercel quota reached (viral) | Site paused, possibly for the rest of the 30-day window | Watch usage after any share; static-host fallback is *[unknown]* with Cache Components |
| Broken merge on main | A failed Vercel build keeps the last deploy *[inferred]*; a bad build that succeeds goes live | Strict status checks; Vercel instant rollback |
| CI and Vercel on different Node versions | Passes one, fails the other | Both pinned to one major: `.nvmrc` for CI, `engines.node` for Vercel. CI's `npm ci --engine-strict` fails if the two disagree |
| Palette or layout change lowers contrast | Text unreadable in some mode or size | `measure:hero` (manual today); add a CI subset |
| Drive file unshared or deleted | Recruiter sees a sign-in or "request access" page | After each upload, open the link in a private window (README, "Updating the resume"); ADR for the dependency. A scheduled check was rejected: see below |
| Kp feed down, slow, stale, or malformed (future) | Default aurora; no error shown | Timeout, validation, and freshness rule above |
| Logbook backend asleep (future) | Write lands about 1 min later | Optimistic lantern, background retry |

**Why no scheduled check for the resume link.** A weekly workflow that fetched
`SITE.resume` and failed on a redirect to sign-in was considered and rejected:
- **The link only changes when I change it.** A version upload keeps the file ID, and
  the sharing setting only changes by hand. The right moment to check is right after
  an upload, which is a step in the README.
- **GitHub disables scheduled workflows after 60 days without repo activity**
  *[inferred: GitHub Actions docs]*. Quiet periods are exactly when nobody would notice
  the check had stopped.
- **Google may flag automated requests** to Drive and answer with a CAPTCHA or
  rate-limit page. The check could then fail on its own traffic, or wrongly pass.
