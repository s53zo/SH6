# SH6 engineering review and release candidate

For the subsequent 6.6.0 work, see [the phase 2 implementation register](phase-2-progress.md).

**12 December 2026 · engineering/sh6-audit-20261212 · 6.3.76**

The audit started with 506ff52 on NTv5.4. The branch preserves browser-side analysis, the existing presentation, the public scoring diagnostic and static deployment. The Rust service has a separate release lifecycle. The register records 37 findings across safety, replacement and caching, calculations, UI, architecture and service behavior. Sixteen were classified high priority. No confirmed P0 or P1 item remains open in the reviewed source.

## User impact

- A bad session, late upload or unrelated archive snapshot could replace the wrong data. Loads now stage and validate inputs, then publish only accepted slot generations. Spot settings use the UI's 1–60 whole-minute range. Archive entries refresh after 24 hours with an offline fallback.
- Four large CQWW logs totaled 64,600 contacts. In the measured Chrome run, All callsigns went from 43.1 seconds to 110 ms. The table sorts across the full list and renders only the current window per station. The 100k DXer workload still produced a one-second main-thread task. Some derivation timings rose.
- IARU HF scoring now considers the sent and received ITU exchanges. Calculated estimates for 2025 N6MJ and DA0HQ changed. A separate tally confirmed the new multiplier totals. CTY refresh, record order, invalid dates and embedded ADIF markers have dedicated checks.
- The proxy checks daily data before it retires live records. Missing days and failed scans preserve good-day evidence. Clients must treat the live continuation cursor as opaque, including the optional cutoff component.
- A content-integrity check protects the pinned SQL, map and image downloads. Local filenames and diagnostic messages are excluded from explicit analytics parameters. Automatic location lookups can transmit station identifiers. See [network behavior](../../README.md#privacy--network).

## Evidence and implementation progress

| Work | Evidence and status |
|---|---|
| Baseline and component ownership | [Original and resulting architecture](architecture.md), recorded from 506ff52 onward |
| Independent specialist reviews and remediation | [Prioritized findings and verification methods](findings.md) |
| Platform and dependencies | [Technology options, sources, costs, risks and roadmap](technology.md) |
| Performance | [Browser and core measurements](performance.md), [RBN, cluster and archive measurements](history.md), paired raw data alongside these notes |
| Calculations | [Twelve reference logs, expected changes and scoring policy](scoring.md) |
| Verification | [Reproduction commands, test coverage and review limits](verification.md) |
| Release | [Release notes](../../CHANGELOG.md), [proxy runbook](../../server/rbn-proxy/README.md), local commit history via `git log --reverse --oneline 506ff52..HEAD` |

## Release and next work

1. **Stage as a complete asset set.** Revalidate HTML and unversioned imports. Check a previous permalink and a saved local session, comparison filters, a map, and a report export. Restore the preceding asset set together if rollback is needed. The branch is committed locally. Publishing and production service replacement are separate operations.
2. **Stage the proxy with ingest disabled.** Exercise health, real single/batch and filtered history requests, pagination with sparse matches and unavailable dates. Check warm and cold ZIP reads. Follow the proxy runbook for switching and rollback. Observe live retention when upstream footers are missing and preserve source backups. There is a 90-second archive work budget. A client disconnect hidden by a proxy can take until the deadline.
3. **Profile the remaining expensive paths.** Prioritize DXer startup/derivation and memory retained by filtered projections. Collect repeated measurements on a lower-memory machine. A valid file may still exceed a device's available memory even when within the decoded string ceiling. Streaming large-log analysis would require a separately designed export and worker contract.
4. **Broaden regression automation.** Start with the existing local Node, Rust and browser commands in CI. Add Firefox, WebKit and keyboard coverage before expanding browser support claims. Current cancellable requests rely on [AbortSignal.any](https://developer.mozilla.org/en-US/docs/Web/API/AbortSignal/any_static) and [AbortSignal.timeout](https://developer.mozilla.org/en-US/docs/Web/API/AbortSignal/timeout_static). Browser Find and direct print see mounted virtual rows. SH6's complete static export is the searchable alternative.
5. **Continue modularization in small steps.** The page controller still owns about 18,800 lines. Extract one report family and its state adapter at a time. Preserve protected scoring fixtures and historical session formats. Evaluate incremental static checks and deployment tooling against measured benefits. A framework rewrite, new hosting platform and changes to official rule interpretations beyond verified corrections are outside this release.
