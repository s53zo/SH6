# Changelog

Milestone-style history for SH6, based on reviewing diffs between version bump commits.

## v6.15.1 (2027-01-01)

- Load SCP.DB automatically at startup and retire MASTER.DTA from SH6.
- Show match type, estimated yearly appearances and modes in All callsigns. Keep the existing report link for Not in SCP.DB.
- Distinguish portable calls with only a listed base from unknown calls. Preserve Log searches and refresh UBN activity when the reference arrives.

## v6.15.0 (2027-01-01)

- Add SCP callsign review and activity comparisons with QSO drilldowns under Quality & Review.
- Show historical callsign evidence in Possible errors, UBN, multiplier reports and reconstructed log notices. Keep base-only matches separate.
- Load validated SCP data from ZRS with local and MASTER.DTA fallbacks.

## v6.14.2 (2026-12-29)

- Load QRZ operator photos through the same ZRS lookup API used for grid locators. Remove legacy photo cache entries and request fresh images when Operators opens.
- Distinguish missing photos from temporary service failures.

## v6.14.1 (2026-12-29)

- Show Unique DXCC separately from country multipliers in the dashboard and station report when the scorer provides country credits.
- Correct the RBN comparison status and show a retry action when archive requests fail or return incomplete data.
- Document the deployed RBN storage fix and include its systemd configuration.

## v6.14.0 (2026-12-25)

- Compare station activity, rates, multipliers and score differences on the dashboard. Switch stations on the map and explore countries.
- Pin frequently used reports, search with alternate report names and press Enter to open the first match.
- Preserve the Start accessibility fixes and GitHub-first archive downloads with jsDelivr fallback.

## v6.13.1 (2026-12-25)

- Keep GitHub as the first source for archive indexes and logs, with jsDelivr as the backup for archive search, log selection and Demo.
- Limit the wait for log response headers to six seconds per host and allow 30 seconds for the body. Avoid repeating exhausted worker downloads on the main thread.

## v6.13.0 (2026-12-25)

- Redesign Start and log selection in Classic, Analytics and Minimalistic. The new welcome page introduces local files, public archives and demo logs.
- Keep the four log choices together on phones, improve dark-mode contrast and keep keyboard focus visible when the guide advances.
- Explain that SH6 processes log files locally and may send callsigns to look up missing grid locators.

## v6.12.2 (2026-12-23)

- Identify reconstructed logs in archive results, the loader, report headers and comparison panels. Show a warning for each affected station in Contester and DXer modes, including restored sessions and shared archive links.
- Include reconstruction warnings in HTML and PDF reports. The exported Log section identifies only the station whose contacts it contains. Raw log downloads remain unchanged.
- Recognize downloaded Cabrillo logs by their generator metadata while ignoring marker text in ADIF comments.

## v6.12.1 (2026-12-20)

- In Geography → Countries, All and Unique now appear beside the country name.
- Choose Compare callsigns to see which callsigns appear in one log, both logs or either log for each country. Select a count to see the callsigns and QSO counts per log. The comparison follows the selected filters and preserves portable callsigns.

## v6.12.0 (2026-12-18)

- Add UBN - Log checking report under Quality & Review for CQ, RRTC, WAG, WAE, UKEICC, UBA and UA9QCQ reports.
- Match findings against a loaded log or optional ADIF and review errors by operator, band, radio and hour. Separate QTC errors, lost multipliers and reverse reports.
- Process files and pasted reports locally. Public UA9QCQ links require the optional importer.

## v6.11.6 (2026-12-16)

- Main shows the published result from X-PUBLISHED-SCORE separately from claimed and computed scores.

## v6.11.5 (2026-12-16)

- Distinguish published organizer results from claimed scores in archive comparisons.

## v6.11.4 (2026-12-16)

- Find competitors shows KVP results from VHFManager and lists the highest scores first. Searches survive loading, ambiguous editions require a choice and replacing the reference log cancels stale comparisons.
- 9A DX scoring uses the HRS single-band entry, the contest window and full ADIF exchanges.
- RBN retries busy dates separately and preserves available spots and totals when recovery is incomplete.

## v6.11.3 (2026-12-16)

- Open directly in Analytics or the design specified in the link, without flashing other layouts during startup.

## v6.11.2 (2026-12-15)

- Find competitors appears beside Log B, C and D after Log A loads. CQ results and archive comparisons target the selected slot.

## v6.11.1 (2026-12-15)

- Competitor coach and Main offer archive logs when CQ results are unavailable. Load a competitor directly into B, C or D, or browse all filters.
- Find competitors and Select competitors use the CQ coach first for supported contests. Start still provides direct access to the full archive.

## v6.11.0 (2026-12-15)

- Find competitors from a public archive edition and load up to four logs for comparison.
- Search contests, choose a year and round or band, and filter by the categories declared in that edition, callsign, location and score.
- Show claimed scores and category places before adjudication. Checklogs, entries requiring review and logs without a positive score remain available outside the ranking.

## v6.10.0 (2026-12-15)

- 9A DX scoring uses the contest date to select the 2024–2025 or 2026 onward multiplier rules.
- Score history, rates, multiplier targets and spot suggestions use the new contest rules.

## v6.9.3 (2026-12-14)

- Station RBN history retries capped multi-day requests one day at a time and keeps a warning if coverage remains incomplete.
- Rates & Time reports place Radio comparison after the report data.
- Common and Exclusive QSOs lists calls with at least three contacts in one log and none in the other below the band overview.

## v6.9.2 (2026-12-14)

- Start opens log selection even when the optional shortcuts script fails to load.
- RBN records without a raw identifier retain their canonical receiver suffix.
- Multiplier opportunities recognize explicit modes in cluster comments and match the scoring ledger's phone and HF band group keys.

## v6.9.1 (2026-12-14)

- Startup shows a recovery message when the analysis core is unavailable or outdated. Missing report controls no longer prevent unrelated reports from opening.
- RBN comparisons preserve distinct receiver identities through selection, zoom and export.
- California QSO Party reports explain duplicate multiplier credit using the scoring engine's policy.

## v6.9.0 (2026-12-14)

- Analytics adds collapsible UTC activity charts, keyboard navigation and station comparisons in the original blue palette.
- Updated report tables, charts and controls adapt to mobile screens and light or dark mode.
- Filter the all-band callsign table by shared or exclusive calls and see their proportions in a 100-square chart.
- SH6 serves the bundled Motion and Ola libraries locally and respects reduced-motion preferences.

## v6.8.4 (2026-12-14)

- Common and Exclusive QSOs now totals the band breakdown and combines all bands in a sortable callsign table with 1,000 rows per page.
- Filter the Interactive Propagation Replay Map by band beside the time slider while keeping the selected UTC time.
- Rename the score gap report to “Where Did I Lose the points?”.

## v6.8.3 (2026-12-13)

- The first ten visits now include a callsign prompt when you select Archive. Typing moves the guide to the next log without moving keyboard focus.

## v6.8.2 (2026-12-12)

- Hide Compare Insights in the sidebar, report search, comparison More menu and Previous/Next navigation. Keep the report available for saved references and exports.

## v6.8.1 (2026-12-12)

- Follow compact log selection prompts on the first ten page loads. The guide moves through up to four log sources. Keyboard users can explore the source tabs and open the file picker.
- Restore mobile navigation focus and prevent an older session from replacing a newer selection. Release unused comparison data after a failed restore.
- Correct ARRL DX mobile scoring, IARU 145 MHz EDI locator validation, RUN rates, RBN mode matching and opening delays.
- Validate encoded live RBN record sizes in proxy source. Running proxy deployments are separate.
- See the [day-wide audit](docs/engineering/daily-audit-2026-12-12.md) for all 92 reviewed commits, verification, limitations and rollback.

## v6.8.0 (2026-12-12)

- Open Advanced Test Analysis in Contester mode for eleven reports covering score gaps, shared and exclusive calls, openings, propagation replay, signal comparisons, band changes, RUNs, operators, multiplier repeats, planning and spot impact.
- Compare logs using report-local selections. Request RBN or cluster history when needed. Calculate SondaML samples on demand for the displayed opening windows.
- See the [independent audit](docs/engineering/advanced-analysis-audit.md) for corrected calculations, privacy safeguards, test coverage, limits and rollback.

## v6.7.0 (2026-12-12)

- Open in Analytics by default. Switch between Classic, Analytics and Minimalistic without reloading logs. Analytics and Minimalistic include light and dark themes and vertical table dividers.
- Explore QSO activity, bands, approximate contact locations and countries from Main. Expand Full station report for the original details.
- Keep sample auto-loading on the local design server. Compare logs opens the loader when a second log is needed.
- See the [design audit](docs/engineering/design-audit.md) for fixes, checks and rollback.

## v6.6.1 (2026-12-12)

- Size report columns to their contents, wrap long labels and keep sticky headings aligned when rows change height.

## v6.6.0 (2026-12-12, phase 2 release candidate)

### 6.4 engineering foundation

- Verify public fixtures, asset versions, scoring, JavaScript, Rust and browser behavior with the same local and CI checks. Share a type-checked page and worker contact projection.

### 6.5 report architecture

- Render Countries, Continents and zones from scoped inputs. Keep contact selections and exports aligned when comparing stations.
- Fix Field Map selections with lowercase or inferred locators and Rates selections in unordered or radio-filtered logs. Preserve an explicit propagation request during a refresh of the current log.

### 6.6 scale and verification

- Reduce repeated grid batching, calendar scans and synchronous persistence work. Split large independent worker results to improve responsiveness.
- Correct ARRL DX, ARRL 10 m and IARU Region 1 145 MHz estimates for the documented cases. See [the implementation register](docs/engineering/phase-2-progress.md) for rule sources, measured changes, browser results and rollback.

## v6.3.76 (2026-12-12, engineering branch)

- Validate session contents and analyze replacements before switching logs. Protect original archive entries and keep local file metadata out of analytics events.
- Use exchanged IARU HF zones when unambiguous. Recalculate geography after reference changes, respect ADIF lengths and UTC dates, and apply the DXer duplicate window chronologically.
- Keep report filters independent across stations, sort virtual callsign tables and render visible rows in large comparisons. Skip unchanged lookup recalculations.
- Protect spreadsheet text cells. Verify optional library downloads and allow recovery from failed initialization.
- Isolate cached RBN results. Validate archive data before retiring live records, bound scan work and report missing days to consumers.

For measured tradeoffs, changed example scores and separate proxy rollout requirements, see the [engineering review](docs/engineering/README.md).

## v6.3.75 (2026-12-11)

- Open the matching contacts from worked-country, continent, zone, and other report counts, including rows revealed by scrolling.
- Carry the selected station and cell filters into the Log when comparing entries. Unique callsign counts open the corresponding station list.

## v6.3.74 (2026-12-11)

- Keep portable receiver callsigns in RBN results and retain skimmer labels for display.
- Use the archive index's stored log path when opening a search result.

## v6.3.73 (2026-12-11)

