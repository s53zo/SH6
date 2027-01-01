# Codex goal

Implement SH6 SCP.DB reporting on NTv2027, items 1–5, 8 and 9 only. Build validated, efficient local reference loading with generation/status, safe updater following provider guidance and a local SCP snapshot fallback. 1. Add filterable SCP callsign review with drilldowns, separate exact, base-only and missing evidence. 2. Rank possible corrections using similarity, activity, mode, family, source and available corroboration. 3. Show activity distribution by band, continent, country, UTC hour, operator, RUN/S&P and radio. 4. Compare distributions across logs. 5. Relate UBN errors and NILs to activity, rate and operator. 8. Show evidence for multiplier risk and missed opportunities. 9. Show evidence alongside reconstructed logs. Exclude standalone contest plausibility and log details popup (6 and 7). Preserve portable identity, local privacy, scoring, exports and links. Distinguish evidence from proof. Follow DESIGN.md and AGENTS.md. Test synthetic and realistic fixtures, offline failure, comparisons and responsive layouts. After coding commission several independent SWE auditors for correctness, security, performance and UX, fix confirmed issues and rerun checks. Document results and limitations. No deployment or push.

## Local operation

Run `python3 scripts/update-scp.py` from the repository root to prepare the optional static file. Serve the project with `python3 -m http.server 18743 --bind 127.0.0.1`. Local development prefers the generated file. Other hosts prefer the [ZRS endpoint](https://azure.s53m.com/cors/scp.json). Both try the other source on failure and show an unavailable status if neither works. SH6 no longer reads MASTER.DTA. The manual command and any future timer share a daily check marker next to the output. Use a single updater instance. To process an existing download offline, supply `--file PATH --sha256 DIGEST` using the SHA-256 from the [provider metadata](https://www.supercheckpartial.com/api/v1/files).

The updater follows the [SCP developer guidance](https://www.supercheckpartial.com/developers). It reads provider metadata, skips unchanged downloads, uses an identifying user agent and conditional requests, checks size and checksum, and validates SQLite integrity, fields and count before atomic replacement. It projects only the required fields into data/scp.json. Neither the database nor the projection is checked in. The digest identifies the original file. Browsers trust the serving origin for the projection and validate record shape and ranges. No local log is sent to SCP. The reference is loaded at startup. Retry from the data status panel if the request fails.

ZRS runs sh6-scp.timer hourly with a 24-hour upstream cooldown. The service validates in /var/lib/sh6-scp and publishes changed JSON atomically. Source and units are in /opt/SH6/scp on ZRS. All callsigns shows exact yearly appearance estimates and observed modes. Not in SCP.DB includes base-only and unlisted calls, with separate labels. The original not_in_master route remains valid. No log or scoring migration is involved.

## Report behavior

Under Quality & Review, SCP callsign review groups by exact call and log. Source listed means at least one source flag, including manual additions. Low activity means under 100 estimated sightings per year. Unknown flags do not trigger mismatch filters. Contest family matching is conservative and unsupported variants remain unclassified. Historical mode and contest flags cannot establish participation in a particular edition.

SCP activity distribution compares QSO counts or within-row percentages across loaded logs. Only exact matches receive a rate. Base only and Unknown have separate columns. The buckets are SH6 display choices. A reported zero has its own column. Counts open contributing contacts, and supported band, radio and period filters use SH6 report snapshots. The two interactive pages are excluded from static export like UBN. Existing score calculations and log data are unchanged.

Possible errors and SCP review suggest same-length single substitutions, preserving slash positions. Ranking uses logarithmic activity, source, mode and family flags, similar characters and candidate sightings in loaded logs or outgoing spots in the same UTC hour, band and mode as the sample QSO. No extra spot query is issued for review. These are review hints only. UBN adds station QSO volume for the matched UTC clock hour and activity for the reported callsign. Operator information needs an identifiable operator, such as a matching ADIF record. Multiplier Survival and Opportunities display historical activity without changing weights or confidence. The reconstructed log notice shows station history without validating inferred contacts.

## Independent review and evidence

Three read-only SWE reviews covered the updater and reference, UI lifecycle and report accuracy. Confirmed fixes included portable lookup crashes, station versus operator attribution, date and radio filters, cross-slot evidence, reconstructed log loading, corrupt projection recovery and blank export entries.

The January 1, 2027 snapshot contained 69,157 calls. The four public CQWW CW 2026 logs below accounted for 21,629 QSOs. Activity bins reconciled to every input log. Missing counts use distinct non-slash calls and the January 1 MASTER.DTA and SCP.DB snapshots.

| Station | QSOs | Missing from MASTER | Missing from SCP |
| --- | ---: | ---: | ---: |
| TK0C | 7,775 | 186 | 120 |
| 4O3A | 7,320 | 144 | 82 |
| 3B9KW | 4,614 | 205 | 91 |
| FR/G3TXF | 1,920 | 90 | 31 |

Reproduce the automated checks with `node --test tests/*.test.mjs`, `python3 tests/test_scp_update.py`, `npm run quality` and `SH6_TEST_URL=http://127.0.0.1:18743/ node scripts/check-browser-reports.cjs scp-smoke.html`. The new browser test uses a synthetic snapshot. It also passed with SH6_BROWSER set to firefox and webkit. Local Chrome layout checks used 375, 768 and 1440 pixel viewports, synthetic logs, a pasted NIL and simulated SCP failure. The public frontend, live spot availability and real Safari remain unverified. The ZRS endpoint was checked against the local snapshot after installation.

The full local run passed 216 Node tests, 2 Python updater tests, 61 Chrome browser pages and npm quality checks. The two SCP reports were also viewed in Classic and dark Minimalistic.

## SCP as the default reference

The January 1 follow-up removes the old callsign database from startup, worker transfers, log flags, suggestions and exports. The application joins SCP to the same exact calls used by All callsigns. No log or scoring recomputation is needed when the reference arrives. Missing entries alone do not increase the log hygiene severity. The reference does not change scoring, contact counts or callsign identity.

Three independent reviews covered loading and retry, comparison and virtualization, and callsign semantics. Fixes include preserving unfinished Log searches, updating Classic Main and previously analysed UBN results after retry, sorting missing dates safely, and recognizing a short base call in EA8/C4A. The browser test intercepts the SCP projection before startup and rejects legacy download attempts.

With the local snapshot blocked, Chrome fetched 69,157 calls from ZRS before log selection. The public TK0C CQWW CW 2026 log had 7,775 QSOs and 3,795 distinct calls. Of those, 3,657 matched exactly, 14 had only a listed base and 124 were unknown. The latter two groups account for the 138 rows in Not in SCP.DB. Chrome, Firefox and WebKit passed the updated SCP comparison test. Real Safari was not tested.
