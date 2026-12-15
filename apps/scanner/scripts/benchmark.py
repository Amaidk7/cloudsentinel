"""Performance benchmark with SYNTHETIC data. No AWS, no Moto.

Two modes:
  engine  rules only (no database).   python scripts/benchmark.py --mode engine --resources 1000
  db      full worker pipeline against the TEST database with parallel worker PROCESSES:
          python scripts/benchmark.py --mode db --resources 1000 --workers 3

`db` mode EMPTIES the test database first, so it only runs on a database whose name ends in _test.
The result is written to docs/benchmarks/latest.md. These are numbers for YOUR machine,
not production capacity claims.
"""
from __future__ import annotations

import argparse
import multiprocessing as mp
import os
import platform
import sys
import time
import tracemalloc
import uuid
from pathlib import Path
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from cloudsentinel.adapters.provider_interface import InventoryResult  # noqa: E402
from cloudsentinel.benchmark_data import generate_resources, mutate, summarize_phase  # noqa: E402
from cloudsentinel.engine import evaluate_resources  # noqa: E402
from cloudsentinel.rules import FAIL, REGISTRY  # noqa: E402


# ---------------------------------------------------------------- engine mode
def run_engine(n: int) -> None:
    resources = generate_resources(n)
    tracemalloc.start()
    t0 = time.perf_counter()
    evaluations = evaluate_resources(resources, provider="aws", account_id="bench")
    seconds = time.perf_counter() - t0
    peak = tracemalloc.get_traced_memory()[1] / 1_048_576
    fails = sum(1 for e in evaluations if e.result.outcome == FAIL)
    print(f"rules registered : {len(REGISTRY)}")
    print(f"resources        : {len(resources)}")
    print(f"checks run       : {len(evaluations)}  ({fails} failing)")
    print(f"time             : {seconds:.3f} s")
    print(f"throughput       : {len(resources) / seconds:,.0f} resources/s, {len(evaluations) / seconds:,.0f} checks/s")
    print(f"peak Python mem  : {peak:.1f} MB (rules only)")


# ------------------------------------------------------------------- db mode
def _rss_mb():
    try:
        import resource
    except ImportError:  # Windows
        return None
    kb = resource.getrusage(resource.RUSAGE_SELF).ru_maxrss
    return kb / 1_048_576 if sys.platform == "darwin" else kb / 1024


def _worker(dsn: str, scan_id: str, n: int, seed: int, change_fraction: float, out) -> None:
    from cloudsentinel.worker.runner import run_scan
    from cloudsentinel.worker.store import PgStore

    resources = generate_resources(n, seed=seed)
    if change_fraction:
        resources = mutate(resources, change_fraction, seed=seed + 100)

    def loader(account_ref: str, region: str) -> InventoryResult:
        return InventoryResult(resources=resources)

    try:
        result = run_scan(PgStore(dsn), scan_id, inventory_loader=loader, max_attempts=1)
        out.put({"scan_id": scan_id, "action": result.action, "rss_mb": _rss_mb()})
    except Exception as exc:  # report, do not hide
        out.put({"scan_id": scan_id, "action": f"crashed:{type(exc).__name__}", "rss_mb": _rss_mb()})


def _phase(conn, dsn, label, mode, accounts, org, n, change_fraction):
    ctx = mp.get_context("spawn")
    scan_ids = []
    for w, acct in enumerate(accounts):
        scan_id = uuid.uuid4().hex
        scan_ids.append((scan_id, w))
        conn.execute(
            "INSERT INTO scan_jobs (id, organization_id, cloud_account_id, region, scan_mode) VALUES (%s,%s,%s,'us-east-1',%s)",
            (scan_id, org, acct, mode),
        )
    out = ctx.Queue()
    procs = [ctx.Process(target=_worker, args=(dsn, sid, n, 1000 + w, change_fraction, out)) for sid, w in scan_ids]
    t0 = time.perf_counter()
    for p in procs:
        p.start()
    results = [out.get() for _ in procs]
    for p in procs:
        p.join()
    wall = time.perf_counter() - t0

    ids = [s for s, _ in scan_ids]
    rows = conn.execute(
        """SELECT id, status::text,
                  EXTRACT(EPOCH FROM (started_at - created_at)), EXTRACT(EPOCH FROM (finished_at - started_at)),
                  resources_seen FROM scan_jobs WHERE id = ANY(%s)""", (ids,)).fetchall()
    rss = {r["scan_id"]: r["rss_mb"] for r in results}
    table = [{"status": st, "wait_s": float(wait or 0), "run_s": float(run or 0), "resources": seen or 0,
              "rss_mb": rss.get(i)} for i, st, wait, run, seen in rows]
    summary = summarize_phase(table, wall)
    ev = conn.execute("SELECT payload_json FROM scan_events WHERE scan_job_id = ANY(%s) AND event_key = 'rules_evaluated'", (ids,)).fetchall()
    summary["evaluated"] = sum(e[0].get("evaluated_resources", 0) for e in ev)
    summary["skipped"] = sum(e[0].get("skipped_unchanged", 0) for e in ev)
    summary["crashed"] = [r["action"] for r in results if r["action"].startswith("crashed")]
    summary["label"] = label
    return summary


