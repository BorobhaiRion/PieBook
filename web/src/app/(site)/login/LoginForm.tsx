"use client";

import { useActionState, useState } from "react";
import { CITY_CHOICES } from "@/lib/forecast";
import { requestReset, signIn, signUp, type AuthState } from "./actions";

type Mode = "signin" | "signup" | "reset";

const TEXT: Record<Mode, { title: string; button: string }> = {
  signin: { title: "Sign in", button: "Sign in" },
  signup: { title: "Create your account", button: "Create account" },
  reset: { title: "Reset your password", button: "Send reset link" },
};

export default function LoginForm({ next, start }: { next: string; start: "signin" | "signup" }) {
  const [mode, setMode] = useState<Mode>(start);
  const forms = {
    signin: useActionState<AuthState, FormData>(signIn, {}),
    signup: useActionState<AuthState, FormData>(signUp, {}),
    reset: useActionState<AuthState, FormData>(requestReset, {}),
  };
  const [state, action, pending] = forms[mode];
  const go = (to: Mode, label: string) => (
    <button type="button" onClick={() => setMode(to)} className="link min-h-10 text-left">{label}</button>
  );

  return (
    <div className="mx-auto max-w-sm">
      <h1 className="mb-2 text-4xl font-bold">{TEXT[mode].title}</h1>
      <p className="mb-6 text-sm text-muted">
        {mode === "signup" && "Vote on stories, and apply to write news or columns."}
        {mode === "signin" && "Welcome back."}
        {mode === "reset" && "We will email you a link to choose a new one."}
      </p>

      <form key={mode} action={action} className="flex flex-col gap-4">
        <input type="hidden" name="next" value={next} />
        {mode === "signup" && (
          <label className="flex flex-col gap-1 text-sm font-medium">
            Display name
            <input name="display_name" required maxLength={60} autoComplete="nickname" className="field" />
          </label>
        )}
        <label className="flex flex-col gap-1 text-sm font-medium">
          Email
          <input name="email" type="email" required autoComplete="email" className="field" />
        </label>
        {mode !== "reset" && (
          <label className="flex flex-col gap-1 text-sm font-medium">
            Password
            <input
              name="password"
              type="password"
              required
              minLength={mode === "signup" ? 8 : undefined}
              autoComplete={mode === "signin" ? "current-password" : "new-password"}
              className="field"
            />
            {mode === "signup" && <span className="text-xs font-normal text-muted">At least 8 characters.</span>}
          </label>
        )}

        {mode === "signup" && (
          <label className="flex flex-col gap-1 text-sm font-medium">
            Your city, for the weather (optional)
            <select name="city" defaultValue="" className="field min-h-11">
              <option value="">None, show the whole world</option>
              {CITY_CHOICES.map((c) => <option key={c.slug} value={c.slug}>{c.name}</option>)}
            </select>
          </label>
        )}

        {state.error && <p role="alert" className="text-sm text-red-700">{state.error}</p>}
        {state.message && <p role="status" className="text-sm text-green-800">{state.message}</p>}
        <button disabled={pending} className="btn">{pending ? "Please wait…" : TEXT[mode].button}</button>
      </form>

      <div className="mt-6 flex flex-col border-t border-rule pt-4 text-sm">
        {mode !== "signin" && go("signin", "Sign in instead")}
        {mode === "signin" && go("reset", "Forgot your password?")}
        {mode !== "signup" && go("signup", "Create an account")}
      </div>
    </div>
  );
}
