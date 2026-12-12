# Offline operating-time reference checks

Run the following once from a clean checkout with Node 24. This is the only step that needs access to the public logs online.

```sh
node scripts/prepare-browser-fixtures.cjs
```

The script verifies the two CQWW CW 2025 files from [this archive revision](https://github.com/s53zo/Hamradio-Contest-logs-Archives/tree/da639b87e2a8aa31d235431f9826c0a1f4cd96a6/CQWW/cw/2025) against SHA-256 values pinned in the script. Only verified bytes replace each cached file. The default cache is `~/.cache/sh6/browser-fixtures`. To isolate runs, export `SH6_FIXTURE_CACHE` before both preparation and verification. Keep the cache outside the served checkout.

If you already have the archive, prepare offline with

```sh
SH6_ARCHIVE=../Hamradio-Contest-logs-Archives node scripts/prepare-browser-fixtures.cjs
```

An exported `SH6_ARCHIVE` also lets both tests read directly from the archive instead of the cache. It must contain `CQWW/cw/2025/ef8r.log` and `CQWW/cw/2025/cq9a.log` with original line endings. Unset it to use the prepared cache.

Run `node scripts/prepare-browser-fixtures.cjs --check` to verify local bytes without network access or writes. Both `node --test tests/operating-time-reference.test.mjs` and the [browser suite](verification.md) verify local bytes every run. Missing or changed bytes produce `INCOMPLETE` with the affected names and fail the check. The browser driver exits with code 2 before launch. Re-run preparation to repair the cache. Browser subsets that omit `operating-time-reference-ui-smoke.html` need no archive.

The driver defaults to installed Chrome. Set `SH6_BROWSER=chromium` for Playwright's installed Chromium. Output includes each page basename and elapsed milliseconds. Inspect a failing page locally to see full assertion details. The driver suppresses page contents and exception text in shared reports.
