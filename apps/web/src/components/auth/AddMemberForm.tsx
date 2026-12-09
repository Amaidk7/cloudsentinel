"use client";

import { useActionState } from "react";
import { addMemberAction, type MemberFormState } from "@/app/(dashboard)/settings/actions";
import { ROLE_LABEL, type Role } from "@/lib/permissions";
import Field from "./Field";

export default function AddMemberForm({ roles }: { roles: Role[] }) {
  const [state, action, pending] = useActionState<MemberFormState, FormData>(addMemberAction, {});
  return (
    <form action={action} className="grid gap-4 sm:grid-cols-2">
      <Field label="Name" name="name" />
      <Field label="Email" name="email" type="email" />
      <Field label="Initial password" name="password" type="password" autoComplete="new-password" minLength={10}
        hint="Simulated invite: share this password with the person. At least 10 characters." />
      <label className="block text-sm">
        <span className="mb-1 block font-medium">Role</span>
        <select name="role" defaultValue="VIEWER" className="w-full rounded-md border border-line bg-surface px-3 py-2">
          {roles.map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}
        </select>
      </label>
      <div className="sm:col-span-2">
        {state.error && <p role="alert" className="mb-2 text-sm text-crit">{state.error}</p>}
        {state.ok && <p role="status" className="mb-2 text-sm text-accent">{state.ok}</p>}
        <button type="submit" disabled={pending}
          className="rounded-md bg-ink px-4 py-2 text-sm font-medium text-white disabled:opacity-60">
          {pending ? "Adding…" : "Add member"}
        </button>
      </div>
    </form>
  );
}
