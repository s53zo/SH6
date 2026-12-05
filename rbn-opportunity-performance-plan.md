# Faster RBN checks in Multiplier Opportunities

Keep the one-click workflow and preserve the evidence SH6 can use for every candidate. Implement the browser change first. Develop and measure the API change independently.

## 1. Establish the baseline

Use the TK0C/4O3A CQ WW CW 2026 comparison with the same logs, daily archives, reference station, activity window and candidate set. Capture response sizes, request counts including retries, time to first byte, download duration, browser model-build time and click-to-ready time. Run both reference directions. Record cold and warm cache runs separately and compare medians of repeated runs. Retain a deterministic fixture for evidence equivalence. The measured two-call example took 6.61 seconds for 1.52 MB, including 6.52 seconds to first byte. Treat this as a sample, not the baseline for the entire contest.

## 2. Speed up reference activity matching in the browser

In modules/multipliers/opportunities-model.js, build a chronological list of eligible reference QSOs once per model build and a sorted timestamp list per band. Use binary search for the neighboring QSOs and for a same-band timestamp in the inclusive activity window. Preserve the existing before, after, closestMs, anyBand, sameBand and inBreak fields, including the first QSO at a tied timestamp and empty-band behavior. Deduplicate timestamp positions where helpful without deduplicating the evidence rows themselves.

Verify old and new results side by side for empty logs, invalid timestamps, exact matches, multiple QSOs in one minute on different bands, both window edges, and times before and after the log. Compare every activity field, confidence classification and same-band count. Benchmark on identical saved spot responses to isolate browser time. This change can ship by itself.

## 3. Add filtered RBN batches on Azure

In server/rbn-proxy/src/main.rs, extend the existing batch GET for spots of requested stations with optional per-call allowed bands, inclusive UTC time bounds, and an optional contest transmit-mode restriction. Retain the 32-call and two-date limits. Use bounded, URL-encoded parameters and return an explicit filter-version acknowledgement. Implement the same semantics for live-day and historical records. Apply filters before storing, counting or marking results truncated. Define coverage and totals for the requested selection. A missing archive remains incomplete coverage.

For example, one batch can ask for S21FIA on 15 m and KL5DX on 10 and 15 m for the same dates. Filter on txMode after compatible normalization. The RBN field mode can contain CQ. Preserve uncertain mode or band records whenever the current SH6 normalizer could accept them, including band inference from frequency. Keep timestamps, frequencies, callsigns, skimmers and signal fields in the response for drills, confidence and propagation estimates. Receiver continent is evaluated in SH6 because other-continent spots can still supply propagation observations.

Use archived fixture comparisons against the existing full responses filtered by SH6. Cover disjoint per-call bands, overlapping requests, mode aliases, uncertain metadata, timestamps at both bounds, truncation and missing dates. Document the contract in server/rbn-proxy/README.md and stage with live ingestion disabled.

## 4. Request exactly the coverage each call needs

In main.js and modules/spots/data-runtime.js, build one request plan from the full opportunity model when Add RBN checks is clicked. Union all eligible bands for each callsign across all its candidate rows. Respect per-band, band-group, per-mode and once-per-contest counting scopes. A spot on another eligible band can support a cross-band multiplier. Where eligibility cannot be narrowed safely, request broader coverage and use the existing client checks. Use the same UTC bounds as the current opportunity model; the activity-window control affects correlation and must not cut down the requested contest interval.

Group distinct calls up to the existing batch limit. Keep the current bounded retry and truncation-splitting behavior, carrying the same filters into every retry. Include dates, time bounds, per-call bands and mode in cache, in-flight and completed-coverage tracking. A complete broader response may satisfy a narrower request; a filtered empty response cannot establish full-day absence. Treat responses from older servers that ignore filters as unfiltered and filter locally. Preserve progress, cancellation on log replacement, retryable partial results and the ability to switch reference stations.

## 5. Acceptance and rollout

Run the RBN proxy tests, RBN batch/cache/retry tests, opportunity regression and browser comparison. Require parity in candidate evidence, confidence, same-band counts and peak propagation inputs. Confirm a repeat click reuses complete coverage; a later broader request retrieves missing coverage. Verify other SH6 RBN reports still receive their original full responses.

Roll out the browser activity lookup independently, then the compatible proxy extension, then the filtered client. Compare results and timings after each change. Report measured bytes, retries, model-build time and click-to-ready time. The daily ZIP scan remains in this design, so first-byte latency must be measured separately from savings in transfer and browser processing. The client can revert to unfiltered requests independently of the browser optimization.
