# SH6 6.8.0 Advanced Test Analysis audit

Reviewed on 2026-12-12 against the production branch `NTv5.4` at `6fd3410` (6.7.0).
The candidate was `db53ad3`. Audit corrections are in `47d7f97`.
The release updates the versioned static assets. It requires no server or storage migration.

## Scope and findings

Five independent reviewers covered scoring, external evidence, runtime state and
privacy, display and replay, and integration. A sixth reviewer checked the
revised code and reproduced the interrupted RUN issue below. All confirmed
findings in this table were addressed before release.

| Priority | Finding | Correction and evidence |
| --- | --- | --- |
| High | Each timestamp replaced earlier score changes in the same interval. | Sum all score increments. Reconcile against both complete logs at three interval sizes. |
| High | Nearest-first RBN pairing could discard valid pairs and change sample size when the logs were swapped. | Pair chronologically once per receiver, band and known transmission mode. Exclude report labels such as CQ. Checked against a reference matching algorithm in 12,288 small scenarios. |
| Medium | Missing station identity could send a filename or slot label as the SondaML receiver. A reference contact could supply incorrect path metadata. | Require a primary station call. Preserve actual digital submode and remote locator. Keep the primary station identity and grid when using a reference QSO. |
| Medium | Reusing a file could retain predictions. Changing primary could silently select a different peer. | Invalidate by parsed log identity, cancel stale work, and retain the selected comparison partner. |
| Medium | Empty computed point arrays hid logged points. Simultaneous operators shared one minute of exposure. Station calls appeared as operators. | Validate point coverage. Count each operator’s active minutes separately. Treat missing per-contact operators as unassigned. |
| Medium | A band filter could combine RUNs across an intervening band change. Peer survival evidence could include invalid or duplicate repeats. | Segment by radio before filtering. Use the same eligibility check for both logs. |
| Medium | Spot decay could appear without a rise or after the log ended. Exactly 30 minutes of silence stayed in one opening. | Require an observed return after a peak above baseline. Start a new window at 30 minutes. |
| Medium | Prediction sorting could become stale. UTC order could reverse at New Year. Invalid map coordinates and equinox shading could distort replay. | Recompute ordering after prediction, retain chronological sort keys, validate coordinates and test seasonal illumination. |
| Medium | A global filter banner described a different selection. Load reference could leave the loader hidden. | Show report-local filters, preserve global selection on return and show the actual loader. |
| Low | Changing controls lost focus. Modal names, sort announcements, paging focus and map labels were incomplete. Blank bands could be recommended. | Restore keyboard context and expose control state. Exclude empty bands from recommendations. |

## Verification

- Node gate passed with 141 tests and no failures. It also checked fixture hashes, release assets, dependency tree, scoped type and style checks, protected scoring, callsigns, session links and the existing regression scripts.
- The Rust proxy passed 27 tests and an offline release build. The proxy code is unchanged.
- The performance gate passed on the audit workspace. This gate exercises existing engine workloads, not a latency guarantee for the new reports.
- The complete desktop Chrome suite passed all 56 pages on 6.8.0. The advanced browser fixture exercised all eleven reports, design switches, filter restoration, drill-downs, and explicit prediction activation. Additional runs passed on tablet-sized Chrome and mobile-sized Firefox and WebKit.
- Offline Chrome with the 2026 CQWW CW logs of 3B9KW and FR/G3TXF reproduced 7,720,284 minus 2,149,221 = 5,571,063 at 15, 30 and 60 minutes. Call-and-band counts were 3,166 primary only, 1,363 shared and 537 reference only. Of the shared combinations, 187 had first contacts within ten minutes.
- Reproduce with `python3 scripts/verify.py node`, `python3 scripts/verify.py browser`, `python3 scripts/verify.py rust` and `python3 scripts/verify.py performance` after installing the repository prerequisites. The focused browser page is `tests/advanced-analysis-smoke.html`.

## Limits and rollback

RBN, cluster and SondaML checks used controlled responses. Live service availability,
prediction accuracy and physical Safari devices were outside the test coverage.
Signal comparisons depend on propagation, transmit power and receiver coverage.
The planner uses historical samples. The opening threshold is a heuristic.
Interactive advanced reports are excluded from static exports.
No user log is required for the automated browser fixture.

For rollback on a clean production checkout, identify the 6.8.0 release commit.
If it is still the tip, run `git revert --no-commit 6fd3410..HEAD` and
`git diff --cached --exit-code 6fd3410`. Commit the verified rollback and push
to `NTv5.4`. Check the published entry point and 6.7.0 assets. If further changes
have landed, revert only the 6.8.0 release, corrections and feature commits in
reverse order and rerun verification before pushing.
