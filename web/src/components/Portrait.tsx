/** Initials inside a ring that is a pie of the person's own work: the filled part is published. Pages say so in words too. */
export default function Portrait({ name, share }: { name: string; share: number }) {
  const words = name.trim().split(/\s+/);
  const initials = [words[0], words.length > 1 ? words[words.length - 1] : ""].map((w) => [...w][0] ?? "").join("").toUpperCase();
  return (
    <svg viewBox="0 0 80 80" aria-hidden className="size-20 shrink-0">
      <circle cx="40" cy="40" r="36" fill="none" strokeWidth="6" className="stroke-rule" />
      {share > 0 && <circle cx="40" cy="40" r="36" fill="none" strokeWidth="6" pathLength="100" strokeDasharray={`${share * 100} 100`} transform="rotate(-90 40 40)" className="stroke-brand" />}
      <circle cx="40" cy="40" r="29" className="fill-ink" />
      <text x="40" y="41" textAnchor="middle" dominantBaseline="central" fontSize="24" className="fill-white font-serif font-bold">{initials}</text>
    </svg>
  );
}
