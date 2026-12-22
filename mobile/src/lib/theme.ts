import { Platform, StyleSheet } from "react-native";

export const colors = {
  // Same as the website (web/src/app/globals.css).
  bg: "#ffffff", line: "#dcdcdc", text: "#121212", muted: "#5f5f5f", wash: "#f5f5f4", block: "#e9e9e7",
  accent: "#c2410c", error: "#b91c1c", warn: "#92400e",
};
/** Text stays a comfortable width on tablets. */
export const PAGE_WIDTH = 720;

/** The headline face: each system's own newspaper-style serif. */
export const serif = Platform.select({ ios: "Charter", android: "serif", default: "Charter, Cambria, serif" });

export const ui = StyleSheet.create({
  section: { borderTopWidth: 2, borderTopColor: colors.text, paddingTop: 12, gap: 8 },
  kicker: { fontSize: 13, fontWeight: "600", color: colors.accent },
  h2: { fontFamily: serif, fontSize: 22, fontWeight: "700", color: colors.text, lineHeight: 28 },
  body: { fontFamily: serif, fontSize: 18, lineHeight: 28, color: colors.text },
  muted: { fontSize: 13, color: colors.muted },
  error: { fontSize: 14, color: colors.error },
  link: { fontSize: 15, fontWeight: "600", color: colors.accent },
  input: { borderWidth: 1, borderColor: "#a1a1aa", borderRadius: 2, padding: 12, fontSize: 16, backgroundColor: colors.bg, color: colors.text },
  button: { backgroundColor: colors.text, borderRadius: 2, padding: 14, alignItems: "center", minHeight: 48 },
  buttonText: { color: "#ffffff", fontSize: 16, fontWeight: "600" },
});
