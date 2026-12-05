import About from "@/components/about/About";
import Collection from "@/components/collection/Collection";
import PaintedHero from "@/components/painter/PaintedHero";
import { pillEdge } from "@/components/painter/pill";
import type { Metadata } from "next";
import { SHARED_OPEN_GRAPH } from "./metadata";
import { SITE } from "./site";

/*
 * The home page's own metadata; the title and description come from the
 * layout. The canonical URL tells search engines this is the one address
 * for the page, so a copy served from a deploy-specific vercel.app URL
 * counts as the same page instead of a duplicate. (Relative URLs become
 * absolute through the layout's metadataBase.)
 */
export const metadata: Metadata = {
  alternates: { canonical: "/" },
  openGraph: { ...SHARED_OPEN_GRAPH, url: "/" },
};

/**
 * Structured data (JSON-LD) describing who this site is about. Search
 * engines read it to connect this site, GitHub, and LinkedIn as one person.
 * Public facts only, all already on the page: no email, phone, or address.
 */
const PERSON_JSON_LD = {
  "@context": "https://schema.org",
  "@type": "Person",
  name: SITE.name,
  url: SITE.url,
  sameAs: [SITE.github, SITE.linkedin],
  affiliation: { "@type": "CollegeOrUniversity", name: "Queens College" },
  knowsAbout: ["Backend development", "Spring Boot", "PostgreSQL", "Python", "Data science", "Machine learning"],
};

// The page stays a Server Component. PaintedHero is a Client Component, and
// the heading and intro are passed to it as children, so they are rendered
// here on the server and arrive as HTML before any JavaScript runs. The
// <main> landmark, header, and footer come from layout.tsx. Below the hero:
// The Collection, then About, then the footer.
export default function Home() {
  return (
    <>
      {/*
        A plain <script>, not next/script: this is data, not code to run.
        JSON.stringify doesn't escape "<", so a value containing
        "</script>" could end the tag early; replacing "<" with its
        Unicode escape rules that out (the Next.js JSON-LD guide's advice).
      */}
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(PERSON_JSON_LD).replace(/</g, "\\u003c") }}
      />
      <PaintedHero titleId="hero-title">
        {/* 9vw (at least 52px, at most 112px) as before, but never more than
            15% of the screen's height, so the name fits on a phone in
            landscape. 40px is the floor for very short screens. */}
        <h1
          id="hero-title"
          className="text-[clamp(40px,min(max(52px,9vw),15svh),112px)] leading-[0.95] font-normal tracking-[-0.02em]"
        >
          Harrison Min
        </h1>
        <p className="max-w-[34em] text-[clamp(16px,1.6vw,19px)] leading-[1.55] text-haze">
          Backend and data science, CS &amp; Math at Queens College. This canal is painted live
          in your browser, one brushstroke at a time.
        </p>
        {/*
          GitHub is the primary action, filled with aurora. Resume is the
          secondary one: the same size, but an outline pill like the hero's
          controls (pillEdge), so it reads as the quieter of the two. Both
          open in the same tab, like every link on the site. The footer's
          resume link says "Google Drive" too; here the short label keeps the
          row on one line on a 320px phone.
        */}
        <div className="flex flex-wrap gap-3">
          <a
            href={SITE.github}
            className="inline-flex min-h-12 items-center rounded-full bg-aurora px-[22px] font-semibold text-night"
          >
            GitHub
          </a>
          <a
            href={SITE.resume}
            className={`inline-flex min-h-12 items-center rounded-full px-[22px] font-semibold text-starlight focus-visible:shadow-focus ${pillEdge}`}
          >
            Resume (PDF)
          </a>
        </div>
      </PaintedHero>
      <Collection />
      <About />
    </>
  );
}