def run_db(args) -> None:
    import psycopg

    from cloudsentinel.worker.config import clean_database_url

    url = args.database_url or os.environ.get("TEST_DATABASE_URL")
    if not url:
        raise SystemExit("Pass --database-url or set TEST_DATABASE_URL (a database whose name ends in _test).")
    if not urlsplit(url).path.endswith("_test"):
        raise SystemExit("Refusing to run: the database name must end with _test (this script empties it).")
    dsn = clean_database_url(url)

    conn = psycopg.connect(dsn, autocommit=True, options="-c timezone=UTC")
    conn.execute("""TRUNCATE audit_logs, comments, finding_history, remediation_tasks, findings, scan_events,
                    scan_jobs, cloud_resources, cloud_accounts, security_rules, simulator_fixes, memberships,
                    users, organizations RESTART IDENTITY CASCADE""")
    org = uuid.uuid4().hex
    conn.execute("INSERT INTO organizations (id, name) VALUES (%s, 'Benchmark Org')", (org,))
    accounts = []
    for w in range(args.workers):
        acct = uuid.uuid4().hex
        accounts.append(acct)
        conn.execute(
            """INSERT INTO cloud_accounts (id, organization_id, provider, display_name, external_account_ref, mode)
               VALUES (%s, %s, 'aws', %s, %s, 'SIMULATED'::"AccountMode")""",
            (acct, org, f"bench-{w}", f"bench-ref-{w}"))

    phases = [
        _phase(conn, dsn, "1. FULL scan (everything is new)", "FULL", accounts, org, args.resources, 0.0),
        _phase(conn, dsn, "2. FULL scan again (nothing changed)", "FULL", accounts, org, args.resources, 0.0),
        _phase(conn, dsn, "3. QUICK scan (5% of resources changed)", "INCREMENTAL", accounts, org, args.resources, 0.05),
    ]
    findings = conn.execute("SELECT count(*) FROM findings").fetchone()[0]
    write_report(args, phases, findings)


def write_report(args, phases, findings) -> None:
    lines = [
        "# Benchmark: latest run", "",
        f"- Date (UTC): {time.strftime('%Y-%m-%d %H:%M', time.gmtime())}",
        f"- Machine: {platform.platform()}, Python {platform.python_version()}, {os.cpu_count()} CPU threads",
        f"- Setup: {args.workers} worker processes, each scanning its own account of {args.resources} synthetic resources",
        f"- Rules registered: {len(REGISTRY)}; findings stored at the end: {findings}",
        "", "| Phase | Wall time (s) | Avg scan (s) | Slowest scan (s) | Avg queue wait (s) | Resources/s (all workers) | Evaluated / skipped | Failures | Peak memory per worker (MB) |",
        "|---|---|---|---|---|---|---|---|---|",
    ]
    for p in phases:
        lines.append(f"| {p['label']} | {p['wall_s']} | {p['avg_run_s']} | {p['max_run_s']} | {p['avg_wait_s']} | "
                     f"{p['resources_per_s']} | {p['evaluated']} / {p['skipped']} | {p['failures']} | {p['peak_rss_mb']} |")
    lines += ["", "These numbers describe this machine and this synthetic data set. They are benchmark results, "
              "not production capacity claims."]
    out = ROOT / "docs" / "benchmarks" / "latest.md"
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text("\n".join(lines) + "\n", encoding="utf-8")
    print("\n".join(lines))
    print(f"\nSaved to {out}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--mode", choices=["engine", "db"], default="engine")
    parser.add_argument("--resources", type=int, default=1000)
    parser.add_argument("--workers", type=int, default=3)
    parser.add_argument("--database-url")
    args = parser.parse_args()
    run_engine(args.resources) if args.mode == "engine" else run_db(args)
