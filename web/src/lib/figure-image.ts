import { fitHeight } from "./chart-theme.ts";
import type { Figure } from "./types";

/**
 * Figures are drawn once on the server as small pictures, and the hosting network keeps them.
 * Each place on the site has three widths, so the words in a figure stay readable: phones,
 * small tablets, and everything larger. [width, tallest height]
 */
export const FRAMES = {
  // Drawn at the width cards really have, so the labels stay at 12 pixels.
  card: [[320, 190], [600, 240], [360, 200]],
  lead: [[360, 260], [600, 320], [820, 340]],
  full: [[360, 300], [640, 380], [880, 400]],
  wide: [[360, 260], [600, 260], [560, 260]],
} as const;
export type Frame = keyof typeof FRAMES;

/** Raise this when the look of figures changes, so nobody keeps an old drawing. */
const LOOK = 7;

/** "card-0.svg" and so on. Null for anything the site doesn't use, so nobody can order odd sizes. */
export function parseFrame(file: string): { width: number; height: number } | null {
  const [, frame, step] = file.match(/^([a-z]+)-([0-2])\.svg$/) ?? [];
  if (!frame || !Object.hasOwn(FRAMES, frame)) return null;
  const [width, height] = FRAMES[frame as Frame][Number(step)];
  return { width, height };
}

/** Changes whenever a figure may have: it was approved again, or it is a corrected column, which keeps its first date. */
export const pictureVersion = ({ published_at, revision = 1 }: { published_at: string; revision?: number }) =>
  `${LOOK}-${Math.floor((Date.parse(published_at) || 0) / 1000).toString(36)}${revision > 1 ? `-${revision}` : ""}`;

/** The addresses and exact sizes of a figure's drawings. `id` is a story's number, or "c" and a column's. */
export function figureImages(id: string, figure: Figure, frame: Frame, version: string) {
  return FRAMES[frame].map(([width, tallest], i) => ({
    src: `/figure/${id}/${frame}-${i}.svg?v=${version}`, width, height: Math.round(fitHeight(figure, tallest)),
  }));
}

/** Drops what a still picture never shows: labels hidden so they don't overlap, and the hover areas of long lines. */
export const visibleOnly = (svg: string) =>
  svg.replace(/<text\b[^>]* opacity="0"[^>]*>[^<]*<\/text>|<path\b[^>]* opacity="0"[^>]*\/>/g, "");

/** Cuts a drawing's size: hundredths of a pixel are enough, and tags need no spaces between them. */
export const compactSvg = (svg: string, outlines = false) =>
  // A map has thousands of points along its coasts, where tenths are enough.
  (outlines ? svg.replace(/ d="([^"]+)"/g, (_, d: string) => ` d="${d.replace(/-?\d+\.\d+/g, (n) => String(Math.round(Number(n) * 10) / 10)).replace(/ ?([MLCZ]) ?/g, "$1").replace(/L([-\d.]+ [-\d.]+)(?=L\1)/g, "")}"`) : svg)
    .replace(/-?\d+\.\d{2,}/g, (n) => String(Math.round(Number(n) * 100) / 100)).replace(/>\s+</g, "><")
    // A dot arrives as four curves in a group of its own. With 160 countries that adds up.
    .replace(/<g transform="matrix\(1 0 0 1 (-?[\d.]+) (-?[\d.]+)\)"><path fill="([^"]+)" stroke="none" d="M ([\d.]+) 0 C \4 [-\d. ]+ 0 \4 C [-\d. C]+ \4 -?0"\/><\/g>/g, '<circle cx="$1" cy="$2" r="$4" fill="$3"/>');
