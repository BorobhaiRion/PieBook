import Link from "next/link";

export default function NotFound() {
  return (
    <div className="panel max-w-xl">
      <h1 className="text-3xl font-bold">We can&apos;t find that page</h1>
      <p className="mt-2 mb-5 text-muted">The link may be wrong, or this page was taken down. Older stories are in the archive.</p>
      <div className="flex gap-3"><Link href="/" className="btn">Front page</Link><Link href="/archive" className="btn-quiet">Archive</Link>
        <Link href="/search" className="btn-quiet">Search</Link></div>
    </div>
  );
}
