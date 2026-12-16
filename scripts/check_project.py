"""Static health check of the repository. No database, no network.

Run from the repository root:   python scripts/check_project.py
Exit code 1 if any FAIL (so you can use it in CI too).
"""
from __future__ import annotations

import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "apps" / "scanner"))

from cloudsentinel.project_checks import default_host_ports_in_compose, find_secrets  # noqa: E402
from cloudsentinel.rules import REGISTRY  # noqa: E402
from cloudsentinel.simulator_fixes import FIXES  # noqa: E402

SKIP_DIRS = {"node_modules", ".next", ".venv", "generated", ".git", "__pycache__", "playwright-report", "test-results"}
TEXT_SUFFIXES = {".py", ".ts", ".tsx", ".js", ".mjs", ".json", ".md", ".yml", ".yaml", ".sql", ".prisma", ".css", ".txt", ".toml", ".example"}

results: list[tuple[str, str, str]] = []


def record(status: str, name: str, detail: str = "") -> None:
    results.append((status, name, detail))


def text_files():
    for path in ROOT.rglob("*"):
        if path.is_file() and not (set(path.parts) & SKIP_DIRS) and (path.suffix in TEXT_SUFFIXES or path.name == ".env.example") and not (path.name.startswith(".env") and path.name != ".env.example"):
            yield path


def check_files() -> None:
    required = [
        "README.md", "LICENSE", "SECURITY.md", ".env.example", ".gitignore", "docker-compose.yml",
        "docs/architecture/architecture.md", "docs/threat-model/threat-model.md", "docs/api/api.md",
        "docs/demo/demo-script.md", "docs/rules.md", "docs/hosting.md", "docs/interview-prep.md",
        "docs/acceptance-checklist.md", ".github/workflows/ci.yml",
    ]
    for rel in required:
        record("PASS" if (ROOT / rel).exists() else "FAIL", f"file exists: {rel}")
    record("PASS" if (ROOT / "infra/seed/demo_inventory.json").exists() else "WARN",
           "infra/seed/demo_inventory.json exists",
           "run `python scripts/export_inventory.py` in apps/scanner and commit the file")


def check_secrets() -> None:
    hits = []
    for path in text_files():
        if path.name == ".env.example" or path.name == "project_checks.py" or path.name == "test_project_checks.py":
            continue
        try:
            names = find_secrets(path.read_text(encoding="utf-8", errors="ignore"))
        except OSError:
            continue
        hits += [f"{path.relative_to(ROOT)}: {n}" for n in names]
    record("FAIL" if hits else "PASS", "no secret-like values in files", "; ".join(hits[:5]))
    gi = (ROOT / ".gitignore").read_text(encoding="utf-8") if (ROOT / ".gitignore").exists() else ""
    record("PASS" if re.search(r"^\.env$", gi, re.M) else "FAIL", ".env is git-ignored")
    record("PASS" if (ROOT / "apps/web/.env").exists() is False or re.search(r"^\.env$", gi, re.M) else "FAIL",
           "a local .env exists only because it is ignored")


def check_ports() -> None:
    compose = (ROOT / "docker-compose.yml").read_text(encoding="utf-8")
    clash = default_host_ports_in_compose(compose)
    record("FAIL" if clash else "PASS", "docker ports avoid common defaults", ", ".join(clash))
    record("PASS" if "127.0.0.1:" in compose else "FAIL", "docker ports bound to localhost only")


def check_rules() -> None:
    record("PASS" if len(REGISTRY) >= 15 else "FAIL", f"at least 15 rules registered ({len(REGISTRY)})")
    tests = "\n".join(p.read_text(encoding="utf-8", errors="ignore") for p in (ROOT / "apps/scanner/tests").glob("*.py"))
    untested = [k for k in REGISTRY if k not in tests]
    record("FAIL" if untested else "PASS", "every rule is mentioned in the tests", ", ".join(untested))
    missing_fix = [k for k in REGISTRY if k not in FIXES]
    record("FAIL" if missing_fix else "PASS", "every rule has a demo fix", ", ".join(missing_fix))


def check_web_code() -> None:
    bad = [str(p.relative_to(ROOT)) for p in (ROOT / "apps/web/src").rglob("*.ts*") if "force-dynamic" in p.read_text(encoding="utf-8", errors="ignore")] \
        if (ROOT / "apps/web/src").exists() else []
    record("FAIL" if bad else "PASS", "no `export const dynamic` (pages use `await io()`)", ", ".join(bad[:3]))


def check_readme() -> None:
    readme = (ROOT / "README.md").read_text(encoding="utf-8") if (ROOT / "README.md").exists() else ""
    for heading in ["Quick start", "Architecture", "Security", "Testing", "API", "Troubleshooting", "Limitations"]:
        record("PASS" if re.search(rf"^#+ .*{heading}", readme, re.M | re.I) else "FAIL", f"README has a '{heading}' section")


def main() -> int:
    for fn in (check_files, check_secrets, check_ports, check_rules, check_web_code, check_readme):
        fn()
    width = max(len(n) for _, n, _ in results)
    for status, name, detail in results:
        print(f"[{status}] {name.ljust(width)}  {detail}")
    fails = sum(1 for s, _, _ in results if s == "FAIL")
    warns = sum(1 for s, _, _ in results if s == "WARN")
    print(f"\n{len(results) - fails - warns} passed, {warns} warnings, {fails} failed")
    return 1 if fails else 0


if __name__ == "__main__":
    raise SystemExit(main())

