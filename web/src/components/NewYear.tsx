"use client";

import { useEffect, useRef } from "react";

const SEEN = "piebook-new-year-2027";
const TITLE = "Happy New Year";

type Point = [number, number];
/** Digits drawn the way a line chart would: straight steps from one data point to the next. */
const TWO: Point[] = [[0, 24], [14, 5], [40, 0], [60, 16], [56, 42], [0, 104], [64, 104]];
const ZERO: Point[] = [[32, 0], [57, 15], [64, 52], [57, 89], [32, 104], [7, 89], [0, 52], [7, 15], [32, 0]];
const SEVEN: Point[] = [[0, 0], [64, 0], [42, 48], [24, 104]];
const DIGITS = [{ points: TWO, colour: "#257de0" }, { points: ZERO, colour: "#f47230" }, { points: TWO, colour: "#00b894" }, { points: SEVEN, colour: "#c2410c" }]
  .map(({ points, colour }, n) => ({ colour, delay: 0.7 + n * 0.55, points: points.map(([x, y]): Point => [x + 58 + n * 88, y + 78]) }));
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const BURSTS = [{ x: 96, y: 36, size: 25, delay: 2.9 }, { x: 226, y: 28, size: 21, delay: 3.25 }, { x: 352, y: 36, size: 25, delay: 3.6 }];
const COLOURS = ["#257de0", "#f47230", "#00b894", "#f2a600", "#ee7fac", "#6a4ce2"];

/** One slice of a pie, a little apart from the others, like a firework that is just opening. */
function slice(n: number, size: number) {
  const at = (turn: number, r: number) => `${(Math.cos(turn) * r).toFixed(1)} ${(Math.sin(turn) * r).toFixed(1)}`;
  const from = (n / 6) * Math.PI * 2 + 0.09, to = ((n + 1) / 6) * Math.PI * 2 - 0.09;
  return `M${at((from + to) / 2, size * 0.28)}L${at(from, size)}A${size} ${size} 0 0 1 ${at(to, size)}Z`;
}

/** A greeting over the front page. Closing it, in any way, puts it away for good on this device. */
export default function NewYear() {
  const box = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    try { if (localStorage.getItem(SEEN)) return; } catch { return; } // a device that can't remember would see it every time
    // Before the invitation to write, which waits for another visit when this is open.
    const timer = setTimeout(() => { if (!document.querySelector(":popover-open")) box.current?.showModal(); }, 500);
    return () => clearTimeout(timer);
  }, []);

  const remember = () => { try { localStorage.setItem(SEEN, "1"); } catch { /* it closes all the same */ } };
  return (
    <dialog ref={box} aria-labelledby="new-year" className="new-year" onClose={remember} onClick={(e) => e.target === e.currentTarget && box.current?.close()}>
      <div className="relative p-5 pb-6 sm:p-8">
        <button type="button" onClick={() => box.current?.close()} aria-label="Close" className="absolute top-2 right-2 z-10 flex size-11 cursor-pointer items-center justify-center rounded-sm text-muted hover:bg-wash hover:text-ink">
          <svg viewBox="0 0 24 24" aria-hidden className="size-6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="m6 6 12 12M18 6 6 18" /></svg>
        </button>
        <h2 id="new-year" aria-label={`${TITLE} 2027`} className="px-9 text-center font-serif text-[1.75rem] leading-tight font-bold sm:text-4xl">
          {[...TITLE].map((letter, i) => <span key={i} aria-hidden className="new-year-letter" style={{ animationDelay: `${0.15 + i * 0.045}s` }}>{letter === " " ? "\u00a0" : letter}</span>)}
        </h2>
        <svg viewBox="0 0 416 222" aria-hidden className="mt-3 block w-full overflow-visible">
          <g stroke="#e7e7e7">{[78, 130].map((y) => <path key={y} d={`M44 ${y}H412`} />)}</g>
          <path d="M44 182H412" stroke="#8b8b8b" />
          <g fill="#666666" fontSize="11">
            {[["100%", 78], ["50%", 130], ["0%", 182]].map(([label, y]) => <text key={label} x="37" y={Number(y) + 4} textAnchor="end">{label}</text>)}
            {MONTHS.map((m, i) => <text key={m} x={60 + i * 30.5} y="200" textAnchor="middle">{m}</text>)}
          </g>
          {DIGITS.map(({ points, colour, delay }, n) => (
            <g key={n}>
              <path d={`M${points.map((p) => p.join(" ")).join("L")}`} pathLength={1} fill="none" stroke={colour} strokeWidth="7" strokeLinecap="round" strokeLinejoin="round" className="new-year-line" style={{ animationDelay: `${delay}s` }} />
              {points.map(([x, y], i) => <circle key={i} cx={x} cy={y} r="5" fill="#ffffff" stroke={colour} strokeWidth="3" className="new-year-dot" style={{ animationDelay: `${delay + (i / (points.length - 1)) * 0.6}s` }} />)}
            </g>
          ))}
          {BURSTS.map((b) => (
            <g key={b.x} transform={`translate(${b.x} ${b.y})`}>
              <g className="new-year-burst" style={{ animationDelay: `${b.delay}s` }}>{COLOURS.map((c, n) => <path key={c} d={slice(n, b.size)} fill={c} />)}</g>
            </g>
          ))}
        </svg>
        <p className="new-year-words mt-3 text-center text-base leading-snug sm:text-lg">May your best numbers go up in 2027.<span className="mt-1 block text-sm text-muted">Thank you for reading PieBook.</span></p>
      </div>
    </dialog>
  );
}
