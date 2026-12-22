import "server-only";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { Resvg } from "@resvg/resvg-js";
import { ImageResponse } from "next/og";
import { parse, View, Warn } from "vega";
import type { TopLevelSpec } from "vega-lite";
import { chartTheme, fitHeight, legendColumns } from "./chart-theme";
import { longDate } from "./dates";
import { figureMeasure, withoutMeasureTitle } from "./figure-text";
import { SITE_URL } from "./site";
import type { Figure, Story } from "./types";
import { compileChart } from "./vega-lite-server";

/** wide: link previews on X and Facebook. post: the tallest picture Instagram shows in its feed. */
export const CARD_SIZES = { wide: { width: 1200, height: 630 }, post: { width: 1080, height: 1350 } } as const;
export type CardFormat = keyof typeof CARD_SIZES;

const FONT_DIR = path.join(process.cwd(), "assets/fonts");
const FILES = { medium: "LibreFranklin_500Medium.ttf", semibold: "LibreFranklin_600SemiBold.ttf", serif: "SourceSerif4_700Bold.ttf" };
let fonts: Promise<Record<keyof typeof FILES, Buffer>> | undefined;
const loadFonts = () =>
  (fonts ??= Promise.all(Object.entries(FILES).map(async ([k, f]) => [k, await readFile(path.join(FONT_DIR, f))])).then(Object.fromEntries));

/** A still picture has no tooltips, so a pie's labels carry their numbers. */
const withPieNumbers = (figure: Figure): Figure["data"] =>
  (figure.chart_spec.mark as { type?: string } | undefined)?.type === "arc" && figure.data.every((d) => "x" in d && "y" in d)
    ? figure.data.map((d) => ({ ...d, x: `${d.x}: ${Number(d.y).toLocaleString("en-GB")}` }))
    : figure.data;

/** Draws the chart as a PNG, at the size it will have on the card. */
async function drawChart(figure: Figure, width: number, maxHeight: number, scale: number) {
  const height = Math.round(fitHeight(figure, maxHeight / scale));
  const spec = {
    $schema: "https://vega.github.io/schema/vega-lite/v6.json",
    width: Math.round(width / scale),
    height,
    autosize: { type: "fit", contains: "padding" },
    background: "transparent",
    ...withoutMeasureTitle(figure.chart_spec),
    data: { values: withPieNumbers(figure) },
  } as unknown as TopLevelSpec;
  const view = new View(parse(compileChart(spec, chartTheme("Libre Franklin", legendColumns(withPieNumbers(figure), width / scale)) as never)), { renderer: "none", logLevel: Warn });
  const svg = await view.toSVG();
  view.finalize();
  const png = new Resvg(svg, {
    fitTo: { mode: "width", value: width },
    font: { loadSystemFonts: false, defaultFontFamily: "Libre Franklin", fontFiles: [FILES.medium, FILES.semibold].map((f) => path.join(FONT_DIR, f)) },
  }).render();
  return { src: `data:image/png;base64,${png.asPng().toString("base64")}`, width: png.width, height: png.height };
}

const Logo = ({ size }: { size: number }) => (
  <div style={{ display: "flex", alignItems: "center", gap: size * 0.25, fontFamily: "Serif", fontSize: size }}>
    <svg width={size * 0.85} height={size * 0.85} viewBox="0 0 32 32">
      <path d="M15 3a14 14 0 1 0 14 14H15z" fill="#121212" />
      <path d="M19 1a12 12 0 0 1 12 12H19z" fill="#c2410c" />
    </svg>
    PieBook
  </div>
);

/** Longer headlines get smaller type, so they always fit. */
const step = (text: string, sizes: [number, number][]) => sizes.find(([length]) => text.length <= length)?.[1] ?? sizes[sizes.length - 1][1];

export async function renderCard(story: Story, format: CardFormat): Promise<ImageResponse> {
  const { figure } = story;
  if (!figure) throw new Error("No figure to draw");
  const size = CARD_SIZES[format];
  const wide = format === "wide";
  const pad = wide ? 56 : 72;
  const chartWidth = wide ? 610 : size.width - pad * 2;
  const titleSize = wide ? step(story.title, [[55, 50], [90, 43], [140, 36], [200, 30]]) : step(story.title, [[55, 78], [90, 66], [140, 54], [200, 46]]);
  // On the tall card the figure takes whatever room the headline leaves.
  const lines = Math.ceil((story.title.length * titleSize * 0.52) / chartWidth);
  const chartHeight = wide ? 420 : Math.max(480, 930 - lines * titleSize * 1.12);
  const [files, chart] = await Promise.all([loadFonts(), drawChart(figure, chartWidth, chartHeight, wide ? 1.5 : 2)]);
  const small = wide ? 21 : 29;

  const heading = (
    <div style={{ display: "flex", flexDirection: "column", ...(wide && { width: 430 }) }}>
      <div style={{ fontSize: small + 2, color: "#c2410c", fontWeight: 600 }}>{story.is_sample ? "Sample, not real news" : story.topic}</div>
      <div
        style={{
          display: "block", fontFamily: "Serif", lineHeight: 1.12, marginTop: wide ? 12 : 16, lineClamp: wide ? 8 : 5,
          fontSize: titleSize, ...(story.title.length <= 90 && { textWrap: "balance" }),
        }}
      >
        {story.title}
      </div>
    </div>
  );
  const drawing = (
    <div style={{ display: "flex", flexDirection: "column", width: chartWidth }}>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 24, fontSize: small, fontWeight: 600, marginBottom: 14 }}>
        <div style={{ display: "flex", flexShrink: 1 }}>{figureMeasure(figure) ?? ""}</div>
        {figure.is_prediction ? <div style={{ display: "flex", flexShrink: 0, color: "#92400e" }}>Includes a forecast</div> : null}
      </div>
      {/* eslint-disable-next-line @next/next/no-img-element -- drawn into a picture, not a page */}
      <img src={chart.src} width={chart.width} height={chart.height} alt="" />
    </div>
  );

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between",
          background: "#ffffff", color: "#121212", fontFamily: "Sans", fontWeight: 500, borderTop: "14px solid #121212", padding: pad, paddingTop: pad - 10,
        }}
      >
        <div style={{ display: "flex", flexDirection: wide ? "row" : "column", justifyContent: "space-between", gap: wide ? 0 : 48 }}>
          {heading}
          {drawing}
        </div>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", borderTop: "2px solid #dcdcdc", paddingTop: wide ? 20 : 32 }}>
          <Logo size={wide ? 36 : 50} />
          <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", fontSize: small - 2, color: "#5f5f5f" }}>
            <div style={{ display: "flex" }}>{`Source: ${story.source_name}`}</div>
            <div style={{ display: "flex" }}>{`${new URL(SITE_URL).host}, ${longDate(story.published_at)}`}</div>
          </div>
        </div>
      </div>
    ),
    {
      ...size,
      fonts: [
        { name: "Sans", data: files.medium, weight: 500 },
        { name: "Sans", data: files.semibold, weight: 600 },
        { name: "Serif", data: files.serif, weight: 700 },
      ],
    },
  );
}
