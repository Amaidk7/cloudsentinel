"use client";

import { useActionState } from "react";
import { loginAction, type FormState } from "@/app/(auth)/actions";
import Field from "./Field";

export default function LoginForm() {
  const [state, action, pending] = useActionState<FormState, FormData>(loginAction, {});
  return (
    <form action={action} className="space-y-4">
      <Field label="Email" name="email" type="email" autoComplete="email" />
      <Field label="Password" name="password" type="password" autoComplete="current-password" />
      {state.error && <p role="alert" className="text-sm text-crit">{state.error}</p>}
      <button type="submit" disabled={pending}
        className="w-full rounded-md bg-ink px-4 py-2.5 text-sm font-medium text-white disabled:opacity-60">
        {pending ? "Signing in…" : "Sign in"}
      </button>
    </form>
  );
}
