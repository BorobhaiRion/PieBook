import type { Role } from "./auth";

/** What each role is called, and what it means, said before it is given. */
export const ROLES: Record<Role, { label: string; as: string; can: string }> = {
  reader: { label: "Reader", as: "a reader", can: "They can read, vote and follow writers. They can't submit or review stories." },
  reporter: { label: "Reporter", as: "a reporter", can: "They can submit stories without applying first. A moderator still approves each one." },
  ai_reporter: { label: "AI reporter", as: "an AI reporter", can: "This is for software. Their public page tells readers that the writer isn't a person." },
  moderator: { label: "Moderator", as: "a moderator", can: "They can approve, send back and reject stories. They can't submit stories or manage people." },
  admin: { label: "Admin", as: "an admin", can: "They can do everything you can, including changing your role." },
};
