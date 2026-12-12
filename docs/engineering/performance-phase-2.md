# Phase 2 browser measurements

[The paired measurements](performance-pairs.json) include all five observations per revision, medians, worst values, hardware, runtime and SHA-256 fingerprints. On a 32 GiB Intel Xeon W-2140B Mac, Chrome 159 ran five alternating pairs per workload. The candidate was 984bc68 with only the four performance changes below. The comparison excludes later scoring and renderer changes. All nine slot inputs matched between revisions, as did their ordered contacts, summary series, computed scores, multiplier credits and Log HTML. The 100k DXer session restored the same output in every trial.

## DXer findings

The 100k trial set cut the median longest task by 64%, from 1,147 to 413 ms. Median K1 fell from 426 to 111 ms. Peak pauses still exceeded 500 ms in two candidate trials (597 and 509 ms). The candidate missed the 3 s median file-load and 400 ms startup goals. Browser activity overlapped the second candidate trial. All five observations, including that run, remain in the comparison.

| 100k DXer, ms | Baseline median | Candidate median | Baseline worst | Candidate worst |
|---|---:|---:|---:|---:|
| Startup | 427 | 480 | 485 | 583 |
| File load | 4,163 | 3,242 | 4,923 | 5,252 |
| Longest task through return to Log | 1,147 | 413 | 1,178 | 597 |
| K1 | 426 | 111 | 428 | 237 |
| Month selection | 514 | 326 | 742 | 476 |
| Band selection | 598 | 463 | 645 | 479 |
| Longest task during additional navigation | 532 | 363 | 618 | 405 |

### What changed

One exploratory run on 984bc68 measured a 1,178 ms task. Reading the worker message took 715 ms. The same task committed the result and spent 353 ms encoding data for persistence. In subsequent one-change-at-a-time probes, linear grid batching cut observed partition work from 1,326 to 4.5 ms, native raw encoding reduced the synchronous save from 398 to 8 ms, calendar reuse dropped repeated period synchronization from 618 to 20 ms, and splitting summary series reduced the longest task from 974 to 377 ms. These individual probes ran under varying host load. The paired results above are the comparison of record.

Across the five pairs, the worker result transfer span fell from 1,298 to 811 ms and the synchronous save from 338 to 6.5 ms. Total page time reading messages fell less, from 704 to 636 ms. Moving independent series to smaller messages lets the browser process earlier messages while the worker is sending later ones. Shared record references still travel together. The median time partitioning grid requests through revisit fell from 1,318 to 1.9 ms. Calendar synchronization fell from 602 to 16 ms. The measured K1 path now meets its target with a scan of the original contacts. A second search index would consume additional memory and require invalidation on source changes.

### Retention

After ten navigation cycles, median post-GC growth increased from 37,448 to 577,836 bytes. The two starting points differ in the progress of offline grid lookups. Eight of ten batches had started at baseline revisit, versus three or four on the faster candidate. The remaining requests update the failed-call set while the next views render. The first snapshot therefore includes different amounts of background work. The candidate's final post-GC heap stayed below 119 million bytes in all five pairs.

Waiting for all 50,000 offline lookups to settle reduced the candidate's ten-cycle growth to 396,068 bytes in the separate ramp run. In a further diagnostic with `RETENTION_BLOCKS=3 SETTLE_GRID=1 WORKER_HEAP=1 CASES=DXer`, the page retained 117,926,920 bytes at the start, then 118,342,180, 118,523,608 and 118,713,232 after 10, 20 and 30 cycles. The worker stayed at 24,862,988 bytes at both observations. Grid completion therefore explains only part of the change. The page also retains the benchmark's expanding trace and application telemetry. The remaining growth warrants heap-snapshot attribution before claiming a steady state.

## Contest results

| Step, median ms | CQWW baseline | CQWW candidate | CQWPX baseline | CQWPX candidate |
|---|---:|---:|---:|---:|
| Startup | 400 | 394 | 417 | 427 |
| Four loads | 5,127 | 4,887 | 2,974 | 2,845 |
| Main | 748 | 531 | 496 | 347 |
| Log | 236 | 229 | 195 | 196 |
| K1 | 228 | 227 | 193 | 194 |
| All callsigns | 111 | 112 | 94 | 111 |
| Longest task | 444 | 448 | 245 | 262 |

Opening CQWW Log met 250 ms, while Main exceeded that mark. During the fourth baseline CQWW trial an asynchronous redraw removed the table between readiness and measurement. The driver now waits for populated rows with the current search value and matching K1 cells. Both contest sets were run afresh under that rule. The three earlier complete CQWW pairs also agreed on the output hashes.

### Regression checks

