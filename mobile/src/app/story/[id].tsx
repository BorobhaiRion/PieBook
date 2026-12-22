import { useLocalSearchParams } from "expo-router";
import { useCallback, useState } from "react";
import { FlatList, Linking, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import Kicker from "@/components/Kicker";
import Figure from "@/components/Figure";
import FadeIn from "@/components/FadeIn";
import ShareCard from "@/components/ShareCard";
import Skeleton, { CARD_BLOCKS } from "@/components/Skeleton";
import Votes from "@/components/Votes";
import { getStory, storiesAround, useLoad, WEB_URL } from "@/lib/api";
import { tick } from "@/lib/motion";
import { colors, PAGE_WIDTH, serif, ui } from "@/lib/theme";

const CHECKS = {
  "official-data": "The numbers were read directly from the publisher's official data service, and a moderator approved the figure.",
  ai: "Every number was found in the source, and an automated check compared the figure with the article. A moderator then approved it.",
  editor: "A moderator compared the figure with its source and approved it.",
};

/** One story, with its neighbours in the list a swipe away. */
export default function StoryScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { width } = useWindowDimensions();
  // Fixed while the screen is open, so a refresh of the list can't move the story being read.
  const [ids] = useState(() => storiesAround(Number(id)));
  if (ids.length === 1) return <StoryPage id={id} />;
  return (
    <FlatList
      // Turning the phone changes the page width, which needs a fresh start position.
      key={width}
      horizontal
      pagingEnabled
      showsHorizontalScrollIndicator={false}
      data={ids}
      keyExtractor={String}
      getItemLayout={(_, index) => ({ length: width, offset: width * index, index })}
      initialScrollIndex={ids.indexOf(Number(id))}
      // Only the story on screen and the ones beside it are loaded.
      initialNumToRender={1}
      maxToRenderPerBatch={1}
      windowSize={3}
      onMomentumScrollEnd={tick}
      renderItem={({ item, index }) => (
        <View style={{ width }}><StoryPage id={String(item)} hint={index < ids.length - 1} /></View>
      )}
    />
  );
}

function StoryPage({ id, hint }: { id: string; hint?: boolean }) {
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
          <Skeleton blocks={[...CARD_BLOCKS]} />
        )}
      </View>
    );
  }

  return (
    <ScrollView>
    <FadeIn><View style={styles.page}>
      <Kicker story={s} />
      <Text style={styles.title} accessibilityRole="header">{s.title}</Text>
      <Text style={ui.muted}>
        <Text style={s.author_handle ? { color: colors.accent, fontWeight: "600" } : undefined} accessibilityRole={s.author_handle ? "link" : undefined}
          onPress={s.author_handle ? () => Linking.openURL(`${WEB_URL}/by/${s.author_handle}`) : undefined}>{s.author_name}</Text>
        {s.by_ai && ", an automated reporter"} · {new Date(s.published_at).toLocaleDateString()} · {s.source_name}
      </Text>
      {!s.live && <Text style={ui.muted}>From the archive. The numbers were right on that day and may have changed since.</Text>}
      {s.figure && (
        <View style={{ gap: 8 }}>
          <Figure story={s} />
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
      {hint && <Text style={ui.muted}>Swipe left for the next story</Text>}
    </View></FadeIn>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  page: { padding: 16, gap: 14, width: "100%", maxWidth: PAGE_WIDTH, alignSelf: "center" },
  small: { fontFamily: serif, fontSize: 18, fontWeight: "700", color: colors.text },
  title: { fontFamily: serif, fontSize: 30, fontWeight: "700", lineHeight: 36, color: colors.text },
  tap: { minHeight: 44, justifyContent: "center" },
});
