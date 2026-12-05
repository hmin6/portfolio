# ADR-011: Social preview image captured from the painted hero
Date: 2026-12-05
Status: Accepted

## Context
When someone shares the site's link on LinkedIn, Slack, or in a message, the app shows a preview card built from the page's Open Graph tags. For a recruiter, that card is often the first look at the site, and on LinkedIn it's mostly the image: the post shows the title and domain, and usually not the description. Until #14 there was no image, so shares showed a plain link.

The image is 1200×630, but feeds show it much smaller: about 550 px wide on desktop LinkedIn and 400 px or less on a phone, roughly a third of full size. Any text on it has to be readable at that size.

The site's look is the hero: a painting generated in the browser, with random brushstrokes (ADR-003). ADR-008 rejected a pre-rendered image of that painting for the page itself, because every visitor would download it, it would go stale, and it would visibly jump when the live canvas took over.

## Options considered
Each was prototyped from a production build in #14 and rendered at full size and at feed size.

- **A. A screenshot of the hero as it is.** The real painting, but the Night, Golden hour, and Day buttons appear as controls that can't be pressed, and the 19 px intro shrinks to about 6 px in a phone feed. About 90 KB as JPEG.
- **B. An image drawn entirely in code with `next/og` (`opengraph-image.tsx`).** Rebuilt on every deploy from the site's data, so its text can never go stale. But Satori, the renderer behind `next/og`, only draws CSS (flexbox, gradients), not this painting, so it came out as generic gradient blobs, nothing like the site. It also needs about 59 KB of font files in the repo, because Satori can't read the woff2 files `next/font` serves. 166 KB as PNG.
- **C. The painting with large text, made with `next/og`.** A committed still as the background, with the text drawn in code. It looks like the site, but `ImageResponse` only writes PNG, and a painterly PNG at this size is 1.19 MB, too big for apps that skip large preview images. Fixing that would mean converting to JPEG inside the image route with `sharp` at build time, on top of committing a background still and the fonts.
- **C, as a static JPEG made by a script.** The same picture, made by `measure-hero.mjs`, which already drives a headless browser and waits for the finished still. The text is drawn in the page itself, in the fonts it has already loaded, then the hero is screenshotted as a JPEG. About 100 KB.

## Decision
C as a static JPEG: `npm run measure:hero -- --og-image` writes `src/app/opengraph-image.jpg`, and Next.js adds the Open Graph and Twitter image tags for it. Its alt text is in `opengraph-image.alt.txt`.

- **What it shows:** the finished Night still with the hero's own text and controls hidden, then "Harrison Min" in Fraunces at 128 px, a brass line in the string dividers' curve, "Backend and data science" in Inter at 46 px, and "Spring Boot · PostgreSQL · Python" at 36 px. At 400 px wide those are about 43, 15, and 12 px.
- **Contrast is checked before saving,** using the hero's measurement code and the ADR-007 bar: the lightest 1% of pixels behind each line must reach 4.5:1. Without a scrim the name measured 1.1:1 over the aurora, so the text has a scrim attached to it, like the hero's: a soft oval of the deep color at 0.9 opacity. It darkens only around the text, so the sky, the aurora, and both buildings still show. The first capture measured 8.84:1 for the name, 16.19 for the role, and 12.66 for the stack.
- **Size is checked too:** the script refuses a JPEG over 150 KB. LinkedIn accepts up to 5 MB, but smaller files load faster for every crawler, and some apps reportedly skip large preview images *[not tested]*.
- On failure nothing is saved: the rejected image goes to `hero-measurements/` and the script exits with code 1.

This doesn't conflict with ADR-008. Visitors never download this image, only link-preview crawlers do, and nothing on the page swaps it in, so there's no extra page weight and no jump.

## Consequences
- Easier: the preview looks like the site, in the site's own fonts, for about 100 KB, with no fonts, `sharp`, or image code in the build.
- Easier: a capture that would be hard to read can't be saved by accident.
- Harder: the image doesn't update itself. After changing the Night painting or the hero text, run `--og-image` again and commit the new JPEG (README, "Updating the social preview image"). The text lives in the script (`OG_TEXT`), separate from `layout.tsx` and `page.tsx`, so a change to the title or intro has to be made in both places.
- Harder: each capture is a slightly different painting, because the strokes are random. The 0.9 scrim leaves room for that variation (the name measured 7.2:1 at 0.8 opacity), and the check catches any capture that misses anyway.
- Link previews are cached, for days on LinkedIn. Next.js adds a hash of the file to the image URL, so a new image gets a new URL. LinkedIn's Post Inspector refreshes a cached preview right away.