- CQWPX All callsigns took 17 ms longer in four pairs. Median application report readiness was 45.7 versus 45.6 ms. Both medians were 2.3 ms for HTML generation and 6.4 ms for mounting and binding. The measured difference appears after readiness and is consistent with one additional frame during browser polling.
- CQWPX decoding rose in all five pairs, from 1.5 to 2.4 ms total. The per-slot measurements localize most of the increase to C and D. The decoder and input bytes are identical. The precise scheduling or allocation cause remains unresolved. Four-file load time still fell by 129 ms.
- The DXer subset showed slower startup and worker derivation. Startup precedes selection of the workload. Across all 15 pairs, median startup rose from 417 to 425 ms. The candidate's 1,735 ms median DXer worker derivation exceeded the baseline's 1,470 ms. Both trees use identical analysis core code and the worker splits results after derivation. Contest derivation medians differed by about 1%. Host contention limits attribution of the DXer timing change.

## Reproduction

Install the locked Node dependencies with `npm ci`, install Chrome, and supply the public 2024 CW logs listed in [the original benchmark](performance.md). The default archive root is `../Hamradio-Contest-logs-Archives`. Set `ARCHIVE` to an alternate mirror. Only the DXer workload is synthetic. The two-log browser test cache does not contain these eight benchmark logs.

To isolate the four performance changes from parallel scoring and rendering work, serve 984bc68 twice and apply only their production hunks to the second copy. Run these commands from the repository root in Bash.

```bash
set -euo pipefail
scratch=$(mktemp -d)
mkdir "$scratch/base" "$scratch/candidate"
git archive 984bc68 | tar xf - -C "$scratch/base"
git archive 984bc68 | tar xf - -C "$scratch/candidate"
for change in 0ce88fa 682a8ed 16b31a1 4b3ef41; do
  git show --format= "$change" -- main.js modules/{engine/task-worker,session/codec,storage/runtime}.js |
    (cd "$scratch/candidate" && git apply)
done
python3 -m http.server 18832 --bind 127.0.0.1 --directory "$scratch/base" >"$scratch/base.log" 2>&1 &
base_pid=$!
python3 -m http.server 18833 --bind 127.0.0.1 --directory "$scratch/candidate" >"$scratch/candidate.log" 2>&1 &
candidate_pid=$!
trap 'kill "$base_pid" "$candidate_pid" 2>/dev/null || true' EXIT
node scripts/profile-browser.cjs http://127.0.0.1:18832/ http://127.0.0.1:18833/ >"$scratch/pairs.json"
CASES=DXer MAX_QSOS=1000000 WORKER_HEAP=1 SETTLE_GRID=1 node scripts/profile-browser.cjs http://127.0.0.1:18833/ >"$scratch/ramp.json"
echo "$scratch"
```

[The driver](../../scripts/profile-browser.cjs) runs five baseline/candidate pairs per workload in order. With one URL it takes a single sample and labels the only endpoint `baseline`. Override the number of trials with `TRIALS` and select workloads with `CASES=DXer,CQWW,CQWPX`. Serve both roots on distinct loopback ports. To measure an integrated candidate use its static checkout as the second server root. The driver fails on missing source anchors, failed assertions or changed hashes. Partial output lacks `complete: true`.

## Measurement boundaries

- Chrome gets a fresh 1440 × 900 context per observation. Off-origin requests are blocked. The same driver injects timers in HTTP responses for both revisions. This adds startup overhead. Disk uploads avoid Playwright's large in-page buffer conversion. File time starts at the application file-load event. Startup, navigation and search wait for report readiness and two additional animation frames. Log must contain data rows.
- The primary long-task window covers startup, file loads, Main where available, Log, K1, Clear, All callsigns and Log again. DXer then performs ten identical All callsigns → Log cycles and twice selects January, the first available band, all bands and all months. The additional navigation window is reported separately. Repeated step values use each trial's slowest observation. Neither window includes the diagnostic output hashing, session serialization, replacement or restore.
- Worker analysis starts after resources load. Derivation includes scoring. Transfer spans the first send through final message materialization, including queueing. Reading the message data times the receiving side. Chunk delivery can overlap subsequent worker sends. Sync persistence measures time until the write promise returns. Total persistence includes the asynchronous write. Report HTML construction includes filtering, while DOM time covers mounting and binding. Nested and concurrent durations must not be summed.
- The page heap is sampled at step boundaries. Retention compares the same Log view before and after ten cycles with forced collection at each endpoint. Optional worker measurements use the analysis worker's separate CDP target without forcing collection. These JavaScript samples exclude native memory, peak process RSS and GPU allocations. A single run's difference does not establish a leak.
- Every synthetic K1 selection is checked against the exact source objects at offsets 0, 8, 16 and so on. The 100k case must contain 12,500 matches. The mounted rows must show the expected call and QSO number. Replacement dispatches an eight-contact file immediately after the page posts the original analysis request. Only the replacement can commit. Restoring a saved session must reproduce the original fingerprints.
- Input hashes use SHA-256 over file bytes. Per-slot output fingerprints cover the parsed QSO JSON in ordered blocks of 1,000, the eight transferred summary arrays with map entries preserved, multiplier credits, computed score and static Log HTML. The driver compares all pairs and restores. This covers the measured fixtures and Log export path only.

