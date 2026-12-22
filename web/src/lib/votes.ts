import type { Votes } from "@/components/StoryCard";
import { getCurrentUser } from "./auth";
import { getMyVotes } from "./stories";
import type { Story } from "./types";

export async function loadVotes(stories: (Story | null)[]): Promise<Votes> {
  const user = await getCurrentUser();
  const ids = stories.flatMap((s) => (s ? [s.id] : []));
  return { signedIn: !!user, mine: user ? await getMyVotes(user.id, ids) : new Map() };
}
