import "server-only";
import { ImageResponse } from "next/og";
import { introOf } from "./columns";
import { longDate } from "./dates";
import { drawPng, loadFonts } from "./draw";
import { figureMeasure } from "./figure-text";
import { withUnit, type Guess } from "./guess";
import { SITE_URL } from "./site";
import type { Story } from "./types";

/** wide: link previews on X and Facebook. post: the tallest picture Instagram shows in its feed. */
export const CARD_SIZES = { wide: { width: 1200, height: 630 }, post: { width: 1080, height: 1350 } } as const;
export type CardFormat = keyof typeof CARD_SIZES;

const Logo = ({ size, light }: { size: number; light?: boolean }) => (
  <div style={{ display: "flex", alignItems: "center", gap: size * 0.25, fontFamily: "Serif", fontSize: size }}>
    <svg width={size * 0.85} height={size * 0.85} viewBox="0 0 32 32">
      <path d="M15 3a14 14 0 1 0 14 14H15z" fill={light ? "#ffffff" : "#121212"} />
      <path d="M19 1a12 12 0 0 1 12 12H19z" fill="#c2410c" />
    </svg>
    PieBook
  </div>
);

const fontList = (files: Awaited<ReturnType<typeof loadFonts>>) => [
  { name: "Sans", data: files.medium, weight: 500 as const },
  { name: "Sans", data: files.semibold, weight: 600 as const },
  { name: "Serif", data: files.serif, weight: 700 as const },
];

/** Longer headlines get smaller type, so they always fit. */
const step = (text: string, sizes: [number, number][]) => sizes.find(([length]) => text.length <= length)?.[1] ?? sizes[sizes.length - 1][1];

export async function renderCard(story: Story, format: CardFormat): Promise<ImageResponse> {
  const { figure } = story;
  if (!figure) return renderTextCard(story, format);
  const size = CARD_SIZES[format];
  const wide = format === "wide";
  const pad = wide ? 56 : 72;
  const chartWidth = wide ? 610 : size.width - pad * 2;
  const titleSize = wide ? step(story.title, [[55, 50], [90, 43], [140, 36], [200, 30]]) : step(story.title, [[55, 78], [90, 66], [140, 54], [200, 46]]);
  // On the tall card the figure takes whatever room the headline leaves.
  const lines = Math.ceil((story.title.length * titleSize * 0.52) / chartWidth);
  const chartHeight = wide ? 420 : Math.max(480, 930 - lines * titleSize * 1.12);
  const [files, chart] = await Promise.all([loadFonts(), drawPng(figure, chartWidth, chartHeight, wide ? 1.5 : 2, story.title)]);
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
      fonts: fontList(files),
    },
  );
}

/** A column in plain text: its title and opening words. */
async function renderTextCard(story: Story, format: CardFormat): Promise<ImageResponse> {
  const size = CARD_SIZES[format], wide = format === "wide", pad = wide ? 56 : 72, small = wide ? 23 : 31;
  const files = await loadFonts();
  const titleSize = wide ? step(story.title, [[55, 66], [90, 56], [140, 46], [200, 40]]) : step(story.title, [[55, 98], [90, 82], [140, 68], [200, 58]]);
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between", background: "#eaf3f1", color: "#121212", fontFamily: "Sans", fontWeight: 500, borderTop: "14px solid #0f766e", padding: pad, paddingTop: pad - 10 }}>
        <div style={{ display: "flex", flexDirection: "column" }}>
          <div style={{ fontSize: small, color: "#0f766e", fontWeight: 600 }}>{story.topic}</div>
          <div style={{ display: "block", fontFamily: "Serif", fontSize: titleSize, lineHeight: 1.12, marginTop: wide ? 14 : 22, lineClamp: wide ? 4 : 6 }}>{story.title}</div>
          <div style={{ display: "block", fontSize: wide ? 28 : 42, lineHeight: 1.45, marginTop: wide ? 22 : 40, color: "#3f3f3f", lineClamp: wide ? 3 : 8 }}>{introOf({ intro: story.summary })}</div>
        </div>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", borderTop: "2px solid #b9d2cd", paddingTop: wide ? 20 : 32 }}>
          <Logo size={wide ? 36 : 50} />
          <div style={{ display: "flex", fontSize: small - 3, color: "#4a4a4a" }}>{`${new URL(SITE_URL).host}, ${longDate(story.published_at)}`}</div>
        </div>
      </div>
    ),
    { ...size, fonts: fontList(files) },
  );
}

/** "Guess the number": the question over an empty slider. Never the answer. */
export async function renderQuestionCard(guess: Guess, format: CardFormat): Promise<ImageResponse> {
  const size = CARD_SIZES[format], wide = format === "wide", pad = wide ? 64 : 84, small = wide ? 26 : 36;
  const type = wide ? step(guess.question, [[60, 68], [100, 58], [140, 50]]) : step(guess.question, [[60, 104], [100, 88], [140, 74]]);
  const knob = wide ? 44 : 60;
  const files = await loadFonts();
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between", background: "#121212", color: "#ffffff", fontFamily: "Sans", fontWeight: 500, padding: pad }}>
        <div style={{ display: "flex", flexDirection: "column" }}>
          <div style={{ fontSize: small + 4, fontWeight: 600, color: "#ff9a6b" }}>Guess the number</div>
          <div style={{ display: "block", fontFamily: "Serif", fontSize: type, lineHeight: 1.12, marginTop: wide ? 18 : 28, lineClamp: wide ? 4 : 7 }}>{guess.question}</div>
        </div>
        <div style={{ display: "flex", flexDirection: "column" }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "center", position: "relative", height: knob }}>
            <div style={{ position: "absolute", left: 0, right: 0, top: knob / 2 - 3, height: 6, background: "#6b6b6b" }} />
            <div style={{ display: "flex", alignItems: "center", justifyContent: "center", width: knob * 1.6, height: knob, borderRadius: knob, background: "#ff9a6b", color: "#121212", fontWeight: 600, fontSize: knob * 0.62 }}>?</div>
          </div>
          <div style={{ display: "flex", justifyContent: "space-between", marginTop: 14, fontSize: small, color: "#d4d4d4" }}>
            <div style={{ display: "flex" }}>{withUnit(guess.low, guess.unit)}</div>
            <div style={{ display: "flex" }}>{withUnit(guess.high, guess.unit)}</div>
          </div>
        </div>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <Logo light size={wide ? 38 : 54} />
          <div style={{ display: "flex", fontSize: small - 2, color: "#d4d4d4" }}>{new URL(SITE_URL).host}</div>
        </div>
      </div>
    ),
    { ...size, fonts: fontList(files) },
  );
}
