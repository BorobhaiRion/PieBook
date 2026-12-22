"use client";

import { useState } from "react";

export default function CopyLink() {
  const [label, setLabel] = useState("Copy link");
  async function copy() {
    try {
      await navigator.clipboard.writeText(location.origin + location.pathname);
      setLabel("Link copied");
    } catch {
      setLabel("Couldn't copy");
    }
    setTimeout(() => setLabel("Copy link"), 2500);
  }
  return <button type="button" onClick={copy} aria-live="polite" className="btn-quiet">{label}</button>;
}
