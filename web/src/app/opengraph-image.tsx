import { ImageResponse } from "next/og";

export const alt = "PieBook: international news in figures";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function Image() {
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "center", padding: 90, background: "#ffffff", borderTop: "16px solid #121212" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 30, fontSize: 130, fontWeight: 700, color: "#121212" }}>
          <svg width="120" height="120" viewBox="0 0 32 32">
            <path d="M15 3a14 14 0 1 0 14 14H15z" fill="#121212" />
            <path d="M19 1a12 12 0 0 1 12 12H19z" fill="#c2410c" />
          </svg>
          PieBook
        </div>
        <div style={{ display: "flex", marginTop: 30, fontSize: 48, color: "#5f5f5f" }}>International news in figures</div>
      </div>
    ),
    size,
  );
}
