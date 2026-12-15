# Benchmark: latest run

- Date (UTC): 2026-12-15 05:54
- Machine: Windows-10-10.0.26300-SP0, Python 3.11.9, 12 CPU threads
- Setup: 3 worker processes, each scanning its own account of 1000 synthetic resources
- Rules registered: 15; findings stored at the end: 2114

| Phase | Wall time (s) | Avg scan (s) | Slowest scan (s) | Avg queue wait (s) | Resources/s (all workers) | Evaluated / skipped | Failures | Peak memory per worker (MB) |
|---|---|---|---|---|---|---|---|---|
| 1. FULL scan (everything is new) | 6.63 | 3.78 | 3.87 | 2.71 | 452.8 | 3000 / 0 | 0 | None |
| 2. FULL scan again (nothing changed) | 5.3 | 2.43 | 2.46 | 2.79 | 566.4 | 3000 / 0 | 0 | None |
| 3. QUICK scan (5% of resources changed) | 3.63 | 0.8 | 0.88 | 2.68 | 825.5 | 49 / 2951 | 0 | None |

These numbers describe this machine and this synthetic data set. They are benchmark results, not production capacity claims.
