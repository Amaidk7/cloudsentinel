
import Link from "next/link";
import { Suspense } from "react";
import { io } from "next/cache";
import { notFound } from "next/navigation";
import ScanProgress, { type ScanView } from "@/components/ScanProgress";
import { requirePageContext } from "@/lib/auth/context";
import { AppError } from "@/lib/errors";
import { can } from "@/lib/permissions";
import { getScan } from "@/lib/services/scans";

export default function ScanDetailPage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={<p className="text-sm text-muted">Loading scan details...</p>}>
      <ScanDetailContent params={params} />
    </Suspense>
  );
}

async function ScanDetailContent({ params }: { params: Promise<{ id: string }> }) {
  await io();

  const ctx = await requirePageContext("inventory:read");
  const { id } = await params;

  let scan;
  try {
    scan = await getScan(ctx, id);
  } catch (e) {
    if (e instanceof AppError && e.status === 404) notFound();
    throw e;
  }

  return (
    <div className="space-y-6">
      <div>
        <Link href="/scans" className="text-sm font-medium text-accent hover:underline">← All scans</Link>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight">Scan details</h1>
      </div>
      {/* JSON round-trip turns Dates into strings so the client component gets plain data */}
      <ScanProgress initial={JSON.parse(JSON.stringify(scan)) as ScanView} canCancel={can(ctx.role, "scans:run")} />
    </div>
  );
}
