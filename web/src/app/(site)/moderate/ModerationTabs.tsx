import Link from "next/link";

type Tab = "waiting" | "fixing" | "columns" | "prompts";

export default function ModerationTabs({ here, waiting, fixing, columns }: { here: Tab; waiting?: number | string; fixing?: number | string; columns?: number }) {
  const tabs: { tab: Tab; href: string; label: string }[] = [
    { tab: "waiting", href: "/moderate", label: waiting === undefined ? "Waiting for review" : `Waiting for review (${waiting})` },
    { tab: "fixing", href: "/moderate?tab=sent-back", label: fixing === undefined ? "Being fixed" : `Being fixed (${fixing})` },
    { tab: "columns", href: "/moderate/columns", label: columns === undefined ? "Columns" : `Columns (${columns})` },
    { tab: "prompts", href: "/moderate/prompts", label: "Creative prompts" },
  ];
  return (
    <nav aria-label="Moderation" className="mb-8 flex gap-6 overflow-x-auto border-b border-rule whitespace-nowrap">
      {tabs.map((t) => (
        <Link key={t.tab} href={t.href} aria-current={t.tab === here ? "page" : undefined}
          className={`flex min-h-11 items-center border-b-[3px] font-medium ${t.tab === here ? "border-brand" : "border-transparent text-muted hover:border-neutral-300"}`}>
          {t.label}
        </Link>
      ))}
    </nav>
  );
}
