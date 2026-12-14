# SH6 architecture

## Startup and report ownership

The browser loads classic scripts in the order listed in `index.html`. The analysis and compare scripts expose synchronous APIs. Feature scripts register report handlers on `SH6ReportFeatures` before `main.js` starts the application. This keeps initial rendering synchronous. Other feature runtimes load through the existing dynamic imports in `main.js`.

Startup validates the core and its radio API inside the guarded initialization path. A stale or missing core displays a recovery message. Report-specific handlers run through the optional runtime boundary only for relevant reports or matching controls. The primary Start action is bound directly in the shell so log selection survives a missing shortcut script. A missing handler must leave unrelated reports usable.

The application shell owns the active log slots, navigation, worker lifecycle and render sequence. Its `bindReportInteractions` function supplies each feature with its own dependencies. Getters expose values such as the report list that can change after event registration. Keep listener registration order stable, especially around table sorting, navigation and virtual table setup. Bind listeners to the newly rendered view. Avoid retaining DOM nodes after navigation.

| Change | Implementation |
|---|---|
| Audit disclosure and keyboard handling | `modules/audit/interactions.js` |
| Integrity evidence and cancellation | `modules/integrity/interactions.js` |
| Log filters, raw log and QSO navigation | `modules/reports/log-interactions.js` |
| Operating time, breaks and in-band controls | `modules/reports/operating-interactions.js` |
| Map and country controls | `modules/reports/map-interactions.js` |
| Spot rendering and interaction | `modules/spots/report.js` and `modules/spots/interactions.js` |
| Multipliers, QTC, radio, export and session | Each feature's `interactions.js` |
| Log selection | `startLogSelection` in `main.js` and optional shortcuts in `modules/ui/load-interactions.js` |
| Shared replay map geometry | `modules/geography/land.js`, also re-exported by `preview/land.js` |

## Domain calculations

The browser shell and `modules/engine/task-worker.js` both consume `modules/analysis/core.js`. The core remains directly loadable for Node, worker and browser tools. Its `radio` API owns band definitions and classification, report mode grouping, callsign validation, WPX and CTY lookup. Each caller owns its CTY table and prefix cache. Replace or clear the cache when replacing the table. The internal analysis environment is scoped to synchronous work.

The separate `worker.js` and standalone comparison can run without analysis. Comparison uses the shared mode bucket when available and retains a standalone fallback covered by parity tests. Contest-specific mode eligibility and RBN filter families have different contracts.

## Scoring and opportunity identity

The scoring specification lives in `data/contest_scoring_spec.json`. Check the model, duplicate rule, multiplier groups and scope together. Extend the scoring regression fixtures before changing dispatch. The California QSO Party implementation in the core groups its exchange, points and location decisions. The common pipeline still handles time limits, duplicate eligibility, ledger construction and caps.

The scoring engine resolves multiplier credit policies. The frontend formats the resolved policy. The ledger and `modules/multipliers/spot-identity.js` share radio-derived entity values and scope construction. Exchange-dependent groups cannot be inferred from a spot. The spot mapper asks the scorer for its scope key, including band groups, phone aliases and group-specific band scopes. The mapper and the opportunity report both use `modules/spots/observed-mode.js`. Structured mode fields take precedence. For a cluster record without one, only a recognized mode token in the comment can establish a mode-specific candidate. Missing, conflicting, negated or uncertain mode evidence leaves the mode unknown. Frequency alone never establishes mode.

## Data services and contracts

* The archive client owns SQL.js queries, log validation and trusted-cache decisions. The worker and browser use `modules/archive/fetch-text.js` for candidate URLs. The browser validates the worker response and can retry mirrors.
* IndexedDB access belongs to `modules/storage/persistence.js`. Session encoding and permalink handling live in `modules/session/`.
* The spots runtime controls fetch cancellation, request scheduling and cache lifetime. `modules/spots/rbn-batch.js` validates batch membership, partitions retries, merges days and checks completeness. Missing days, errors or relevant truncation prevent cache admission.
* Receiver IDs are stripped once from raw input during ingestion. When only `spotter` is supplied, ingestion treats it as canonical. The canonical `spotter` value may still end in a suffix such as `-U`. Comparison, selection, zoom and export use that key without stripping it again.
* The Rust proxy owns request parsing in `src/request.rs` and radio classification in `src/radio.rs`. Its scan queue and archive processing remain independent. Receiver identity and frequency examples are shared under `server/rbn-proxy/tests/fixtures/`. Frequency limits are in kHz with an inclusive lower bound and exclusive upper bound. The browser also classifies 8M and 5M, which the proxy currently leaves unclassified.

## Verification

Run from the repository root with project dependencies installed.

```sh
node scripts/check-release.mjs
bash scripts/run-radio-regression.sh
npm run quality
node --test tests/*.test.mjs
node scripts/check-protected-scoring-baseline.mjs
cargo test --locked --manifest-path server/rbn-proxy/Cargo.toml
bash scripts/run-scoring-regression-smoke.sh
bash scripts/run-log-report-smoke.sh
bash scripts/run-permalink-v3-browser-smoke.sh
node scripts/run-multiplier-ui-smoke.mjs
node scripts/run-performance-benchmark.js
```

For report changes, select a matching browser page such as `SH6_UI_SMOKE_PAGE=log-integrity-ui-smoke.html node scripts/run-multiplier-ui-smoke.mjs`. Compare scoring fixtures at the QSO and multiplier-credit level, including rejected credits and duplicate flags. Compare benchmark counts and payload sizes separately from elapsed times, which vary with machine load.
