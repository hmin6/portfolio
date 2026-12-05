import type { MetadataRoute } from "next";
import { SITE } from "./site";

/**
 * /robots.txt: every crawler may read every page, and here's the sitemap.
 *
 * Preview deploys need nothing extra. Vercel already puts them behind its
 * login and sends `X-Robots-Tag: noindex` with them (checked on a preview URL
 * in #14), and production sends neither.
 */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: "*", allow: "/" },
    sitemap: `${SITE.url}/sitemap.xml`,
  };
}