- Find portable callsigns across archive entries that use slashes, underscores, or hyphens.
- Match the full operating callsign in RBN station reports, comparisons, and filtered opportunity checks.

## v6.3.72 (2026-12-05)

- Request RBN evidence for the bands, contest interval and transmit mode relevant to each opportunity. Keep broad archive lookups available to other reports.
- Use indexed QSO times to match spots to nearby activity in the reference log.

## v6.3.71 (2026-12-05)

- Name the station ahead on each band, show QSO counts per entrant, and explain opportunity confidence, ties, and operating span.
- Check every candidate callsign with **Add RBN checks**. Show progress and reuse completed checks when retrying incomplete coverage.

## v6.3.70 (2026-12-05)

- Show peak modeled reception for eligible DXCC opportunities at the selected reference station, with observation details and labeled CTY location estimates.
- Filter opportunities by contest band and mode before aggregation. Remove the cumulative-credit table and hourly evidence display from the opportunity report.

## v6.3.69 (2026-12-05)

- In two-log comparisons, show reception at each log owner and at the other entrant for the same QSO. Each percentage opens the corresponding receiver’s prediction.
- Move Show propagation to the upper right of the Log view and display prediction progress alongside the other data sources.

## v6.3.68 (2026-12-05)

- Add optional SondaML reception percentages as the last Log column, with directional predictions and weather details. Process up to 1,000 paths per request and retry rate-limited batches.
- Show CQ zone, ITU zone and grid columns according to the contest exchange.

## v6.3.67 (2026-12-04)

- Use the logged CQ zone for zone reports and multiplier scoring. CQ WW logs supply the zone in the received exchange. When the log has no valid zone, SH6 uses the CTY lookup.
- Show the logged and CTY zones side by side in Possible errors, including for callsigns worked by both stations in a comparison.
- Use the same resolved CQ zone for CQ WW Multi-Single multiplier eligibility and scoring.

## v6.3.66 (2026-12-04)

- Choose Joined or Separate when comparing multiplier, hourly QSO and points, band, country, continent, frequency, and RBN signal charts. SH6 remembers the chart layout.
- Compare multiplier rates by metric and cumulative credits by band or multiplier type, with contest-day axes for comparisons across years.
- Show DXCC prefixes in the worked-multiplier table. Hover over a prefix for the country name.
- The RBN signal comparison includes skimmers heard by any loaded station. Separate plot image filenames identify the station and log slot.

## v6.3.65 (2026-12-03)

- Retry failed external data loads from the status panel. SH6 refreshes affected reports when the data arrives and reuses successful spot lookups.
- Show which source needs a retry when cluster and RBN coverage differ in Log integrity review. Preserve each log’s operating-style spot evidence during recalculation and respect server-requested retry delays.
- Offer the WRTC scoring chooser when a newly selected entry category makes the loaded log eligible.

## v6.3.64 (2026-12-01)

- Ask for the entry category when a log leaves it unspecified. None keeps it unspecified. Sessions and permalinks retain the choice for each log.
- Check CQ WW Multi-Two band changes in N1MM ADIF exports using logged Run 1 / Run 2 assignments. The audit uses second-resolution timestamps when the evidence supports them and flags ambiguous ordering.

## v6.3.63 (2026-11-29)

- Browse exported HTML one report at a time with the SH6 report menu, report search, and Previous and Next links. The selected reports travel together in one file that opens offline.

## v6.3.62 (2026-11-29)

- Show active filters and a Clear filters button across reports, including the saved UTC range.
- Offer filtered and full-data permalinks when filters are active. Sharing full data preserves the current view.
- Restore saved filters when a permalink requires the operator to upload a local log.

## v6.3.61 (2026-11-28)

- Show compatible logs together on the hourly multiplier chart. Each station’s hour sheet shows new credits by band, the hourly total, and the running total.
- Link hour-sheet counts to the original UTC hour and band, and worked multipliers to the QSO that earned the credit.
- Keep empty selections out of hourly comparisons and refresh the cross-edition RBN chart when a filter hides a station.

## v6.3.60 (2026-11-28)

- Align multiplier charts and the RBN signal overlay by contest day and UTC time when comparing different editions. The RBN legend identifies each edition.
- Add a worked-multiplier table to the hourly overview for multi-log comparisons, with one station per column and separate rows for each multiplier type and scoring scope.
- Skip the gap between contest editions in the QSO and points minute grids, Compare Insights timeline, and spot display ranges.

## v6.3.59 (2026-11-22)

- Add the SH6 author’s fair-play statement and a link to the CQ WW statement in the Start page’s Privacy and Fair play box.
- Bump application and cache references to v6.3.59.

## v6.3.58 (2026-11-10)

- Show hourly QSO totals on operating-style timeline buttons, such as “150 QSO”, using the existing Qs by hour data. Keep hourly log navigation and widen the buttons and aligned ruler spacing.
- Bump application/cache references to v6.3.58.

## v6.3.57 (2026-11-08)

- Fix blank, unselectable archive results when entries with and without subcontest metadata share an event. Use a consistent tree structure for every row, including legacy and reconstructed entries.
- Restore the selectable S57Q ZRS November 2018 log and cover mixed metadata groups with leaf-count, filename, path, and band checks.
- Prevent missing archive years from becoming a false year `0`, omit rows without a usable path, and keep indented archive buttons within their container with wrapping labels.
- Bump application/cache references to v6.3.57.

## v6.3.56 (2026-11-05)

- Add JPG and PNG downloads beside each hourly operating-style timeline, including full UTC hours, legend, station/contest details and analysis settings on a white background.

- Add a separate chronological review note for eligible off-RUN multiplier contacts with no matching recent Cluster/RBN observation, only after complete successful source loading. Keep uncertain same-minute observations and on-RUN contacts out of the note; retain QSO jumps and avoid fraud or CQ-absence claims.

- Link rapid-sequence counterpart callsigns to an isolated SH6 archive analysis in a new tab using compressed v3 permalinks. Resolve exact event/source metadata without downloading logs or expanding off-RUN availability checks; omit links for unavailable or ambiguous sources.

- Simplify off-RUN spot review to chronological rows without multiplier credits or frequency offsets. Automatically check counterpart shards after complete spot loading, and move the three-column counterpart availability table and retry action to the page bottom. Clarify that older spots and recent matches do not establish an assistance breach.

- Recover count-limited RBN batches by automatically splitting affected calls and, when needed, dates. Request only spots of multiplier stations so their skimmer reports cannot exhaust the response limit; keep directional caches separate and merge large arrays safely. Preserve complete responses, bound retry depth, and show explicit station/source errors with loading details when coverage still cannot be completed.
- Fix EF8R CQWW CW 2025 review coverage: verify all 54 source checks complete for 69 off-RUN credited contacts across 52 stations. Add adaptive retry, direction-aware cache and large-array regressions; advance application/cache references to v6.3.56.

## v6.3.55 (2026-11-05)

- Add a backward-compatible RBN proxy batch API and integrity ingestion: query up to 32 calls over two UTC dates per request, scan each date once, reuse per-call cache entries and preserve per-call coverage/truncation. Version the proxy source, tests and deployment/rollback notes.

- Share successful cluster-file and RBN-response caches between spot reports and integrity review. Reuse covered RBN date subsets and in-flight requests; fetch missing stations/dates, bound memory and keep failed/partial requests retryable. Clarify cache reuse in the loading message.

- Load entrant Spots/RBN before RUN/S&P classification, then multiplier spot history before calculating integrity results. Show a Please wait message; withhold results and dependent actions on loading, cancellation or incomplete coverage, with explicit retry. Add staged-loading, anchor, failure and retry regressions.
- Exclude on-RUN multiplier callers from spot-timing review using operating-style inference informed by loaded entrant Spots/RBN. Check only off-RUN contacts with reliable frequencies and report excluded/uncertain counts. Use the same selection for counterpart shard lookups so RUN-only stations are not checked.
- Prevent browser regression tests from saving HTML exports and session JSON files in Downloads; normal application downloads are unchanged.
- Advance application, worker and cache references to v6.3.55.

## v6.3.54 (2026-11-05)

- Batch counterpart callsigns by archive shard, fetch each required shard once (including concurrent requests), and query calls together with bounded SQLite parameter batches. Reuse complete results; preserve portable aliases, cancellation and partial failures.
- Throttle shard progress rendering and remove per-callsign report rerenders. Show integrity Cluster/RBN loading and coverage in the main data-status area.
- Make the counterpart shard action prominent and explain why the index check is needed, without downloading counterpart logs. Add batch performance/caching/failure tests and full-app status/button checks; advance application/cache references to v6.3.54.

## v6.3.53 (2026-11-05)

- Check counterpart availability using shard metadata only. A matching submitted or reconstructed entry passes without downloading or parsing the counterpart log; do not claim verified activity counts from index presence.
- Preserve exact event/mode matching and distinguish missing entries from failed or ambiguous lookups. Keep independent spot-history downloads and multiplier timing unchanged.
- Add no-download assertions to model and full-app tests; advance application/cache references to v6.3.53.

## v6.3.52 (2026-11-05)

- Add a separate counterpart-activity check for all credited multiplier stations, including those outside rapid multiband sequences. Submitted or reconstructed logs with at least five unique worked callsigns pass this check; smaller logs show limited activity and missing matching logs are marked for review.
- Keep download failures, incomplete lookup and ambiguous events unassessed rather than labelling their logs missing. Duplicate contacts do not increase unique-callsign counts; OK applies only to the activity threshold.
- Add model and full-app threshold/standalone-multiplier coverage; advance application/cache references to v6.3.52.

## v6.3.51 (2026-11-05)

- Automatically load cluster/RBN history and calculate multiplier timing when Log integrity review opens. Reuse loaded history across rerenders, refresh for changed log/scoring contexts and avoid automatic retry loops after cancellation or source failures.
- Hide multiplier rows without matching spots while preserving all-contact denominators and explicit incomplete-coverage warnings. Keep retry/recalculate and cancel controls available.
- Add full-app automatic-load, cache-reuse and hidden-unmatched regressions; advance application/cache references to v6.3.51.

## v6.3.50 (2026-11-05)

- Add multiplier-after-spot analysis to Log integrity review: load cluster/RBN history for worked multiplier stations, then display source times, delay intervals, frequency differences and original-QSO navigation across all credited multipliers.
- Show source-query coverage, missing days, truncated responses, cancellation and rate limits explicitly; use a configurable recent-spot window and preserve same-minute uncertainty. Correlation is not labelled proof of assistance.
- Add source/model and full-app correlation regressions; retain existing integrity, scoring, export and navigation checks. Advance application/cache references to v6.3.50.

## v6.3.49 (2026-11-05)

