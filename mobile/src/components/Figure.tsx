import { useState } from "react";
import { ActivityIndicator, StyleSheet, Text, View } from "react-native";
import { WebView } from "react-native-webview";
import { WEB_URL } from "@/lib/api";
import { colors, ui } from "@/lib/theme";

export const FIGURE_HEIGHT = 285;

/** Shows the website's /embed page, so figures look identical everywhere. */
export default function Figure({ storyId, title }: { storyId: number; title: string }) {
  const [failed, setFailed] = useState(false);
  if (failed) return <Text style={ui.error}>The figure couldn&apos;t load.</Text>;
  return (
    // Touches pass through, so swipes and scrolls that start on a figure still work.
    <View style={{ height: FIGURE_HEIGHT }} pointerEvents="none" accessible accessibilityLabel={`Figure: ${title}`}>
      <WebView
        source={{ uri: `${WEB_URL}/embed/${storyId}` }}
        // Only PieBook pages may open inside the app.
        originWhitelist={[WEB_URL]}
        scrollEnabled={false}
        startInLoadingState
        renderLoading={() => <ActivityIndicator style={StyleSheet.absoluteFill} color={colors.accent} />}
        onError={() => setFailed(true)}
        onHttpError={() => setFailed(true)}
      />
    </View>
  );
}
