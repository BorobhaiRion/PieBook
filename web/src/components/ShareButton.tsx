"use client";

import { useEffect, useRef, useState } from "react";
import { sharedLink } from "@/lib/visit";

const FORMATS = {
  post: { label: "Tall, for Instagram", width: 1080, height: 1350 },
  wide: { label: "Wide, for X and Facebook", width: 1200, height: 630 },
} as const;
type Format = keyof typeof FORMATS;

type What = "figure" | "column";

/** Opens a pop-up with the figure, or a column in plain text, as a picture ready to post. */
export default function ShareButton({ id, version, path, title, labelled, what = "figure" }: { id: string; version: string; path: string; title: string; labelled?: boolean; what?: What }) {
  const dialog = useRef<HTMLDialogElement>(null);
  // The card is only drawn once somebody wants it.
  const [open, setOpen] = useState(false);

  return (
    <>
      <button
        type="button"
        onClick={() => { setOpen(true); dialog.current?.showModal(); }}
        aria-label={`Share: ${title}`}
        className={labelled ? "btn-quiet gap-2" : "flex size-10 items-center justify-center rounded-sm text-neutral-600 hover:bg-wash"}
      >
        <svg viewBox="0 0 24 24" aria-hidden className="size-[1.125rem]" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M12 15V3.5M7.5 7.5 12 3l4.5 4.5M5 12v8h14v-8" />
        </svg>
        {labelled && "Share"}
      </button>
      <dialog
        ref={dialog}
        aria-label={`Share this ${what}`}
        onClose={() => setOpen(false)}
        // A click on the backdrop lands on the dialog itself.
        onClick={(e) => e.target === e.currentTarget && e.currentTarget.close()}
        className="m-auto max-h-[94dvh] w-[min(94vw,54rem)] overflow-y-auto bg-white p-0 text-ink backdrop:bg-black/60"
      >
        {open && <SharePanel id={id} version={version} path={path} title={title} what={what} onClose={() => dialog.current?.close()} />}
      </dialog>
    </>
  );
}

/** `id` names the picture: a story's number, or "c" and a column's. */
function SharePanel({ id, version, path, title, what, onClose }: { id: string; version: string; path: string; title: string; what: What; onClose: () => void }) {
  const [format, setFormat] = useState<Format>("post");
  const [files, setFiles] = useState<Partial<Record<Format, File>>>({});
  const [failed, setFailed] = useState(false);
  const [note, setNote] = useState("");
  const link = sharedLink(`${location.origin}${path}`);
  const image = `/card/${id}/${format}.png?v=${version}`;
  const file = files[format];
  // Phones can hand the picture straight to Instagram and other apps.
  const canShareFile = !!file && !!navigator.canShare?.({ files: [file] });

  // Fetched ahead of the click: browsers only open the share sheet straight after a tap.
  useEffect(() => {
    if (file) return;
    const stop = new AbortController();
    fetch(image, { signal: stop.signal })
      .then((r) => (r.ok ? r.blob() : Promise.reject(new Error(String(r.status)))))
      .then((blob) => setFiles((f) => ({ ...f, [format]: new File([blob], `piebook-${id}-${format}.png`, { type: "image/png" }) })))
      .catch(() => { if (!stop.signal.aborted) setFailed(true); });
    return () => stop.abort();
  }, [file, format, id, image]);

  async function shareFile() {
    try {
      await navigator.share({ files: [file!], text: `${title} ${link}` });
    } catch (e) {
      if ((e as Error).name !== "AbortError") setNote("Your phone couldn't open sharing. Save the picture instead.");
    }
  }
  async function copy() {
    try {
      await navigator.clipboard.writeText(link);
      setNote("Link copied.");
    } catch {
      setNote(`Copy this link: ${link}`);
    }
  }

  const q = encodeURIComponent;
  return (
    <div className="grid gap-6 p-5 sm:p-7 md:grid-cols-[1fr_17rem]">
      <div className="flex items-center justify-between md:col-span-2">
        <h2 className="text-2xl font-bold">Share this {what}</h2>
        <button type="button" onClick={onClose} aria-label="Close" className="-m-2 flex size-11 items-center justify-center hover:bg-wash">
          <svg viewBox="0 0 24 24" aria-hidden className="size-5" fill="none" stroke="currentColor" strokeWidth="2.25" strokeLinecap="round"><path d="m5 5 14 14M19 5 5 19" /></svg>
        </button>
      </div>

      <div className="flex items-center justify-center bg-wash p-4 sm:p-6">
        {failed ? (
          <p className="text-sm text-red-700">The card couldn&apos;t be made. You can still share the link.</p>
        ) : (
          // eslint-disable-next-line @next/next/no-img-element -- already the exact size and format to share
          <img key={format} src={image} width={FORMATS[format].width} height={FORMATS[format].height} alt={`Card: ${title}`}
            className="h-auto max-h-[42dvh] w-auto max-w-full bg-white shadow-md md:max-h-[62dvh]" />
        )}
      </div>

      <div className="flex flex-col gap-5">
        <fieldset className="flex flex-col gap-1">
          <legend className="mb-1 text-sm font-semibold">Shape</legend>
          {(Object.keys(FORMATS) as Format[]).map((f) => (
            <label key={f} className="flex min-h-10 cursor-pointer items-center gap-2.5 text-sm">
              <input type="radio" name={`shape-${id}`} checked={format === f} onChange={() => { setFormat(f); setFailed(false); }} className="size-4 accent-ink" />
              {FORMATS[f].label}
            </label>
          ))}
        </fieldset>

        <div className="flex flex-col gap-2">
          {canShareFile && <button type="button" onClick={shareFile} className="btn">Share to Instagram and more</button>}
          <a href={image} download={`piebook-${id}-${format}.png`} className={canShareFile ? "btn-quiet" : "btn"}>Save picture</a>
          <a href={`https://wa.me/?text=${q(`${title} ${link}`)}`} target="_blank" rel="noopener noreferrer" className="btn-quiet">Send on WhatsApp</a>
          <a href={`https://x.com/intent/post?text=${q(title)}&url=${q(link)}`} target="_blank" rel="noopener noreferrer" className="btn-quiet">Post on X</a>
          <a href={`https://www.facebook.com/sharer/sharer.php?u=${q(link)}`} target="_blank" rel="noopener noreferrer" className="btn-quiet">Share on Facebook</a>
          <button type="button" onClick={copy} className="btn-quiet">Copy link</button>
        </div>
        <p role="status" className="min-h-5 text-sm break-words text-muted">
          {note || (!canShareFile && file ? "For Instagram, save the picture and post it from the app." : "")}
        </p>
      </div>
    </div>
  );
}