- Escape all counterpart-derived discrepancy text and test the full archive-to-report path with hostile exchange content.
- Match reciprocal records one-to-one across cases, compare both exchange directions, normalize supported numeric exchanges and distinguish ambiguity or missing matches from conflicts. Prevent reconstructed-source circular corroboration and unknown-lineage review escalation.
- Accept compatible single-mode counterparts in Mixed events and pass source archive event metadata into selection. Canonicalize both scoring inputs and invalidate impacts on scoring-context changes.
- Fix nested-table sorting; preserve analysis settings in exports; bound on-screen timeline rows while retaining complete static exports. Add full-app coverage for seasonal selection, stale scores, sorting and production HTML export beyond 100 records. Advance application/cache references to v6.3.49.

## v6.3.48 (2026-11-05)

- Add Quality & Review → Log integrity review for grouped rapid multiband contact sequences, submitted/reconstructed counterpart activity, provenance-aware independent reporting and contact concentration.
- Add bounded archive evidence retrieval with explicit unavailable/partial/error states, reciprocal-contact review, source-QSO navigation and expanded static exports.
- Offer hypothetical score removal through unchanged scoring machinery, preserving QTCs and recalculating replacement multiplier/duplicate credit. Add model and full-app tests and advance application/cache references to v6.3.48.


## v6.3.47 (2026-11-03)

- Hide sent and received exchange columns independently in the single-log Log report when the entire loaded log contains no meaningful exchange for that direction. Blank, whitespace-only, and standalone hyphen values count as absent; zero, serial numbers, locators, and multi-token exchanges remain visible.
- Keep visibility stable across filters and pagination, with matching headers, rendered rows, and virtual-table colspans. Preserve comparison column selection, signal reports, raw log content, mode interpretation, sorting, and export behavior.
- Add regression coverage using the 4Z4UO RSGB example plus sent-only, received-only, zero, serial, locator, pagination, filtering, and alignment cases. Bump application/cache references to v6.3.47.


## v6.3.46 (2026-10-29)

- Add edition-aware Operating rules audits for CQWW RTTY and CQ WPX RTTY M/S and M/2 (2007–2026), ARRL DX CW/SSB M/S and M/2 (2012–2026), and verified EUHFC all-band single-op editions.
- Apply historical limits, including ARRL M/S six changes through 2021 and ten from 2022, plus the published WPX RTTY 2011 M/2 ten-change exception. Count EUHFC Mixed band/mode changes together; exempt the actual Unlimited category and leave cancelled/unverified editions unchecked.
- Expand the official annual source inventory to 120 editions and add year-by-year model and full-app browser coverage. Preserve scoring, source contacts, existing CQWW/WPX checks and log-context navigation. Advance application/cache references to v6.3.46.

## v6.3.45 (2026-10-29)

- Extend archived CW/SSB operating audits to CQWW M/S 2000–2026, CQWW M/2 2002–2026, WPX M/S 2009–2026 and WPX M/2 2003–2026, with the actual edition's source links and an annual verification inventory.
- Apply the historical WPX M/S ten-minute RUN/MULT rule in 2009, with station-wide prefix eligibility; switch to the ten-change station-wide hourly rule from 2010. Preserve uncertain evidence and prevent used prefixes from creating phantom clocks.
- Add every-supported-year model checks and historical full-app regressions; retain explicit not-checked states outside verified coverage. Bump application/cache references to v6.3.45.

## v6.3.44 (2026-10-29)

- Release the reviewed operating-rules audit together with the formula-evaluation and source-status security fixes.
- Advance application and cache references to v6.3.44 after validating the combined commits.

## v6.3.43 (2026-10-29)

- Extend Operating rules audit to verified 2026 CQWW CW/SSB M/S and M/2 plus CQ WPX CW/SSB M/S and M/2, retaining the legacy report ID and CQWW residence protections.
- Add per-signal 8-change and station-wide 10-change UTC clock-hour counters, source-linked band sequences, at-limit/over-limit states and conservative minimum counts for ambiguous evidence.
- Preserve full-log filter independence, comparisons, ±15-minute navigation, sessions and static exports without changing scoring or QSO classifications; add independent model, browser and review coverage.
- Separate source-backed profiles, evidence validation, counting and presentation; bump application/cache references to v6.3.43.

## v6.3.42 (2026-10-27)

- Fix multiplier-clock starts: only established new-multiplier contacts can create a MULT band period. Keep questionable assignments as eligibility concerns without falsely flagging later contacts, including S53M’s V26B at 01:44.
- Remove speculative same-minute band-order and inferred RUN/MULT overlap messages from audit findings; retain conservative internal timing handling. Make finding evidence and QSO buttons open the selected log’s ±15-minute context across bands and signal IDs.
- Add a conditional CQWW M/S rules audit under Quality & Review, with independent functional-signal timing checks, multiplier eligibility concerns, bracketed lock lanes and exact-QSO drilldowns. Initial rules coverage is 2026; unsupported editions and incomplete evidence are explicitly not certified.
- Preserve full-log audit context across display filters, comparison slots and static exports without changing scoring or QSO classifications.
- Add model and browser regressions for category gating, clock boundaries, uncertain evidence and QSO navigation; bump application/cache references to v6.3.42.

## v6.3.41 (2026-10-26)

- Replace mixed operating-time buckets with five exclusive activity categories: RUN only, RUN + INBAND S&P, RUN + off-band S&P, RUN + both S&P types, and S&P only. Keep uncertain time and station inactivity separate.
- Apply categories to station and per-band minute tables, chronological timelines, Break time, comparison reports and CSV/HTML exports. Keep per-QSO classifications and contest scoring unchanged.
- Clarify minute-based combinations and category QSO/rate denominators; retain dual RUN as a subset of RUN only without changing detection criteria.
- Add category-combination, uncertainty, accounting, timeline-color and export checks; bump application/cache references to v6.3.41.

## v6.3.40 (2026-10-05)

- Follow-up review: version the virtual-table module import to invalidate cached scrolling code, and keep the inferred qualifier visible on QSO classifications by band.
- Keep virtualized table rows consistent with spacer heights, preventing blank gaps while scrolling compact reports.
- Show QSO classifications by band as an always-visible table above the operating-time minutes overview, including comparison reports and exports.
- Restrict 2BSIQ terminology and explanations to single-op logs; use Dual RUN for multi-op logs and recognize M/S category notation.
- Add compact-table scrolling and visible-table ordering regressions; bump application/cache references to v6.3.40.

## v6.3.39 (2026-10-05)

- Remove Compare Workspace bars and repeated score/multiplier banners throughout reports; keep log panels and move comparison settings into collapsed bottom More sections.
- Reduce duplicate introductions and workflow prose; relocate supporting methods and definitions in operating-style, radio, QTC, multiplier, Spots/RBN and comparison-insight reports. Keep active context, estimates, errors and coverage limitations visible.
- Preserve comparison-setting focus and open More state during same-report updates; retain sessions, perspectives, time locks and permalink compatibility.
- Clean static exports: expand useful More content, remove inert comparison controls and empty disclosures, and retain external supporting references.
- Add full report/tab/viewport/conditional-state audits and disclosure/accessibility regressions; bump application/cache references to v6.3.39.

## v6.3.38 (2026-10-05)

- Simplify RUN vs S&P vs INBAND: remove the dual-RUN sessions section and QSO audit tables from single-log, comparison and static reports; retain QSO classifications by band.
- Keep operating-style time summaries, chronological outlined timelines with minute markers, and Possible 2BSIQ as a RUN subset. Detection and CSV evidence remain available without changing scoring or QSO classification.
- Add report-cleanup regression checks and bump application/cache references to v6.3.38.

## v6.3.37 (2026-10-05)

- Group nearby qualifying dual-RUN segments into sessions across RUN-only transitions within the activity-gap limit, retaining band-pair evidence and separate detected minutes versus session span.
- Show Possible 2BSIQ / Dual RUN as an explicit subset of RUN in station and per-band time tables, Break time, hourly stacked bars and CSV exports. Transition minutes are not credited as dual RUN; rates and overlapping sessions avoid double-counting.
- Add session-grouping, transition, overlapping-band, subset-accounting and reference-log regression checks; bump runtime and cache references to v6.3.37.
- Replace category-grouped hourly bars with chronological, outlined activity blocks, minute/5-minute grid lines and UTC interval tooltips. Partial hours retain their true positions.

## v6.3.36 (2026-10-05)

- Bump the application version and runtime/test cache references to v6.3.36.
- Retain separate dual-RUN evidence periods for different band pairs; no detection or scoring rules changed.

## v6.3.35 (2026-10-05)

- Add estimated operating-style minutes to Break time and RUN vs S&P vs INBAND, with a shared 1–15 minute maximum-activity-gap slider (default 5), exclusive station-time accounting, overlapping per-band minutes, rates and hourly stacked bars.
- Identify sustained dual-band RUN periods; label single-op evidence Possible 2BSIQ, multi-op evidence Dual RUN, and expose unknown categories. Radio IDs support the analysis but distinct IDs are not required.
- Preserve existing QSO classifications and contest scoring; include QTC activity in station break accounting without inventing an operating style.
- Support up to four comparison panels, time-period QSO drilldowns, CSV and static HTML/PDF report content, and backward-compatible session, perspective and permalink settings.
- Add synthetic, full-app and read-only EF8R/CQ9A reference-log validation. Document estimation rules, thresholds and limitations in docs/operating-style-time.md.
- Bump runtime and cache references to v6.3.35.

## v6.3.34 (2026-09-27)

- Find portable archive calls using either slash or filename underscore notation, so `YU/S55OO` finds the indexed `YU_S55OO.log` entry.
- Query the corresponding shards, deduplicate results by archive path, and retry failed aliases without caching incomplete results. Ordinary callsigns retain a single-shard lookup.
- Treat slash and underscore representations equally when matching competitor history filenames.
- Add archive-client regression coverage for aliases, shard routing, deduplication, caching, and retry behavior.

## v6.3.33 (2026-09-18)

- Report CQ API enrichment as `partial` instead of `OK` when score/history data is usable but one or more record-scope lookups fail.
- Keep successful CQ score data visible, show the failed scopes and API error in the status tooltip, and suppress the green source checkmark for partial responses.
- Add regression coverage for partial CQ API results and bump application and cache references to `v6.3.33`.

## v6.3.32 (2026-09-18)

- Fix the dynamically rendered `Demo log` button on empty report pages by delegating the action through the load-panel runtime instead of binding only buttons present during startup.
- Add browser regression coverage for Demo buttons inserted after startup and verify the full empty-LOG-to-loaded-demo workflow.
- Bump application and cache references to `v6.3.32`.

## v6.3.31 (2026-09-18)

