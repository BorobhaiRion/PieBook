import { Link } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { getMyVote, setMyVote, supabase, useSession, type Story } from "@/lib/api";
import { thud } from "@/lib/motion";
import { colors, ui } from "@/lib/theme";

export default function Votes({ story }: { story: Story }) {
  const session = useSession();
  const userId = session?.user.id;
  // The server's score already counts the saved vote, so show the difference from it.
  const [saved, setSaved] = useState<number>();
  const [vote, setVote] = useState(0);
  const [error, setError] = useState(false);
  // One at a time: two quick taps could reach the server in the wrong order.
  const saving = useRef(false);

  useEffect(() => {
    if (!userId) return;
    getMyVote(story.id).then((v) => { setSaved(v); setVote(v); }).catch(() => setError(true));
  }, [userId, story.id]);

  if (!story.live) return <Text style={ui.muted}>Score {story.score}. Voting has closed.</Text>;
  if (!supabase || story.is_sample) return <Text style={ui.muted}>Score {story.score}</Text>;
  if (!userId) {
    return (
      <View style={styles.row}>
        <Text style={ui.muted}>Score {story.score}</Text>
        <Link href="/account" style={ui.link}>Sign in to vote</Link>
      </View>
    );
  }

  async function press(value: number) {
    if (saving.current) return;
    saving.current = true;
    const previous = vote;
    const next = previous === value ? 0 : value;
    setVote(next);
    setError(false);
    thud();
    try {
      await setMyVote(userId!, story.id, next);
    } catch {
      setVote(previous);
      setError(true);
    } finally {
      saving.current = false;
    }
  }

  const button = (value: number, label: string, icon: string) => (
    <Pressable
      onPress={() => press(value)}
      disabled={saved === undefined}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected: vote === value }}
      style={styles.button}
    >
      <Text style={{ fontSize: 20, color: vote === value ? colors.accent : colors.muted }}>{icon}</Text>
    </Pressable>
  );

  return (
    <View style={styles.row}>
      {button(1, "Upvote", "▲")}
      <Text style={{ fontSize: 17, fontWeight: "600", color: colors.text }}>{story.score - (saved ?? 0) + vote}</Text>
      {button(-1, "Downvote", "▼")}
      {error && <Text style={ui.error}>Vote not saved. Try again.</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 12 },
  button: { minWidth: 44, minHeight: 44, alignItems: "center", justifyContent: "center" },
});
