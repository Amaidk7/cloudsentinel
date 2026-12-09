
import Link from "next/link";
import { Suspense } from "react";
import { io } from "next/cache";
import { notFound } from "next/navigation";
import ScanProgress, { type ScanView } from "@/components/ScanProgress";
import { requirePageContext } from "@/lib/auth/context";
import { AppError } from "@/lib/errors";
import { can } from "@/lib/permissions";
import { getScan } from "@/lib/services/scans";

export default function ScanDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <Suspense fallback={<p>Loading scan details...</p>}>
      <ScanDetailContent params={params} />
    </Suspense>
  );
}

async function ScanDetailContent({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await io();

  const ctx = await requirePageContext("inventory:read");
  const { id } = await params;

  let scan;

  try {
    scan = await getScan(ctx, id);
  } catch (e) {
    if (e instanceof AppError && e.status === 404) {
      notFound();
    }
    throw e;
  }

  const initial: ScanView = {
    id: scan.id,
    status: scan.status,
    progress: scan.progress,
    region: scan.region,
    attempts: scan.attempts,
    accountName: scan.accountName,
    resourcesSeen: scan.resourcesSeen,
    errorSummary: scan.errorSummary,
    cancelRequested: scan.cancelRequested,
    createdAt: scan.createdAt.toISOString(),
    events: scan.events.map((event) => ({
      key: event.key,
      payload: event.payload as Record<string, unknown> | null,
      at: event.at.toISOString(),
    })),
  };

  const canCancel = can(ctx.role, "scans:run");

  return (
    <div className="space-y-6">
      <div>
        <Link
          href="/scans"
          className="text-sm font-medium text-accent hover:underline"
        >
          ← Back to scans
        </Link>
        <h1 className="mt-3 text-2xl font-semibold tracking-tight">
          Scan details
        </h1>
        <p className="mt-1 text-sm text-muted">
          Scan ID: <span className="font-mono">{scan.id}</span>
        </p>
      </div>

      <ScanProgress initial={initial} canCancel={canCancel} />

      <div className="text-sm text-muted">
        <p>Created: {scan.createdAt.toLocaleString()}</p>
        {scan.startedAt && (
          <p>Started: {scan.startedAt.toLocaleString()}</p>
        )}
        {scan.finishedAt && (
          <p>Finished: {scan.finishedAt.toLocaleString()}</p>
        )}
      </div>
    </div>
  );
}