- Add versioned `v3.` permalinks using explicitly indexed positional JSON, synchronous raw DEFLATE, and unpadded Base64URL while retaining legacy and `v2.` restoration.
- Generate both `v2` and `v3` states and use `v3` only when it is shorter; the supplied mixed four-log state falls from 505 to 181 characters (64.2%).
- Preserve all current session filters, report settings, slots, scoring overrides, Unicode, zero/false/null/empty values, and four-slot behavior without placing uploaded raw log content in URLs.
- Bound Base64URL, compressed and decompressed sizes, nesting, collections, strings, nodes, and slots; malformed links fail safely with a non-blocking notice.
- Vendor the 8.9 KB raw-DEFLATE subset of fflate 0.8.3 under MIT for synchronous, offline operation and add compatibility, corruption, decompression-limit, deterministic round-trip, and size/performance diagnostics.
- Complete three independent codec, security, and browser-integration reviews; fail closed on malformed tuple types/lengths and unknown future compact fields, retain explicit-null multiplier settings, and cover full-app restore/copy/error paths.
- Document the wire schema, evolution rules, safety policy, backward compatibility, dependency, CBOR/MessagePack tradeoff, and representative results.
- Bump application and cache references to `v6.3.31`.

## v6.3.30 (2026-09-15)

- Add Multipliers at Rates & Time position 11 with six wrapping, keyboard-accessible tabs: Hourly, Rate, Cumulative, Band & type, Timeline, and Efficiency. Compare up to four logs with one panel per log.
- Use bar charts with rolling-window-width rate bars; show Rolling window only in Rate. Keep a shared Y slider and Reset Y, ignoring retired X zoom/position settings.
- Remove the experimental strategy and missing-time views at user request; previously saved selections fall back to hourly. Keep missing-time exclusion safeguards and the underlying analytical helpers.
- Preserve full-log first-credit attribution through filters and exact QSO drilldowns; distinguish raw credits, weighted totals, and multiplier-bearing QSOs.
- Add scorer-consistent historical replay for hourly and operating-efficiency score growth, with explicit formula limitations and order-dependent event attribution. Preserve the existing contest rules and final scores.
- Preserve settings in sessions and perspectives; add complete CSV/static HTML/PDF exports, responsive controls, keyboard-focus restoration, and bounded charts/tables.
- Add synthetic formula, browser, export, performance, and protected-scoring coverage plus read-only archive validation and three independent SWE review lanes. Existing contest scoring rules/results are unchanged; bundled heuristic scoring and the non-Russian RDA credit discrepancy are disclosed.
- Final independent release review: retain the last rolling-rate window in long logs, align comparison axes to shared bar extents, retain selected-tab headings in static exports, and pin the pre-release bundle-scoring regression baseline.
- Bump application and cache references to `v6.3.30`.

## v6.3.29 (2026-09-07)
- EDI review hardening: retain overflow diagnostics, reject oversized EDI uploads, bound parser lines/records/remarks/warnings, and avoid returning duplicated source text and full header metadata in worker results.
- EDI correctness: keep PBand as a band designation without fabricating exact frequencies, preserve original bytes through saved sessions and durable autosave metadata, and retain source duplicate flags separately.
- Independent SWE review: address parser correctness, memory, security, persistence, and regression coverage findings from multiple review lanes.
- Version bump to `v6.3.29` and refresh cache-busting references after integrating upstream v6.3.28 radio and archive updates.

## v6.3.28 (2026-09-03)
- Promote Cabrillo/ADIF/CBF transmitter identifiers to `q.txId` while preserving `raw.TX_ID`, raw QSO lines, worker propagation, session state, and existing NAQP/RAC scoring behavior.
- Add an unobtrusive global Radio filter and per-Log Radio filtering; Radio is the final standard and compare Log column and missing values remain explicit.
- Add per-radio context to existing analytical views plus Radio timeline, Radio coordination, Possible radio handoffs, Transmitter-rule audit, and Band-pair heatmap reports.
- Add reusable completeness, workload, activity, idle-gap, multiplier, collision, and M/2 single-ID diagnostics; archived MB5Q is correctly Suspicious while MB5O/MB4G/MB1T are Complete.
- Add radio regression coverage and documentation without modifying archive logs or protected contest scoring rules.
- Harden Cabrillo parsing so omitted IDs do not consume exchanges, preserve RAC multi-single 0/1 enforcement, and recognize N1MM ADIF radio numbers.
- Replace nested compare rendering with one panel per log, add visual timeline lanes and aligned radio series, collapse optional existing-report splits, and make coordination/audit CSV exports report-specific.
- Keep Radio reports and CSV exports aligned with active band/time filters, use shared UTC and intensity scales in timeline comparisons, preserve explicit gaps in rate charts, and explain heterogeneous heatmap fallbacks.
- Improve Radio accessibility with semantic tables, visible band legends, keyboard-focusable lane summaries, synchronized filter controls, and expanded Radio details in HTML/PDF exports.
- Attribute spot/RBN matches and transmitter IDs from the same nearest QSO, count multiple multiplier credits correctly, and make possible-handoff detection near-linear while excluding simultaneous or ordinary alternating activity.

## v6.3.27 (2026-09-01)
- Render TTC-SPCWC archive entries by weekly round date instead of collapsing them into seasonal mode groups.
- Add TTC-SPCWC weekly archive-tree regression coverage alongside OK1WC Memorial.

## v6.3.26 (2026-07-17)
- Remove the false `(unspecified)` archive level from mode-only paths such as `WAE/CW/2025` and `CQWW/SSB/2025`.
- Preserve mode and detail labels from archive paths when optional shard metadata is absent.
- Add WAE CW, SSB, and RTTY archive-tree regression coverage while retaining ARRL, DARC, URE, 9A HRS, weekly-contest, and reconstructed-log grouping.

## v6.3.25 (2026-07-16)
- Limit the Multiplier Opportunities band/mode breakdown to bands used for QSOs by a compatible loaded log.
- Condense the opportunity table to decision-relevant columns while retaining full scoring and evidence diagnostics in the drilldown and CSV exports.
- Show canonical DXCC prefixes for country multipliers and preserve native identifiers for zone, WPX, HQ, and exchange multipliers.
- Remove Group, Mode, and Status filters that no longer correspond to the compact table.
- Add regression coverage for active-band row selection, DXCC prefix display, and the reduced table surface.

## v6.3.23 (2026-07-15)
- Separate WAE QTC traffic from QSO reporting across analysis, scoring, filters, comparison, and exports.
- Add conditional QTC Overview, Timeline, Efficiency, Partners, Series, Quality, and CSV Export reports.
- Add WAE CW, SSB, and RTTY fixtures plus QTC parsing, rules, scoring, off-time, and UI regressions.

## v6.3.24 (2026-09-07)
- EDI hardening: detect and report records beyond the declared QSO count instead of silently dropping them.
- EDI correctness: keep PBand as a band designation without fabricating an exact operating frequency.
- EDI memory: avoid returning the full source text and repeated full header metadata in every parsed QSO result sent through the worker.
- EDI persistence: retain original bytes in saved sessions and durable autosave metadata for faithful original-log export after restore.
- EDI safety: reject `.edi` uploads above 100 MB before decoding and bound line, remark, warning, and record processing to limit browser memory use.
- Regression coverage: add overflow, oversized-line, and no-fabricated-frequency checks; EDI regression now passes 44 checks.
- Version bump to `v6.3.24` and refresh cache-busting references.

## v6.3.23 (2026-09-07)
- EDI: add native Region 1 EDI parsing for `.edi` uploads and signature-detected content across all compare slots.
- EDI fields: preserve headers, remarks, all 15 QSO columns, mode codes 0–9 with TX/RX modes, UTC dates, serials, exchanges, locators, points, N flags, source duplicates, ERROR rows, and parser warnings.
- EDI analysis: retain station/grid/contest metadata, logged points, claimed totals, distance and map inputs, while excluding ERROR rows from derived contact totals and leaving frequency-dependent reports unavailable when PBand is only a designation.
- EDI export/session: preserve original text and filename through sessions and export the original source with an `.edi` extension.
- Regression coverage: add all-mode, date-boundary, malformed-row, line-ending, warning, and real-file reconciliation tests. The real `aavhf2020.edi` reconciles 545 declared and parsed records.
- Version bump to `v6.3.23` and refresh cache-busting references.

## v6.3.22 (2026-07-12)
- Compare Insights formatting: keep long callsigns, insight titles, explanations, filter context, provenance, and action labels wrapped inside their cards and header boxes.
- Compare workspace formatting: allow long slot summaries, insight chips, jumps, and toggles to wrap without forcing their containers wider.
- Responsive regression coverage: stress unbroken long text and verify every cockpit box remains bounded at 375/768/1024/1440px.
- Version bump to `v6.3.22` and refresh cache-busting references so browsers receive the updated stylesheet.

## v6.3.21 (2026-07-12)
- Compare Insights: add a compare-only cockpit for 2-4 logs that ranks score, rate, hourly points, band, break, operating-style, and potential multiplier differences.
- Drilldowns: link actionable gaps to preserved-filter Log views or the relevant detailed report, with a selectable benchmark log and synchronized UTC-hour rows.
- Trust: label computed, claimed, and logged totals explicitly; distinguish facts from operating-style, score-pacing, break-opportunity, and multiplier-candidate inferences.
- Accessibility/responsiveness: use semantic sections, keyboard-operable actions, visible focus rings, 44px controls, bounded tables/cards, and mobile-first layouts verified at 375/768/1024/1440px.
- Export: include Compare Insights as a selectable PDF/HTML report section with static provenance and limitations.
- Regression coverage: add deterministic model and view/controller smokes for 2/3/4-log behavior, timeline alignment, ranking, provenance, drilldowns, keyboard access, and responsive overflow.
- Version bump to `v6.3.21` and refresh cache-busting references in `index.html`, `main.js`, workers, and runtime smoke contracts.

## v6.3.20 (2026-07-11)
- Performance: index CTY prefix resolution and reuse immutable analysis indexes across worker tasks, cutting large-log derive time substantially without changing prefix precedence.
- Responsiveness: configure static worker resources only when they change instead of cloning them with every analysis task.
- Compare responsiveness: retain compact slot projections in the analysis worker, send only filters for repeated comparisons, cap rendered compare windows adaptively, and handle 160,000+ QSO time ordering without argument-limit failures.
- Recompute scheduling: coalesce CTY, MASTER, scoring, and callsign updates so only the latest requested derived state is applied.
- Startup: allow normal browser caching for unchanged CTY, MASTER, and scoring resources while retaining network fallbacks.
- Startup: remove optional Leaflet, SQL, and analytics downloads from the START critical path; load them only after startup or when their feature is used.
- Diagnostics: expose startup, file-read, worker, compare, next-paint report, render, and long-task timings through `SH6.getPerformance()` and add reproducible benchmarks plus analysis/compare regression coverage.
- Version bump to `v6.3.20` and refresh cache-busting references in `index.html`, `main.js`, and the analysis worker.

## v6.3.19 (2026-06-17)
- RUN vs S&P vs INBAND compare: replace per-panel audit scrolling with one shared QSO audit grouped into common 10-minute contest-time buckets across loaded logs.
- Compare audit: add the detected operating style column to the aligned rows so each log can be compared by number, time, band, mode, frequency, call, and style.
- Version bump to `v6.3.19` and refresh cache-busting references in `index.html`, `main.js`.

