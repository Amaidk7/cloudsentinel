"""Small, pure helpers used by scripts/check_project.py (so they can be unit-tested)."""
from __future__ import annotations

import re

SECRET_PATTERNS = {
    "AWS access key id": re.compile(r"\bAKIA[0-9A-Z]{16}\b"),
    "private key block": re.compile(r"-----BEGIN (?:RSA |EC |OPENSSH |DSA )?PRIVATE KEY-----"),
    "GitHub token": re.compile(r"\bgh[pousr]_[A-Za-z0-9]{36,}\b"),
    "long AUTH_SECRET value": re.compile(r"""AUTH_SECRET\s*=\s*["']?[A-Za-z0-9+/=]{32,}"""),
}


def find_secrets(text: str) -> list[str]:
    """Names of the secret-like patterns found in `text` (empty list = clean)."""
    return [name for name, pattern in SECRET_PATTERNS.items() if pattern.search(text)]


DEFAULT_HOST_PORTS = {"3000", "5432", "6379", "8000", "8080"}


def default_host_ports_in_compose(text: str) -> list[str]:
    """Host ports in docker-compose.yml that clash with very common defaults."""
    found = []
    for m in re.finditer(r'"(?:[\d.]+:)?(\d+):\d+"', text):
        if m.group(1) in DEFAULT_HOST_PORTS:
            found.append(m.group(1))
    return found