## Workload limits

[A single staged run](performance-ramp.json) on the isolated candidate completed through one million contacts. The table shows live page and worker samples at different times. They cannot be combined into a process peak.

| Contacts | File ms | K1 ms | K1 matches | Longest ms | Peak sampled page MiB | Worker at revisit MiB |
|---:|---:|---:|---:|---:|---:|---:|
| 100,000 | 2,806 | 109 | 12,500 | 381 | 187 | 24 |
| 250,000 | 6,782 | 144 | 31,250 | 1,039 | 323 | 439 |
| 500,000 | 13,650 | 256 | 62,500 | 2,279 | 582 | 682 |
| 1,000,000 | 29,008 | 764 | 125,000 | 5,649 | 1,127 | 1,326 |

The practical limit for a sub-500 ms task in this run was 100k. At one million, parsing took 3.08 s and derivation 15.34 s. Final message deserialization alone took 4.67 s. The remaining large object graph is a better target for incremental worker delivery than file decoding, which took 69 ms. Any later split needs to preserve cross-references between events, duplicates, errors and source records. This run reached no hard memory failure. Lower-memory devices were not measured.

The default synthetic input is 100,000 hourly contacts from January 2014, 50,000 distinct callsigns, five bands and three modes. `MAX_QSOS` can raise the ceiling to 250,000, 500,000 or 1,000,000. Each larger case adds more dates while preserving the original call rotation. Fixtures are written in approximately 1 MiB chunks. Each step must finish before the next starts. Above 100k the driver measures through Log revisit and verifies the contact count and full K1 selection. It omits the ten-cycle, session and full export stressors. Reaching a scale in this synthetic test does not guarantee room to run those additional operations or analyze more complicated real logs.

The large-log guard budgets 16,000 bytes of installed RAM and 4,800 available bytes per contact. These are conservative benchmark choices based on the 100k page samples plus room for worker, native allocations and other processes. On macOS it checks normal memory pressure and adds half of the smaller of inactive and file-backed memory to free memory. This approximates reclaimable cache. Elsewhere it uses the OS free-memory figure. The guard checks before upload and cannot guarantee sufficient memory during analysis. An allocation failure, timeout, failed validation or insufficient headroom stops the ramp. No application limit changes.

Use `WORKER_HEAP=1` for separate live worker samples. Use `SETTLE_GRID=1` to wait for the offline grid request queue to finish before the first retained-heap observation. These optional diagnostics are separate from the primary five pairs.

## Changes and rollback

| Commit | Change | Focused regression |
|---|---|---|
| 0ce88fa | Count the serialized length of each grid lookup call once, including separators and escaping. | import-export-safety |
| 682a8ed | Use native unpadded URL-safe encoding for session and durable raw bytes when supported. Keep the existing fallback and storage format. | archive-cache |
| 16b31a1 | Reuse available calendar years and months by full QSO array, slot revision and length. Reports use private copies for annotations. | import-export-safety |
| 4b3ef41 | For 50k or more contacts, send independent derived arrays in messages of at most 20k rows. Keep shared references between QSOs, events, dupes and errors together. Only the final success message exposes the reassembled result. | slot-worker, report-log-worker |

Run `node --test tests/{archive-cache,import-export-safety,slot-worker,report-log-worker}.test.mjs`. Revert the affected commit for a single rollback. For full rollback use reverse order and keep the worker and page version aligned. No stored records need conversion.

## Integrated 6.6.0 cross-check

Run `SH6_CHECK_REFERENCE=1 node scripts/profile-browser.cjs http://127.0.0.1:18871/` with the release candidate served on that port and the same eight public files. The check compares all nine inputs with the reference SHA-256 values, then compares aggregate series, exact credit records, computed totals, ordered contact fields and static Log HTML. The integrated version adds maidenheadField to the contact objects for the Fields Map. The compatibility digest removes only that new property at the top level of each contact. The complete digest still participates in the session round trip and comparison between paired revisions.

The integrated pass succeeded for 100k DXer, CQWW and CQWPX, covering nine log inputs. It ran concurrently with the clean checkout gate, so the timing observations are a contention check. The single DXer load took 4,319 ms, K1 took 110 ms and the longest task took 557 ms. The two comparison Log views took 365 and 461 ms. Use the five isolated pairs for attribution. Reassess targets on a quiet second machine before making a latency guarantee.
