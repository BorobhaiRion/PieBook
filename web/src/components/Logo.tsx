/** The pie with its slice, on its own. */
export const Mark = ({ className }: { className?: string }) => (
  <svg viewBox="0 0 32 32" aria-hidden className={className}>
    <path d="M15 3a14 14 0 1 0 14 14H15z" fill="currentColor" />
    <path d="M19 1a12 12 0 0 1 12 12H19z" fill="#c2410c" />
  </svg>
);

export function Logo({ className = "" }: { className?: string }) {
  return (
    <span className={`inline-flex items-center gap-[0.22em] font-serif font-bold tracking-tight ${className}`}>
      <Mark className="size-[0.82em]" />
      PieBook
    </span>
  );
}
