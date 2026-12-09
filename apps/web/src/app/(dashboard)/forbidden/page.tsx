import Link from "next/link";

export default function ForbiddenPage() {
  return (
    <div className="max-w-md space-y-3">
      <h1 className="text-2xl font-semibold tracking-tight">You do not have access to this page</h1>
      <p className="text-muted">Your role does not include this permission. Ask an organization admin if you need it.</p>
      <Link href="/dashboard" className="inline-block text-sm font-medium text-accent hover:underline">Back to overview</Link>
    </div>
  );
}
