"use client";

import { useActionState } from "react";
import { signupAction, type FormState } from "@/app/(auth)/actions";
import Field from "./Field";

export default function SignupForm() {
  const [state, action, pending] = useActionState<FormState, FormData>(signupAction, {});
  return (
    <form action={action} className="space-y-4">
      <Field label="Your name" name="name" autoComplete="name" />
      <Field label="Organization name" name="orgName" hint="Your company or team. You become its owner." />
      <Field label="Email" name="email" type="email" autoComplete="email" />
      <Field label="Password" name="password" type="password" autoComplete="new-password" minLength={10}
        hint="At least 10 characters." />
      {state.error && <p role="alert" className="text-sm text-crit">{state.error}</p>}
      <button type="submit" disabled={pending}
        className="w-full rounded-md bg-ink px-4 py-2.5 text-sm font-medium text-white disabled:opacity-60">
        {pending ? "Creating…" : "Create organization"}
      </button>
    </form>
  );
}
