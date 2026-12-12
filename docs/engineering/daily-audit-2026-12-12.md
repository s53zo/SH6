# SH6 daily audit and 6.8.1 release

## Scope

All 92 distinct commits reachable from local and fetched remote branches on
12 December 2026 in Europe/Ljubljana at audit start were ancestors of
`5167533`. The combined diff from `506ff52` touched 214 files. The production
branch `NTv5.4` already contained 89 of these commits at `caebd00`.
The other three introduced the log selection guide. The fixes listed below
are additional commits. No other branch was merged.

Six independent code reviewers covered the guide, reports and design, browser
data handling, scoring and parsing, advanced reports, and the Rust proxy.
The release review also covered the workflow, pinned dependencies, offline
fixtures, documentation and asset versions. We reviewed the resulting code
by subsystem and tested the release together. We did not rebuild or separately
certify every historical snapshot.

| Commit range, exclusive of first commit | Count | Review focus |
| --- | ---: | --- |
| [506ff52…984bc68](https://github.com/s53zo/SH6/compare/506ff52...984bc68) | 36 | Input handling, archive reads, RBN, comparison state, virtual sorting, session safety, baseline evidence |
| [984bc68…c95a035](https://github.com/s53zo/SH6/compare/984bc68...c95a035) | 45 | Verification, performance, worker projections, scoring, geography, selections, links and exports |
| [c95a035…6fd3410](https://github.com/s53zo/SH6/compare/c95a035...6fd3410) | 5 | Designs, responsive controls, dashboard and Classic fallback |
| [6fd3410…caebd00](https://github.com/s53zo/SH6/compare/6fd3410...caebd00) | 3 | Eleven advanced reports, timing, evidence, display and prediction privacy |
| [caebd00…5167533](https://github.com/s53zo/SH6/compare/caebd00...5167533) | 3 | Guided selection, multiple log slots and ten-visit limit |

## Findings and corrections

| Priority | Observed failure | Resolution and regression |
| --- | --- | --- |
| High | An older session could finish preparing while the newer file was reading, reset slots and invalidate the new selection. | `0779e21` checks the file generation before committing and suppresses superseded read errors. A deferred two-file test checks which data is committed. |
| Medium | An oversized serialized RBN row could make later reads of a whole daily shard fail even when the incoming line passed its size check. | `d0de078` validates the encoded row before opening the file. The Rust suite exercises 4,096 and 4,097 bytes. Deployment of the binary is separate. |
| Medium | A malformed IARU 145 MHz EDI locator could earn points or suppress the next valid contact. | `2611389` validates dedicated six-character fields and rejects misleading substrings and unrelated exchange fields. |
| Medium | ARRL DX mobile calls could receive land multipliers, or wrongly lose QSO points based on the home prefix. | `2611389` handles explicit /AM and /MM suffixes, including zero multipliers, in scoring and score history. SH6 assumes operation outside US and Canadian territory and displays this assumption. See [ARRL DX rules, sections 5 and OPRG.5.1](https://contests.arrl.org/ContestRules/DX-Rules.pdf). |
| Medium | RUNs crossing minute boundaries could show inflated rates. Unrelated RBN modes could affect the median. An opening delay under ten minutes could round up. | `5b303b5` uses inclusive UTC minutes for RUNs, separates digital submodes, requires matching RBN modes and uses elapsed whole minutes for the delay. |
| Medium | On small displays a guide arrow could land below the viewport. Inactive source tabs and the file picker were inaccessible by keyboard. | `7ed79de` reveals the next prompt when needed. Left, Right, Home and End move focus. Enter or Space selects. Browser checks exercise the native chooser. |
| Medium | Opening and closing the mobile report drawer lost keyboard focus. | `ddf138f` focuses search and restores trigger focus and expanded state on dismissal. Escape and backdrop dismissal are covered. |
| Low | Failed or superseded session loads could retain an unused worker projection per slot. | `0779e21` and `d1e7145` discard abandoned candidates by generation. Tests verify a late discard preserves the newer candidate and the committed comparison. |

## Guide behavior

A browser page load counts once. The guide runs on visits one through ten.
Switching designs, opening reports and changing the number of logs do not
count again. The only persisted guide data is a capped integer in local storage.
Clearing site data starts over. Blocked storage disables the prompts.
A second action in the same slot cannot skip the next prompt. DXer mode
bypasses the comparison count. The guide can be ignored.

## Evidence and limits

- 149 Node tests and 28 Rust tests passed. The protected scoring baseline, release graph, offline fixtures, performance gate, release build and scoped quality checks passed. The six Firefox and WebKit profiles each ran seven critical pages, including real keyboard events for the file picker.
- The first Chrome run passed 56 of 57 pages. The image-export assertion failed once and passed six times in isolation. We changed its readiness checks to wait for the real slot controls, including Log D. The initial failure did not identify the exact assertion, so the cause remains unconfirmed. All 57 pages passed in the full rerun after `9296496`.
- Rechecking the two 2026 CQWW CW logs yielded 1,363 shared callsign-and-band pairs. The 5,571,063-point gap matched their independent full-log totals at 15, 30 and 60 minute intervals.
- The [verification record](daily-checks-2026-12-12.json) contains the actual gate results. Reproduction instructions are in [verification](verification.md).
- Chrome checks at 320, 375, 768 and 1440 pixels verified the four successive source prompts were within a 720-pixel-high viewport. Real 3B9KW and FR/G3TXF uploads advanced the guide and enabled View Reports.
- The full Chrome suite and the smaller Firefox and WebKit suites use local fixtures. Their coverage differs. Mobile and tablet tests change browser viewports. This release review did not rerun physical devices, SafariDriver, live propagation services, a live proxy feed or the million-contact benchmark.
- The [earlier findings](findings.md), [performance measurements](performance-phase-2.md), [design audit](design-audit.md) and [advanced audit](advanced-analysis-audit.md) remain historical evidence. The performance gate checks selected workloads only.
- The Git push publishes static assets and updates proxy source. It does not install or restart the Rust service. The live proxy will need a separate rollout to benefit from the row-size fix.

## Rollback

On a clean production checkout with 6.8.1 still at the tip, run
`git revert --no-commit caebd00..HEAD` and then
`git diff --cached --exit-code caebd00`. Confirm the tree matches 6.8.0,
commit the rollback and push to `NTv5.4`. Verify the served entry point and
versioned assets. If later changes exist, use the actual 6.8.1 release commit
as the upper bound and review conflicts. No user log migration is involved.
