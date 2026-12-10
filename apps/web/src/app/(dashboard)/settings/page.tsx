import { Suspense } from "react";
import { io } from "next/cache";
import AddMemberForm from "@/components/auth/AddMemberForm";
import ResetSimulatorForm from "@/components/finding/ResetSimulatorForm";
import { requirePageContext } from "@/lib/auth/context";
import { canAssignRole, ROLE_LABEL, ROLES } from "@/lib/permissions";
import { listMembers } from "@/lib/services/members";


export default function SettingsPage() {
  return (
    <Suspense fallback={<p className="text-sm text-muted">Loading settings...</p>}>
      <SettingsContent />
    </Suspense>
  );
}

async function SettingsContent() {
  await io();
  const ctx = await requirePageContext("members:manage");
  const members = await listMembers(ctx);
  const assignable = ROLES.filter((r) => canAssignRole(ctx.role, r));

  return (
    <div className="space-y-8">
      <h1 className="text-2xl font-semibold tracking-tight">Settings</h1>

      <section className="rounded-lg border border-line bg-surface">
        <h2 className="border-b border-line px-5 py-4 font-semibold">Members</h2>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[30rem] text-left text-sm">
            <thead className="border-b border-line text-muted">
              <tr>
                <th scope="col" className="px-5 py-3 font-medium">Name</th>
                <th scope="col" className="px-5 py-3 font-medium">Email</th>
                <th scope="col" className="px-5 py-3 font-medium">Role</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {members.map((m) => (
                <tr key={m.id}>
                  <td className="px-5 py-3">{m.name}</td>
                  <td className="px-5 py-3 font-mono text-xs">{m.email}</td>
                  <td className="px-5 py-3">{ROLE_LABEL[m.role]}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="rounded-lg border border-line bg-surface p-5">
        <h2 className="mb-4 font-semibold">Add a team member</h2>
        <AddMemberForm roles={assignable} />
      </section>

      <section className="rounded-lg border border-line bg-surface p-5">
        <h2 className="mb-1 font-semibold">Demo cloud</h2>
        <p className="mb-4 text-sm text-muted">
          Removes every &quot;simulated fix&quot; so the demo account is back to its original, risky state.
        </p>
        <ResetSimulatorForm />
      </section>
    </div>
  );
}

