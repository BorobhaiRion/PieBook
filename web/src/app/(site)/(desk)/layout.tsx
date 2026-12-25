import { Suspense } from "react";
import DeskNav, { type DeskGroup } from "@/components/DeskNav";
import { getCurrentUser, isStaff } from "@/lib/auth";
import { deskCounts } from "@/lib/desk";
import { myWork } from "@/lib/my-work";
import { supabaseConfigured } from "@/lib/supabase/config";

/** Profile, moderation and admin share one menu. Each person only sees the parts they can use. */
export default function DeskLayout({ children }: { children: React.ReactNode }) {
  if (!supabaseConfigured) return children;
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-x-12 gap-y-7 lg:grid-cols-[12.5rem_minmax(0,1fr)]">
      <div className="min-h-11"><Suspense><Menu /></Suspense></div>
      <div className="min-w-0">{children}</div>
    </div>
  );
}

/** Only hides links. Every page, and the database, checks for itself who is asking. */
async function Menu() {
  const user = await getCurrentUser();
  if (!user) return null;
  const [mine, waiting] = await Promise.all([myWork(user), deskCounts(user)]);

  const groups: DeskGroup[] = [{
    label: "Profile",
    items: [
      { href: "/account", label: "Overview" },
      ...(mine.reports || mine.columnist ? [{ href: "/account/work", label: "My work", count: mine.work.filter((w) => w.status === "changes_requested").length }] : []),
      ...(mine.page ? [{ href: "/account/public", label: "Public page" }] : []),
      { href: "/account/settings", label: "Settings" },
    ],
  }];
  if (isStaff(user)) groups.push({
    label: "Moderate",
    items: [
      { href: "/moderate", label: "Review", count: waiting.review },
      { href: "/moderate?tab=sent-back", label: "Being fixed", count: waiting.fixing, quiet: true },
      { href: "/moderate/columns", label: "Columns", count: waiting.columns },
      { href: "/moderate/post", label: "Today's post" },
      { href: "/moderate/guess", label: "Guess the number" },
      { href: "/moderate/prompts", label: "Ask the AI", count: waiting.asks },
      { href: "/moderate/history", label: "History" },
    ],
  });
  if (user.role === "admin") groups.push({
    label: "Admin",
    items: [
      { href: "/admin", label: "Overview" },
      { href: "/admin/applications", label: "Applications", count: waiting.applications },
      { href: "/admin/people", label: "People" },
      { href: "/admin/ai", label: "AI reporter" },
      { href: "/admin/readers", label: "Visitors" },
      { href: "/admin/log", label: "Activity log" },
    ],
  });
  return <DeskNav groups={groups} />;
}
