# SH6 interaction and layout guide

Radio contesters compare up to four station logs. DXers usually investigate a single log. Keep the route from a local file, archive or demo to a report short. Preserve the vanilla JS runtime, existing keyboard actions and Classic, Analytics and Minimalistic choices. The live theme in preview/design.css takes precedence over historical mockups in design-system/. Keep Classic usable without that stylesheet.

## Start and selection
Use the existing SH6 palette and [Carbon spacing](https://carbondesignsystem.com/building-blocks/foundations/spacing/overview) for dense controls. The shared entry tokens live in modules/ui/start.css. Use 4/8/12/16/24/32/48px equivalents for icon, control, label, group, section, panel and display spacing. Keep the theme's 12px surface radius (4px Minimalistic), 8px controls, 44px minimum primary targets, 12px labels, 14px supporting copy, 16px body, 20px section headings and fluid 32–48px title. Inherit face, card, ink, muted, line, accent, tint and paper. Classic uses local fallbacks. Keep dark text on light accent fills in dark mode.

Align the primary action, title and help along the leading edge. The illustrative station paths are decorative. Keep actual report values separate. Use matching panel edges for the mode, count, source and report actions. Keep related radio options adjacent, allow long labels to wrap and retain visible focus and status text.

## Adaptation and verification
Use the existing shell thresholds at 1000px (drawer), 760px (compact shell) and 600px (wrapped toolbar). Within the Start container use a two-column introduction and three equal help columns above 46rem, stacked below. Keep wide data scrolling inside reports.

Serve with python3 -m http.server 18743 --bind 127.0.0.1. Check / with .landing-start-link, then #loadPanel, single and four logs, archive, demo and DXer. Check narrow phones through 1920px, both shades, all designs, toolbar clearance, guide spacing and keyboard focus. Run tests/log-selection-guide-smoke.html and tests/design-switcher-smoke.html in Chromium and npm run quality. Never use private logs in captures.

## Analysis workspace
Analytics and Minimalistic share preview/stations.css and the spacing, typography and control tokens in modules/ui/start.css. Classic retains its own shell. Use the actual slot ID for every station series, including partial comparisons. Always pair color with a letter, callsign, line pattern or numerical label.

| Slot | Light | Dark |
| --- | --- | --- |
| A | #245ed5 | #8cb7ff |
| B | #b64a07 | #ffae70 |
| C | #007968 | #51d9c5 |
| D | #7846bc | #c7a5ff |

Use --log-A through --log-D for station marks. Keep band and severity palettes separate. Dates and activity intervals are UTC. Operating time uses elapsed minutes less the same breaks as the full station report. Multiplier sparklines show cumulative weighted credits over the shared time range and each station's own vertical scale. Map dots use approximate prefix locations. Score differences use the first available log as reference. Keep unsupported scores distinct from zero.

Keep the desktop header compact and show station IDs in the drawer layout. At 760px and below, wrap comparison metrics and preserve the original order of log slots. Give wide tables local scrolling and visible keyboard focus. Preserve current reports, selection and sort during unrelated background updates. Quick access stores report IDs only in browser storage.

### Regression workflow
Start the local server as above. With Python Playwright and its Chromium installed, run the following from the repository root.

```sh
python tests/station-visual.py
python tests/station-visual.py --baseline /path/to/reviewed/run
```

The first command prints a private temporary directory with 12 screenshots of synthetic logs. Review them before using that directory as a baseline. The second compares exact PNGs on the same machine and browser. Keep the viewport, fonts, browser version and OS constant. Inspect differences before accepting a new baseline. Check the Countries explorer, country-to-log drilldown, map station switch and pinned reports. Review loading, disabled controls and remote data separately. Run tests/coach-runtime-smoke.html and tests/report-log-drilldown-smoke.html to catch background updates that interrupt keyboard sorting.
