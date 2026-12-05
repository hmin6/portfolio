/**
 * Makes the site's icons from one design: a bold Fraunces "H" in starlight
 * with an aurora-green underline, on the night background.
 *
 * Usage:
 *   node scripts/make-icons.mjs
 *
 * Writes three files to src/app/, where Next.js finds them and adds the
 * <link> tags itself:
 * - icon.svg        browser tabs and bookmarks in modern browsers (sharp at any size)
 * - favicon.ico     16, 32, and 48 px, for older browsers and for Google Search,
 *                   which asks for /favicon.ico
 * - apple-icon.png  180×180, for an iPhone or iPad home screen. Full-bleed (square
 *                   corners): iOS rounds the corners itself, and a rounded icon
 *                   would show the night corners as a second, smaller curve.
 *
 * Re-run it after changing anything below, and commit all three files.
 *
 * Needs sharp (a devDependency) to turn the SVG into PNGs.
 */
import { writeFileSync } from "node:fs";
import sharp from "sharp";

/** Colors from globals.css. */
const NIGHT = "#0B1026";
const STARLIGHT = "#E8ECF8";
const AURORA = "#3DFFB0";

/**
 * The "H" from Fraunces (SIL Open Font License, which allows using its
 * letters in artwork like this), at weight 900 and its smallest optical size
 * (9 pt). The small optical size has thicker serifs and less contrast between
 * thick and thin strokes, both of which help at 16 px. Drawn as a path, so the
 * SVG doesn't need the font.
 *
 * The outline is already scaled and placed in the icon's 32-unit grid. One
 * grid unit is half a pixel at 16 px, so placement decides how blurry the
 * favicon is. These numbers were picked for 16 px (#14):
 * - Cap height 14 units (7 px at 16 px), from y = 6 to 20. At 15 or 16 the
 *   serifs crowd the edges of the square.
 * - Shifted 1 unit (half a pixel) right of center. Of the shifts tried in
 *   quarter units, this one puts the stems' edges closest to pixel edges.
 *
 * Measured at 16 px: 86% of the pixels in the letter's area are fully night
 * or fully starlight (crisp), against 72% for the same letter centered at 15
 * units. The geometric sans "H" considered in #14 scored 89%.
 */
const H_PATH =
  "M12.21 12.63H20.69V14.12H12.21ZM14.91 17.78Q14.91 18.03 15.04 18.19Q15.18 18.34 15.43 18.44L15.8 18.58Q16.32 18.78 16.32 19.32Q16.32 19.63 16.12 19.81Q15.91 20 15.46 20H9.72Q9.29 20 9.07 19.81Q8.87 19.63 8.87 19.32Q8.87 18.78 9.38 18.58L9.77 18.44Q10.02 18.34 10.15 18.19Q10.28 18.03 10.28 17.78V8.22Q10.28 7.97 10.15 7.81Q10.02 7.66 9.77 7.56L9.38 7.42Q8.87 7.22 8.87 6.68Q8.87 6.36 9.07 6.18Q9.29 6 9.72 6H15.46Q15.91 6 16.12 6.18Q16.32 6.36 16.32 6.68Q16.32 7.22 15.8 7.42L15.43 7.56Q15.18 7.66 15.04 7.81Q14.91 7.97 14.91 8.22ZM23.73 17.78Q23.73 18.03 23.86 18.19Q23.98 18.34 24.23 18.44L24.62 18.58Q25.13 18.78 25.13 19.32Q25.13 19.63 24.93 19.81Q24.72 20 24.27 20H18.54Q18.09 20 17.88 19.81Q17.68 19.63 17.68 19.32Q17.68 18.78 18.2 18.58L18.57 18.44Q18.84 18.34 18.96 18.19Q19.09 18.03 19.09 17.78V8.22Q19.09 7.97 18.96 7.81Q18.84 7.66 18.57 7.56L18.2 7.42Q17.68 7.22 17.68 6.68Q17.68 6.36 17.88 6.18Q18.09 6 18.54 6H24.27Q24.72 6 24.93 6.18Q25.13 6.36 25.13 6.68Q25.13 7.22 24.62 7.42L24.23 7.56Q23.98 7.66 23.86 7.81Q23.73 7.97 23.73 8.22Z";

/**
 * The icon as SVG. The underline is 2 units tall at y = 24, so at 16 px it is
 * exactly pixel row 12, with no blur. `rounded` gives the square rounded
 * corners for browser tabs; the Apple icon is full-bleed.
 */
function iconSvg({ rounded }) {
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32">`,
    `<rect width="32" height="32"${rounded ? ` rx="7"` : ""} fill="${NIGHT}"/>`,
    `<path d="${H_PATH}" fill="${STARLIGHT}"/>`,
    `<rect x="6" y="24" width="20" height="2" rx="1" fill="${AURORA}"/>`,
    `</svg>`,
    "",
  ].join("\n");
}

/**
 * Renders the SVG to a size×size PNG. sharp draws it at 8× the target size
 * (density is in dots per inch; the SVG is 32 units at 72 dpi) and then
 * scales down, which antialiases edges more evenly than drawing small.
 */
function png(svg, size) {
  return sharp(Buffer.from(svg), { density: ((72 * size) / 32) * 8 })
    .resize(size, size, { kernel: "lanczos3" })
    .png()
    .toBuffer();
}

/**
 * An .ico file is a small directory of images. Since Windows Vista each image
 * may be a whole PNG file, which every current browser reads. Layout (all
 * numbers little-endian):
 * - 6-byte header: reserved 0, type 1 (icon), image count
 * - one 16-byte entry per image: width and height (0 would mean 256), colors
 *   0, reserved 0, color planes 1, bits per pixel 32, byte size, byte offset
 * - the PNG files, one after another
 */
function ico(images) {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(images.length, 4);
  let offset = 6 + 16 * images.length;
  const entries = images.map(({ size, data }) => {
    const entry = Buffer.alloc(16);
    entry.writeUInt8(size, 0);
    entry.writeUInt8(size, 1);
    entry.writeUInt8(0, 2);
    entry.writeUInt8(0, 3);
    entry.writeUInt16LE(1, 4);
    entry.writeUInt16LE(32, 6);
    entry.writeUInt32LE(data.length, 8);
    entry.writeUInt32LE(offset, 12);
    offset += data.length;
    return entry;
  });
  return Buffer.concat([header, ...entries, ...images.map((i) => i.data)]);
}

const tab = iconSvg({ rounded: true });
writeFileSync("src/app/icon.svg", tab);

const sizes = [16, 32, 48];
const favicon = ico(await Promise.all(sizes.map(async (size) => ({ size, data: await png(tab, size) }))));
writeFileSync("src/app/favicon.ico", favicon);

const apple = await png(iconSvg({ rounded: false }), 180);
writeFileSync("src/app/apple-icon.png", apple);

console.log(
  `Wrote src/app/icon.svg (${tab.length} B), favicon.ico (${sizes.join(", ")} px, ${favicon.length} B), apple-icon.png (180 px, ${apple.length} B)`,
);
