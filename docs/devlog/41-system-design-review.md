# #41 Write a system design review (docs/design.md)
Date: 2026-12-05
PR: #42

## What I did
Wrote `docs/design.md`, a system design review of the portfolio, as practice for system design interviews:
- **Requirements:** functional and non-functional, with real numbers. That includes the ones the repo already measures: the contrast bars, the frame budget, and still-frame timing.
- **Back-of-envelope sizing** against the Vercel Hobby limits.
- **As-is:** components, data flow, routes, and a building-block check, with a Mermaid diagram.
- **Target:** what v1 still needs (`/work/[slug]`, the custom 404), plus Aurora's Kp feed as the site's first runtime dependency.
- **Trade-offs:** each decision and its alternatives, marked with whether an ADR covers it.
- **Failures:** a table of what breaks, what happens, and what we do.

No code changed. In the README's "Updating the resume", the private-window check is now a numbered step instead of a sentence after the steps.

## Why
Every part of the site has an ADR or a devlog entry, but nothing described it as one system: where requests go, what it costs, what fails, and what would change as it grows. Writing that down also gives me a project I can walk through in an interview with real numbers.

## How it works
- **Claims are tagged.** *[verified]* claims cite a file, the build output, or the GitHub API. *[inferred]* claims come from docs or platform behavior that wasn't tested here.
- **Page weight comes from a production build.**
  - The first visit is about 390 KB compressed and 13 requests: 62 KB HTML, 7.5 KB CSS, 190 KB JS in 8 files, and 116 KB of fonts.
  - The JS is mostly the framework, not the painter.
- **The sizing found the real limit.** Vercel Hobby allows 1M edge requests and 100 GB of transfer a month.
  - At about 15 requests per first visit, requests run out first, at about 66,000 visits a month.
  - Bandwidth would allow 250,000, so bandwidth is not the limit.
- **Aurora's feed is designed to degrade.**
  - Aurora publishes a static JSON snapshot on its CDN, and the browser fetches it after the painting starts, with a 3 s timeout.
  - Anything wrong (down, slow, stale, malformed, blocked by CORS) means the default aurora, which is today's painting.
  - A free Render backend sleeps after 15 minutes. At 100 visits a day the average gap is 14.4 minutes, and under a Poisson model P(gap > 15 min) = e^(−15/14.4) ≈ 35%, so about a third of visits would wait about a minute. The page never calls it directly.
- **Gaps found:**
  - No error boundary around the painter.
  - A failed still would leave lanterns added while paused waiting forever.
  - Node versions aren't pinned for CI or Vercel.
  - The ruleset doesn't require PR branches to be up to date, and Vercel deploys main without waiting for CI.
  - No monitoring.

  These became a proposed list of small refactor issues, one PR each.

## Problems I hit
- **Reviewing stale code.** My local `main` was one commit behind, so the first map said the resume link was missing even though #40 had added it. `git fetch` and `git pull` fixed it, and the map was redone on the latest code. Now I fetch before reviewing.
- **ADR-002 had no numbers.** It chose the free tiers without recording their limits, so the current Vercel, Render, and Neon limits came from their pricing pages and are marked *inferred*.

## What I learned
- **Check you're reviewing the latest code.** The first map said the resume wasn't
  linked, because my local main was one commit behind. `git status` only compares my
  branch with what was fetched last, so it can say "up to date" while main has moved
  on. Now I fetch before any review.
- **Size the design to the real numbers.** The site is static files on a CDN at about
  0.015 requests a second, so a database, an extra cache layer, or more servers would
  be over-engineering. "Not needed, because..." was the right answer for most building
  blocks.
- **Find the limit that actually binds.** On Vercel's free plan, requests run out
  before bandwidth: about 66,000 first visits a month versus about 250,000.
- **For a sleeping backend, low traffic is the worst case.** At 100 visits a day the
  average gap is 14.4 minutes. Modeling visits as a Poisson process,
  P(gap > 15 min) = e^(-15/14.4) ≈ 35%, so about a third of visits would hit a cold
  start. That's why live data should come from a static snapshot, not a call to a
  sleeping API.
- **Analogies and numbers have to be exact.** The stroke budget is multiplicative in
  both directions, so it's like TCP congestion control but not AIMD. Canvas memory
  depends on screen size and pixel ratio: on a 2560×1440 screen, about 15 MB per
  canvas at DPR 1 and 33 MB at the 1.5 cap.
- **Apply "not needed" to the review's own proposals too.** A weekly check of the
  resume link was dropped: the link only changes when I change it, so a step in the
  update instructions does the same job.
- **The riskiest part runs on the visitor's device.** A throw during the painter's
  setup could take down the whole page, and nothing would report it. A failure should
  cost the painting, not the page, which is what #44 is meant to fix.
- **Know what actually guards production.** Vercel may build main without waiting for
  CI, so the ruleset is the gate that matters, and it doesn't require branches to be
  up to date. #46 is meant to close that gap.
