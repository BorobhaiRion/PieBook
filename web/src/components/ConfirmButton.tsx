"use client";

import { useId, useRef } from "react";

/**
 * A button that says what will happen and asks first. For steps that are hard to undo.
 * Inside a form it sends the form with `name` and `value`. With `onConfirm` it calls that instead.
 */
export default function ConfirmButton({ children, title, body, confirm, danger, className = "btn-quiet", disabled, name, value, formNoValidate, onConfirm }: {
  children: React.ReactNode;
  title: string;
  body: string;
  /** What the final button says. The same verb as the first one. */
  confirm: string;
  danger?: boolean;
  className?: string;
  disabled?: boolean;
  name?: string;
  value?: string;
  formNoValidate?: boolean;
  onConfirm?: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const id = useId();
  return (
    <>
      <button type="button" disabled={disabled} onClick={() => dialog.current?.showModal()} className={className}>{children}</button>
      <dialog
        ref={dialog}
        aria-labelledby={`${id}t`}
        aria-describedby={`${id}b`}
        // A click on the backdrop lands on the dialog itself.
        onClick={(e) => e.target === e.currentTarget && e.currentTarget.close()}
        className="m-auto w-[min(92vw,27rem)] bg-white p-0 text-left text-base font-normal whitespace-normal text-ink backdrop:bg-black/60"
      >
        <div className="flex flex-col gap-3 p-6">
          <h2 id={`${id}t`} className="text-2xl leading-snug font-bold">{title}</h2>
          <p id={`${id}b`} className="text-sm leading-relaxed text-neutral-700">{body}</p>
          <div className="mt-3 flex flex-wrap justify-end gap-3">
            <button type="button" onClick={() => dialog.current?.close()} className="btn-quiet">Go back</button>
            <button
              type={onConfirm ? "button" : "submit"} name={name} value={value} formNoValidate={formNoValidate}
              // Closed just after, so the form is still sent by this button.
              onClick={() => { onConfirm?.(); setTimeout(() => dialog.current?.close()); }}
              className={danger ? "btn-danger" : "btn"}
            >
              {confirm}
            </button>
          </div>
        </div>
      </dialog>
    </>
  );
}
