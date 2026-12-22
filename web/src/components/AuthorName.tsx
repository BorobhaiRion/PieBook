import Link from "next/link";
import type { Story } from "@/lib/types";

/** A writer's name, leading to their page when they have one. Not preloaded: it is on every card. */
export default function AuthorName({ story, className = "" }: { story: Story; className?: string }) {
  return story.author_handle
    ? <Link prefetch={false} href={`/by/${story.author_handle}`} className={`hover:underline ${className}`}>{story.author_name}</Link>
    : <span className={className}>{story.author_name}</span>;
}
