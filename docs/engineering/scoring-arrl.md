# ARRL scoring references

Run `node --test tests/scoring-arrl-reference.test.mjs` offline. Inputs transcribe contact fields from ARRL public logs. The tests omit claimed scores, preserve contact order and compare every first credit by one-based row, scope and entity. Published totals come from the [2025 DX CW scores download](https://contests.arrl.org/dbdownloads.php?eid=13&iid=1096&tsv). ARRL publishes aggregate counts. The credit assignments below are hand calculations.

## International DX CW

[ARRL International DX rules v2.0](https://contests.arrl.org/ContestRules/DX-Rules.pdf), special rules 2–5, award three points per eligible contact across the W/VE–DX boundary, once per call per band. DX stations count US states, DC and Canadian areas. W/VE stations count DXCC entities. Both count each multiplier once per band. The 2025 results below independently check those provisions. No penalties or adjudication are inferred.

- [SM4TU](https://contests.arrl.org/showpubliclog.php?cn=dxcw&yr=2025&call=SM4TU), single operator low power all bands. On 20 m K0SN and N9RV both send MT, so rows 1 and 3 earn MT and WA. On 10 m rows 4 and 5 earn MD and VA. Five contacts × 3 × (2 + 2) = **60**.
- [NF6R](https://contests.arrl.org/showpubliclog.php?cn=dxcw&yr=2025&call=NF6R), single operator low power 40 m. Rows 1–6 earn Canary Islands, Chile, Spain, Hawaii, Curaçao and Balearic Islands. ED8X repeats EA8RM's entity while still earning contact points. Seven contacts × 3 × 6 = **126**.

Both scores agree with the archive scorer before any corrections.

The synthetic K1ABC log counts Germany on 20 and 10 m, excluding two domestic-side contacts, a same-band repeat and a phone contact during CW. Two contacts × 3 × 2 = **12**. S50A's 15 m phone entry counts CT, LB and NF. A DX station, another band and CW earn zero. Three contacts × 3 × 3 = **27**. Standalone Cabrillo IDs now select the same subevents as the archive slugs.

A reciprocal 20 m K1ABC–ZL1ABC check earns 3 × 1 = **3** from both perspectives. The US entrant credits New Zealand and the DX entrant credits CT. A substring match on the final W of NEW previously classified New Zealand as a US entity.

## 10-Meter

[ARRL 10-Meter rules v2.0 for 2026](https://www.arrl.org/files/file/Contest%20Rules%20PDFs/2026/10%20Meter%20Rules%20v%202_0%20-%202026.pdf), special rules 2–6 and the [organizer's multiplier lists](https://contests.arrl.org/contestmultipliers.php), distinguish states and provinces, Mexican states, other DXCC entities and maritime mobile ITU regions. An ordinary land station earns no ITU zone credit. The DX and 10 m contests classify Hawaii and Alaska differently.

- S50A mixed earns CW credits for CT, HI, JAL, Japan and maritime R2 plus phone CT. The repeated W1AW CW and off-band contact earn zero. K1XYZ earns points for a second CT contact. (6 × 4 + 2) × 6 = **156**. In the separate CW-only example only the first CT counts, since CW must be below 28.3 MHz and phone is excluded. Four points × 1 = **4**.
- [K2GMY public log](https://contests.arrl.org/showpubliclog.php?cn=10m&yr=2025&call=K2GMY), [2025 official scores](https://contests.arrl.org/dbdownloads.php?eid=21&iid=1120&tsv), single operator mixed QRP. NR5NN earns CA on both modes, WE9R adds WI on CW and K3SCH repeats CA on phone. (4 + 4 + 2 + 2) × 3 = **36**. The archive scorer at 82f3a08 returned **108**, counting US and zones 6 and 8 on both modes as six extra multipliers. The corrected score matches the earlier published result.

## Canadian areas in both contests

The [ARRL Canadian multiplier table](https://contests.arrl.org/contestmultipliers.php?a=ve) lists NF and LB. Both contests separate Labrador. For compatibility the scorer treats the generic NL spelling as NF and requires LB for the separate Labrador credit. The synthetic VO1ABC (NL), VO1XYZ (NF) and VO2ABC (LB) contacts therefore earn two credits on 10 m CW. The DX result is 9 × 2 = **18** and the 10-Meter result is 12 × 2 = **24**. Treating NL as a third province inflated those scores to 27 and 36.

## Repeats after rejected contacts

Only an eligible contact reserves a call on a DX band or in a 10-Meter mode. The former generic duplicate check blocked the first valid contact after a rejected row. In the 10-Meter test, W1AW at 28.300 MHz on CW earns zero, the next contact at 28.002 earns CT and a later repeat earns zero. The score rises from 0 to **4**. In the DX test, W1AW with an invalid state and a source-marked duplicate of N9RV earn zero. Their valid contacts on rows 2 and 4 earn CT and MT for 6 × 2 = **12**. The test injects the source duplicate flag after parsing.

## Prior regression comparison

The synthetic S50A log in `multiplier-bundle.test.mjs` previously scored 48 for DX and 64 for 10 m. All counterparts are on the DX side, so DX scores zero. Only the final HB2T is on 10 m, for 4 × 1 = **4**. That test pins both previous scores and checks every corrected point. Other bundle variants retain the original comparison. The protected rule and alias files are unchanged.

These examples check numerical scoring from the supplied category, mode, exchange and CTY mapping. They do not reconstruct log-checking penalties, entry reclassification or operating times, or implement an annual rule selector.
