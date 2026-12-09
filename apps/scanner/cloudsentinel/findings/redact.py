"""Evidence and audit metadata must never carry secrets. Sensitive-looking keys are replaced."""
import re

SENSITIVE_KEY = re.compile(
    r"pass(word)?|secret|token|api[_-]?key|authorization|cookie|credential|private[_-]?key|session", re.I
)


def redact(value, depth: int = 0):
    if depth > 6:
        return "[truncated]"
    if isinstance(value, list):
        return [redact(v, depth + 1) for v in value]
    if isinstance(value, dict):
        return {
            k: ("[REDACTED]" if SENSITIVE_KEY.search(str(k)) else redact(v, depth + 1))
            for k, v in value.items()
        }
    return value
