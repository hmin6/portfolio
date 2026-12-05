import type { Metadata } from "next";
import { SITE } from "./site";

/**
 * Open Graph fields every page shares.
 *
 * Next merges metadata shallowly: when a page sets `openGraph`, it replaces
 * the layout's whole `openGraph` object rather than adding to it. So a page
 * that needs its own Open Graph fields (like `url`) spreads these in first:
 *
 *   openGraph: { ...SHARED_OPEN_GRAPH, url: "/work/aurora" }
 *
 * Title, description, and image don't need listing here. Next copies the
 * page's title and description into Open Graph when they're missing, and
 * adds the image from the opengraph-image.jpg file next to layout.tsx.
 */
export const SHARED_OPEN_GRAPH = {
  type: "website",
  siteName: SITE.name,
  locale: "en_US",
} satisfies Metadata["openGraph"];
