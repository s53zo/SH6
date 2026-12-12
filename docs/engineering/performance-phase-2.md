# Phase 2 browser measurements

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
CASES=DXer MAX_QSOS=1000000 WORKER_HEAP=1 node scripts/profile-browser.cjs http://127.0.0.1:18833/ >"$scratch/ramp.json"
echo "$scratch"
```

[The driver](../../scripts/profile-browser.cjs) runs five baseline/candidate pairs per workload in order. With one URL it takes a single sample and labels the only endpoint `baseline`. Override the number of trials with `TRIALS` and select workloads with `CASES=DXer,CQWW,CQWPX`. Serve both roots on distinct loopback ports. To measure an integrated candidate use its static checkout as the second server root. The driver fails on missing source anchors, failed assertions or changed hashes. Partial output lacks `complete: true`.

## Measurement boundaries

- Chrome gets a fresh 1440 × 900 context per observation. Off-origin requests are blocked. The same driver injects timers in HTTP responses for both revisions. This adds startup overhead. Disk uploads avoid Playwright's large in-page buffer conversion. File time starts at the application file-load event. Startup, navigation and search wait for report readiness and two additional animation frames. Log must contain data rows.
- The primary long-task window covers startup, file loads, Main where available, Log, K1, Clear, All callsigns and Log again. DXer then performs ten identical All callsigns → Log cycles and twice selects January, the first available band, all bands and all months. The additional navigation window is reported separately. Repeated step values use each trial's slowest observation. Neither window includes the diagnostic output hashing, session serialization, replacement or restore.
- Worker analysis starts after resources load. Derivation includes scoring. Transfer spans the first send through final message materialization, including queueing. Reading the message data times the receiving side. Chunk delivery can overlap subsequent worker sends. Sync persistence measures time until the write promise returns. Total persistence includes the asynchronous write. Report HTML construction includes filtering, while DOM time covers mounting and binding. Nested and concurrent durations must not be summed.
- The page heap is sampled at step boundaries. Retention compares the same Log view before and after ten cycles with forced collection at each endpoint. Optional worker measurements use the analysis worker's separate CDP target without forcing collection. These JavaScript samples exclude native memory, peak process RSS and GPU allocations. A single run's difference does not establish a leak.
- Every synthetic K1 selection is checked against the exact source objects at offsets 0, 8, 16 and so on. The 100k case must contain 12,500 matches. The mounted rows must show the expected call and QSO number. Replacement dispatches an eight-contact file as soon as the worker receives its analysis request from the page. Only the replacement can commit. Restoring a saved session must reproduce the original fingerprints.
- Input hashes use SHA-256 over file bytes. Per-slot output fingerprints cover the parsed QSO JSON in ordered blocks of 1,000, the eight transferred summary arrays with map entries preserved, multiplier credits, computed score and static Log HTML. The driver compares all pairs and restores. This covers the measured fixtures and Log export path only.

## Changes and rollback

| Commit | Change | Focused regression |
|---|---|---|
| 0ce88fa | Count the serialized length of each grid lookup call once, including separators and escaping. | import-export-safety |
| 682a8ed | Use native unpadded URL-safe encoding for session and durable raw bytes when supported. Keep the existing fallback and storage format. | archive-cache |
| 16b31a1 | Reuse available calendar years and months by full QSO array, slot revision and length. Reports use private copies for annotations. | import-export-safety |
| 4b3ef41 | For 50k or more contacts, send independent derived arrays in messages of at most 20k rows. Keep shared references between QSOs, events, dupes and errors together. Only the final success message exposes the reassembled result. | slot-worker, report-log-worker |

Run `node --test tests/{archive-cache,import-export-safety,slot-worker,report-log-worker}.test.mjs`. Revert the affected commit for a single rollback. For full rollback use reverse order and keep the worker and page version aligned. No stored records need conversion.
