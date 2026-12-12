# IARU Region 1 145 MHz scoring references

Run `node --test tests/scoring-iaru-vhf-reference.test.mjs` offline. The [GC 2023 rules](https://www.iaru-r1.org/wp-content/uploads/2024/02/Rules-IARU-R1-VHF-up-Contests.pdf) on pages 1–4 and the [September 2026 edition](https://www.iaru-r1.org/wp-content/uploads/2026/09/Rules-IARU-R1-VHF-up-Contests.pdf) agree on the calculation below. A station counts once per band across modes. There are no multiplier credits. For six-character Maidenhead locators use cell centres. Calculate the central angle in degrees, multiply by 111.2, discard fractional kilometres and add one point.

## Historical checks

The [2025 organizer results](https://iaru.oevsv.at/v_upld/prg_resultstable.php?cont_id=75) list one credited contact and zero errors for each entrant below. The ODX call identifies that contact. The remote locator comes from the counterpart's result row. The EDI tests reconstruct these facts with synthetic times, serials, modes and reports. The logged points are deliberately set to 999. Independently using the spherical cosine law gives the following distances.

| Class | Station | Counterpart | km | Old archive score | Official and corrected score |
| --- | --- | --- | ---: | ---: | ---: |
| SO-LP | SP1WSR JO73GJ | SN7L JO70UR | 307.061492 | 307 | 308 |
| SO | IK6SIO JN63ON | 9A0BB JN74UT | 243.001430 | 243 | 244 |

The old archive scores at 546bb12 came from rounding a general report distance. IK6SIO also detects a change to the wrong sphere radius, since 6371 km gives just under 243 km. Standalone EDI with the organizer's event title previously failed to resolve. The older bundle comparison used five HF contacts with a VHF title, earning 664 from geographic estimates. All now score zero for 145 MHz.

## Synthetic multioperator check

From JN76AA, JN76AA, JN77AA and JN78AA lie on the same meridian at 0°, 1° and 2° separation. These earn 1 + 112 + 223 = **336**. A repeat on CW after SSB, a source-marked duplicate and a missing locator earn zero. Missing locators cannot be recovered from country centroids for this calculation.

The call sign definition on page 1 treats portable prefixes and suffixes as the same station. Three spellings of S51AAA previously earned 336 points for JN77AA. The first now earns 112 and the repeats earn zero. The scorer selects the slash component with a call area digit followed by letters, falling back to the shared base call heuristic for unusual formats. This comparison leaves stored and displayed calls intact.

Page 3 allows CW, SSB and FM/PM on 145 MHz. The EDI mode check credits codes 1–4 and 6, including cross-mode contacts, and awards zero for AM, machine modes and unspecified emissions. The test with codes 5, 7, 8, 9, 3, 4 and 6 previously scored 448 points for the four ineligible contacts. Its three eligible contacts earn 3 × 112 = **336**. A rejected or source-marked duplicate row leaves a subsequent valid contact eligible, including on the same mode.

These checks cover named 145 MHz and Region 1 VHF contests. They leave the generic EU VHF model, Alpe Adria and microwave events on their existing heuristics. They do not adjudicate six-hour entry windows, equipment restrictions or log-checking penalties.
