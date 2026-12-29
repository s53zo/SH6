# RBN proxy

Source imported from the running Rust proxy on S50DXS (2026-11-05). Existing single-call `/rbn?call=...&days=...`, `/rbn/live` and `/health` remain supported.

## Batch archive API

`GET /rbn?calls=EF8R,CQ9A,PJ2T&days=20251129,20251130`

Public URL: `https://azure.s53m.com/cors/rbn?calls=EF8R,CQ9A&days=20251129`

Response: `{ "batchVersion": 1, "maxCalls": 32, "maxDays": 2, "maxSpots": 100000, "results": [...] }`.
The optional `ofUsOnly=1` query returns only spots of the requested stations, with `byUsIncluded:false`; ordinary requests still return both directions. Omitted by-station records do not consume the response budget. Each result has the existing single-call fields (`call`, `days`, totals, `ofUsSpots`, `byUsSpots`, errors and truncation flags) plus `baseCall`. Single and batch requests match the full operating callsign, including portable prefixes and suffixes. Receiver matching strips known trailing skimmer identifiers (`-#`, one- or two-digit suffixes, and `-U`). Batch responses advertise `exactCallsigns:true`. The per-call `baseCall` field is informational. Invalid calls/dates and oversized requests return HTTP 400. Duplicate calls/dates collapse.

Each date is decompressed/filtered once for all requested calls, under the existing archive-scan lock. The 100,000-record budget covers the complete batch, including both directions and dates. Counts continue after the budget is exhausted, and affected calls carry truncation flags. Missing days yield explicit per-call errors, never confirmed empty coverage. Live-day batches read the live shard once.

### Opportunity selection (filter version 1)

Use the same batch URL with `ofUsOnly=1&filterVersion=1`. The top-level integer `filterVersion: 1` acknowledges that the server applied this selection. A client connecting to an older server can receive a full batch without that field and apply the selection locally.

| Optional parameter | Meaning |
| --- | --- |
| `bands` | Per-callsign band lists, e.g. `S21FIA:15M;KL5DX:10M,15M`. URL-encode the value. Omitting a call from this list requests all its bands. Max 4,096 decoded bytes and 32 distinct bands per call. |
| `from`, `to` | Inclusive UTC epoch milliseconds, individually optional. |
| `txMode` | Contest transmit-mode family: `CW`, `SSB`, or `RTTY`. |

For example, the following queries the November 28–29, 2026 archives for two different band selections in a CW contest:

```sh
curl -G https://azure.s53m.com/cors/rbn \
  --data-urlencode 'calls=S21FIA,KL5DX' --data-urlencode 'days=20261128,20261129' \
  --data-urlencode 'ofUsOnly=1' --data-urlencode 'filterVersion=1' \
  --data-urlencode 'bands=S21FIA:15M;KL5DX:10M,15M' --data-urlencode 'txMode=CW'
```

Filtered results retain the ordinary spot fields. `total` and `totalOfUs` count spots of that station passing the selection before truncation, and `totalByUs` is zero. Each operating callsign keeps its own requested bands. The shared response quota applies to passing records across all requested aliases and days. Each result’s dates, errors and truncation flags describe only the requested selection. A client should cache empty coverage only for a complete response with the matching selection.

The service compares canonical wavelength band labels case-insensitively. It retains ambiguous or missing band metadata for the browser’s frequency inference. Mode comparison uses only `txMode`: phone aliases PH, PHONE, USB, LSB, AM and FM map to SSB, and RY maps to RTTY. Other unrecognized transmit modes, missing transmit modes and missing timestamps pass through for the client’s normal eligibility checks. Day reads and missing-day errors apply to both historical archives and the current UTC live shard.

## Complete daily ZIP

`GET /rbn?archive=20251129` streams the original RBN daily ZIP from the shared archive cache. The public URL is `https://azure.s53m.com/cors/rbn?archive=20251129`, where nginx adds CORS support. The ZIP includes the entire published day and retains the upstream CSV format.

Use a single past UTC date in `YYYYMMDD` format. Invalid dates return 400, current or future dates return 404, and upstream retrieval failures return 502. Clients should check the HTTP status before reading the ZIP.

## Historical scan queue

Single-call and batch queries share one active scan and two waiting places in arrival order. A waiting request has 15 seconds to start. A full queue or an expired wait returns HTTP 503 so SH6 can retry. The live feed and health checks bypass the scan queue.

## Build and stage

On the Linux host with the existing Rust toolchain/dependency cache:

```
cargo test --offline
cargo build --release --offline
RBN_PROXY_DISABLE_INGEST=1 RBN_PROXY_LISTEN=127.0.0.1:18095 target/release/rbn-proxy-rs
```

The production service is `rbn-proxy.service`, executable `/usr/local/lib/sh6/rbn-proxy`, source `/opt/SH6/rbn-proxy/rbn-proxy-rs/src/main.rs`. Back up executable and source before replacement. Stage with ingest disabled; compare batch payloads against single-call payloads before replacing the binary atomically and restarting the service. Check `/health`, the public batch URL, and `/rbn/live`. Restore the saved binary/source and restart to roll back. Never run a second ingest-enabled staging process.

