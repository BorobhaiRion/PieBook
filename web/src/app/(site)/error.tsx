"use client";

export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  return (
    <div className="panel max-w-xl">
      <h1 className="text-3xl font-bold">This page couldn&apos;t load</h1>
      <p className="mt-2 mb-5 text-muted">The problem is on our side. Try again in a moment.</p>
      <button type="button" onClick={reset} className="btn">Try again</button>
    </div>
  );
}
