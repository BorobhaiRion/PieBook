import Link from "next/link";
import { getCurrentUser } from "@/lib/auth";
import { supabaseConfigured } from "@/lib/supabase/config";
import { signOut } from "@/app/(site)/login/actions";

export default async function UserMenu() {
  if (!supabaseConfigured) return null;
  const user = await getCurrentUser();
  if (!user) return <Link href="/login" className="btn">Sign in</Link>;

  return (
    <div className="flex items-center gap-3 text-sm font-medium whitespace-nowrap sm:gap-4">
      {user.role === "admin" && <Link href="/admin" className="hidden hover:underline sm:block">Admin</Link>}
      <Link href="/account" className="max-w-40 truncate hover:underline">
        <span className="sm:hidden">Account</span>
        <span className="hidden sm:inline">{user.display_name}</span>
      </Link>
      <form action={signOut} className="hidden sm:block">
        <button className="text-muted hover:underline">Sign out</button>
      </form>
      {user.reporter_verified && <Link href="/submit" className="btn">Submit</Link>}
    </div>
  );
}