## v6.3.18 (2026-06-17)
- RUN vs S&P vs INBAND: keep each compare panel's QSO audit log in a bounded scroll area so four-log comparisons show A/B and C/D without an enormous page scroll.
- Regression coverage: make the DXer/Contester smoke test wait for RUN vs S&P rendering and verify the operating-style audit table keeps its tall scroll wrapper.
- Version bump to `v6.3.18` and refresh cache-busting references in `index.html`, `main.js`.

## v6.3.17 (2026-06-17)
- Competitor coach: infer exact CQ categories from station callsign plus Cabrillo `CATEGORY-*` fields before falling back to broad `MULTI-OP` or `SINGLE-OP` labels.
- Competitor coach: ignore operator-linked CQ API rows when determining the loaded station's current category, so `OPERATOR`/operators fields do not override the station category.
- Regression coverage: add S53M, S58A, K1LZ, AA3B, and E7DX category cases, including a guard for operator-linked score rows.
- Version bump to `v6.3.17` and refresh cache-busting references in `index.html`, `main.js`.

## v6.3.16 (2026-06-17)
- Competitor coach: tighten Same category filtering so exact resolved categories such as CQ WPX `MSH` do not include other multi-op classes like `MSL`, `M2`, `MM`, or `MD`.
- Competitor coach: keep broad `MULTI-OP` and `SINGLE-OP` fallback matching only when the current station's exact category is unknown.
- Regression coverage: add a competitor-coach category filter regression and make the coach runtime smoke resilient to cache-buster version changes.
- Version bump to `v6.3.16` and refresh cache-busting references in `index.html`, `main.js`.

## v6.2.44 (2026-06-01)
- Operating style: show Spots and RBN status rows when RUN vs S&P vs INBAND loads spot-anchor data.
- Regression coverage: lock status-row visibility for the operating-style report's spot/RBN loader path.
- Version bump to `v6.2.44` and refresh cache-busting references in `index.html`, `main.js`.

## v6.2.43 (2026-06-01)
- Operating style: add a compact per-QSO audit log to RUN vs S&P vs INBAND with detected operating style for each analyzed log.
- Compare view: show the same compact audit table inside each analyzed log panel.
- Version bump to `v6.2.43` and refresh cache-busting references in `index.html`, `main.js`.

## v6.2.42 (2026-06-01)
- Operating style: make RBN anchors corroborative-only so they extend active RUN windows only near Cabrillo-inferred CW RUN activity.
- Operating style: keep classic spot anchors at the broader window while limiting RBN anchor spread to nearby QSOs.
- Regression coverage: lock RBN behavior so isolated RBN spots cannot create RUN ranges from S&P-only segments.
- Version bump to `v6.2.42` and refresh cache-busting references in `index.html`, `main.js`.

## v6.2.41 (2026-06-01)
- Operating style: add optional Spots/RBN RUN anchoring when spot data is loaded, with Cabrillo-only fallback when it is unavailable.
- Operating style: show all visible RUN, S&P, INBAND, and off-band percentages over total classified QSOs.
- Log drilldowns: make operating-style counts and percentages clickable so the Log report opens with matching QSOs.
- Performance: match spot anchors to nearest QSOs with time-indexed lookup instead of scanning every QSO per spot.
- Version bump to `v6.2.41` and refresh cache-busting references in `index.html`, `main.js`.

## v6.2.40 (2026-06-01)
- Operating style: classify INBAND as S&P QSOs made while a RUN stream is active on the same band.
- Operating style: report INBAND and off-band S&P percentages over S&P QSOs, with clearer table labels and definitions.
- Regression coverage: lock active-run-band, off-band S&P, and S&P-denominator behavior.
- Version bump to `v6.2.40` and refresh cache-busting references in `index.html`, `main.js`.

## v6.2.39 (2026-05-24)
- Passed QSOs: render same-callsign cross-band contacts as paired pass candidates with From/To QSO numbers, timestamps, bands, modes, and delay.
- Passed QSOs: add a band-transition summary table with pair counts plus average, fastest, and slowest delays.
- Report drilldowns: delegate log-range and callsign link clicks through the report container so virtualized table links remain clickable after rows mount or recycle.
- Version bump to `v6.2.39` and refresh cache-busting references in `index.html`, `main.js`.

## v6.2.38 (2026-05-07)
- Compare workspace: stack wide/time compare reports vertically for Rates, Qs by minute, Points by minute, one-minute distributions, and Countries by time while retaining synchronized scroll behavior.
- Navigation: remove the visible Agent briefing entry and duplicate Geography Beam heading entry while keeping the Maps & Charts Beam heading report available.
- Smoke coverage: add repeatable browser smokes for compare workspace layout and menu visibility.
- Version bump to `v6.2.38` and refresh cache-busting references in `index.html`, `main.js`.

## v6.2.37 (2026-05-05)
- Compare reports: restore the shared static table row join helper used by Countries, Prefixes, Distance, and related compare tables.
- Version bump to `v6.2.37` and refresh cache-busting references in `index.html`, `main.js`.

## v6.2.36 (2026-05-05)
- Archive search: prefer archive shard `subcontest` and `detail` metadata when present, falling back to path parsing for older shard files.
- Archive client: read optional `subcontest` and `detail` shard columns when present, while keeping compatibility with older shards.
- Archive smoke: cover metadata-driven 9A HRS, DARC, URE, and generic detail rendering.
- Version bump to `v6.2.36` and refresh cache-busting references in `index.html`, `main.js`.

## v6.2.35 (2026-05-05)
- Archive search: keep second-level contest folders visible for `9A_HRS_Contest`, `DARC`, and `URE`, so searches render entries such as `9A_HRS_Contest -> Zimski KV Kup -> 2026`, `DARC -> RTTY Kurzcontest -> 2026 -> Jan`, and `URE -> EARTTY -> 2024`.
- Archive smoke: cover 9A HRS, DARC, and URE grouped archive paths, and report failed check names in the smoke output.
- Version bump to `v6.2.35` and refresh cache-busting references in `index.html`, `main.js`.

## v6.2.34 (2026-04-25)
- Scoring architecture: centralize Cabrillo parsing and scoring helper logic in `modules/analysis/core.js`, leaving `main.js` as a delegating UI layer with explicit core capability checks.
- Report security: escape nonnumeric log number/RST/exchange fields in live Log and export rendering so uploaded Cabrillo values cannot be interpreted as HTML.
- Virtual tables: sanitize retained and virtualized table string fragments, including rows, empty rows, headers, colgroups, footers, active URL attributes, event handlers, `srcdoc`, `srcset`, `xlink:href`, `data:` URLs, and style nodes.
- Audit coverage: add smoke checks for analysis-core capability drift, WRTC delegated scoring summaries, export fallback escaping, and retained/virtual sanitizer edge cases.
- Version bump to `v6.2.34` and refresh cache-busting references in `index.html`, `main.js`.

## v6.2.33 (2026-04-24)
- WRTC scoring prompt: offer three explicit choices for eligible IARU-HF M/2 Low Power logs: standard IARU/default scoring, WRTC 2022 scoring, or WRTC 2026 scoring.
- Scoring: add WRTC 2022 rules with CW 2/5 and SSB 3/6 Europe/outside-Europe QSO points while sharing the WRTC per-band DXCC plus IARU HQ/official multiplier model.
- Persistence/tests: preserve both WRTC 2022 and WRTC 2026 overrides through session and permalink encoding, and cover both scoring variants in smoke checks.
- Version bump to `v6.2.33` and refresh cache-busting references in `index.html`, `main.js`.

## v6.2.32 (2026-04-24)
- Scoring: add a user-confirmed WRTC 2026 scoring overlay for IARU-HF Multi-Operator Two-Transmitter Low Power logs loaded from upload, archive, session restore, or permalink restore.
- WRTC prompt: ask eligible logs whether to use WRTC 2026 scoring or standard IARU/default scoring, then recompute immediately and persist the choice in saved sessions.
- Scoring engine: support WRTC Europe/outside-Europe QSO points plus per-band DXCC and IARU HQ/official multipliers without counting HQ/official contacts as DXCC multipliers.
- Smoke coverage: extend scoring and session-codec checks to cover WRTC scoring math, eligibility, and override persistence.
- Version bump to `v6.2.32` and refresh cache-busting references in `index.html`, `main.js`.

## v6.2.31 (2026-04-21)
- Archive search: render `OK1WC_Memorial` entries by weekly round date from the archive path instead of grouping them under generic seasons.
- Archive smoke: cover weekly-round archive grouping so seasonal shard metadata does not leak into the tree for weekly events.
- Version bump to `v6.2.31` and refresh cache-busting references in `index.html`, `main.js`.

## v6.2.30 (2026-04-09)
- Archive source: switch archive metadata and log fetches to raw GitHub logs repo:
  `https://raw.githubusercontent.com/s53zo/Hamradio-Contest-logs-Archives/main`.
- Version bump to `v6.2.30` and refresh cache-busting references in `index.html`, `main.js`.

## v6.2.29 (2026-04-01)
- Rates report: add per-operator rates overview when OPERATOR is present per QSO, reporting best QSO and point windows for each operator.
- Per-operator rates gating: only show this section when per-QSO operator data exists to avoid noise in single-operator inferred logs.
- Version bump to `v6.2.29` and refresh cache-busting references in `index.html`, `main.js`.

## v6.2.28 (2026-04-01)
- Break time report: add per-operator break-time overview when `OPERATOR` is present per QSO (ADIF/CABRILLO/CBF fallback), showing Participation, break time, break count, and ON AIR.
- Data handling: avoid showing per-operator break summaries when operator is not known per QSO, so single-operator inferred logs stay clean.
- Version bump to `v6.2.28` and refresh cache-busting references in `index.html`, `main.js`.

## v6.2.27 (2026-03-28)
- Permalink restore: batch slot loading so SH6 rebuilds reports once at the end instead of repainting the full workspace after every restored log.
- Restore UX: show a temporary `Restoring permalink...` overlay while permalink state is being applied, then show any local-log upload prompts only after the restore pass finishes.
- Report landing: keep the existing final jump to `Log` unchanged; this release only removes visible restore flicker and intermediate refresh churn.
- Version bump to `v6.2.27` and refresh cache-busting references in `main.js`.

## v6.2.26 (2026-03-28)
- Permalink restore: when a saved session points to local logs, SH6 now prompts per slot with `Upload log` or `Continue without log` instead of only showing a passive notice and leaving the slot empty without a clear next step.
- Prompt flow: queue local-log prompts one at a time during permalink restore, route `Upload log` into the existing slot-specific upload picker, and allow `Esc`/backdrop dismiss to continue without attaching the log.
- Upload handling: resolve the prompt queue from the shared log-load path so file picker uploads and drag/drop uploads both advance the restore flow correctly after a successful load.
- Version bump to `v6.2.26` and refresh cache-busting references in `main.js`.

