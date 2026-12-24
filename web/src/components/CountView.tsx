"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { callDatabase } from "@/lib/browser-rpc";
import { isReaderPage, isStaffPage, readerCount, visitSource } from "@/lib/visit";

const STAFF = "piebook-staff", READER = "piebook-counted";
let last: string | null = null;

/** Adds one to today's total for this page, and to this month's readers once. No cookies, and nothing about the reader is sent or stored. */
export default function CountView() {
  const path = usePathname();
  useEffect(() => {
    if (last === path || navigator.webdriver) return;
    let reader: ReturnType<typeof readerCount> | null = null;
    try {
      if (isStaffPage(path)) localStorage.setItem(STAFF, "1");
      if (localStorage.getItem(STAFF)) return; // the newsroom at work, not a reader
      reader = readerCount(localStorage.getItem(READER), new Date().toISOString().slice(0, 10));
      // Remembered first: a device that can't remember would be counted on every page.
      if (reader.count && isReaderPage(path)) localStorage.setItem(READER, reader.keep);
    } catch { reader = null; }
    if (!isReaderPage(path)) return;
    const reloaded = (performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined)?.type === "reload";
    const p_source = last !== null || reloaded ? "inside" : visitSource(document.referrer, location.hostname, location.search);
    last = path;
    callDatabase("count_view", { p_path: path, p_source }).catch(() => {}); // a missed count must never bother a reader
    if (reader?.count) callDatabase("count_reader", { p_again: reader.count === "again" }).catch(() => {});
  }, [path]);
  return null;
}
