import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { NotConfigured } from "@/components/NotConfigured";
import { pageNumber } from "@/components/StoryList";
import { requireAdmin, type Role } from "@/lib/auth";
import { longDate } from "@/lib/dates";
import { ROLES } from "@/lib/roles";
import { supabaseConfigured } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "People" };

const SIZE = 25;
const FILTERS = [["", "Everyone"], ["reader", "Readers"], ["reporter", "Reporters"], ["columnist", "Column writers"], ["moderator", "Moderators"], ["admin", "Admins"]] as const;
type Person = { id: string; display_name: string; role: Role; reporter_verified: boolean; created_at: string };

export default function PeoplePage({ searchParams }: PageProps<"/admin/people">) {
  if (!supabaseConfigured) return <NotConfigured what="Admin tools" />;
  return (
    <>
      <h1 className="mb-2 text-4xl font-bold">People</h1>
      <p className="mb-6 max-w-prose text-muted">Open someone to change their role, or to invite them to write columns.</p>
      <Suspense fallback={<p role="status" className="text-muted">Loading…</p>}><People searchParams={searchParams} /></Suspense>
    </>
  );
}

async function People({ searchParams }: Pick<PageProps<"/admin/people">, "searchParams">) {
  const me = await requireAdmin();
  const query = await searchParams;
  const q = typeof query.q === "string" ? query.q.trim().slice(0, 60) : "";
  const show = FILTERS.find(([value]) => value === query.show)?.[0] ?? "";
  const page = pageNumber(query.page);
  const link = (to: { show?: string; page?: number }) => {
    const p = new URLSearchParams({ ...(q && { q }), ...((to.show ?? show) && { show: to.show ?? show }), ...(to.page && to.page > 1 && { page: String(to.page) }) });
    return `/admin/people${p.size ? `?${p}` : ""}`;
  };

  const supabase = await createClient();
  const { data: writers } = await supabase.rpc("active_columnists");
  const columnists = new Set((writers as string[] | null) ?? []);
  let find = supabase.from("profiles").select("id, display_name, role, reporter_verified, created_at");
  // %, _ and \ mean something in a search pattern, and * does in the API.
  if (q) find = find.ilike("display_name", `%${q.replace(/\*/g, "").replace(/[\\%_]/g, "\\$&")}%`);
  if (show === "columnist") find = find.in("id", [...columnists]);
  else if (show) find = find.eq("role", show);
  // One more than fits, to know whether there are others.
  const { data, error } = show === "columnist" && !columnists.size ? { data: [], error: null }
    : await find.order("created_at", { ascending: false }).range((page - 1) * SIZE, page * SIZE);
  if (error) throw new Error(error.message);
  const people = (data as Person[]).slice(0, SIZE), more = data.length > SIZE;

  return (
    <>
      <form action="/admin/people" role="search" className="mb-5 flex max-w-md">
        {show && <input type="hidden" name="show" value={show} />}
        <input key={q} name="q" type="search" defaultValue={q} maxLength={60} aria-label="Search people by name" placeholder="Search by name" className="field rounded-r-none border-r-0" />
        <button className="btn rounded-l-none">Search</button>
      </form>
      <nav aria-label="Show" className="mb-4 flex gap-2 overflow-x-auto py-0.5 text-sm whitespace-nowrap [scrollbar-width:none]">
        {FILTERS.map(([value, label]) => (
          <Link key={value} href={link({ show: value })} aria-current={value === show ? "true" : undefined}
            className={`flex min-h-10 items-center rounded-sm border px-3 font-medium ${value === show ? "border-ink bg-ink text-white" : "border-neutral-400 hover:border-ink hover:bg-wash"}`}>{label}</Link>
        ))}
      </nav>

      {people.length ? (
        <ul className="border-t-2 border-ink">
          {people.map((p) => (
            <li key={p.id} className="relative flex flex-wrap items-center justify-between gap-x-6 gap-y-0.5 border-b border-rule py-3 hover:bg-wash">
              <p className="min-w-0 basis-60 font-medium break-words">
                <Link href={`/admin/people/${p.id}`} className="card-link hover:underline">{p.display_name}</Link>
                {p.id === me.id && <span className="ml-2 font-normal text-muted">you</span>}
              </p>
              <p className="flex-1 basis-40 text-sm">{ROLES[p.role].label}{columnists.has(p.id) && ", column writer"}</p>
              <p className="text-sm text-muted">Joined {longDate(p.created_at)}</p>
            </li>
          ))}
        </ul>
      ) : (
        <p className="border-t border-rule pt-4 text-muted">{page > 1 ? "There are no more people." : <>Nobody found{q && ` for “${q}”`}. {(q || show) && <Link href="/admin/people" className="link">Show everyone</Link>}</>}</p>
      )}
      {(page > 1 || more) && (
        <nav aria-label="Pages" className="mt-8 flex justify-between">
          {page > 1 ? <Link href={link({ page: page - 1 })} className="btn-quiet">Newer</Link> : <span />}
          {more && <Link href={link({ page: page + 1 })} className="btn-quiet">Older</Link>}
        </nav>
      )}
    </>
  );
}
