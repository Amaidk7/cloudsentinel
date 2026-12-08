import DemoBadge from "@/components/DemoBadge";

export default function CloudAccountsPage() {
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold tracking-tight">Cloud accounts</h1>
      <section className="max-w-xl rounded-lg border border-line bg-surface p-6">
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="text-lg font-semibold">Demo Production</h2>
          <DemoBadge />
        </div>
        <dl className="mt-4 grid grid-cols-2 gap-y-2 text-sm">
          <dt className="text-muted">Provider</dt><dd>AWS</dd>
          <dt className="text-muted">Account reference</dt><dd className="font-mono">demo-123456789012</dd>
          <dt className="text-muted">Region</dt><dd className="font-mono">us-east-1</dd>
        </dl>
        <button
          type="button"
          disabled
          className="mt-6 cursor-not-allowed rounded-md bg-ink/30 px-4 py-2 text-sm font-medium text-white"
        >
          Start scan
        </button>
        <p className="mt-2 text-sm text-muted">Scanning is switched on in Stage 5 (background worker).</p>
      </section>
    </div>
  );
}
