# #14 Add SEO metadata and a social preview image
Date: 2026-12-05
PR: #49

## What I did
Made the site look right when it's shared or found in a search:
- **Metadata:** a title written for recruiters ("Harrison Min | Backend and data science"), with a `%s | Harrison Min` template for later pages. Also a description, a canonical URL, Open Graph tags, and a large-image Twitter card.
- **A social preview image:** the Night painting with my name, role, and stack, at 1200×630.
- **A custom icon:** a bold Fraunces "H" with an aurora-green underline, replacing the default Next.js "N".
- **`robots.txt` and `sitemap.xml`.**
- **A JSON-LD Person:** structured data that links the site, my GitHub, and my LinkedIn as one person.

I also wrote ADR-011, added README sections on remaking the preview image and the icons, updated `docs/design.md`, and commented on #10 with what each case-study page will need.

## Why
`docs/design.md` named link previews as the site's main gap for discovery. Before this, a shared link showed no image, the tab showed the default Next.js icon, and `/robots.txt` was a 404. On LinkedIn, a recruiter sees mostly the preview image and the title, often as a thumbnail about 400 px wide, so both had to work at that size. Before this PR, LinkedIn's Post Inspector showed the live site with no image, the title "Harrison Min", and a description scraped from the About text, with warnings for all three.

## How it works
- **`metadataBase` and `SITE.url`.** Open Graph and canonical URLs must be absolute. `metadataBase` in the root layout turns relative paths like `"/"` into `https://harrisonmin.vercel.app/`. The same `SITE.url` feeds robots, the sitemap, and the JSON-LD.
- **The canonical URL lives on the page, not the layout.** Every page inherits the layout's metadata, so a canonical set there would make `/work/aurora` claim to be the home page.
- **Shallow merging.** When a page sets `openGraph`, it replaces the layout's whole `openGraph` object. The shared fields (`type`, `siteName`, `locale`) are in `src/app/metadata.ts`, and pages spread them in. Next copies the title, description, and image into the Twitter tags on its own (I checked in `metadata-resolution-primitives.js`).
- **The preview image** is made by `npm run measure:hero -- --og-image`:
  1. It sizes the viewport so the hero is exactly 1200×630 and waits for the finished still (reduced motion).
  2. It hides the hero's text and controls, and adds new text in the fonts the page already loaded.
  3. It measures each line the same way as the hero's text, and saves `src/app/opengraph-image.jpg` only if every line reaches 4.5:1 and the JPEG is at most 150 KB.

  This capture measured 8.84:1 for the name, 16.19 for the role, and 12.66 for the stack, at 101 KB. Next adds the `og:image` tags, with a hash in the URL so a new image busts caches.
- **Four ways to make the image.** I prototyped them before choosing:
  - A plain screenshot shows fake buttons, and its intro is unreadable when small.
  - `next/og` alone looks like generic gradients.
  - The painting through `next/og` is a 1.19 MB PNG, because `next/og` can't write JPEG.
  - The captured JPEG looks like the site at about 100 KB. That's the one I chose (ADR-011).
- **The icon.** `scripts/make-icons.mjs` holds one design and writes `icon.svg`, a 16/32/48 px `favicon.ico`, and a full-bleed 180 px `apple-icon.png`.
  - The "H" is Fraunces at weight 900 and its 9 pt optical size, which has thicker serifs. It's converted to a path, so the SVG needs no font.
  - One unit of the 32-unit grid is half a pixel at 16 px, so I tried cap heights and quarter-unit shifts and kept the placement that put the most pixels fully on or off: 86% at 16 px, against 72% centered.
  - The `.ico` is written by hand: a 6-byte header, a 16-byte entry per size, then the PNG files.
- **Previews aren't indexed.** curl showed a preview URL answers `302` to Vercel's login with `X-Robots-Tag: noindex`, while production sends neither. So `robots.ts` doesn't need to check the environment.
- **The sitemap** lists `/`, plus `/work/<slug>` for any project with `links.linerNotes`, so #10's pages join it automatically. It has no `lastModified`: with Cache Components, reading the clock while prerendering fails the build.

## Problems I hit
- **The prototype's scrim never existed.** The Satori prototype I approved looked lighter than the real capture. Comparing it pixel by pixel with the bare painting showed zero darkening in every column: Satori had ignored my `inset: 0` scrim. Without a scrim, the name measured 1.11:1 over the bright aurora, so the look I'd approved would have failed the contrast bar. I switched to a scrim attached to the text, like the hero's (ADR-007): a soft oval at 0.9 opacity. The sky and both buildings still show, and the name measures 8.84:1.
- **My overlay hid itself.** The first `--og-image` run hid every non-decorative child of the hero, and that included the new overlay, which I'd added as a child of the hero. The contrast check caught it (1.12:1) and refused to save, which at least proved the failure path works.
- **A bigger lockfile change than expected.** Adding `sharp` as a devDependency also bumped it from 0.35.5 to 0.35.6 (within Next's range, and deduplicated), and npm 11 rewrote some unrelated lockfile metadata. `npm ci` from the new lockfile installs cleanly.
- **A cut-off home-screen label.** After merging, Add to Home screen on my Galaxy S25 Ultra (Firefox) showed the H icon, but the label defaulted to the full title: "Harrison Min | Backend ar...". A web app manifest with a short name will fix it; that's #50. LinkedIn's Post Inspector on the live site now shows the painted image, the new title, the description, and the canonical URL. The warnings for all three from before are gone, leaving only "No author found" and "No publication date found", which apply to articles, not a homepage.
- **`gh issue view 14 --comments` printed nothing.** `gh issue view 14 --json body,comments` worked.

## What I learned
- **A prototype can look right and still fail.** The preview image I approved had no
  scrim at all: the renderer had silently dropped it. It looked readable, but measured
  without a scrim, my name was 1.11:1 over the bright aurora, and the script refused to
  save the image. Putting the contrast bar inside the tool caught what my eyes and the
  prototype missed.
- **Pick the format for where the image goes.** `next/og` only outputs PNG, which made
  the preview about 1.19 MB, and it can't read the woff2 fonts the site serves. Capturing
  a static JPEG with the measure script kept it at about 100 KB. The cost is that I
  re-run `--og-image` when the hero changes, which ADR-011 records.
- **Some metadata rules are invisible on the page.** The canonical URL goes on the home
  page, not the layout, or every future page would claim to be the home page. A page's
  `openGraph` replaces the layout's whole object instead of merging, so shared fields
  live in one constant that pages spread in. Next copies the Open Graph image into the
  Twitter tags, which the built HTML confirmed.
- **Small icons are a pixel problem.** At 16 px, strokes that fall between pixels turn
  grey. Aligning them to the pixel grid made the icons much sharper. I chose the
  Fraunces "H" over the slightly sharper geometric one because the gap at 16 px was
  small (86% against 89% crisp pixels), and at 180 px it matches my heading font.
- **Verify before adding code.** Vercel preview deploys already redirect to a login
  page and send `X-Robots-Tag: noindex`, so robots.txt didn't need a check for previews.
- **Check it the way others will see it.** LinkedIn's Post Inspector showed the before
  and after: from no image, a bare "Harrison Min" title, and my About text as the
  description, to the painted preview and the full title. Adding the site to my phone's
  home screen showed the label cut off, which became #50.
