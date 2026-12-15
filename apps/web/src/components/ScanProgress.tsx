"use client";

import { useEffect, useState } from "react";
import ScanStatusBadge from "./ScanStatusBadge";

export interface ScanView {
  id: string;
  status: string;
  progress: number;
  region: string;
  scanMode: string;
  attempts: number;
  accountName: string;
  resourcesSeen: number;
  errorSummary: string | null;
  cancelRequested: boolean;
  createdAt: string;
  events: { key: string; payload: Record<string, unknown> | null; at: string }[];
}

const TERMINAL = ["SUCCEEDED", "PARTIAL", "FAILED", "CANCELLED"];

function num(payload: Record<string, unknown> | null, key: string): number | undefined {
  const v = payload?.[key];
  return typeof v === "number" ? v : undefined;
}

function describe(e: ScanView["events"][number]): string {
  switch (e.key) {
    case "inventory_started": return "Reading the cloud configuration";
    case "inventory_finished": return `Configuration read (${num(e.payload, "resources") ?? 0} resources)`;
    case "resources_saved": return `Inventory saved (${num(e.payload, "count") ?? 0} resources)`;
    case "rules_evaluated": {
      const skipped = num(e.payload, "skipped_unchanged") ?? 0;
      return `Security rules checked (${num(e.payload, "failing") ?? 0} failing checks${skipped ? `, ${skipped} unchanged resources skipped` : ""})`;
    }
    case "resources_missing":
      return `${num(e.payload, "missing") ?? 0} resources no longer exist (${num(e.payload, "findings_resolved") ?? 0} findings resolved)`;
    case "acceptances_expired": return `${num(e.payload, "count") ?? 0} risk acceptances expired`;
    case "findings_updated":
      return `Findings updated (${num(e.payload, "created") ?? 0} new, ${num(e.payload, "reopened") ?? 0} reopened, ${num(e.payload, "resolved") ?? 0} resolved)`;
    case "retry_scheduled": return "Temporary problem. Retrying shortly";
    case "dead_letter": return "Gave up after repeated failures";
    case "cancelled": return "Scan cancelled";
    case "failed": return "Scan failed";
    default: return e.key;
  }
}

export default function ScanProgress({ initial, canCancel }: { initial: ScanView; canCancel: boolean }) {
  const [scan, setScan] = useState<ScanView>(initial);
  const [problem, setProblem] = useState(false);
  const [cancelMessage, setCancelMessage] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  const [now, setNow] = useState<number | null>(null);

  const done = TERMINAL.includes(scan.status);

  // Poll every 1.5 s until the scan reaches a final state.
  useEffect(() => {
    if (done) return;
    let alive = true;
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(`/api/scans/${scan.id}`, { cache: "no-store" });
        if (!res.ok) throw new Error("bad response");
        const data = (await res.json()) as ScanView;
        if (alive) { setScan(data); setProblem(false); }
      } catch {
        if (alive) setProblem(true);
      } finally {
        if (alive) { setNow(Date.now()); setTick((t) => t + 1); }
      }
    }, 1500);
    return () => { alive = false; clearTimeout(timer); };
  }, [scan.id, done, tick]);

  async function cancel() {
    setCancelMessage(null);
    try {
      const res = await fetch(`/api/scans/${scan.id}/cancel`, { method: "POST" });
      const body = await res.json();
      setCancelMessage(res.ok ? "Cancel requested." : body?.error?.message ?? "Could not cancel.");
      setTick((t) => t + 1);
    } catch {
      setCancelMessage("Could not reach the server.");
    }
  }

  const waitingLong = scan.status === "QUEUED" && now !== null && now - new Date(scan.createdAt).getTime() > 10_000;

  return (
    <div className="space-y-6">
      <div className="rounded-lg border border-line bg-surface p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <ScanStatusBadge status={scan.status} />
          <span className="text-sm text-muted">{scan.scanMode === "INCREMENTAL" ? "Quick scan" : "Full scan"} · {scan.accountName} · {scan.region} · attempt {Math.max(scan.attempts, 1)}</span>
        </div>

        <div className="mt-4 flex items-center gap-3">
          <div role="progressbar" aria-label="Scan progress" aria-valuemin={0} aria-valuemax={100}
            aria-valuenow={scan.progress} className="h-3 flex-1 overflow-hidden rounded-sm bg-line">
            <div className="h-full bg-accent transition-[width] duration-500" style={{ width: `${scan.progress}%` }} />
          </div>
          <span className="w-12 text-right text-sm font-medium">{scan.progress}%</span>
        </div>

        {done && (
          <p className="mt-4 text-sm">
            {scan.resourcesSeen} resources inventoried.
            {scan.errorSummary && <span className="text-med"> {scan.errorSummary}</span>}
          </p>
        )}
        {waitingLong && (
          <p role="status" className="mt-4 rounded-md border border-med/40 bg-med/10 p-3 text-sm">
            Still waiting. Is the worker running? Start it with <code className="font-mono">python -m cloudsentinel.worker</code> in apps/scanner.
          </p>
        )}
        {problem && <p role="status" className="mt-4 text-sm text-med">Connection problem. Retrying…</p>}

        {canCancel && !done && (
          <div className="mt-4">
            <button type="button" onClick={cancel} disabled={scan.cancelRequested}
              className="rounded-md border border-line px-3 py-1.5 text-sm font-medium hover:bg-paper disabled:opacity-60">
              {scan.cancelRequested ? "Cancel requested" : "Cancel scan"}
            </button>
            {cancelMessage && <span role="status" className="ml-3 text-sm text-muted">{cancelMessage}</span>}
          </div>
        )}
      </div>

      <section className="rounded-lg border border-line bg-surface">
        <h2 className="border-b border-line px-5 py-4 font-semibold">Progress log</h2>
        <ol className="divide-y divide-line">
          {scan.events.length === 0 && <li className="px-5 py-4 text-sm text-muted">Nothing yet.</li>}
          {scan.events.map((e, i) => (
            <li key={i} className="px-5 py-3 text-sm">{describe(e)}</li>
          ))}
        </ol>
      </section>
    </div>
  );
}
