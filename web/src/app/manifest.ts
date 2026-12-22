import type { MetadataRoute } from "next";

/** Lets phones add PieBook to the home screen, where it opens like an app. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "PieBook", short_name: "PieBook", description: "International news in figures",
    start_url: "/", display: "standalone", background_color: "#ffffff", theme_color: "#ffffff",
    icons: [{ src: "/icon.svg", sizes: "any", type: "image/svg+xml" }, { src: "/apple-icon", sizes: "180x180", type: "image/png" }],
  };
}
