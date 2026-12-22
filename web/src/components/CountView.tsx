"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { isReaderPage, visitSource } from "@/lib/visit";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
let last: string | null = null;

/** Adds one to today's total for this page. No cookies, and nothing about the reader is sent or stored. */
export default function CountView() {
  const path = usePathname();
  useEffect(() => {
    if (!url || !key || last === path || !isReaderPage(path) || navigator.webdriver) return;
    const reloaded = (performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined)?.type === "reload";
    const p_source = last !== null || reloaded ? "inside" : visitSource(document.referrer, location.hostname);
    last = path;
    // Straight to the database, so counting uses none of the website's own allowance.
    fetch(`${url}/rest/v1/rpc/count_view`, {
      method: "POST", keepalive: true, headers: { apikey: key, "content-type": "application/json" }, body: JSON.stringify({ p_path: path, p_source }),
    }).catch(() => {}); // a missed count must never bother a reader
  }, [path]);
  return null;
}
