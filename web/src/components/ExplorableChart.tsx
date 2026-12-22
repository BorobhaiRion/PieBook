"use client";

import { useRef, useState } from "react";
import type { Figure } from "@/lib/types";
import Chart from "./Chart";

/** Starts as a picture. The first point or tap loads the live version, which shows exact values. */
export default function ExplorableChart({ figure, label, children }: { figure: Figure; label: string; children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [height, setHeight] = useState(0);
  const [drawn, setDrawn] = useState(false);
  // Same height as the picture, so nothing on the page moves.
  const start = () => setHeight((h) => h || ref.current?.clientHeight || 0);

  return (
    // Only a shortcut: keyboard and screen-reader users have every value in the table below the figure.
    <div ref={ref} className="relative" onPointerEnter={(e) => e.pointerType === "mouse" && start()} onClick={start}>
      {!drawn && children}
      {height > 0 && (
        <div className={drawn ? "" : "invisible absolute inset-0"}>
          <Chart figure={figure} height={height} exact label={label} onDrawn={() => setDrawn(true)} />
        </div>
      )}
    </div>
  );
}
