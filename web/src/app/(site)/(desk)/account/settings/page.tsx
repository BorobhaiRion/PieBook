import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { NotConfigured } from "@/components/NotConfigured";
import { requireUser } from "@/lib/auth";
import { myWork } from "@/lib/my-work";
import { supabaseConfigured } from "@/lib/supabase/config";
import { signOut } from "../../../login/actions";
import { CityForm, DisplayNameForm } from "../forms";

export const metadata: Metadata = { title: "Settings" };

export default function SettingsPage() {
  if (!supabaseConfigured) return <NotConfigured what="Accounts" />;
  return (
    <>
      <h1 className="mb-8 text-4xl font-bold">Settings</h1>
      <Suspense fallback={<p role="status" className="text-muted">Loading…</p>}><Settings /></Suspense>
    </>
  );
}

async function Settings() {
  const user = await requireUser("/account/settings");
  const { page } = await myWork(user);
  return (
    <div className="flex flex-col gap-10">
      <Part title="Name" about="Shown wherever your name appears.">
        {page
          ? <p className="text-sm">{user.display_name}. You can change it on <Link href="/account/public" className="link">your public page</Link>.</p>
          : <DisplayNameForm current={user.display_name} />}
      </Part>
      <Part id="city" title="Weather" about="Choose the city shown on the front page. Other readers can't see this.">
        <CityForm current={user.city} />
      </Part>
      <Part title="Sign-in" about="Readers can't see your email address.">
        <p className="mb-4 text-sm break-words">{user.email}</p>
        <div className="flex flex-wrap gap-3">
          <Link href="/account/password" className="btn-quiet">Change password</Link>
          <form action={signOut}><button className="btn-quiet">Sign out</button></form>
        </div>
      </Part>
    </div>
  );
}

const Part = ({ id, title, about, children }: { id?: string; title: string; about: string; children: React.ReactNode }) => (
  <section id={id} className="panel grid gap-x-10 gap-y-4 md:grid-cols-[14rem_minmax(0,26rem)]">
    <div><h2 className="text-2xl font-bold">{title}</h2><p className="mt-1 text-sm text-muted">{about}</p></div>
    <div className="min-w-0">{children}</div>
  </section>
);
