
import { Suspense } from "react";
import { io } from "next/cache";
import Link from "next/link";
import { notFound } from "next/navigation";
import ActionForm from "@/components/finding/ActionForm";
import SeverityBadge from "@/components/SeverityBadge";
import StartScanButton from "@/components/StartScanButton";
import StatusBadge from "@/components/StatusBadge";
import { requirePageContext } from "@/lib/auth/context";
import { AppError } from "@/lib/errors";
import { WORKABLE } from "@/lib/finding-lifecycle";
import { formatDate } from "@/lib/format";
import { can } from "@/lib/permissions";
import { resourceTypeLabel } from "@/lib/resource-types";
import { getFinding } from "@/lib/services/findings";
import { listAssignees } from "@/lib/services/remediation";
import {
  acceptRiskAction, assignAction, commentAction, markFixedAction, simulateFixAction, statusAction,
} from "./actions";

const input = "w-full rounded-md border border-line bg-surface px-3 py-2 text-sm";

export default function FindingDetailPage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={<p className="p-8">Loading finding...</p>}>
      <FindingDetailContent params={params} />
    </Suspense>
  );
}

async function FindingDetailContent({ params }: { params: Promise<{ id: string }> }) {
  await io();

  const ctx = await requirePageContext();
  const { id } = await params;

  let f;
  try {
    f = await getFinding(ctx, id);
  } catch (e) {
    if (e instanceof AppError && e.status === 404) notFound();
    throw e;
  }

  const workable = WORKABLE.includes(f.status);
  const canTriage = can(ctx.role, "findings:triage");
  const canRemediate = can(ctx.role, "findings:remediate");
  const canAccept = can(ctx.role, "findings:accept_risk");
  const canScan = can(ctx.role, "scans:run");
  const canComment = can(ctx.role, "findings:comment");
  const assignees = canTriage ? await listAssignees(ctx) : [];
  const waiting = f.task?.status === "DONE" && f.status !== "RESOLVED";

  return (
    <div className="space-y-6">
      <div>
        <Link href="/findings" className="text-sm font-medium text-accent hover:underline">← All findings</Link>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight">{f.title}</h1>
        <div className="mt-3 flex flex-wrap items-center gap-4">
          <SeverityBadge severity={f.severity} />
          <StatusBadge status={f.status} />
          <span className="font-mono text-xs text-muted">{f.ruleKey} · v{f.ruleVersion}</span>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-5">
        <div className="space-y-6 lg:col-span-3">
          <section className="rounded-lg border border-line bg-surface p-5">
            <h2 className="font-semibold">How to fix it</h2>
            <p className="mt-2 text-sm leading-relaxed">{f.remediation || "No remediation text available."}</p>
            <p className="mt-3 text-xs text-muted">
              CloudSentinel never changes your cloud. Apply the fix yourself, mark it as fixed, then re-scan to verify it.
            </p>
          </section>

          <section className="rounded-lg border border-line bg-surface p-5">
            <h2 className="font-semibold">Evidence</h2>
            <pre className="mt-3 overflow-x-auto rounded-md bg-paper p-3 font-mono text-xs leading-relaxed">
              {JSON.stringify(f.evidence, null, 2)}
            </pre>
          </section>

          <section className="rounded-lg border border-line bg-surface">
            <h2 className="border-b border-line px-5 py-4 font-semibold">Comments</h2>
            <ul className="divide-y divide-line">
              {f.comments.length === 0 && <li className="px-5 py-4 text-sm text-muted">No comments yet.</li>}
              {f.comments.map((c) => (
                <li key={c.id} className="px-5 py-3 text-sm">
                  <p className="text-muted"><span className="font-medium text-ink">{c.by}</span> · {formatDate(c.at)}</p>
                  <p className="mt-1 whitespace-pre-wrap">{c.body}</p>
                </li>
              ))}
            </ul>
            {canComment && (
              <div className="border-t border-line p-5">
                <ActionForm action={commentAction.bind(null, f.id)} submitLabel="Add comment" pendingLabel="Posting…">
                  <label className="block text-sm">
                    <span className="mb-1 block font-medium">Add a comment</span>
                    <textarea name="body" required maxLength={2000} rows={3} className={input} />
                  </label>
                </ActionForm>
              </div>
            )}
          </section>

          <section className="rounded-lg border border-line bg-surface">
            <h2 className="border-b border-line px-5 py-4 font-semibold">History</h2>
            <ol className="divide-y divide-line">
              {f.history.map((h) => (
                <li key={h.id} className="px-5 py-3 text-sm">
                  <p>
                    <span className="font-medium">
                      {h.from === h.to
                        ? "Note"
                        : `${h.from ? `${h.from.replace("_", " ").toLowerCase()} → ` : "Created as "}${h.to.replace("_", " ").toLowerCase()}`}
                    </span>
                    <span className="text-muted"> · {h.by} · {formatDate(h.at)}</span>
                  </p>
                  {h.note && <p className="mt-0.5 text-muted">{h.note}</p>}
                </li>
              ))}
            </ol>
          </section>
        </div>

        <aside className="space-y-6 lg:col-span-2">
          <section className="rounded-lg border border-line bg-surface p-5">
            <h2 className="font-semibold">Affected resource</h2>
            <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
              <dt className="text-muted">Type</dt><dd>{resourceTypeLabel(f.resource.type)}</dd>
              <dt className="text-muted">Name</dt><dd className="break-all font-mono text-xs">{f.resource.key}</dd>
              <dt className="text-muted">Region</dt><dd className="font-mono text-xs">{f.resource.region}</dd>
              <dt className="text-muted">Account</dt><dd>{f.accountName}</dd>
              <dt className="text-muted">First seen</dt><dd>{formatDate(f.firstSeenAt)}</dd>
              <dt className="text-muted">Last seen</dt><dd>{formatDate(f.lastSeenAt)}</dd>
              {f.resolvedAt && (<><dt className="text-muted">Resolved</dt><dd>{formatDate(f.resolvedAt)}</dd></>)}
              {f.acceptedUntil && (<><dt className="text-muted">Accepted until</dt><dd>{formatDate(f.acceptedUntil)}</dd></>)}
              <dt className="text-muted">Returned</dt><dd>{f.recurrenceCount} {f.recurrenceCount === 1 ? "time" : "times"}</dd>
            </dl>
          </section>

          <section className="space-y-5 rounded-lg border border-line bg-surface p-5">
            <h2 className="font-semibold">Remediation</h2>

            <p className="text-sm">
              <span className="text-muted">Assigned to: </span>
              {f.task?.assigneeName ?? "nobody yet"}
              {f.task?.dueAt && <span className="text-muted"> · due {formatDate(f.task.dueAt).replace(/, \d\d:\d\d UTC$/, "")}</span>}
            </p>
            {waiting && <p role="status" className="rounded-md border border-med/40 bg-med/10 p-3 text-sm">Fix submitted. Waiting for a re-scan to verify it.</p>}
            {f.status === "RESOLVED" && <p role="status" className="rounded-md border border-accent/40 bg-accent/10 p-3 text-sm">A scan verified that this is fixed.</p>}

            {canTriage && workable && (
              <ActionForm action={assignAction.bind(null, f.id)} submitLabel="Assign" pendingLabel="Assigning…" tone="quiet">
                <label className="block text-sm">
                  <span className="mb-1 block font-medium">Assign to</span>
                  <select name="assigneeId" required defaultValue={f.task?.assigneeId ?? ""} className={input}>
                    <option value="" disabled>Choose a person</option>
                    {assignees.map((a) => <option key={a.id} value={a.id}>{a.name} ({a.role.toLowerCase()})</option>)}
                  </select>
                </label>
                <label className="block text-sm">
                  <span className="mb-1 block font-medium">Due date (optional)</span>
                  <input type="date" name="dueAt" className={input} />
                </label>
              </ActionForm>
            )}

            {(canTriage || canRemediate) && (f.status === "OPEN" || f.status === "REOPENED") && (
              <ActionForm action={statusAction.bind(null, f.id, "ACKNOWLEDGED")} submitLabel="Acknowledge" pendingLabel="Saving…" tone="quiet" />
            )}
            {(canTriage || canRemediate) && ["OPEN", "ACKNOWLEDGED", "REOPENED"].includes(f.status) && (
              <ActionForm action={statusAction.bind(null, f.id, "IN_PROGRESS")} submitLabel="Start working on it" pendingLabel="Saving…" tone="quiet" />
            )}
            {canRemediate && workable && (
              <ActionForm action={markFixedAction.bind(null, f.id)} submitLabel="I fixed this. Ask for verification" pendingLabel="Saving…" />
            )}
            {canScan && f.status !== "RESOLVED" && f.status !== "ACCEPTED_RISK" && (
              <StartScanButton accountId={f.accountId} label="Re-scan to verify" compact />
            )}

            {canAccept && workable && (
              <details className="text-sm">
                <summary className="cursor-pointer font-medium">Accept this risk</summary>
                <div className="mt-3">
                  <ActionForm action={acceptRiskAction.bind(null, f.id)} submitLabel="Accept risk" pendingLabel="Saving…" tone="quiet">
                    <label className="block">
                      <span className="mb-1 block font-medium">Reason (required)</span>
                      <textarea name="reason" required minLength={5} maxLength={500} rows={2} className={input} />
                    </label>
                    <label className="block">
                      <span className="mb-1 block font-medium">Review again on (optional)</span>
                      <input type="date" name="until" className={input} />
                    </label>
                  </ActionForm>
                </div>
              </details>
            )}
            {canAccept && f.status === "ACCEPTED_RISK" && (
              <ActionForm action={statusAction.bind(null, f.id, "OPEN")} submitLabel="Withdraw risk acceptance" pendingLabel="Saving…" tone="quiet" />
            )}
          </section>

          {canRemediate && workable && f.accountMode === "SIMULATED" && (
            <section className="rounded-lg border border-dashed border-line bg-surface p-5">
              <h2 className="font-semibold">Demo cloud</h2>
              <p className="mt-1 text-sm text-muted">
                This account is simulated. Pretend you fixed the problem in the cloud, then run a scan to watch CloudSentinel verify it.
              </p>
              <div className="mt-3">
                <ActionForm action={simulateFixAction.bind(null, f.id)} submitLabel="Apply fix in demo cloud" pendingLabel="Applying…" tone="quiet" />
              </div>
            </section>
          )}
        </aside>
      </div>
    </div>
  );
}