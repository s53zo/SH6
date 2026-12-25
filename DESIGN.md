# SH6 interaction and layout guide

Radio contesters compare up to four station logs. DXers usually investigate a single log. Keep the route from a local file, archive or demo to a report short. Preserve the vanilla JS runtime, existing keyboard actions and Classic, Analytics and Minimalistic choices. The live theme in preview/design.css takes precedence over historical mockups in design-system/. Keep Classic usable without that stylesheet.

## Start and selection
Use the existing SH6 palette and [Carbon spacing](https://carbondesignsystem.com/building-blocks/foundations/spacing/overview) for dense controls. The shared entry tokens live in modules/ui/start.css. Use 4/8/12/16/24/32/48px equivalents for icon, control, label, group, section, panel and display spacing. Keep the theme's 12px surface radius (4px Minimalistic), 8px controls, 44px minimum primary targets, 12px labels, 14px supporting copy, 16px body, 20px section headings and fluid 32–48px title. Inherit face, card, ink, muted, line, accent, tint and paper. Classic uses local fallbacks. Keep dark text on light accent fills in dark mode.

Align the primary action, title and help along the leading edge. The illustrative station paths are decorative. Keep actual report values separate. Use matching panel edges for the mode, count, source and report actions. Keep related radio options adjacent, allow long labels to wrap and retain visible focus and status text.

## Adaptation and verification
Use the existing shell thresholds at 1000px (drawer), 760px (compact shell) and 600px (wrapped toolbar). Within the Start container use a two-column introduction and three equal help columns above 46rem, stacked below. Keep wide data scrolling inside reports.

Serve with python3 -m http.server 18743 --bind 127.0.0.1. Check / with .landing-start-link, then #loadPanel, single and four logs, archive, demo and DXer. Check narrow phones through 1920px, both shades, all designs, toolbar clearance, guide spacing and keyboard focus. Run tests/log-selection-guide-smoke.html and tests/design-switcher-smoke.html in Chromium and npm run quality. Never use private logs in captures.
