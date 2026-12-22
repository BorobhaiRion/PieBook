import { columnBlocks } from "@/lib/column-text";

export default function ColumnText({ body }: { body: string }) {
  return (
    <div className="prose-news max-w-[65ch]">
      {columnBlocks(body).map((b, i) =>
        b.type === "heading" ? <h2 key={i} className="mt-9 mb-3 text-2xl font-bold">{b.lines[0]}</h2>
          : b.type === "list" ? <ul key={i} className="mb-5 list-disc pl-6">{b.lines.map((l, j) => <li key={j} className="mb-1.5">{l}</li>)}</ul>
            : <p key={i} className="mb-5 break-words">{b.lines.join(" ")}</p>)}
    </div>
  );
}
