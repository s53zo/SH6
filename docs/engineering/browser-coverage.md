# Browser coverage for 6.6

Run `npm ci` and `node_modules/.bin/playwright-core install firefox webkit` once. Install Google Chrome locally or use `chromium` with the corresponding Playwright installation. Start `python3 -m http.server 18879 --bind 127.0.0.1` from the repository root. In a second terminal run the following offline checks.

```sh
set -e
for browser in chrome firefox webkit
do
  for viewport in desktop tablet mobile
  do
    SH6_BROWSER=$browser SH6_VIEWPORT=$viewport node scripts/check-browser-reports.cjs --critical
  done
done
```

The default remains desktop Chrome and all smoke pages. Individual HTML basenames still select a subset. See [fixture preparation](browser-fixtures.md) for the full suite. The critical subset only uses checked-in fixtures. Exit 1 signals a failed check or invalid invocation. Exit 2 signals an incomplete run, including browser launch failures. Use `SH6_TEST_URL` to change the loopback origin.

| Page under tests/ | Coverage |
| --- | --- |
| slot-replacement-smoke.html | Upload, stale read, malformed replacement, cancel and drop into A or B |
| navigation-runtime-smoke.html | Search, focus via slash, Escape, report activation |
| report-log-drilldown-smoke.html | Station identities, linked counts, filtering, sorting and slot isolation |
| session-roundtrip-smoke.html | Save JSON, replace the log, restore via file input, check original text, filename and ordered calls |
| export-runtime-smoke.html | HTML, source download wiring, and EDI extension |

The Playwright runner also sends keyboard input to the restored app, focuses report search with slash, types a query and clears it with Escape. Desktop is 1440 × 1000. Tablet and mobile use touch-enabled contexts at 768 × 1024 and 375 × 812. Embedded upload, drilldown and session apps size to their container. These checks cover viewport behavior and programmatic interactions. They do not measure physical device performance, screen reader behavior or native file dialogs. Downloads are intercepted in memory.

## Safari

Run each HTML page listed above directly in Safari on the loopback server and check for PASS. Keep external requests blocked. To repeat the additional shortcut check manually, focus Next after the session page restores the log, press slash, type countries, and press Escape. Check that the search field received and cleared the text.

On 2026-12-12 Safari 27.2 passed all five self-checking pages on macOS. A temporary loopback page loaded them sequentially in 1440 × 1000 frames with a same-origin content security policy blocking external connections. Safari remote automation was disabled. No preferences were changed. Safari coverage includes the navigation fixture's synthetic keyboard events. The additional Playwright keyboard sequence is outside the Safari result.

## Playwright evidence

On the same machine, Chrome 159.0.8154.58, Firefox 153.0 and WebKit 26.5 each passed five checks across the three profiles, 45 page runs in total. The same saved-session fixture runs in the full browser suite. The first draft fetched the download URL asynchronously after the app had revoked it, which failed on WebKit. Capturing the Blob at URL creation avoids that timing dependency while checking the actual anchor's target.

Revert the browser harness commit to restore the previous runner and fixtures. These changes do not affect deployed app code or stored data.

## Propagation timing

A separate five-page Chrome stress run reproduced a timeout during the first upload. The fixture had used the presence of navigation as a signal that file handlers were bound. It now waits for `start_interactive`. Fifteen concurrent trials in three groups of five passed after this change.

Artificially delaying the propagation module during the test by up to two seconds exposed a second timing dependency. Completing background CQ enrichment redraws the active report. If that removes the clicked button during import, SH6 cancels the action and the user may have to click Show propagation again. The fixture now waits for the offline lookup to settle before activating propagation. All fifteen trials with a 0, 0.5, 1, 1.5 or 2 second added delay then passed. This isolates the prediction assertions while keeping the existing cancellation behavior. Revert the propagation fixture commit to restore its previous timing assumptions.
