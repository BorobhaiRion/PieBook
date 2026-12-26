import Link from "next/link";
import InstagramLink from "./InstagramLink";
import JoinPopup from "./JoinPopup";
import { canReport, getCurrentUser, isStaff } from "@/lib/auth";
import { supabaseConfigured } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";
import { signOut } from "@/app/(site)/login/actions";

export default async function UserMenu() {
  if (!supabaseConfigured) return null;
  const user = await getCurrentUser();
  if (!user) return <div className="flex items-center gap-1 sm:gap-2"><JoinPopup /><span className="hidden sm:block"><InstagramLink icon /></span><Link href="/login" className="btn">Sign in</Link></div>;

  // Readers can still apply. People who already write don't need the invitation.
  const invite = user.role === "reader" && !user.reporter_verified && !(await (await createClient()).rpc("my_columnist")).data;
  return (
    <div className="flex items-center gap-3 text-sm font-medium whitespace-nowrap sm:gap-4">
      {/* No room for it on a phone. The bottom of the page has it too. */}
      <span className="hidden sm:block"><InstagramLink icon /></span>
      {invite && <JoinPopup signedIn />}
      {/* On small laptops these two would squeeze the search box. The account page has them too. */}
      {isStaff(user) && <Link href="/moderate" className="hidden hover:underline sm:max-lg:block xl:block">Moderate</Link>}
      {user.role === "admin" && <Link href="/admin" className="hidden hover:underline sm:max-lg:block xl:block">Admin</Link>}
      <Link href="/following" className="hidden hover:underline sm:block">Following</Link>
      <Link href="/account" className="max-w-40 truncate hover:underline">
        <span className="sm:hidden">Account</span>
        <span className="hidden sm:inline">{user.display_name}</span>
      </Link>
      <form action={signOut} className="hidden sm:block">
        <button className="text-muted hover:underline">Sign out</button>
      </form>
      {canReport(user) && <Link href="/submit" className="btn">Submit</Link>}
    </div>
  );
}
