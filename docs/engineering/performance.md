# Performance measurements

## Browser

See [phase 2 paired trials and workload limits](performance-phase-2.md) for the extended driver, input hashes, profile boundaries and isolated changes.

The [before](browser-before.json) and [after](browser-after.json) files contain instrumentation from Chrome 159 on Intel macOS. One observation per workload per revision. Serve each checkout over loopback and use the same [driver](../../scripts/benchmark-browser.cjs) from the engineering branch. Install playwright-core on the Node search path and Chrome locally. Use an archive mirror containing CQWW and CQWPX CW 2024. The driver accepts the URL and archive root as positional arguments and synthesizes 100,000 hourly ADIF contacts across years with 50,000 callsigns for DXer.

```sh
python3 -m http.server 18832 --bind 127.0.0.1
# In another terminal
node scripts/benchmark-browser.cjs http://127.0.0.1:18832/ ../Hamradio-Contest-logs-Archives
```

Each case starts with a fresh context at 1440 × 900. Off-origin requests are blocked. Times include two animation frames after report readiness, and Log waits for actual data rows. The benchmark loads the four files sequentially into concurrent slots. CQWW uses CN3A, CR3A, M6T and CR3W. CQWPX uses CN3A, YT5A, LZ9W and 9A1A. Entries show milliseconds from 506ff52 to 6.3.76 except where labeled.

| Step | CQWW 64,600 | CQWPX 38,701 | DXer 100,000 |
|---|---:|---:|---:|
| Startup | 424 → 424 | 432 → 412 | 410 → 406 |
| File loads combined | 8,753 → 5,890 | 6,127 → 3,173 | 4,382 → 3,998 |
| Main | 813 → 780 | 514 → 515 | hidden |
| Log | 3,744 → 266 | 1,582 → 211 | 512 → 512 |
| K1 search | 4,645 → 227 | 2,571 → 181 | 345 → 349 |
| Clear search | 233 → 254 | 178 → 154 | 346 → 343 |
| All callsigns | 43,078 → 110 | 21,346 → 94 | 380 → 295 |
| Elements on All callsigns | 422,823 → 2,766 | 273,143 → 2,708 | 995 → 997 |
| Return to Log | 490 → 188 | 358 → 139 | 327 → 327 |
| Longest main-thread task | 32,498 → 475 | 15,724 → 258 | 1,092 → 1,056 |
| Peak sampled JS heap, whole MiB rounded down | 303 → 199 | 187 → 107 | 191 → 195 |

The four panels mount 152 table rows in the new run. Sorting operates on the full model. A separate CQWPX check scrolled to row 4,580 and opened ZX9X. Worker communication includes queueing and message delivery. The first CQWW comparison went from 3,146 to 23 ms. Blocking grid lookups previously enqueued redundant worker derivations. Startup resource timing entries grew from 61 to 64 and transferred bytes from 4,343,926 to 4,357,476. This measures the document resource timing buffer, excluding worker network and real remote latency. Heap samples exclude worker heaps and native DOM allocations. Garbage collection, OS caches and competing work vary. DXer search and heap, CQWW clear and CQWPX Main increased in this sample. Small changes need repeated trials before attribution.

## Core

Run `node scripts/run-performance-benchmark.js --real-log ../Hamradio-Contest-logs-Archives/CQWW/cw/2026/tk0c.log`. Compare the [first baseline](core-before.json) and [engineering run](core-after.json) and a second sequential [baseline](core-repeat-before.json) and [engineering run](core-repeat-after.json). Each JSON file records methodology, parser and derivation medians, worker resource clone and comparison transfer costs, high-cardinality cases and a 160k comparison guard. Baseline code comes from `git archive 506ff52`. The real log has 7,775 contacts. Core derivation includes scoring.

| Measurement in ms | First pair | Repeat pair |
|---|---:|---:|
| 100 synthetic parse / derive | 1.26 / 7.61 → 1.27 / 19.38 | 4.25 / 20.82 → 1.11 / 9.99 |
| 2,000 synthetic parse / derive | 14.52 / 76.36 → 63.58 / 128.73 | 15.36 / 76.23 → 14.96 / 141.29 |
| 20,000 synthetic parse / derive | 153.68 / 587.24 → 179.93 / 630.38 | 157.43 / 583.26 → 150.91 / 578.30 |
| TK0C parse / derive | 61.32 / 363.03 → 66.13 / 427.45 | 61.06 / 342.82 → 60.62 / 372.77 |
| TK0C four-copy buckets | 7.16 → 3.25 | 7.20 → 2.85 |
| 160k comparison | 52.29 → 24.52 | 52.77 → 20.87 |

The 160k case preserved 40,000 records per slot and the Saturday 23:50 first bucket. New bucket construction uses a fixed UTC week index and sorts precomputed positions. The baseline and repeat runs show considerable variability, including slower 2k and TK0C derivation. Keep the correctness fixes and profile those stages independently before further optimization. [History measurements](history.md) cover cache isolation, RBN and cluster processing, SQLite archive searches and interrupted transfers.
