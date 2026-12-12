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

On 2026-12-12, Safari 27.2 on macOS passed all five self-checking pages in a temporary loopback harness. After remote automation was enabled, SafariDriver ran the same pages directly in a 1440 × 1000 browser window. A content security policy blocked external connections. Only checked-in local fixtures were used.

The first SafariDriver run reported a session round-trip failure, then disconnected before the specific assertion could be recovered. Three consecutive full runs passed afterward, including two in the original order and one in a fresh automation session. The initial failure remains unexplained. In all three passes WebDriver switched to the restored app frame, focused Next and sent key-down and key-up actions. Slash focused the report search field, typing countries produced the exact query and Escape cleared it. These actions were separate from the navigation fixture's synthetic events.

For a repeat run with remote automation already enabled, let SafariDriver launch Safari. The existing ordinary Safari instance rejected automation sessions on this machine. No preference changes are part of the test.

## Playwright evidence

On the same machine, Chrome 159.0.8154.58, Firefox 153.0 and WebKit 26.5 each passed five checks across the three profiles, 45 page runs in total. The same saved-session fixture runs in the full browser suite. The first draft fetched the download URL asynchronously after the app had revoked it, which failed on WebKit. Capturing the Blob at URL creation avoids that timing dependency while checking the actual anchor's target.

Revert the browser harness commit to restore the previous runner and fixtures. These changes do not affect deployed app code or stored data.

## Propagation timing

A separate five-page Chrome stress run reproduced a timeout during the first upload. The fixture had used the presence of navigation as a signal that file handlers were bound. It now waits for `start_interactive`. Fifteen concurrent trials in three groups of five passed after this change.

Artificially delaying the propagation module exposed a second timing dependency. Completing background CQ enrichment redraws the active report. Removing the clicked button during import used to cancel the action even while the same Log was still open. Commit f7999f4 preserves the latest request for the active Log and unchanged files. With the lookup and import deliberately allowed to overlap, all fifteen Chrome trials passed with 0, 0.5, 1, 1.5 or 2 seconds of added delay. Leaving for Countries or replacing slot A during a held import each produced zero prediction requests.

The permanent fixture waits for background enrichment and triggers a redraw in the same JavaScript turn as the click. A separate fresh app instance tests cancellation by navigating away in that turn. Neither assertion needs a fixed network delay. Revert the propagation behavior and regression together if rolling back the change.

Chrome, Chromium, Firefox and WebKit passed the updated propagation page. Two temporary response mutations in Chrome proved the checks distinguish the failures. Removing the cancellation guard produced a request after leaving Log. Restoring the disconnected-button guard prevented the expected request after refresh. Both failed the page.
