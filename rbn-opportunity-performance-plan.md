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

## Verification record · December 5, 2026

The baseline is SH6 commit `a1866b1`. The inputs are the published CQ WW CW 2026 logs and the two DX cluster and RBN archive days below. Use the same activity window (15 minutes), source logs and dates in both directions. The normal Add RBN checks action, an empty SH6 session cache and an immediate second click exercise cold-client and warm-client behavior. The daily ZIPs on the service can already be cached.

| Input | SHA-256 |
| --- | --- |
| TK0C log | `8c3944c53aaa5f8585bea38a11b235276a1dfe936fb6a309be60b70861b39e66` |
| 4O3A log | `f9b2c3156d81359db84e8c0cde0b6ca793d72b28e368096dabf2cf7a78984f4a` |
| Cluster 2026/332.dat | `8c25abf5e8cd88493c3d0412d8c9806de8127cd397ec0a9083fbd3baf56588e0` |
| Cluster 2026/333.dat | `407ae3a3bdbf8638c43b4175005a4f4255c3a8f7b5144c2a6b914c7c822d8f36` |
| RBN 20261128.zip | `6ded0d40bde903741ea2d1635f138305d7c02874e4f3bae7b0be5aa4d498aedf` |
| RBN 20261129.zip | `fa40aee7834a05890a426cee6fdc4b78d910826c41878b6addc438ccd8a03c63` |

For a repeatable correctness check, compare every candidate key, its ordered evidence with reference activity, its ordered propagation observations and confidence factors. The TK0C run contains 8,080 qualifying evidence rows and 119,840 propagation observations. The 4O3A run contains 16,431 and 170,471 respectively. Automated fixtures for edge cases are in `tests/opportunity-activity-index.test.mjs`, `tests/rbn-opportunity-filters.test.mjs` and `tests/opportunities-rbn-action.test.mjs`.

### Browser processing

With the recorded HTTP bodies replayed locally, a fresh Chrome context loaded each report three times in independent trials. Each trial also included one repeat click in the same context. The table shows medians in seconds. Model-build time is part of the first-click time.

| Reference | First click before → after | Model build before → after | Repeat click before → after |
| --- | ---: | ---: | ---: |
| TK0C | 7.914 → 0.923 | 2.757 → 0.256 | 2.739 → 0.090 |
| 4O3A | 13.081 → 1.123 | 5.079 → 0.315 | 4.998 → 0.091 |

Both versions made zero requests on repeat clicks. As a separate lookup-only check, 9,929 real spots took 2,346 → 4 ms with the TK0C log and 2,265 → 3 ms with 4O3A (median of three measured passes after warmup, index construction included). The full-report ordered evidence, observation and confidence digests matched in both directions. The digests were `e24344de011df48ad12d0f96234942b942f593f6f05fe4e34bb4d0ee8e57e09a` for TK0C and `049f4c7a66b88f5f4b9ad7451b5e5a77041e10d2fd5642bd81457aaed4b380d6` for 4O3A.

The release used a separate ingest-disabled Linux stage. An unfiltered sample of 9,929 records matched the prior production response, and all 4,045 historical records selected for KL5DX on 20 m and S21FIA on 15 m matched the equivalent local selection in order and content. A live-day sample also matched. Production health, live ingestion, backward compatibility, and the public filtered response were verified after restart. The browser release is `055b648`; the canonical Azure helper release is `008d5d0`.

### Public endpoint timings

One before-and-after run per reference used the same public Azure endpoint and fresh Chrome session caches. The harness forwarded browser requests through curl without HTTP compression. Request counts include truncation retries. Archive and OS caches on Azure were left in their existing state. Timing can vary with server load.

| Reference | Click to ready | Requests | JSON size (decimal MB) | Summed time to first byte | Summed body transfer |
| --- | ---: | ---: | ---: | ---: | ---: |
| TK0C | 121.8 → 99.4 s | 15 → 10 | 127.25 → 12.00 | 104.5 → 97.4 s | 8.9 → 0.8 s |
| 4O3A | 202.5 → 93.2 s | 23 → 10 | 222.85 → 16.32 | 169.4 → 90.8 s | 16.3 → 1.0 s |