## v6.2.25 (2026-03-24)
- WPX by hour sheet: fix a startup regression where `isCqWpxContest()` called the coach-only helper `normalizeContestIdForCoach`, which is not available in `main.js` during app startup.
- WPX report gating: switch the contest check to the local archive/contest normalization helpers so the report list can be rebuilt safely for demo, archive, and uploaded logs.
- Version bump to `v6.2.25` and refresh cache-busting references in `main.js`.

## v6.2.23 (2026-03-23)
- Rates: fix the `QSO rates` drilldown so clicking a best-window count opens the same non-dupe QSO set used by the rate calculation, instead of the full raw QSO-number span including dupes.
- Log filter note: label those drilldowns as `non-dupes only` so the filtered Log view explains why the count matches the rate table.
- Session/compare filter plumbing: preserve the rate-window non-dupe flag through compare filtering and compact session state.
- Version bump to `v6.2.23` and refresh cache-busting references in `main.js`.

## v6.2.22 (2026-03-23)
- Main report: show the effective multi-op category by combining `CATEGORY-OPERATOR` with `CATEGORY-TRANSMITTER`, so `MULTI-OP` logs display as `M/S`, `M/2`, or `M/M` instead of losing the transmitter class.
- Single-op display: keep existing single-op category rendering unchanged, because the multi-transmitter shorthand applies only to multi-op entries.
- Version bump to `v6.2.22` and refresh cache-busting references in `main.js`.

## v6.2.21 (2026-03-23)
- `RUN vs S&P vs INBAND`: remove the `Top RUN freqs` column to keep the table focused on the operating-style counts and percentages.
- Compare layout: render `RUN vs S&P vs INBAND` in the existing 2-column quad grid when 3 or 4 logs are loaded, instead of stretching to 3 or 4 columns.
- Version bump to `v6.2.21` and refresh cache-busting references in `index.html`, `main.js`, the session smoke script, and browser smoke expectations.

## v6.2.20 (2026-03-23)
- Rates & Time: add `RUN vs S&P vs INBAND` as menu item 11, with per-band operating-style classification based only on log time/frequency data.
- Operating-style classifier: tighten `INBAND` to require nearby same-band return-to-run behavior, and treat sustained late QSY streaks as new `RUN`s instead of false `INBAND`.
- Tests: extend the DXER smoke to open and render the new report, and add a dedicated operating-style regression script covering no-return, true-inband, and late-QSY cases.
- Report formatting: round all `RUN vs S&P vs INBAND` percentages to whole numbers.
- Version bump to `v6.2.20` and refresh cache-busting references in `index.html`, `main.js`, the session smoke script, and browser smoke expectations.

## v6.2.19 (2026-03-20)
- Archive mirror: keep the Azure mirror at `https://hclamirror20260320.z1.web.core.windows.net` as the only archive source for shards and raw logs.
- Archive availability: fix `Archive search failed: Load failed` and `Demo log download failed` regressions by applying the same generic CORS-proxy fallback pattern SH6 already uses for other remote resources when the mirror is reachable but does not yet allow browser cross-origin fetches.
- Version bump to `v6.2.19` and refresh cache-busting references in `index.html`, `main.js`, the session smoke script, and browser smoke expectations.

## v6.2.18 (2026-03-20)
- Archive mirror: switch archive shard and raw-log downloads from GitHub/jsDelivr to the Azure static-site mirror at `https://hclamirror20260320.z1.web.core.windows.net`.
- Archive client: remove GitHub branch-specific raw URL construction and use generic archive base/fallback URL handling so mirror hosting is configurable.
- Version bump to `v6.2.18` and refresh cache-busting references in `index.html`, `main.js`, the session smoke script, and browser smoke expectations.

## v6.2.17 (2026-03-13)
- Maps: restore per-row `map` links in retained and virtualized reports by switching `.map-link` handling to delegated click binding on the report container, fixing `CQ zones` and covering the same pattern in other map-enabled tables.
- Break time: add `ON AIR time`, calculated as each log's own participation span minus that log's break minutes for the current threshold.
- Break time compare: keep calculations per log separately rather than aligning all panels to the earliest start across the loaded logs.
- Version bump to `v6.2.17` and refresh cache-busting references in `index.html`, `main.js`, the session smoke script, and browser smoke expectations.

## v6.2.16 (2026-03-10)
- Beam heading: replace the over-detailed 1° compass with clearer 10° sectors, matching the existing drill-down table and keeping the directional summary readable.
- Beam heading: add a second side-by-side compass for effective points by heading, so directional activity and score contribution can be compared directly.
- Beam heading: keep the two compass cards responsive by stacking on smaller widths and rendering side-by-side on larger screens.
- Version bump to `v6.2.16` and refresh cache-busting references in `index.html`, `main.js`, the session smoke script, and browser smoke expectations.

## v6.2.15 (2026-03-09)
- Summary scoring: use effective/computed QSO points in `Summary`, so demo/archive logs without logged `POINTS` fields no longer show `Qs Pts = 0` when SH6 can derive points.
- Beam heading: add a compass-style polar histogram for directional activity, keep the detailed per-band table for drill-down, and carry the same visual into compare panels.
- Beam heading by hour: replace the plain count matrix with a true heatmap, including shared-scale compare rendering and a visible low→high legend.
- RBN UX: move the dedicated `https://s53m.com/RBN` recommendation out of the left menu and into the top of `RBN spots` and `RBN compare signal`, keeping the menu compact while preserving the shortcut.
- Session/briefing layout: keep `Agent briefing` in a single vertical column, and stack the `Permalink`, `Save session`, and `Load session` explanations/buttons to prevent horizontal overspill.
- Version bump to `v6.2.15` and refresh cache-busting references in `index.html`, `main.js`, and the browser smoke expectations.

## v6.1.21 (2026-03-04)
- Frequencies chart sampling: replace global stride downsampling with deterministic stratified sampling to preserve both run-frequency lanes and S&P spread.
- Frequencies chart sampling: allocate dot budget across bands and 10-minute buckets, with per-band anchors to keep activity boundaries visible.
- Frequencies chart sampling: detect dominant run-frequency clusters (2 kHz bins) and balance per-bucket selection between run-like and non-run points.
- Version bump to `v6.1.21` and refresh cache-busting references in `index.html`.

## v6.1.20 (2026-03-04)
- Frequencies chart: redesign Y axis into per-band brackets, so each active band gets its own vertical lane.
- Frequencies chart: map QSO dots by within-band frequency range (worked min/max with padding), reducing visual squashing when activity is concentrated (for example CW-only slices).
- Frequencies compare mode: preserve shared-axis behavior by merging per-band worked ranges across logs when weekend keys align.
- Version bump to `v6.1.20` and refresh cache-busting references in `index.html`.

## v6.1.19 (2026-02-26)
- Compare layout audit: prevent table-based reports from using the `compare-narrow` grid path that can suppress per-panel horizontal scrolling.
- Table-heavy compare reports now stay in standard panel-width layout, so horizontal overflow is handled consistently inside each `compare-scroll` panel.
- Keeps `compare-narrow` only for compact non-table reports (`One minute rates`, `One minute point rates`, `Rates`).
- Version bump to `v6.1.19` and refresh cache-busting references in `index.html`.

## v6.1.18 (2026-02-26)
- Compare mode: fix horizontal scrolling for `Qs by hour sheet` and `Points by hour sheet` by removing these reports from the `compare-narrow` layout path.
- Keeps scroll behavior inside each compare panel (`compare-scroll`) instead of expanding panel columns to table width.
- Version bump to `v6.1.18` and refresh cache-busting references in `index.html`.

## v6.1.17 (2026-02-25)
- RBN compare signal: standardize X-axis tick labels to always use `DD.MM HH:mmZ`, regardless of zoom level.
- Version bump to `v6.1.17` and refresh cache-busting references in `index.html`.

