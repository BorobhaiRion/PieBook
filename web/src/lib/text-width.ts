// How wide each character of the figures' typeface is, in hundredths of the type size. Read from
// assets/fonts/LibreFranklin_500Medium.ttf, from the space (32) to the tilde (126).
const WIDTHS = [
  21, 25, 43, 60, 62, 93, 80, 24, 29, 29, 41, 56, 23, 38, 22, 35, 69, 48, 61, 65, 66, 66, 67, 61, 67, 67, 22, 24, 55, 56, 55, 53, 83, 74, 71, 71, 73, 64, 61, 74, 74, 30, 43, 71, 61, 92, 76, 77, 70, 77,
  70, 65, 66, 71, 71, 106, 70, 69, 65, 30, 35, 30, 48, 53, 29, 55, 60, 55, 60, 58, 39, 61, 59, 25, 25, 58, 25, 91, 59, 60, 60, 60, 40, 52, 40, 58, 56, 80, 56, 54, 49, 32, 26, 32, 58,
];

/**
 * The width of a piece of text in pixels. On the server the chart library has no way to measure, and
 * guesses about half too wide. That cut names short and wasted the space beside the bars.
 */
export function textWidth(text: string, size: number): number {
  let sum = 0;
  // "é" is as wide as "e". Scripts such as Chinese fill a whole square.
  for (const c of text.normalize("NFD").replace(/\p{M}/gu, "")) {
    const code = c.codePointAt(0)!;
    sum += WIDTHS[code - 32] ?? (code > 0x2e80 ? 100 : 62);
  }
  return (sum * size) / 100;
}
