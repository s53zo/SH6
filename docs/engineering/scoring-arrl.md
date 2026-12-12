# ARRL scoring references

Run `node --test tests/scoring-arrl-reference.test.mjs` offline. Inputs transcribe contact fields from ARRL public logs. The tests omit claimed scores, preserve contact order and compare every first credit by one-based row, scope and entity. Published totals come from the [2025 DX CW scores download](https://contests.arrl.org/dbdownloads.php?eid=13&iid=1096&tsv). ARRL publishes aggregate counts. The credit assignments below are hand calculations.

## International DX CW

[ARRL International DX rules v2.0](https://contests.arrl.org/ContestRules/DX-Rules.pdf), special rules 2–5, award three points per eligible contact across the W/VE–DX boundary, once per call per band. DX stations count US states, DC and Canadian areas. W/VE stations count DXCC entities. Both count each multiplier once per band. The 2025 results below independently check those provisions. No penalties or adjudication are inferred.

- [SM4TU](https://contests.arrl.org/showpubliclog.php?cn=dxcw&yr=2025&call=SM4TU), single operator low power all bands. On 20 m K0SN and N9RV both send MT, so rows 1 and 3 earn MT and WA. On 10 m rows 4 and 5 earn MD and VA. Five contacts × 3 × (2 + 2) = **60**.
- [NF6R](https://contests.arrl.org/showpubliclog.php?cn=dxcw&yr=2025&call=NF6R), single operator low power 40 m. Rows 1–6 earn Canary Islands, Chile, Spain, Hawaii, Curaçao and Balearic Islands. ED8X repeats EA8RM's entity while still earning contact points. Seven contacts × 3 × 6 = **126**.

Both scores agree with the archive scorer before any corrections.
