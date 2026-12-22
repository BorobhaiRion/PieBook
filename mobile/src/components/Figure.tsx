import { useState } from "react";
import { StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { WebView } from "react-native-webview";
import { figureHeight, WEB_URL, type Story } from "@/lib/api";
import { colors, PAGE_WIDTH, ui } from "@/lib/theme";

/** Shows the website's /embed page, so figures look identical everywhere. */
export default function Figure({ story }: { story: Story }) {
  const [failed, setFailed] = useState(false);
  const { width } = useWindowDimensions();
  if (!story.figure) return null;
  if (failed) return <Text style={ui.error}>The figure couldn&apos;t load.</Text>;
  return (
    // Touches pass through: a swipe still scrolls, and a tap opens the story.
    <View style={{ height: figureHeight(story.figure, Math.min(width, PAGE_WIDTH) - 32) }} pointerEvents="none" accessible accessibilityLabel={`Figure: ${story.title}`}>
      <WebView
        source={{ uri: `${WEB_URL}/embed/${story.id}` }}
        // Only PieBook pages may open inside the app.
        originWhitelist={[WEB_URL]}
        scrollEnabled={false}
        startInLoadingState
        renderLoading={() => <View style={[StyleSheet.absoluteFill, { backgroundColor: colors.wash }]} />}
        onError={() => setFailed(true)}
        onHttpError={() => setFailed(true)}
      />
    </View>
  );
}
