import { ViewTransition } from "react";
import ChartImage from "./ChartImage";
import ExplorableChart from "./ExplorableChart";
import Reveal from "./Reveal";
import { chartOf } from "@/lib/figure";
import { pictureVersion, type Frame } from "@/lib/figure-image";
import { figureMeasure, figureTable } from "@/lib/figure-text";
import type { Story } from "@/lib/types";

/** A figure the way newsrooms print them: what is measured on top, the source underneath. */
export default function FigureBlock({ story, frame, id = String(story.id), className, first = frame !== "card" }: { story: Story; frame: Frame; id?: string; className?: string; first?: boolean }) {
  const full = frame === "full";
  const { figure } = story;
  if (!figure) return null;
  const measure = figureMeasure(figure);
  const table = full ? figureTable(figure) : null;
  const image = <ChartImage id={id} figure={figure} frame={frame} version={pictureVersion(story)} label={story.title} first={first} className={className} />;

  return (
    <figure className="min-w-0">
      {(measure || figure.is_prediction) && (
        <div className="mb-2 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 text-sm">
          <span className="font-semibold">{measure}</span>
          {figure.is_prediction && <span className="font-semibold text-forecast">Includes a forecast</span>}
        </div>
      )}
      {/* The same name on two pages lets the figure grow from its card into the story. */}
      <ViewTransition name={`figure-${id}`} share="morph" default="none">
        <div>{full ? <div className="figure-draw"><ExplorableChart figure={figure} label={story.title}>{image}</ExplorableChart></div> : <Reveal up={chartOf(figure) === "column"}>{image}</Reveal>}</div>
      </ViewTransition>
      <figcaption className="mt-2 text-xs text-muted">Source: {story.source_name}. Figure: PieBook{full && ". Point at it or tap it for exact values."}</figcaption>
      {full && figure.is_prediction && (
        <p className="mt-3 border-l-4 border-amber-500 bg-amber-50 px-4 py-3 text-sm text-forecast">
          The dashed part is an estimate, not a reported fact. The shaded band shows where values would most likely fall.
        </p>
      )}
      {table && (
        <details className="mt-4 border-y border-rule text-sm">
          <summary className="flex min-h-11 cursor-pointer items-center font-semibold">View the data as a table</summary>
          <div className="max-h-96 overflow-auto pb-3">
            <table className="w-full text-left tabular-nums">
              <thead>
                <tr>{table.columns.map((c, i) => <th key={i} scope="col" className="sticky top-0 bg-white py-2 pr-4 font-semibold">{c}</th>)}</tr>
              </thead>
              <tbody>
                {table.rows.map((r, i) => (
                  <tr key={i} className="border-t border-rule">{r.map((cell, j) => <td key={j} className="py-1.5 pr-4">{cell}</td>)}</tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      )}
    </figure>
  );
}
