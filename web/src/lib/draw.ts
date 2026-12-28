import "server-only";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { Resvg } from "@resvg/resvg-js";
import * as vega from "vega";
import type { TopLevelSpec } from "vega-lite";
import { chartTheme, fitHeight, legendColumns } from "./chart-theme";
import { compactSvg, visibleOnly } from "./figure-image";
import { withLook } from "./figure-look";
import { readableSpec } from "./figure-text";
import { textWidth } from "./text-width";
import type { Figure } from "./types";
import { needsWorld, loadWorld } from "./world";
import { compileChart } from "./vega-lite-server";

const { parse, View, Warn } = vega;

// The library's own hook for places without a screen. Its types leave it out.
(vega as unknown as { textMetrics: { width: (item: { fontSize?: number }, text: unknown) => number } }).textMetrics.width =
  (item, text) => textWidth(String(text ?? ""), item.fontSize ?? 11);

const FONT_DIR = path.join(process.cwd(), "assets/fonts");
const FILES = { medium: "LibreFranklin_500Medium.ttf", semibold: "LibreFranklin_600SemiBold.ttf", serif: "SourceSerif4_700Bold.ttf" };
let fonts: Promise<Record<keyof typeof FILES, Buffer>> | undefined;
export const loadFonts = () =>
  (fonts ??= Promise.all(Object.entries(FILES).map(async ([k, f]) => [k, await readFile(path.join(FONT_DIR, f))])).then(Object.fromEntries));

const CHART_FONT = { loadSystemFonts: false, defaultFontFamily: "Libre Franklin", fontFiles: [FILES.medium, FILES.semibold].map((f) => path.join(FONT_DIR, f)) };

/** A still picture has no tooltips, so a pie's labels carry their numbers. */
const withPieNumbers = (figure: Figure): Figure["data"] =>
  (figure.chart_spec.mark as { type?: string } | undefined)?.type === "arc" && figure.data.every((d) => "x" in d && "y" in d)
    ? figure.data.map((d) => ({ ...d, x: `${d.x}: ${Number(d.y).toLocaleString("en-GB")}` }))
    : figure.data;

async function drawSvg(figure: Figure, width: number, maxHeight: number, title: string): Promise<string> {
  const data = withPieNumbers(figure), world = needsWorld(figure) ? await loadWorld() : undefined;
  const spec = {
    $schema: "https://vega.github.io/schema/vega-lite/v6.json",
    width: Math.round(width),
    height: Math.round(fitHeight(figure, maxHeight)),
    autosize: { type: "fit", contains: "padding" },
    background: "transparent",
    ...withLook(readableSpec(figure), figure, { width, title, height: fitHeight(figure, maxHeight), world }),
    data: { values: data },
  } as unknown as TopLevelSpec;
  const view = new View(parse(compileChart(spec, chartTheme("Libre Franklin", legendColumns(data, width)) as never)), { renderer: "none", logLevel: Warn });
  try {
    return visibleOnly(await view.toSVG());
  } finally {
    view.finalize();
  }
}

/** For share cards: a PNG, at the size it will have on the card. `title`: the headline, whose subject is picked out. */
export async function drawPng(figure: Figure, width: number, maxHeight: number, scale: number, title: string) {
  const png = new Resvg(await drawSvg(figure, width / scale, maxHeight / scale, title), { fitTo: { mode: "width", value: width }, font: CHART_FONT }).render();
  return { src: `data:image/png;base64,${png.asPng().toString("base64")}`, width: png.width, height: png.height };
}

/** For pages. Letters become shapes, because a picture can't use the page's typeface. */
export async function drawForPage(figure: Figure, width: number, maxHeight: number, title: string): Promise<string> {
  return compactSvg(new Resvg(await drawSvg(figure, width, maxHeight, title), { font: CHART_FONT }).toString(), needsWorld(figure));
}
