import { INSTAGRAM, INSTAGRAM_URL } from "@/lib/social";

/** Opens PieBook's Instagram in a new tab. A button for the footer, or with `icon` only the picture, for the top of the page. */
export default function InstagramLink({ icon }: { icon?: boolean }) {
  return (
    <a href={INSTAGRAM_URL} target="_blank" rel="noopener noreferrer me" title={`@${INSTAGRAM} on Instagram`} aria-label={icon ? "PieBook on Instagram" : undefined}
      className={icon ? "flex size-11 shrink-0 items-center justify-center rounded-sm transition-colors hover:bg-wash" : "inline-flex min-h-10 items-center gap-2.5 rounded-sm border border-neutral-500 px-4 text-sm font-semibold transition-colors hover:border-white hover:bg-neutral-800"}>
      <svg viewBox="0 0 24 24" aria-hidden className={`${icon ? "size-5.5" : "size-[1.125rem]"} shrink-0`} fill="none" stroke="currentColor" strokeWidth="2">
        <rect x="3" y="3" width="18" height="18" rx="5" /><circle cx="12" cy="12" r="4" /><circle cx="17.2" cy="6.8" r="0.6" fill="currentColor" />
      </svg>
      {!icon && "Follow on Instagram"}
    </a>
  );
}
