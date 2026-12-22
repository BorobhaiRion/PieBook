import { Text } from "react-native";
import type { Story } from "@/lib/api";
import { ui } from "@/lib/theme";

export default function Kicker({ story }: { story: Story }) {
  return (
    <Text style={ui.kicker}>{story.is_sample ? "Sample, not real news" : story.topic}</Text>
  );
}
