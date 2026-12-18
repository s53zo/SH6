# SH6 log checking reports

Open **Quality & Review → UBN - Log checking report** in the sidebar. Choose a report file or paste the complete organizer text. With one log loaded, SH6 selects it automatically, including an ADIF uploaded from Start. With several logs loaded, select the matching slot. Choose Report / ADIF only to ignore loaded logs. A separate ADIF is optional. Change an attachment and analyse again to refresh the results. The report opens in the main report area. Leaving the report retains your current import in this tab. Clear all removes the attachments and results. The workspace does not write reports to SH6 storage, permalinks or exports.

## Reading the results

- The import form collapses after analysis. Expand it to load another report or clear the current one.
- The parser supports the sampled CQ WW, RRTC, WAG, WAE, UKEICC, UBA and UA9QCQ layouts. Organizer changes may need new fixtures. CQ error counts and full contact list lengths are checked when the report provides them. A matching count does not validate every field.
- Use the error tabs, operator menu and search together. Each page shows up to 1,000 errors. The operator menu appears when at least one error has an operator. Unassigned shows entries without an operator match. The table excludes credited uniques, reverse reports, separate multiplier losses and ordinary duplicates. One QSO can have multiple errors. Unmatched errors remain visible. QTCs have no operator attribution.
- The selected log is authoritative when present. ADIF metadata is joined on a unique same-minute match. Otherwise ADIF can supply the contacts directly. Full RRTC, UKEICC and UA9QCQ reports can supply contacts without a separate log.
- Matching requires call and band, plus mode when given. A unique match within two minutes is probable. Without a date only a unique same UTC minute is considered, also probable. Conflicts are left unattributed. DARC reports may omit dates and station identity, so check the log yourself.
- Matched contacts show the QSO number, operator and radio when available. Missing operator fields are never inferred from the station callsign.
- Add a format by registering its detector in parser.js and a reader in parsers/. Keep private samples outside the repository. Add invented examples to tests/ubn.test.mjs.

## Optional public links

UA9QCQ does not grant cross-origin access. Save the original page as HTML for offline analysis, or start the optional importer with Node 22.18+ from the repository root using `node server/ubn.mjs`. For a local preview serve SH6 on 127.0.0.1 with `python3 -m http.server 8765 --bind 127.0.0.1`. Run `node scripts/check-ubn-browser.cjs` with Chrome installed.

For production, the importer needs an HTTPS reverse proxy at azure.s53m.com/cors/ubn forwarding the exact path and query to 127.0.0.1 port 8766. Disable caching and query logging, rate-limit requests and preserve the Origin header. The service builds a fixed UA9QCQ request from four public identifiers, rejects redirects and limits response size and concurrency. The local-file and paste paths need no service.

Inspired by [LW5HR’s py-ubn](https://github.com/lw5hr/py-ubn). The SH6 readers are native JavaScript implementations based on organizer reports.
