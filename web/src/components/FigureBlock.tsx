import Chart from "./Chart";
import { figureMeasure, figureTable } from "@/lib/figure-text";
import type { Story } from "@/lib/types";

/** A figure the way newsrooms print them: what is measured on top, the source underneath. */
export default function FigureBlock({ story, height, full }: { story: Story; height: number; full?: boolean }) {
  const { figure } = story;
  if (!figure) return null;
  const measure = figureMeasure(figure);
  const table = full ? figureTable(figure) : null;

  return (
    <figure className="min-w-0">
      {(measure || figure.is_prediction) && (
        <div className="mb-2 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 text-sm">
          <span className="font-semibold">{measure}</span>
          {figure.is_prediction && <span className="font-semibold text-forecast">Includes a forecast</span>}
        </div>
      )}
      <Chart figure={figure} height={height} label={story.title} />
      <figcaption className="mt-2 text-xs text-muted">Source: {story.source_name}. Figure: PieBook</figcaption>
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
