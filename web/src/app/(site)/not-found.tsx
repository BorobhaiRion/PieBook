import Link from "next/link";

export default function NotFound() {
  return (
    <div className="panel max-w-xl">
      <h1 className="text-3xl font-bold">We can&apos;t find that page</h1>
      <p className="mt-2 mb-5 text-muted">Stories stay up for a day, and the most upvoted for up to a week. This one may have ended, or the link may be wrong.</p>
      <div className="flex gap-3"><Link href="/" className="btn">Front page</Link><Link href="/search" className="btn-quiet">Search</Link></div>
    </div>
  );
}
