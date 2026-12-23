/** Dark enough for white initials. Not the brand's orange, which marks links and what waits. */
const COLORS = ["#0f766e", "#6d28d9", "#9f1239", "#1d4ed8", "#854d0e", "#3f6212", "#86198f", "#155e75"];

/** A writer's initials in a circle. The colour comes from their address, so it is the same everywhere. */
export default function Avatar({ name, handle, className = "size-11 text-base" }: { name: string; handle: string; className?: string }) {
  const words = name.trim().split(/\s+/);
  const initials = [words[0], words.length > 1 ? words[words.length - 1] : ""].map((w) => [...w][0] ?? "").join("").toUpperCase();
  const pick = [...handle].reduce((n, c) => (n * 31 + c.charCodeAt(0)) % 9973, 7) % COLORS.length;
  return <span aria-hidden className={`flex shrink-0 items-center justify-center rounded-full font-semibold text-white ${className}`} style={{ backgroundColor: COLORS[pick] }}>{initials}</span>;
}
