# Verification and regression strategy

## Phase 2 · current gate

Use a full Git checkout with history through 1537003. Use Node 24.14.0, npm 11.9, Python 3, Rust 1.100.1, Cargo and the archive utilities listed below. Prepare dependencies once on a connected machine.

```sh
npm ci --ignore-scripts --no-audit --no-fund
node_modules/.bin/playwright-core install chromium firefox webkit
cargo fetch --locked --manifest-path server/rbn-proxy/Cargo.toml
node scripts/prepare-browser-fixtures.cjs
```

With those caches populated the full offline gate is one command.

```sh
SH6_BROWSER=chromium python3 scripts/verify.py --report /tmp/sh6-results.json
```

The runner starts a private loopback HTTP server on an allocated port and shuts it down after each browser group. Without SH6_BROWSER it uses installed Chrome. Select node, rust, browser or performance as a positional argument, or run the critical subset with SH6_BROWSER=webkit or firefox and the critical argument. Use --prepare-fixtures for the explicit network preparation step. Exit 2 indicates missing prerequisites for the fixture or browser checks. Inspect per-job exit status, timestamps, test counts and failing basenames in the JSON file. Raw test logs stay out of CI artifacts. The [progress register](phase-2-progress.md) covers the failure control and baseline.

## Earlier audit evidence

Baseline 506ff52 and release candidate 6.3.76. Run from the repository root with Node 24, Python 3, a local Chrome installation and playwright-core on the Node module path. Prepare the [verified reference fixtures](browser-fixtures.md) once before running the browser and Node gates. The archive test uses the same public permalink as the existing reference smoke. No upload to an external site is necessary.

## Repeatable checks

```sh
set -e
node --check main.js
node --test tests/*.test.mjs
node scripts/check-protected-scoring-baseline.mjs
for name in analysis-core compare-core competitor-coach edi multiplier-opportunities operating-style qtc radio
do
  bash "scripts/run-$name-regression.sh"
done
bash scripts/run-session-codec-smoke.sh
bash tests/agent-browser-resolver.sh
node scripts/run-archive-callsign-regression.mjs
node scripts/run-log-exchange-columns-regression.mjs
node scripts/run-permalink-size-diagnostics.mjs
node scripts/benchmark-history.mjs
cargo test --locked --offline --manifest-path server/rbn-proxy/Cargo.toml
cargo build --release --locked --offline --manifest-path server/rbn-proxy/Cargo.toml
```

Cargo requires the locked crate in its cache. Have zip, unzip, rg, curl and sleep available. Run `python3 -m http.server 18879 --bind 127.0.0.1` and in a second terminal run `node scripts/check-browser-reports.cjs`. The driver runs every tests/*-smoke.html fixture in an isolated page, exercises the comparison view at 375, 768, 1024 and 1440 pixels, redirects only the two reference logs to disk and aborts other external requests. A page exception, failure or timeout fails the run. Pass individual HTML basenames to repeat a subset. For timing and independent scoring comparisons see [performance](performance.md), [history](history.md) and [scoring](scoring.md).

## Results

- The baseline Node suite passed 64 tests. The engineering suite passed 82 with zero skips. Rust went from 16 to 27 tests. The release binary built with four existing field naming warnings. Header widths, checksums, malformed days, day rollback, queue limits, deadlines, snapshots and continuation are covered. Isolated HTTP checks inspected the 64-handler health path and rejected invalid archive data. Three genuine archives, the largest with 8,047,661 rows, passed the initial full-content validator. The follow-up header-width guard has separate 12- and 13-column fixtures.
- All 49 browser smoke pages passed. The narrower report cleanup normalizer fixture and end-to-end report pages run in this suite. The separate exhaustive report-cleanup-audit page is outside its glob. The reference check restored 12,991 and 11,520 contacts. Sorting on a virtual panel was checked with the actual CQWPX comparison. Scrolling and opening the cell preserved station identity. The synthetic TK0C case checks PZ5DX and PZ5TW, portable PZ5DX/P, monthly, station and comparison filters. The original fixture on the engineering branch exposed stale filtered counts despite previously green tests.
- All eight shell regression families above passed. The protected 27 rule and alias sets matched. EDI included 44 checks. Permalink diagnostics, session round trips, SQL retry and archive callsign tests passed. Twelve logs were compared in the scoring review. The hand-counted multiplier check used the original Cabrillo columns. The protected hash alone covers configuration, independent numerical assertions cover behavior.
- Export checks include source bytes, CSV quoting and text safety, print rendering, HTML, timeline images and signal export. Chrome printed the operating-time smoke fixture with print=1 to a two-page PDF. Extracted text contained Possible 2BSIQ and Per-band activity minutes. This run used Playwright PDF output and pdfplumber because Poppler was unavailable. The existing script uses agent-browser and Poppler. A font descriptor warning did not prevent extraction.
- Failures during integration exposed a stale RBN mock lacking the mandatory call, old source-text assertions for the duplicate constant, restore and asset loader, an unhandled category modal in the keyboard test, misplaced Radio columns and an outdated timing assumption about when a slow file read begins. Tests now use the current contract, complete the category dialog and explicitly await the delayed read before replacing it. The comparison view requires the four explicit viewport callbacks. Runtime issues found in review were corrected and retested.

## Independent challenges and limits

Initial reviews covered architecture and code quality, defensive boundaries, UI and browser behavior, worker/storage lifecycle, scoring, performance, network workloads, Rust and technology selection. Fresh reviewers challenged scoring, ingestion, cache and load ownership, virtual rendering, performance evidence and proxy behavior. They caught sent-zone precedence, truncated ADIF fields, malformed nested settings, local-file analytics, lost comparison sorting and a CRC-valid incomplete daily archive. Follow-up reviewers verified corrected cases, including out-of-range match windows and mixed CSV widths.

These are named checks and measured workloads. They establish neither exhaustive input coverage nor identical results for every real contest. Session staging protects against load and validation failures. Unexpected application termination during persistence is outside the simulated failures. Chrome is the browser exercised. Firefox, Safari, assistive hardware, network conditions on a production host and every possible combination of bands, dates, filters and rules remain outside this run. Keep fixture and live-service tests separate. Add a minimal failing example for any new score or report discrepancy, then compare the affected public log against the preceding known revision.
