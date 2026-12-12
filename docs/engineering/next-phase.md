# SH6 modernization phase 2

Acceptance plan based on 6.3.76 at 984bc68. See [phase 2 outcomes and limits](phase-2-progress.md) for evidence, target misses and hardware coverage. The first milestone is a clean checkout that can reproduce the release checks. The first user-facing target is a responsive 100,000-contact DXer session. Preserve static hosting, local analysis, existing links and export formats. Keep rollout of the 6.3.76 site and proxy independent of this work.

## 1. Make regressions easy to detect

- [x] Provide one local check command and run the same checks in CI. Start with separate Node and Rust jobs, then add browser tests. Pin development tools and action revisions. Give jobs read-only repository access. Use temporary output directories and synthetic or public fixtures.
- [x] Resolve the checkout dependency in scripts/check-browser-reports.cjs. The two-log reference test currently expects a sibling archive. Record checksums and prepare a verified fixture cache for EF8R and CQ9A. A missing fixture must produce an explicit incomplete result. Keep ordinary tests offline and run live checks separately.
- [x] Include protected scoring, session, worker and archive checks. Assert the page, nested imports and worker agree on the release version. Save timings and failing fixture names, excluding log contents and personal paths.

**Exit test.** Reproduce the [verification suite](verification.md) from a second clean checkout. Account for all 82 Node tests, 49 Chrome pages, 27 Rust tests and 27 protected rules and alias sets. Demonstrate that a deliberately incorrect expected value fails the gate in a disposable checkout. Track additions and legitimate test replacements explicitly.

## 2. Find and reduce the longest DXer pause

- [x] Extend the [benchmark](performance.md) to identify decoding, parsing, scoring, message transfer, persistence, filter projection and DOM work. Run five alternating baseline and candidate trials per workload on the same machine. Record medians, worst observations, hardware, runtime and input hashes. Repeat on a lower-memory machine when available.
- [x] Exercise the 100k ADIF workload, repeated month and band changes, search, replacement during analysis and session restore. Compare retained heap after ten identical navigation cycles. Separate page heap from worker and native memory.
- [x] Optimize the largest measured contributor first. If cloning dominates, reduce projected fields or message size. If rendering dominates, limit per-frame work. If repeated filtering retains old data, bound the affected cache by revision and workload. Measure each change separately.

**Proposed targets.** Halve the median longest DXer task and aim for under 500 ms, with a median K1 search under 250 ms. The previous single observations were 1,056 ms and 349 ms. Investigate any repeatable regression over 10% on the CQWW and CQWPX workloads before merging. Treat these as provisional until repeated baselines establish measurement noise. Require identical contacts, ordering, credits and export data.

## 3. Separate report state from rendering

- [x] Start with Countries in main.js. Define a read-only input for the selected slot, active filters and source revision. Derive row counts and the selection passed to openReportLogLink from the same criteria. Keep navigation, data loading and storage outside the renderer.
- [x] Introduce JSDoc and incremental checkJs for that boundary and the worker projection. Run static checks as development tooling. Measure the maintenance cost before extending to more files.
- [x] Compare old and new results side by side in tests. For every generated QSO-count link in the fixture, compare exact source QSO IDs and slot against an independent expected list. Include zero counts, unique calls, portable suffixes, overlapping bands, scrolling, sorting, session round trips and static exports.
- [x] Move Continents and CQ/ITU zones only after the Countries pilot passes. Keep each family independently revertible.

**Exit test.** TK0C → Suriname → 15m opens PZ5DX and PZ5TW. The same selection in B excludes A. Repeated visits preserve original annotations, including after a renderer throws. The extracted renderer can be tested without initializing the whole app.

## 4. Broaden release confidence

- [x] Parameterize Playwright by browser engine. Start Firefox and WebKit with upload, keyboard navigation, report links, saved sessions and exports. Confirm critical behavior on real Safari separately.
- [x] Add independently calculated scoring examples for one contest family at a time. Start with the heuristic ARRL and EU VHF paths. Record rule edition, source, expected points and exact multiplier identities. Review any historical score difference separately from refactoring.
- [x] Have fresh reviewers check performance evidence, state isolation and numerical parity. Publish the release comparison and rollback instructions with each accepted increment.

**Decision points.** Revisit streaming if the measured memory ceiling prevents target workloads. Consider a bundler if version checks continue finding stale imports. A changed deployment model, paid infrastructure, persistent data migration or visible workflow change requires a separate decision.
