import { useState } from "react";
import { Linking, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { supabase, useSession, WEB_URL } from "@/lib/api";
import { ui } from "@/lib/theme";

export default function Account() {
  const session = useSession();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  if (!supabase) return <View style={styles.page}><Text style={ui.body}>Sign-in isn&apos;t set up in this version of the app.</Text></View>;

  if (session) {
    return (
      <View style={styles.page}>
        <Text style={ui.body}>Signed in as {session.user.user_metadata.display_name ?? session.user.email}</Text>
        <Pressable style={ui.button} accessibilityRole="button" onPress={() => supabase!.auth.signOut()}>
          <Text style={ui.buttonText}>Sign out</Text>
        </Pressable>
      </View>
    );
  }

  async function signIn() {
    setBusy(true);
    setError("");
    const { error } = await supabase!.auth.signInWithPassword({ email: email.trim(), password });
    setBusy(false);
    if (error) setError(error.message);
    else setPassword("");
  }

  return (
    <ScrollView contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled">
      <Text style={ui.body}>Sign in to vote on stories.</Text>
      <TextInput style={ui.input} value={email} onChangeText={setEmail} placeholder="Email" accessibilityLabel="Email"
        autoCapitalize="none" autoComplete="email" keyboardType="email-address" />
      <TextInput style={ui.input} value={password} onChangeText={setPassword} placeholder="Password" accessibilityLabel="Password"
        secureTextEntry autoComplete="current-password" onSubmitEditing={signIn} />
      {!!error && <Text style={ui.error} accessibilityRole="alert">{error}</Text>}
      <Pressable style={[ui.button, busy && { opacity: 0.6 }]} disabled={busy} accessibilityRole="button" onPress={signIn}>
        <Text style={ui.buttonText}>{busy ? "Signing in…" : "Sign in"}</Text>
      </Pressable>
      <Pressable style={styles.tap} accessibilityRole="link" onPress={() => Linking.openURL(`${WEB_URL}/login`)}>
        <Text style={ui.link}>Create an account or reset your password on the website</Text>
      </Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  page: { padding: 16, gap: 14, width: "100%", maxWidth: 480, alignSelf: "center" },
  tap: { minHeight: 44, justifyContent: "center" },
});