## v6.1.16 (2026-02-25)
- Countries by month: fix table alignment/spacing issues by switching to stable fixed-width column layout and compare-friendly horizontal scrolling.
- Countries by month: tune first columns (`#`, Prefix, Country, All bands QSOs`) to narrower widths for denser display.
- Analysis modes: hide month/year geography reports in `Contester` mode (`Countries/CQ zones/ITU zones by month/year` remain available in `DXer` mode).
- Version bump to `v6.1.16` and refresh cache-busting references in `index.html`.

## v6.1.15 (2026-02-18)
- Countries by month: merge month heatmap into the main `Countries by month` report (single menu entry).
- Countries by month: render Jan-Dec heatmap cells with contact counts shown inside each colored cell.
- Countries by month: fix table formatting with consistent fixed-width month columns in single and compare views.
- Version bump to `v6.1.15` and refresh cache-busting references in `index.html`.

## v6.1.14 (2026-02-18)
- Add analysis mode split (`Contester` and `DXer`) with synced toggles in sidebar and start panel.
- Start flow redesign by mode: DXer enforces single-log flow, hides extra slots without dropping loaded data, and updates step labels.
- DXer UX cleanup: hide contest/rules-focused wording/reports where not relevant, including competitor coach and archive recommendation tip.
- Add DXer period filtering (year/month multi-select) across band-filtered reports.
- Add yearly geography reports in DXer mode (`Countries/CQ zones/ITU zones by year`).
- Archive search: fix ARRL tree grouping to `ARRL -> subcontest -> year -> mode -> file` and add compatibility fallback for shards missing `subcontest`.
- Analysis mode help text: add interactive “What’s the difference?” tooltip with hover/click behavior.

## v5.2.26 (2026-02-12)
- Rates and time-series reports: exclude duplicate QSOs from UTC hour/minute/10-minute rate buckets.
- Peak-rate windows: exclude duplicate QSOs from best QSO window and best points window calculations (10/20/30/60/120 min).
- Point time-series: exclude duplicate QSOs from points-by-hour and points-by-minute aggregates.

## v5.2.25 (2026-02-12)
- RBN compare signal: add drag-to-zoom on the time axis (X only), with double-click reset and per-card `Reset zoom` button.
- RBN compare signal: add inline chart hint text and visible drag-selection overlay/cursor feedback.
- Spots canvas hook: add shared canvas zoom handlers so future Spots canvases can use the same drag-zoom/reset behavior.

## v5.2.24 (2026-02-11)
- Header: make the SH6 logo clickable to `https://s53m.com/SH6`.
- Load panel: add `Reset selections` action to return to a clean first-load page state (clears permalink/query/hash).
- RBN compare signal: add per-card `Copy as image` action next to the skimmer selector, capturing the full chart panel including legends; when clipboard image write is unavailable, automatically download PNG.

## v5.2.23 (2026-02-11)
- Spots/RBN compare: fix repeated reload/render loop (blinking) by coalescing in-flight Spots fetches and avoiding redundant auto-load triggers while loading/QRX/current-ready.
- Spots/RBN time window: clip displayed spot analytics to log hours; in compare mode, use the combined min/max window across loaded logs.
- Spots/RBN compare UI: improve horizontal swipe/scroll reliability for wide `Spots of you by band/hour` tables and harden compare scroll sync behavior.

## v5.2.22 (2026-02-10)
- Status bar: show green source checkmarks only when the corresponding feed status is `OK` (hide them for loading/QRX/error).

## v5.2.21 (2026-02-10)
- UI: remove Classic theme and the theme toggle; keep NT as the only/default design.

## v5.2.20 (2026-02-10)
- Cache busting: load `main.js` and `style.css` with a `?v=` query param so browsers pick up new releases immediately.

## v5.2.19 (2026-02-10)
- CQ API: disable `raw/.../callsign/...` requests for contests that don't support the endpoint (prevents HTTP 400 noise on CQWPX/CQ160, etc.).

## v5.2.18 (2026-02-10)
- CQ API: avoid noisy HTTP 400 console errors by not calling the `raw/.../callsign/...` endpoint unless it is required as a fallback, and stop using it in Competitor coach.

## v5.2.17 (2026-02-10)
- Status bar: show `QRX` (instead of `error`) for HTTP 429 rate limiting across CTY, MASTER, QTH lookup, CQ API, Spots, and RBN; retry automatically and throttle repeat requests.

## v5.2.16 (2026-02-10)
- RBN fetch: handle HTTP 429 rate limiting with a visible retry message, respect `Retry-After` when present, and coalesce in-flight requests to avoid accidental parallel fetches.

## v5.2.15 (2026-02-10)
- Hide verbose analysis sections (kept in code) for Spots/RBN Spots and Competitor coach, keeping the focused tables.
- Remove manual spot-loading controls (spots auto-load) and keep compare workspace header informational only.
- RBN fetch hardening: treat 404 as empty dataset and avoid rapid retry loops on stable errors.

## v5.2.14 (2026-02-10)
- Merge UI_UX_NT into main: UI/UX refresh across tables/navigation/compare workspace, plus new RBN compare signal report with fast rendering and improved legends/trendlines.

## v5.1.20 (2026-02-10)
- RBN compare signal: show continental skimmer charts as full-width stacked panels.
- RBN compare signal: use stronger band colors and display log callsigns in the marker legend.
- RBN compare signal: add subtle per-band trendlines and stabilize performance with caching, lazy rendering, sampling, and progressive drawing.

## v5.1.21 (2026-02-10)
- RBN compare signal: trendline now shows the 75th percentile SNR per time bucket, with per-log line styles and 15-minute gap breaks.

## v5.1.22 (2026-02-10)
- RBN compare signal: trendline gap breaks now use a 30-minute threshold, and the legend is shown to the right with visual line-style samples.

## v5.1.23 (2026-02-10)
- RBN compare signal: move legend below the plot to keep charts full width.

## v5.1.24 (2026-02-10)
- RBN compare signal: keep legend below plot in a single row, and make p75 trendlines easier to appear while still dropping out during no-spot gaps.

## v5.1.25 (2026-02-10)
- RBN compare signal: remove filter notices from the header and add quick actions to load competitor logs into B/C/D when slots are empty.

## v5.1.19 (2026-02-09)
- Table hardening: eliminate page-level horizontal overflow across all menus and extend wrapper coverage to wide matrix tables (including Fields map).
- Table context: add sticky report headers plus sticky key columns for long/wide reports (`Log`, minute matrices, Countries, Countries by time, Continents, Beam heading family).
- Long-report orientation: add quick-jump toolbar (`Top / section / Bottom`) for heavy reports and introduce tall table containers with internal vertical scroll to keep context visible.
- Coach + spots flow: standardize `Step 1..4` interaction order across `Competitor coach`, `Spots`, and `RBN spots` (filters → summary → primary table → advanced diagnostics).
- Spots actions: normalize coach action wording to explicit jump actions (`Jump to ...`) for faster navigation.
- Utility pages: redesign `EXPORT PDF, HTML, CBR` and `Save&Load session` into clearer action-first layouts with structured notes.
- SH6 info: add compact diagnostics cards (build, loaded log, performance hotspot, data file status) above detailed parameter table.

## v5.1.18 (2026-02-08)
- NT compare workspace: add sticky compare toolbar with slot context, sync/sticky toggles, and quick report jump actions.
- NT compare insights: add score/QSO/multiplier spread chips to speed up first-pass compare decisions.
- Coach redesign: add shared severity model (`critical/high/medium/opportunity/info`) and action-first priority cards in Competitor coach.
- Spots coach redesign: add severity badges plus one-click jump actions from summary cards to detailed drilldown sections.
- Charts redesign: add `Absolute` vs `Normalized %` metric mode for compare fairness across unequal log sizes.
- Charts styling: refresh bar chart rendering with improved tracks, value labels, and mode controls.
- Hardening: improve touch-target sizes on mobile, add loading `aria-busy` semantics, and add render-time instrumentation (last render + hotspot) in SH6 info.
- Smoke coverage: extend browser smoke checks for compare workspace, chart mode controls, and coach severity UI contracts.
- Docs: refresh README highlights and NT shell contract for the redesigned compare/coach/chart workflows.

## v5.1.17 (2026-02-08)
- UI/UX foundation: add `design-system/` docs (`MASTER`, page overrides, QA checklist) for consistent future UI work.
- Global UI polish: introduce shared CSS tokens, unified interaction states, focus rings, and shared card/table styling primitives.
- Start/compare shell: improve start-page hierarchy, slot status clarity, compare panel spacing, and sidebar active-state readability.
- Competitor coach UX: clarify row actions with explicit `Log B/C/D` targets and replace technical API wording with user-facing labels.
- Spots/RBN UX: strengthen band/hour drilldown discoverability and improve filter-chip clarity for continent/CQ/ITU filtering.
- Export UX: reorganize `EXPORT PDF, HTML, CBR` into clearer format groups with compare-mode guidance.
- Accessibility/responsive: keyboard activation for sidebar entries, better tab semantics for slot source controls, reduced-motion safeguards, and breakpoint hardening for 375/768/1024/1440 layouts.
- Tests: extend browser smoke test with UI assertions for competitor coach renderer, spots renderer, and exact export menu label.

## v5.1.16 (2026-02-08)
- Scoring autoheal: fix exchange-aware EU/non-EU detection for EUDX and correct REF multiplier scope for non-French logs.
- Scoring autoheal: add DARC Fieldday HF high/low band-group multiplier handling and EUHFC band-wise score aggregation.
- Scoring autoheal: improve Cabrillo/exchange-derived multiplier extraction and annotate WAE logs when QTC lines are missing from archive data.
- QTH lookup: harden callsign-grid lookups with adaptive request splitting, retries, timeout handling, and paced requests for large logs.
- QTH lookup: tighten batching by payload size and skip invalid callsign tokens before lookup.
- Spot hunter: export `sortBands` to the shared `window.SH6` API so Spot hunter no longer fails at runtime.

## v5.1.15 (2026-02-08)
- Competitor coach: replace row actions with a compact segmented `Load to B/C/D` control and add a per-row `Last loaded to Log X` marker.
- Spots and RBN spots: make `Spots of you by band/hour` values clickable for bucket drilldown.
- Spots and RBN spots: add bucket detail view with actual spot rows plus interactive filters and stats by continent, CQ zone, and ITU zone.

## v5.1.14 (2026-02-08)
- Competitor coach: add robust fallback to CQ raw category cohorts when yearly official ranking endpoint has no results.
- Competitor coach: improve category-family matching so broad labels (for example `MULTI-OP`) resolve to practical CQ categories.
- Competitor coach: hide API source URL from UI and keep source details internal.
- Competitor coach: default scope to `Continent` to avoid overly narrow first-pass cohorts.
- Competitor coach: replace scope/category dropdowns with always-visible toggle buttons.

## v5.1.13 (2026-02-08)
- CQ API: improve record matching by scope/category, including `WORLD` fallback handling.
- CQ API: keep raw score as fallback when official score is missing.
- CQ API: enrich history table with category/operators and add per-row actions to load matching archive logs into compare slots.
- Competitor coach: add raw-category fallback when official yearly ranking (`score/<year>/*`) is unavailable, and map broad categories (for example `MULTI-OP`) to CQ category families.
- Competitor coach: hide API source URL in UI, default scope to continent for broader cohorts, and add hints when selected scope/category is too narrow.
- Competitor coach: replace scope/category dropdowns with always-visible toggle buttons for faster selection.
- CQ API: render year values as plain years (for example `2024`, not `2,024`).
- Compare mode: render singleton pages only once (`Start`, `Charts`, `EXPORT PDF, HTML, CBR`, `Save&Load session`, `QSL labels`).
- Export: add CBR export actions for loaded slots.
- Menu: remove `Raw log` entry (raw export remains available from `EXPORT PDF, HTML, CBR`).

## v5.1.12 (2026-02-08)
- Merge `contest-rules` and `cq_api` into `main`.
- Add contest scoring engine with computed score details and point-rate reports.
- Add CQ API enrichment with geo/category-aware history/record lookups and fallback handling.

## v4.3.0 (2026-02-08)
- Add contest scoring engine scaffold with archive/header rule resolution from `data/contest_scoring_spec.json`.
- Add computed scoring primitives (QSO points, multipliers, formula evaluation) with fallback to logged points where required.
- Add scoring details to Main report with separate `Claimed score (header)` and `Computed score (rules)` rows.
- Show clear warning for unknown contest rules and keep logged-points fallback behavior.
- Add new point-rate reports: `Points rates`, `Points by minute`, and `One minute point rates`.
- Add compare-mode alignment and focus controls for point-rate reports.
- Add heuristic bundle scoring for ARRL family and EU VHF contest bundles.

## v4.2.32 (2026-02-07)
- Countries report: add a `Unique` column with unique callsign count per DXCC.

## v4.2.31 (2026-02-06)
- Add compact permalink encoding (`state=v2...`) with shorter key names and default-value omission.
- Keep backward compatibility: existing legacy `state` permalinks still decode and load.

## v4.2.24 (2026-02-03)
- Refresh log selection and landing flow (Start menu entry, landing copy updates, hide banner when loading logs).
- Restore archive log tree browsing and streamline log slot controls.
- Make View reports button more prominent and route it to the Main report.

## v4.2.25 (2026-02-03)
- Add archive-search recommendation sticker in the load panel.

## v4.2.26 (2026-02-03)
- Color-code Archive/Demo buttons to match the new sticker style.

## v4.2.27 (2026-02-03)
- Keep map view active across data refreshes and widen map layout after “Map all”.

## v4.2.28 (2026-02-03)
- Make map view card expand to full available width.

## v4.2.30 (2026-02-03)
- Preserve full-size map layout when opening map permalinks with session state.
- Clear nav highlight while map view is active to avoid misleading selection.
- Force map view containers to span full width while in map mode.

## v4.2.29 (2026-02-03)
- Ensure map view uses full-width layout and map card styling.

## v4.2.23 (2026-02-03)
- Prefer CQ/ITU zones from the log when present; fall back to cty.dat otherwise.

## v4.2.22 (2026-02-03)
- Enlarge map view and add a full-size map link that opens in a new tab.

## v4.2.21 (2026-02-03)
- Break spot rate timeline lines when a 10-minute bucket is missing.

## v4.2.20 (2026-02-02)
- Spot hunter: add grouping buttons, synced band/mode filters, and clearer intro text.
- Spot hunter: bucket modes, align DXCC matching with prefix lookup, and show spot date range + status indicator.
- Spot hunter: slider styling aligned to Spots controls.
- Spots/RBN file lists and RBN date pickers now show dates instead of filenames.

## v4.2.19 (2026-02-02)
- Spot hunter: keep band/mode filter counts in sync with each other.

## v4.2.18 (2026-02-02)
- Spot hunter: add mode filter buttons when grouping includes mode.

## v4.2.17 (2026-02-02)
- Spot hunter: add intro guidance and replace grouping dropdown with quick-select buttons.

## v4.2.16 (2026-02-02)
- Spot hunter: align DXCC matching with prefix lookup to avoid showing already-worked countries as new.

## v4.2.15 (2026-02-02)
- Spot hunter: bucket modes into CW/Phone/Digital for grouping consistency.

## v4.2.14 (2026-02-02)
- Spot hunter: add grouping selector for slot/band/mode/DXCC combinations and keep band filters in sync.
- Spots/RBN file lists and pickers now show dates instead of filenames.

## v4.2.13 (2026-02-02)
- Spot hunter: show spot date range (not raw URL), and wire status indicator while loading.

## v4.2.12 (2026-02-02)
- Spot hunter: add band-plan mode guessing, per-band filters, and adjustable window (10m–24h) with multi-day spot fetch.

## v4.2.11 (2026-02-02)
- Add Spot hunter menu with lazy-loaded module for live daily spots vs worked slots.

## v4.2.10 (2026-02-02)
- Hide QTH data status row until a lookup request starts.

## v4.2.9 (2026-02-02)
- Remove /lookup fallback; use only /sh6/lookup endpoint.

## v4.2.8 (2026-02-02)
- Reduce lookup request count (bigger batch) and retry once on rate limit responses.

## v4.2.7 (2026-02-02)
- Normalize lookup grids (trim 8/10/12-char locators to 6-char) and ignore invalid/empty entries.

## v4.2.6 (2026-02-02)
- Add fallback lookup endpoint to avoid HTTP 404 from /sh6/lookup.

## v4.2.5 (2026-02-02)
- Show QTH data status only when lookup is requested (no pre-check error).

## v4.2.4 (2026-02-02)
- Add QTH data status line with lookup health check.

## v4.2.3 (2026-02-02)
- Add callsign grid lookup via azure API when log grid is missing, with cty.dat fallback.

## v4.2.2 (2026-02-02)
- Fix Maidenhead 6-character locator centering to remove ~100 km map offset.

## v4.2.1 (2026-02-01)
- Narrow Spots/RBN sliders and stack Rates compare panels vertically.

## v4.2.0 (2026-02-01)
- Show session controls once in compare mode and simplify Spots/RBN/Breaks compare controls.
- Fix Rates layout stacking and make it responsive.
- Apply band filter to Frequencies chart in compare mode.

## v4.1.9 (2026-02-01)
- Redesign log upload panel layout into step-based slots for clearer archive vs upload paths.

## v4.1.8 (2026-02-01)
- Make Operators view responsive with a grid layout that avoids overflow.

## v4.1.7 (2026-02-01)
- Redesign One Minute Rates layout to prevent overflow and wrap minutes cleanly.

## v4.1.6 (2026-02-01)
- Add session permalink migration layer to preserve compatibility across upgrades.

## v4.1.5 (2026-02-01)
- Rename Export menu to "EXPORT PDF, HTML, CBR".
- Move Export and Save&Load session menus just above QSL labels.

## v4.1.4 (2026-02-01)
- Add Save&Load session menu and session handling (permalinks + offline session files).
- Move QSL labels menu entry just above SH6 info.
- Lower Break time slider minimum to 2 minutes.

## v4.1.3 (2026-02-01)
- Add RBN date picker when logs span more than two UTC days, with per-slot selection in compare mode.
- Notify users about the two-day RBN query limit and drive RBN fetches from the selected dates.
- Aggregate Spot→Rate timeline markers when spot volume is high to keep the chart responsive.
- Hide Band change efficiency when logs show concurrent multi-band activity.
- Remove Unanswered spots, Unworked-after-spot rate, and DX spot conversion funnel from the RBN report.

## v3.4.1 (2026-02-01)
- Add RBN spots report with the same analysis blocks as Spots.
- Show Spots and RBN status indicators in the sidebar (on demand).
- Surface per-day RBN errors inside the RBN report.

## v3.4.0 (2026-01-31)
- Harden continent normalization to strip stray characters before coloring.

## v3.3.9 (2026-01-31)
- Normalize continent codes at ingest to fix table coloring.

## v3.3.8 (2026-01-31)
- Style demo log buttons to match landing page.

## v3.3.7 (2026-01-31)
- Replace empty-report placeholder with friendly “load a log” message and demo button.

## v3.3.6 (2026-01-31)
- Add plain-language explanations for each spots insight section.

## v3.3.5 (2026-01-31)
- Add 10 new spot insights tables at the bottom of the Spots report.

## v3.3.4 (2026-01-31)
- Remove scatter controls/graph and add full spot lists (of you / by you).

## v3.3.3 (2026-01-31)
- Wrap One Minute Rates minute list to avoid horizontal overflow.

## v3.3.2 (2026-01-31)
- Fix continent color mapping by normalizing continent codes.

## v3.3.1 (2026-01-31)
- Simplify Top spotters and Top DX tables to Spotter/DX, Spots, Top band.

## v3.3.0 (2026-01-31)
- Conversion by band table simplified to show only band + spot counts.

## v3.2.9 (2026-01-31)
- Add scatter bucket size selector for spot density vs QSO rate.

## v3.2.8 (2026-01-31)
- Changelog wording cleanup (all entries are released).

## v3.2.7 (2026-01-31)
- Version badge links to CHANGELOG.md.
- Removed sample ADIF log from the repo.

## v3.2.2 (2026-01-31)
- Spots workflow: menu scaffold, loader/matching, and gzip spot file support.
- Compare main/summary/QSL updated to a 2x2 layout.
- Added Spots report with charts and analysis (timeline, scatter, conversion, top tables).

## v3.1.8 (2026-01-31)
- Compare log selector improvements, action rename, and panel visibility fixes.
- QSL label service info added to the UI.
- Key files: main.js, style.css, index.html.

## v3.1.7 (2026-01-31)
- Multi-log compare (1–4 logs) with compare focus selectors, band pills, and compare-count body classes.
- QSL labels report and handoff to the label tool; ADIF payload sent when log input is not ADIF.
- Azure CORS sources for cty/master/QRZ plus source indicators in the status UI.
- Version/author moved into the sidebar and inlined into the UI.
- Reconstructed-log notice strengthened; break-time compare supports per-slot thresholds.
- Documentation refresh and sample ADIF log added; TODO parity list removed.
- Key files: main.js, style.css, index.html, worker.js, README.md, S53M_9ADX_2023.adi.

## v2.2.22 (2026-01-28)
- Reconstructed log flagging and notice updates; demo log loading from archive.
- WPX prefix extraction and grouping in Prefixes report; prefix/zone table labels refined.
- Frequency chart reworked to timeline scatter with weekend splits and band filtering.
- Sticky table wrappers and narrower table styling for dense reports.
- Possible-errors reporting tightened (counts, deduping, filtering) and proxy loading status highlighted.
- Archive/menu engagement and shard-error tracking added.
- Key files: main.js, style.css.

## v2.1.39 (2026-01-26)
- Export flow moved to a dedicated Export report; export selection/print pagination updated.
- Landing page redesign with new title/subtitle, brand logo, and favicon set.
- Drag-and-drop uploads (per-slot drop zones + global drag overlay).
- Raw log view with copy button; compare worker + 1000-row windowing; loading indicators for heavy renders.
- Operator/callsign filters, QS-per-station table redesign, and QRZ photo loading.
- All-QSO KMZ downloads and map-all links moved to footer.
- Sun/solar report removed from the nav/UI during the release cycle.
- Key files: main.js, style.css, index.html, worker.js, SH6_logo.png, favicon*.png, favicon.ico.

## v1.1.32 (2026-01-25)
- Restore list numbering for grouped navigation items.
- Key files: style.css, main.js.

## v1.1.31 (2026-01-24)
- Maintenance version bump only.
- Key files: main.js.

## v1.1.30 (2026-01-24)
- Collapsible nav groups no longer auto-open by default; only open when the active item is a list entry.
- One-minute compare forces stacked layout and can wrap compare tables for narrow screens.
- Key files: main.js, style.css.

## v1.1.29 (2026-01-24)
- Collapsible nav groups for charts and per-band subreports with auto-open on active selection.
- Key files: main.js, style.css.

## v1.1.28 (2026-01-24)
- Preserve base nav classes during active highlight; indent child nav items.
- Key files: main.js, style.css.

## v1.1.27 (2026-01-24)
- Compare layout tweaks for narrow reports (compare-narrow grid class).
- Key files: main.js, style.css.

## v1.1.26 (2026-01-24)
- Align compare charts for frequency and beam heading reports.
- Key files: main.js.

## v1.1.25 (2026-01-24)
- Add horizontal scroll wrapper for compare tables.
- Key files: main.js, style.css.

## v1.1.24 (2026-01-24)
- Refactor QS-by-minute rendering and align minute compare tables.
- Key files: main.js.

## v1.1.23 (2026-01-23)
- Compare-aligned renderers across core reports (countries, continents, zones, prefixes, callsign structure, distance, beam heading, countries-by-time).
- Compare tables aligned with shared time rows and sortable headers.
- Google Analytics tag added; archive picker copy updated.
- Key files: main.js, style.css, index.html.

## v1.1.17 (2026-01-22)
- Archive search via sqlite shards (sql.js-httpvfs) with CDN fallbacks and timeouts.
- Archive tree grouped by contest/year with labels, filters, and auto-close behavior.
- Cabrillo parsing, grid extraction, and Leaflet map view with great-circle paths.
- Dual-log compare mode with aligned buckets and improved controls.
- PDF/HTML export with pagination and callsign/year naming.
- Band ribbon + hour/minute filters; break threshold slider; beam heading filters.
- Data fetch fallbacks and source/proxy status labels for cty/master.
- Key files: main.js, style.css, index.html, vendor/sqljs-httpvfs/*.

## v0.5.10 (2026-01-20)
- Initial public feature set: reports, data loading, and core UI styling.
- Alpha README updates and early branding cleanup.
- Key files: main.js, style.css, index.html, README.md.

## Early development (pre-v0.5.10)
- Initial uploads, scaffolding, and baseline functionality.
