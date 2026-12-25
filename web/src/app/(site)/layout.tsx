import { connection } from "next/server";
import Link from "next/link";
import { Suspense } from "react";
import CountView from "@/components/CountView";
import GitHubLink from "@/components/GitHubLink";
import InstagramLink from "@/components/InstagramLink";
import { Logo, Mark } from "@/components/Logo";
import SectionNav, { SectionLinks } from "@/components/SectionNav";
import UserMenu from "@/components/UserMenu";
import { TOPICS } from "@/lib/topics";

export default function SiteLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:z-50 focus:bg-white focus:p-3">Skip to the news</a>
      <header className="mx-auto w-full max-w-7xl page-sides">
        <div className="flex min-h-16 items-center justify-between gap-4 lg:grid lg:min-h-24 lg:grid-cols-[1fr_auto_1fr]">
          <form action="/search" role="search" className="hidden lg:flex lg:max-w-64">
            <input name="q" type="search" required aria-label="Search stories" placeholder="Search stories" className="field rounded-r-none border-r-0" />
            <button className="btn rounded-l-none">Search</button>
          </form>
          <Link href="/" aria-label="PieBook front page" className="lg:text-center">
            <Logo className="text-2xl sm:text-[1.75rem] lg:text-5xl" />
          </Link>
          <div className="flex items-center justify-end gap-2">
            <Link href="/search" aria-label="Search" className="flex size-11 items-center justify-center lg:hidden">
              <svg viewBox="0 0 24 24" aria-hidden className="size-5" fill="none" stroke="currentColor" strokeWidth="2.25" strokeLinecap="round">
                <circle cx="10.5" cy="10.5" r="6.5" /><path d="m15.5 15.5 5 5" />
              </svg>
            </Link>
            <Suspense fallback={<span className="h-10" />}>
              <UserMenu />
            </Suspense>
          </div>
        </div>
      </header>
      <nav aria-label="Sections" className="sticky top-0 z-40 border-y border-t-ink border-b-rule bg-white">
        <div className="mx-auto flex max-w-7xl items-center page-sides">
          {/* Slides in once the big logo has scrolled away. */}
          <Link href="/" aria-label="PieBook front page" className="nav-home"><Mark className="size-6" /></Link>
          <div className="min-w-0 flex-1">
            <Suspense fallback={<SectionLinks />}>
              <SectionNav />
            </Suspense>
          </div>
        </div>
      </nav>

      <main id="main" className="mx-auto w-full max-w-7xl flex-1 page-sides py-6 lg:py-8">{children}</main>

      <Suspense><CountView /></Suspense>

      <footer className="mt-12 bg-ink text-white">
        <div className="mx-auto grid max-w-7xl gap-10 page-sides py-12 md:grid-cols-[2fr_2fr_1fr]">
          <div>
            <Logo className="text-3xl" />
            <p className="mt-3 max-w-sm text-sm leading-relaxed text-neutral-300">
              International news told in figures. Every figure names its source and is checked before it is published.
            </p>
            <div className="mt-5 flex w-fit flex-col gap-3"><InstagramLink /><GitHubLink /></div>
          </div>
          <nav aria-label="All sections">
            <ul className="grid grid-cols-2 gap-x-6 text-sm">
              {TOPICS.map((t) => (
                <li key={t.slug}><Link href={`/topic/${t.slug}`} className="flex min-h-9 items-center hover:underline">{t.name}</Link></li>
              ))}
            </ul>
          </nav>
          <nav aria-label="About PieBook">
            <ul className="text-sm">
              {[["/about", "How we check figures"], ["/latest", "Latest stories"], ["/bangladesh", "Bangladesh"], ["/guess", "Guess the number"], ["/archive", "Archive"], ["/columns", "Columns"], ["/weather", "Weather"], ["/search", "Search"], ["/write-for-us", "Write for us"], ["/feed.xml", "RSS feed"]].map(([href, label]) => (
                <li key={href}><a href={href} className="flex min-h-9 items-center hover:underline">{label}</a></li>
              ))}
            </ul>
          </nav>
        </div>
        <p className="border-t border-neutral-700 px-4 py-5 text-center text-xs text-neutral-300">
          <Suspense fallback="© PieBook"><Copyright /></Suspense>
        </p>
      </footer>
    </>
  );
}

async function Copyright() {
  await connection();
  return <>© {new Date().getUTCFullYear()} PieBook. Original reporting belongs to the outlets we link to.</>;
}
