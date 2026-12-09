export default function Field({
  label, name, type = "text", autoComplete, hint, minLength,
}: {
  label: string; name: string; type?: string; autoComplete?: string; hint?: string; minLength?: number;
}) {
  return (
    <label className="block text-sm">
      <span className="mb-1 block font-medium">{label}</span>
      <input
        name={name}
        type={type}
        required
        minLength={minLength}
        maxLength={254}
        autoComplete={autoComplete}
        className="w-full rounded-md border border-line bg-surface px-3 py-2"
      />
      {hint && <span className="mt-1 block text-xs text-muted">{hint}</span>}
    </label>
  );
}
