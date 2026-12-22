import { Link, router } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState, type ComponentRef } from "react";
import { ActivityIndicator, FlatList, Linking, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import Kicker from "@/components/Kicker";
import Figure from "@/components/Figure";
import FadeIn from "@/components/FadeIn";
import ShareCard from "@/components/ShareCard";
import Skeleton, { CARD_BLOCKS } from "@/components/Skeleton";
import { FEED_PAGE, getFeed, getTopNews, SECTIONS, setStoryOrder, useLoad, type Story, type TopNews } from "@/lib/api";
import { tick } from "@/lib/motion";
import { colors, PAGE_WIDTH, serif, ui } from "@/lib/theme";

export default function Home() {
  const [section, setSection] = useState("");
  const tabs = useRef<ComponentRef<typeof ScrollView>>(null);
  const places = useRef<Record<string, number>>({});
  // Keeps the chosen section in view, with the one before it still showing.
  const choose = (slug: string) => {
    if (slug !== section) tick();
    setSection(slug);
    tabs.current?.scrollTo({ x: Math.max(0, (places.current[slug] ?? 0) - 90), animated: true });
  };
  return (
    <View style={{ flex: 1 }}>
      <View style={styles.tabs}>
        <ScrollView ref={tabs} horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 8 }}>
          {SECTIONS.map(([slug, name]) => (
            <Pressable key={slug} onPress={() => choose(slug)} onLayout={(e) => { places.current[slug] = e.nativeEvent.layout.x; }} accessibilityRole="tab" accessibilityState={{ selected: section === slug }}
              style={[styles.tab, section === slug && { borderBottomColor: colors.accent }]}>
              <Text style={styles.tabText}>{name}</Text>
            </Pressable>
          ))}
        </ScrollView>
      </View>
      {/* A new key starts each section fresh at the top. */}
      <Feed key={section} section={section} />
    </View>
  );
}

function Feed({ section }: { section: string }) {
  const { data, error, loading, reload } = useLoad(useCallback(async () => {
    // The feed still works when headlines don't.
    const [stories, news] = await Promise.all([getFeed(section), section ? null : getTopNews().catch(() => null)]);
    return { stories, news };
  }, [section]));

  const [older, setOlder] = useState<Story[]>([]);
  const [more, setMore] = useState<"idle" | "loading" | "end">("idle");
  // A refresh starts again from the first page.
  useEffect(() => { setOlder([]); setMore("idle"); }, [data]);

  const first = data?.stories ?? [];
  const stories = useMemo(() => {
    // New stories shift the pages, so the same one can come back twice.
    const seen = new Set<number>();
    return [...(data?.stories ?? []), ...older].filter((s) => !seen.has(s.id) && seen.add(s.id));
  }, [data, older]);
  useEffect(() => setStoryOrder(stories.map((s) => s.id)), [stories]);

  async function loadMore() {
    if (more !== "idle" || loading || first.length < FEED_PAGE) return;
    setMore("loading");
    try {
      const next = await getFeed(section, 2 + Math.floor(older.length / FEED_PAGE));
      setOlder((o) => [...o, ...next]);
      setMore(next.length < FEED_PAGE ? "end" : "idle");
    } catch {
      setMore("idle");
    }
  }

  return (
    <FlatList
      data={stories}
      keyExtractor={(s) => String(s.id)}
      contentContainerStyle={styles.list}
      refreshing={loading && !!data}
      onRefresh={reload}
      onEndReached={loadMore}
      onEndReachedThreshold={1}
      // Each figure is a small web page, so keep only the nearby ones alive.
      initialNumToRender={2}
      maxToRenderPerBatch={2}
      windowSize={5}
      ListHeaderComponent={error ? (
        <View style={ui.section}>
          <Text style={ui.error}>{error}</Text>
          <Pressable onPress={reload} accessibilityRole="button" style={styles.tap}><Text style={ui.link}>Try again</Text></Pressable>
        </View>
      ) : undefined}
      ListEmptyComponent={error ? undefined : loading ? <View style={{ gap: 32 }}>{[0, 1].map((i) => <Skeleton key={i} blocks={[...CARD_BLOCKS]} />)}</View> : <Text style={ui.muted}>No stories here yet.</Text>}
      ListFooterComponent={more === "loading" ? <ActivityIndicator color={colors.accent} /> : undefined}
      renderItem={({ item, index }) => (
        <FadeIn>
          <Card story={item} lead={index === 0} />
          {index === 0 && <Headlines news={data?.news ?? null} />}
        </FadeIn>
      )}
    />
  );
}

function Card({ story: s, lead }: { story: Story; lead: boolean }) {
  return (
    <View style={lead ? styles.lead : styles.card}>
      <Kicker story={s} />
      <Link href={{ pathname: "/story/[id]", params: { id: s.id } }} style={lead ? styles.leadTitle : ui.h2}>{s.title}</Link>
      {s.figure && (
        // The headline above is the link screen readers use; this only makes the figure tappable too.
        <Pressable onPress={() => router.push({ pathname: "/story/[id]", params: { id: s.id } })} accessible={false} style={({ pressed }) => pressed && { opacity: 0.7 }}>
          <Figure story={s} />
        </Pressable>
      )}
      <Text style={styles.summary} numberOfLines={3}>{s.summary}</Text>
      <View style={styles.meta}>
        <Text style={ui.muted}>{s.author_name} · {new Date(s.published_at).toLocaleDateString()} · Score {s.score}</Text>
        <ShareCard story={s} />
      </View>
    </View>
  );
}

function Headlines({ news }: { news: TopNews }) {
  if (!news) return null;
  return (
    <View style={styles.headlines}>
      <Text style={ui.h2}>What top outlets are covering</Text>
      {news.headlines.slice(0, 5).map((h) => (
        <Pressable key={h.id} onPress={() => Linking.openURL(h.url)} accessibilityRole="link" style={styles.headline}>
          <Text style={ui.muted}>{h.outlet}</Text>
          <Text style={styles.headlineText}>{h.title}</Text>
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  tabs: { borderBottomWidth: 1, borderBottomColor: colors.line },
  tab: { minHeight: 44, justifyContent: "center", paddingHorizontal: 10, borderBottomWidth: 3, borderBottomColor: "transparent" },
  tabText: { fontSize: 15, fontWeight: "500", color: colors.text },
  list: { padding: 16, gap: 24, width: "100%", maxWidth: PAGE_WIDTH, alignSelf: "center" },
  lead: { gap: 10 },
  card: { gap: 10, borderTopWidth: 1, borderTopColor: colors.line, paddingTop: 16 },
  leadTitle: { fontFamily: serif, fontSize: 28, lineHeight: 34, fontWeight: "700", color: colors.text },
  summary: { fontSize: 15, lineHeight: 22, color: colors.text },
  meta: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  headlines: { backgroundColor: colors.wash, padding: 16, marginTop: 24, gap: 4 },
  headline: { paddingVertical: 10, gap: 2, borderTopWidth: 1, borderTopColor: colors.line },
  headlineText: { fontSize: 16, lineHeight: 22, fontWeight: "500", color: colors.text },
  tap: { minHeight: 44, justifyContent: "center" },
});
