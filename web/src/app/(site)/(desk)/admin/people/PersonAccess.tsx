"use client";

import { useState, useTransition } from "react";
import ConfirmButton from "@/components/ConfirmButton";
import type { Role } from "@/lib/auth";
import { ROLES } from "@/lib/roles";
import { setColumnist, setRole } from "../actions";

export function RoleControl({ id, name, role }: { id: string; name: string; role: Role }) {
  const [chosen, setChosen] = useState(role);
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const next = ROLES[chosen];
  return (
    <div className="flex flex-wrap items-center gap-2">
      <select aria-label={`Role for ${name}`} value={chosen} disabled={pending} onChange={(e) => { setChosen(e.target.value as Role); setError(""); }} className="field min-h-10 w-auto cursor-pointer">
        {Object.entries(ROLES).map(([value, r]) => <option key={value} value={value}>{r.label}</option>)}
      </select>
      {chosen !== role && (
        <ConfirmButton
          className="btn" disabled={pending} danger={chosen === "admin"}
          title={`Make ${name} ${next.as}?`} body={next.can} confirm="Change role"
          onConfirm={() => start(async () => setError((await setRole(id, chosen)).error ?? ""))}
        >
          {pending ? "Changing…" : "Change role"}
        </ConfirmButton>
      )}
      {error && <p role="alert" className="w-full text-sm text-red-700">{error}</p>}
    </div>
  );
}

export function ColumnControl({ id, name, on }: { id: string; name: string; on: boolean }) {
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  return (
    <>
      <ConfirmButton
        disabled={pending} danger={on} className={on ? "btn-danger-quiet" : "btn-quiet"}
        title={on ? `Stop columns by ${name}?` : `Invite ${name} to write columns?`}
        body={on ? "They can't send in new columns. You can invite them again later." : "They can send in one column a week, whatever their role. A moderator approves each one."}
        confirm={on ? "Stop columns" : "Invite"}
        onConfirm={() => start(async () => setError((await setColumnist(id, !on)).error ?? ""))}
      >
        {on ? "Stop" : "Invite"}<span className="sr-only">{on ? ` columns by ${name}` : ` ${name} to write columns`}</span>
      </ConfirmButton>
      {error && <p role="alert" className="mt-1 text-sm text-red-700">{error}</p>}
    </>
  );
}
