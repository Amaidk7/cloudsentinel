// Audit metadata must never contain secrets. Anything with a sensitive-looking key is replaced.
const SENSITIVE_KEY = /pass(word)?|secret|token|api[_-]?key|authorization|cookie|credential|private[_-]?key|session/i;

export function redactMetadata(value: unknown, depth = 0): unknown {
  if (depth > 6) return "[truncated]";
  if (Array.isArray(value)) return value.map((v) => redactMetadata(v, depth + 1));
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>).map(([k, v]) => [
        k,
        SENSITIVE_KEY.test(k) ? "[REDACTED]" : redactMetadata(v, depth + 1),
      ]),
    );
  }
  return value;
}
