export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <main className="grid min-h-screen place-items-center px-5 py-10">
      <div className="w-full max-w-md">
        <div className="mb-6 flex items-center gap-3">
          <span aria-hidden className="grid h-9 w-9 place-items-center rounded-md bg-accent text-sm font-bold text-white">CS</span>
          <span className="text-xl font-semibold tracking-tight">CloudSentinel</span>
        </div>
        <div className="rounded-lg border border-line bg-surface p-6">{children}</div>
      </div>
    </main>
  );
}
