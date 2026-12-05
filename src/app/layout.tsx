import type { Metadata } from "next";
import { Fraunces, Inter } from "next/font/google";
import SiteFooter from "@/components/layout/SiteFooter";
import SiteHeader from "@/components/layout/SiteHeader";
import { SHARED_OPEN_GRAPH } from "./metadata";
import { SITE } from "./site";
import "./globals.css";

// next/font downloads these at build time and serves them from this site,
// so visitors' browsers never contact Google. Both are variable fonts, so no
// weights need to be listed. `variable` names the CSS variable that
// globals.css maps to the `font-sans` and `font-heading` utilities.
const fraunces = Fraunces({
  subsets: ["latin"],
  variable: "--font-fraunces",
  // Optical size: adjusts letter shapes for large headings vs. small text.
  axes: ["opsz"],
  display: "swap",
});

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
});

/*
 * Site-wide metadata. Every page inherits it, so nothing page-specific goes
 * here: the canonical URL is set by each page (a canonical set here would make
 * every page, e.g. /work/aurora, claim to be the home page).
 *
 * The social preview image and the icons aren't listed: Next finds
 * opengraph-image.jpg, icon.svg, apple-icon.png, and favicon.ico in this
 * folder and writes their tags itself.
 */
export const metadata: Metadata = {
  // Turns relative URLs in metadata (the canonical, the preview image) into
  // absolute ones, which link previews and search engines require.
  metadataBase: new URL(SITE.url),
  title: {
    // The home page's title. Other pages set a short title, and the template
    // adds the name: "Aurora" becomes "Aurora | Harrison Min".
    default: "Harrison Min | Backend and data science",
    template: "%s | Harrison Min",
  },
  description: SITE.description,
  openGraph: SHARED_OPEN_GRAPH,
  // The large-image card. Next copies the title, description, and image into
  // the twitter:* tags from Open Graph.
  twitter: { card: "summary_large_image" },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${fraunces.variable} ${inter.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">
        {/*
          Skip link: the first thing Tab reaches, so keyboard users can jump
          past the header to the page. Visually hidden until focused.
        */}
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:inline-flex focus:min-h-11 focus:items-center focus:rounded-full focus:bg-starlight focus:px-4 focus:font-medium focus:text-night"
        >
          Skip to content
        </a>
        <SiteHeader />
        {/*
          tabIndex={-1} lets the skip link move focus here (not just scroll),
          so the next Tab continues from the page. It's a container, not a
          control, so it gets no focus ring.
        */}
        <main id="main" tabIndex={-1} className="flex-1 focus:outline-none focus-visible:shadow-none">
          {children}
        </main>
        <SiteFooter />
      </body>
    </html>
  );
}
