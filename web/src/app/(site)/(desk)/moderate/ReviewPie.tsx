/** The logo's pie, filled by today's decisions. The words beside it say the same. */
export default function ReviewPie({ done, left }: { done: number; left: number }) {
  const total = done + left;
  const share = total ? done / total : 0;
  const full = total > 0 && !left;
  return (
    <svg viewBox="0 0 64 64" aria-hidden className={`size-16 shrink-0 ${full ? "vote-pop" : ""}`}>
      <circle cx="32" cy="32" r="30" className="fill-wash stroke-neutral-400" strokeWidth="1.5" />
      <circle cx="32" cy="32" r="15" fill="none" strokeWidth="30" pathLength="100" strokeDasharray={`${share * 100} 100`} transform="rotate(-90 32 32)" className="review-slice stroke-brand" />
      {/* A line between slices, while they are still wide enough to see. */}
      {total > 1 && total <= 16 && Array.from({ length: total }, (_, i) => (
        <line key={i} x1="32" y1="32" x2="32" y2="2" transform={`rotate(${(i * 360) / total} 32 32)`} className="stroke-white" strokeWidth="1.5" />
      ))}
      {full && <path d="m20 33 8.5 8.5L45 24" fill="none" className="stroke-white" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />}
    </svg>
  );
}
