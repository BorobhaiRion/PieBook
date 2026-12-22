import { Link, Stack } from "expo-router";
import { colors, serif, ui } from "@/lib/theme";

export default function Layout() {
  return (
    <Stack
      screenOptions={{
        headerStyle: { backgroundColor: colors.bg },
        headerTintColor: colors.text,
        headerTitleStyle: { fontFamily: serif, fontWeight: "700", fontSize: 24 },
        contentStyle: { backgroundColor: colors.bg },
      }}
    >
      <Stack.Screen
        name="index"
        options={{ title: "PieBook", headerRight: () => <Link href="/account" style={[ui.link, { padding: 12 }]}>Account</Link> }}
      />
      <Stack.Screen name="story/[id]" options={{ title: "" }} />
      <Stack.Screen name="account" options={{ title: "Account" }} />
    </Stack>
  );
}
