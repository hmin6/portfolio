import type { MetadataRoute } from "next";
import { PROJECTS } from "./projects";
import { SITE } from "./site";

/**
 * /sitemap.xml: the home page, plus a liner notes page for each project that
 * has one. Liner notes come from projects.ts, so when #10 adds
 * `links.linerNotes` to a project, its page joins the sitemap on its own.
 *
 * Left out on purpose:
 * - lastModified: with Cache Components, reading the clock while
 *   prerendering fails the build, and a made-up date is worse than none.
 * - changeFrequency and priority: Google ignores both.
 */
export default function sitemap(): MetadataRoute.Sitemap {
  const paths = ["/", ...PROJECTS.flatMap((p) => (p.links.linerNotes ? [p.links.linerNotes] : []))];
  return paths.map((path) => ({ url: new URL(path, SITE.url).href }));
}
