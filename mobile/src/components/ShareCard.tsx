import { Directory, File, Paths } from "expo-file-system";
import * as Sharing from "expo-sharing";
import { useState } from "react";
import { Image, Linking, Modal, Platform, Pressable, Share, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { WEB_URL, type Story } from "@/lib/api";
import { colors, ui } from "@/lib/theme";

/** A button that pops up the figure as a card, ready for Instagram, Facebook, X and other apps. */
export default function ShareCard({ story }: { story: Story }) {
  const [open, setOpen] = useState(false);
  if (!story.figure) return null;
  return (
    <>
      <Pressable onPress={() => setOpen(true)} accessibilityRole="button" accessibilityLabel={`Share: ${story.title}`} style={styles.tap}>
        <Text style={ui.link}>Share</Text>
      </Pressable>
      <Modal visible={open} animationType="slide" onRequestClose={() => setOpen(false)}>
        <Card story={story} onClose={() => setOpen(false)} />
      </Modal>
    </>
  );
}

function Card({ story, onClose }: { story: Story; onClose: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const image = `${WEB_URL}/card/${story.id}/post.png?v=${Date.parse(story.published_at)}`;
  const link = `${WEB_URL}/story/${story.id}`;

  async function sharePicture() {
    if (Platform.OS === "web") return Linking.openURL(image);
    setBusy(true);
    setError("");
    try {
      const file = await File.downloadFileAsync(image, new File(new Directory(Paths.cache), `piebook-${story.id}.png`), { idempotent: true });
      await Sharing.shareAsync(file.uri, { mimeType: "image/png", UTI: "public.png", dialogTitle: story.title });
    } catch {
      setError("The picture couldn't be shared. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  async function shareLink() {
    setError("");
    try {
      // iOS takes the address separately; Android only reads the message.
      await Share.share(Platform.OS === "ios" ? { message: story.title, url: link } : { message: `${story.title} ${link}` });
    } catch {
      setError("The link couldn't be shared.");
    }
  }

  return (
    <SafeAreaView style={styles.page}>
      <View style={styles.top}>
        <Text style={ui.h2}>Share this figure</Text>
        <Pressable onPress={onClose} accessibilityRole="button" style={styles.tap}><Text style={ui.link}>Close</Text></Pressable>
      </View>
      <View style={styles.preview}>
        <Image source={{ uri: image }} accessibilityLabel={`Card: ${story.title}`} resizeMode="contain" style={styles.image}
          onError={() => setError("The card couldn't load. You can still share the link.")} />
      </View>
      {!!error && <Text style={ui.error} accessibilityRole="alert">{error}</Text>}
      <Pressable onPress={sharePicture} disabled={busy} accessibilityRole="button" style={[ui.button, busy && { opacity: 0.6 }]}>
        <Text style={ui.buttonText}>{busy ? "Preparing picture…" : "Share picture"}</Text>
      </Pressable>
      <Pressable onPress={shareLink} accessibilityRole="button" style={styles.quiet}>
        <Text style={[ui.buttonText, { color: colors.text }]}>Share link</Text>
      </Pressable>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, padding: 16, gap: 14, backgroundColor: colors.bg, width: "100%", maxWidth: 560, alignSelf: "center" },
  top: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  tap: { minHeight: 44, minWidth: 44, justifyContent: "center", alignItems: "center" },
  preview: { flex: 1, backgroundColor: colors.wash, padding: 16 },
  image: { flex: 1, width: "100%" },
  quiet: { borderWidth: 1, borderColor: "#a1a1aa", borderRadius: 2, minHeight: 48, alignItems: "center", justifyContent: "center" },
});
