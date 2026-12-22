import { useWindowDimensions } from "react-native";
import { figureHeight, WEB_URL, type Story } from "@/lib/api";
import { PAGE_WIDTH } from "@/lib/theme";

export default function Figure({ story }: { story: Story }) {
  const { width } = useWindowDimensions();
  if (!story.figure) return null;
  return (
    <iframe src={`${WEB_URL}/embed/${story.id}`} title={`Figure: ${story.title}`}
      style={{ border: 0, width: "100%", height: figureHeight(story.figure, Math.min(width, PAGE_WIDTH) - 32), pointerEvents: "none" }} />
  );
}
