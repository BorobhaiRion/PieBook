import { useLocalSearchParams } from "expo-router";
import { useCallback } from "react";
import { ActivityIndicator, Linking, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import Kicker from "@/components/Kicker";
import Figure from "@/components/Figure";
import ShareCard from "@/components/ShareCard";
import Votes from "@/components/Votes";
import { getStory, useLoad } from "@/lib/api";
import { colors, serif, ui } from "@/lib/theme";

const CHECKS = {
  "official-data": "The numbers were read directly from the publisher's official data service, and a moderator approved the figure.",
  ai: "Every number was found in the source, and an automated check compared the figure with the article. A moderator then approved it.",
  editor: "A moderator compared the figure with its source and approved it.",
};

export default function StoryScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data: s, error, reload } = useLoad(useCallback(() => getStory(id), [id]));

  if (!s) {
    return (
      <View style={styles.page}>
        {error ? (
          <>
            <Text style={ui.error}>{error}</Text>
            <Pressable onPress={reload} accessibilityRole="button" style={styles.tap}><Text style={ui.link}>Try again</Text></Pressable>
          </>
        ) : (
          <ActivityIndicator color={colors.accent} />
        )}
      </View>
    );
  }

  return (
    <ScrollView contentContainerStyle={styles.page}>
      <Kicker story={s} />
      <Text style={styles.title} accessibilityRole="header">{s.title}</Text>
      <Text style={ui.muted}>
        {s.author_name}{s.by_ai && ", an automated reporter"} · {new Date(s.published_at).toLocaleDateString()} · {s.source_name}
      </Text>
      {s.figure && (
        <View style={{ gap: 8 }}>
          <Figure storyId={s.id} title={s.title} />
          {s.figure.is_prediction && (
            <Text style={[ui.muted, { color: colors.warn }]}>The dashed part is an estimate, not a reported fact.</Text>
          )}
        </View>
      )}
      <Text style={ui.body}>{s.summary}</Text>
      {s.prompt && (
        <View style={{ backgroundColor: colors.wash, padding: 14, gap: 4 }}>
          <Text style={ui.muted}>Our newsroom asked</Text>
          <Text style={ui.body}>{s.prompt}</Text>
        </View>
      )}
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
        <Votes story={s} />
        <ShareCard story={s} />
      </View>
      {s.checked_by && (
        <View style={ui.section}>
          <Text style={styles.small}>How this was checked</Text>
          <Text style={ui.muted}>{s.prompt ? "Each number was found on the page linked below. A moderator then approved the figure." : CHECKS[s.checked_by]}</Text>
        </View>
      )}
      {(s.sources.length ? s.sources : [{ url: s.source_url, label: "" }]).map((source, i) => (
        <Pressable key={i} onPress={() => Linking.openURL(source.url)} accessibilityRole="link" style={styles.tap}>
          <Text style={ui.link}>{source.label ? `Source for ${source.label}` : `Read the original at ${s.source_name}`}</Text>
        </Pressable>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  page: { padding: 16, gap: 14, width: "100%", maxWidth: 720, alignSelf: "center" },
  small: { fontFamily: serif, fontSize: 18, fontWeight: "700", color: colors.text },
  title: { fontFamily: serif, fontSize: 30, fontWeight: "700", lineHeight: 36, color: colors.text },
  tap: { minHeight: 44, justifyContent: "center" },
});
