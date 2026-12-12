# Offline spot and archive workload

A repeat scan of 128,000 RBN spots took **92.6 ms** on the audit branch, down from **262.4 ms** at 506ff52. The first scan took 16.3 ms longer. Both retrieved the same data in two requests. The batch client now copies each surviving flat spot record once, after deduplication. This protects the shared cache and concurrent readers and avoids cloning entire warm responses before merging.

## Reproduce

From the repository root with Node 24.14.0, use the same script against both module trees. Node may print an experimental SQLite warning. The benchmark writes JSON lines to stdout. Only the baseline uses `--observe` to report known failures without enforcing the isolation, HTML and loader checks.

```sh
set -e
bench="$PWD/scripts/benchmark-history.mjs"
before="$(mktemp -d)"
git archive 506ff52 modules | tar -xf - -C "$before"
for i in 1 2 3; do
  (cd "$before" && node "$bench" --observe)
  node "$bench"
done
for test in tests/rbn-*.test.mjs tests/spots-history-cache.test.mjs; do
  node "$test"
done
```

## Results

Medians from three alternating pairs in fresh Node processes on Darwin x64. The branch measurement includes spot change 38d6fb4 and archive client blob 27928ee. Cold and warm refer to the first and second lookup on one client. Request counts and response body bytes matched across revisions in every row below.

| Workload | Cold requests | Cold bytes | Peak requests | Baseline cold / warm ms | Branch cold / warm ms |
| --- | ---: | ---: | ---: | ---: | ---: |
| 64 RBN calls × 2 days × 1,000 spots | 2 | 12,215,506 | 1 | 405.5 / 262.4 | 421.8 / 92.6 |
| 10,000 gzip cluster lines, two readers | 1 | 39,517 | 1 | 16.2 / 0.1 | 16.0 / 0.1 |
| 256 archive calls supplied twice | 184 | 1,507,328 | 4 | 288.1 / 0.7 | 284.3 / 0.7 |
| One Cabrillo log | 1 | 104 | 1 | 6.4 / <0.1 | 6.7 / 0.1 |

All four warm lookups made **zero requests and transferred zero bytes**. The first archive search still needs one request per distinct CRC32 bucket. The generated SQLite shards are only 8 KiB each. Real archive size and latency can dominate this cost.

## Failure and concurrency checks

- With 150 ms latency, two concurrent readers shared one RBN request (378,386 bytes) or one archive request (8,192 bytes). At baseline, editing a spot from a cold batch changed subsequent cached reads. The branch isolates the first, simultaneous and later readers. The regression in `tests/rbn-batch.test.mjs` failed before the change.
- An interrupted stream delivered 16 bytes. An unavailable endpoint rejected before delivering any. Both revisions rejected the RBN batch and marked the archive result partial. On each next attempt the same client fetched the complete response in one request.
- A 200 response containing 24 bytes of HTML poisoned the baseline archive log cache. The branch rejected it and retrieved the 104-byte log on the next attempt.
- After a simulated SQL initializer failure, baseline reused the rejection and made no shard request. The branch recovered with one 8,192-byte request when the initializer became available.

## Limits

The script replaces fetch with delayed local responses (5 ms by default), uses a Map for log storage and exercises the main-thread log fallback. It runs the application's SQL against temporary SQLite files through a small Node adapter. It excludes browser rendering, IndexedDB, CDN initialization, real network timeouts, worker transfers and upstream proxy scans. Bytes count fixture bodies before HTTP framing, with gzip only for cluster data. Timings include response generation, parsing, file I/O and assertions. Treat small timing differences as indicative. Only functional outcomes and request counts gate the run.
