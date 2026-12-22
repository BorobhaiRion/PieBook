import { ImageResponse } from "next/og";

export const size = { width: 180, height: 180 };
export const contentType = "image/png";

/** The home-screen icon on iPhones. */
export default function Icon() {
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", background: "#ffffff" }}>
        <svg width="124" height="124" viewBox="0 0 32 32">
          <path d="M15 3a14 14 0 1 0 14 14H15z" fill="#121212" />
          <path d="M19 1a12 12 0 0 1 12 12H19z" fill="#c2410c" />
        </svg>
      </div>
    ),
    size,
  );
}