Real historical comparison on 20251129: EF8R, CQ9A and PJ2T returned identical records/counts to three single calls; one batch took 2.183 seconds versus 6.132 seconds combined for the single calls (warm daily ZIP cache, one observation).

Deployment on 2026-11-05 passed public batch, existing live-feed, and SH6 ingestion checks. The pre-upgrade rollback copy is `/opt/SH6/rbn-proxy/backup-batch-20261105T130601Z` on S50DXS.

## Input validation

Single-call and batch queries use the same calendar validation. Either `date` or `days` accepts at most two distinct UTC dates since 1970. Repeated dates count once. Invalid tokens, malformed URL encoding and impossible calendar dates return 400 before admission. Missing or nonfinite numeric spot metadata is represented as JSON null.

## Partial-day coverage

Today's shard is read at a fixed byte length captured between appends. A missing shard reports a day error for single, ordinary batch and filtered history requests. Cursor polling still returns an empty page until the first live record arrives. A failed day contributes no rows, counts or quota usage. Other requested days remain available. Treat any per-day error as incomplete coverage and retry the affected day before caching it.

## Archive operations and cancellation

Run the proxy with `curl`, `unzip` and `rg` in PATH. The archive fixture test also uses `zip` and the deadline test uses `sleep`. Run `cargo test --locked --offline` with the locked crate cached. Tests use disposable local fixtures and do not require upstream access.

History requests share a 90-second archive work budget across queueing, cache lock acquisition, downloads, validation and both days of subprocess scans. The 15-second queue limit and separate HTTP write deadlines still apply. The queue checks for socket errors at least every 100 ms while waiting. The proxy stops and reaps owned processes on expiration, parser failure or socket error. A clean client write-side shutdown may still require a response. The proxy therefore does not interpret EOF alone as cancellation. A browser abort hidden by nginx can leave work running until the deadline. The single active scan permit remains held through the bounded JSON write to limit simultaneous large response buffers.

Downloads use a 3 GiB file limit, and the proxy streams the requested CSV member via `unzip -p` to check CRC, row structure, positive frequencies, dates and any reported row count. Empty archives, header-only exports, missing dated records, malformed rows and mismatched row counts fail verification. Historical 12-column and current 13-column rows are supported. Successful integrity checks are reused in memory by day, device, inode, change timestamp and size on the Unix host. Expect additional decompression on first access after restart. A failed transfer or check removes the temporary download. The finalizer requires a fresh validation pass with a matching upstream `(N rows)` footer before removing yesterday's shard. A legacy archive without a footer can be queried but will not trigger live deletion. Monitor retained files if the upstream format changes.

The listener admits up to 64 ordinary connection handlers. Two extra slots accept only `/health` when ordinary capacity is exhausted. They read headers for at most 500 ms and reject other routes with 503. If both probe slots are already occupied, further connections receive a best-effort 503 and close. This limit is independent of the smaller history queue. A single input record is limited to 4,096 bytes including the line ending. An oversized line fails the affected scan or causes telnet ingest to reconnect. If an accepted telnet line expands beyond this limit during serialization, the proxy logs an append error and skips that record before opening the shard. Ingestion continues with the next line.

## Live scan limits

Full live-day history reads check the request budget on buffer refills. A snapshot over 512 MiB reports a day error to avoid presenting a partial scan as complete. The separate `/rbn/live` polling endpoint scans up to 4 MiB or one second per page, finishing the current record before stopping. A page may be empty with `hasMore: true` when few spots match. Continue with the returned cursor until `hasMore` is false. Treat the cursor as opaque. The original `YYYYMMDD:offset` form remains valid. A lookback crossing multiple pages can now return `YYYYMMDD:offset:cutoffMs` so later pages still exclude old records.

## Persistent storage for the systemd deployment

The [storage drop-in](systemd/20-storage.conf) matches the configuration verified on 2026-12-29. It requires a base unit with the following settings and a systemd version supporting TemporaryFileSystem.

```ini
[Service]
StateDirectory=sh6-rbn
CacheDirectory=sh6-rbn
BindPaths=/var/lib/sh6-rbn:/tmp/rbn_live_rs /var/cache/sh6-rbn:/tmp/rbn_cache_rs
```

The service gets isolated temporary filesystems, with the two RBN directories mounted from persistent storage. Startup checks reject missing mounts. Without those mounts, an empty temporary filesystem smaller than the space reserve can block every archive download, even after cache eviction.

Before restarting an existing service, preserve live records from its current mount namespace and reconcile any overlapping dates with the disk copies. Install the drop-in at `/etc/systemd/system/rbn-proxy.service.d/20-storage.conf` and verify the unit before reloading systemd and restarting the proxy. Check the actual filesystems as root with the following command.

```sh
nsenter -t "$(systemctl show -p MainPID --value rbn-proxy)" -m -- df -h /tmp/rbn_cache_rs /tmp/rbn_live_rs
```

Both paths should show their intended persistent devices. Verify recent feed ingestion and inspect the errors array in a historical response, even when HTTP status is 200. Publishing the static site does not install or restart this service.
