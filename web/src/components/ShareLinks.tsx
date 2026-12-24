"use client";

import { useState } from "react";
import { sharedLink } from "@/lib/visit";

/** WhatsApp, Facebook and a link to copy. `path` is on this site. */
export default function ShareLinks({ text, path, dark }: { text: string; path: string; dark?: boolean }) {
  const [note, setNote] = useState("");
  const style = dark ? "btn-light" : "btn-quiet", q = encodeURIComponent;
  // Worked out on the click, because the server doesn't know the reader's address bar.
  const link = () => sharedLink(`${location.origin}${path}`);
  const open = (address: string) => window.open(address, "_blank", "noopener,noreferrer");

  async function copy() {
    try {
      await navigator.clipboard.writeText(`${text} ${link()}`);
      setNote("Copied. Paste it anywhere.");
    } catch { setNote(`Copy this link: ${link()}`); }
  }
  return (
    <div>
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={() => open(`https://wa.me/?text=${q(`${text} ${link()}`)}`)} className={style}>WhatsApp</button>
        <button type="button" onClick={() => open(`https://www.facebook.com/sharer/sharer.php?u=${q(link())}`)} className={style}>Facebook</button>
        <button type="button" onClick={copy} className={style}>Copy link</button>
      </div>
      <p role="status" className={`mt-2 min-h-5 text-sm break-words ${dark ? "text-neutral-300" : "text-muted"}`}>{note}</p>
    </div>
  );
}
