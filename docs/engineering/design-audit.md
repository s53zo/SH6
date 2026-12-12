# SH6 6.7.0 design audit

Four independent engineering reviews covered the design changes from production
`c95a035` through `1855576` and the release candidate. Three reviewers examined
session handling, UI and accessibility, and dashboard calculations separately.
A fourth reviewed startup and failure handling after the first fixes.
This release targets the static site on `NTv5.4`. It excludes the separate
Advanced Analysis work and makes no server or storage schema changes.

## Findings and resolutions

| Area | Finding | Correction |
| --- | --- | --- |
| Log integrity | Compare could insert a sample into a real session. A delayed download could replace a later selection. | Empty comparisons open the loader. Automatic samples are confined to the loopback preview on port 18882. Slot tokens protect downloads and commits. |
| Selections | Old multiplier focus, page offsets or call filters could override dashboard selections. Cumulative clicks opened one bucket. | Reuse the report link reset path, clear stale call filters and select the whole cumulative interval. |
| Chart accuracy | UTC labels drifted by hours on phones. Small counts produced repeated ticks. Single-hour lines could hide secondary logs. The peak card opened a sliding rate calculation. | Anchor ticks to bucket centers, use integer increments, draw single points and open the UTC hour sheet. |
| Switching | Redrawing a non-Main report discarded table sorting and expanded controls. The dashboard retained log snapshots. | Keep the current report DOM outside Main and retain only the slot and time coordinates for clicks. |
| Navigation | The new header hid Prev and Next. Narrow screens focused a hidden search box and the icon removed its accessible name. | Move navigation controls into the sidebar, name the search field and open the drawer before focusing it. |
| Readability | Contrast was poor in parts of Start, Load, Operators, radio reports and continent cells. The propagation action lost its yellow highlight. | Pair text and background colors, darken light-theme accents and retain the action's original style. |
| Keyboard | Comparison settings inside the collapsed station report could not receive focus. | Normalize More controls around the complete dashboard, keeping settings outside the collapsed report. |
| Startup | A delayed stylesheet could leave a missing header during rendering. A failed asset or rejected history write could break startup. | Activate after the header exists, fall back to Classic on asset failure and make URL updates optional. |

## Verification

The final local `python3 scripts/verify.py` run passed all gates. It included
111 JavaScript tests, 27 Rust tests, 55 Chrome browser pages and six critical
workflows at each of three viewport sizes in both Firefox and WebKit (36 runs).
The fixture, dependency, quality, scoring, asset version and performance checks
passed. In a separate embedded Chrome check, the Suriname 15 m count opened
exactly PZ5DX and PZ5TW for the TK0C log.

- The new `tests/design-switcher-smoke.html` runs in the full browser suite and the critical workflow matrix. It checks Analytics startup, cumulative selection, switching without replacing the Countries table, column borders and an empty second log.
- The initial full run caught the propagation highlight and comparison focus regressions. The mobile shortcut check now starts on the visible drawer button when Next is hidden. The same keyboard and search assertions run after session restoration.
- In Chromium, WebKit and Firefox, the 7,775-contact TK0C log retained the 1,545-contact 15 m selection through design changes. The Countries table retained its dividers. The switcher fit a 375 px viewport. Chromium checks at 375 and 1440 px confirmed UTC label alignment.
- In Chromium, separately block the design module, block its CSS, delay the CSS or deny history updates. The landing screen and local TK0C upload worked in each case.

## Limits and rollback

These are targeted browser and code checks. WebKit automation does not cover
all Safari versions or physical devices. The map uses approximate DXCC coordinates.
The outer s53m.com page embeds the app, so the frame's design URL can differ from
the address bar. No permanent design preference is written to browser storage.

Classic is available immediately with `?design=classic`. For a full rollback,
on a clean production checkout with no later unrelated commits, run
`git revert --no-commit c95a035..HEAD`, confirm the staged tree matches
`c95a035` with `git diff --cached --exit-code c95a035`, commit and push to
`NTv5.4`. Verify the Pages build and the v6.6.1 asset URLs. If later changes
exist, revert only the design release commits and resolve conflicts first.
