import { WEB_URL } from "@/lib/api";

export const FIGURE_HEIGHT = 285;

export default function Figure({ storyId, title }: { storyId: number; title: string }) {
  return (
    <iframe src={`${WEB_URL}/embed/${storyId}`} title={`Figure: ${title}`} style={{ border: 0, width: "100%", height: FIGURE_HEIGHT, pointerEvents: "none" }} />
  );
}
