import { createTools, countryExplorer, series, slotOf } from './tools.js?v=6.14.2';
import { createReportDesign } from './reports.js?v=6.14.2';
import { icon } from './icons.js?v=6.14.2';
import { land } from '../modules/geography/land.js?v=6.14.2';

const number = (value) => Math.round(value).toLocaleString('en-US');
const hour = 3600000;

const select = (selector) => document.querySelector(selector);
const navIcons = {
  'Load & Core': 'folder-open',
  'Rates & Time': 'activity',
  'QTC Performance': 'notebook-text',
  Geography: 'globe',
  'Quality & Review': 'clipboard-check',
  'Maps & Charts': 'chart-column-big',
  'Spots & Coach': 'radio',
  'Export & Tools': 'settings-2'
};

function model(entry, api, index) {
  const { derived, qsoData } = entry.snapshot;
  const meta = derived.contestMeta;
  const rows = qsoData.qsos;
  const countries = [...derived.countrySummary].sort((a, b) => b.qsos - a.qsos);
  const contacts = new Map(),
    hourly = new Map();
  for (const q of rows) {
    if (Number.isFinite(q.ts)) {
      const bucket = Math.floor(q.ts / hour);
      hourly.set(bucket, (hourly.get(bucket) || 0) + 1);
    }
    if (!q.country || contacts.has(q.country)) continue;
    const remote = api.lookupPrefix(q.call);
    if (remote && Number.isFinite(remote.lat) && Number.isFinite(remote.lon)) contacts.set(q.country, remote);
  }
  let peak = 0;
  for (const value of hourly.values()) peak = Math.max(peak, value);
  const { minTs, maxTs } = derived.timeRange || {};
  const minutes =
    Number.isFinite(minTs) && Number.isFinite(maxTs)
      ? Math.max(0, Math.round((maxTs - minTs) / 60000) - (derived.breakSummary?.totalBreakMin || 0))
      : null;
  const id = slotOf(entry.id, index);
  const call = api.escapeHtml(meta.stationCallsign || entry.label);
  return {
    entry,
    call,
    countries,
    countryMults: api.countryMultiplierCount(derived.scoring),
    contacts,
    hourly,
    peak,
    total: rows.length,
    unique: new Set(rows.map((q) => q.call)).size,
    station: derived.station,
    category: api.escapeHtml(api.formatContestCategoryDisplay(meta)),
    country: api.escapeHtml(api.lookupPrefix(meta.stationCallsign)?.country || ''),
    score: derived.scoring?.computedScore,
    bands: derived.bandSummary,
    bandPoints: ['computed', 'logged'].includes(derived.scoring?.effectivePointsSource)
      ? new Map(derived.bandModeSummary.map(row => [row.band, row.points]))
      : null,
    id,
    minutes,
    color: series(id),
    mult: derived.scoring?.computedMultiplierTotal,
    credits: derived.scoring?.multiplierCredits || []
  };
}

// A shared UTC axis keeps idle or filtered-out hours in their original places.
function alignHours(data) {
  const ranges = data.map(
    (m) => m.entry.snapshot.fullDerived?.timeRange || m.entry.snapshot.derived.timeRange
  );
  const starts = ranges.map((r) => r?.minTs).filter(Number.isFinite);
  const ends = ranges.map((r) => r?.maxTs).filter(Number.isFinite);
  if (!starts.length || !ends.length) return false;
  const start = Math.floor(Math.min(...starts) / hour);
  const end = Math.floor(Math.max(...ends) / hour);
  const interval = Math.max(1, Math.ceil((end - start + 1) / 96));
  for (const m of data) {
    m.start = start;
    m.end = end;
    m.interval = interval;
    m.values = Array(Math.ceil((end - start + 1) / interval)).fill(0);
    for (const [bucket, count] of m.hourly) m.values[Math.floor((bucket - start) / interval)] += count;
  }
  return true;
}

function chart(data, cumulative, editorial) {
  const series = data.map((model) => {
    let running = 0;
    return model.values.map((value) => (cumulative ? (running += value) : value));
  });
  const n = Math.max(...series.map((s) => s.length));
  const top = Math.max(...series.flat(), 1);
  const step = Math.pow(10, Math.floor(Math.log10(top / 4)));
  const tick = Math.ceil(Math.ceil(top / (4 * step)) * step);
  const width = 720,
    height = 184;
  const y = (v) => height - (height * v) / (tick * 4);
  const x = (i) => (width * (i + 0.5)) / n;
  const marks = Array.from(
    { length: 5 },
    (_, i) => `<span style="bottom:${i * 25}%">${number(i * tick)}</span>`
  ).join('');
  const grid = Array.from(
    { length: 5 },
    (_, i) => `<path d="M0 ${(i * height) / 4}H720" stroke="var(--line)" />`
  ).join('');
  let plot = '';
  for (const [j, values] of series.entries()) {
    const color = data[j].color;
    if (editorial && !cumulative) {
      const pitch = width / n,
        bar = (pitch * 0.8) / data.length;
      plot += values
        .map(
          (value, i) =>
            `<rect x="${i * pitch + pitch * 0.1 + j * bar}" y="${y(value)}" width="${bar}" height="${height - y(value)}" fill="${color}" rx="1"/>`
        )
        .join('');
    } else {
      const line = values.map((v, i) => `${i ? 'L' : 'M'}${x(i)} ${y(v)}`).join('');
      plot += `<defs><linearGradient id="wash${j}" x2="0" y2="1"><stop stop-color="${color}" stop-opacity=".24"/><stop offset="1" stop-color="${color}" stop-opacity=".015"/></linearGradient></defs>
        <path d="${line} L${x(values.length - 1)} 184 L${x(0)} 184Z" fill="url(#wash${j})"/>
        <path d="${line}" stroke="${color}" stroke-dasharray="${['none', '8 3', '3 3', '10 3 2 3'][j]}" stroke-linejoin="round" stroke-width="2.4" fill="none" vector-effect="non-scaling-stroke"/>`;
      if (Math.max(...values) > 0) {
        const peak = values.indexOf(Math.max(...values));
        plot += `<circle cx="${x(peak)}" cy="${y(values[peak])}" r="4" fill="${color}" stroke="var(--card)" stroke-width="2"><title>${data[j].call} · Peak ${number(values[peak])}</title></circle>`;
      }
    }
  }
  const labels = Array.from({ length: Math.min(8, n) }, (_, i) => {
    const bucket = Math.floor((i * n) / Math.min(8, n));
    const date = new Date((data[0].start + bucket * data[0].interval) * hour);
    return `<span style="left:${(100 * x(bucket)) / width}%">${date.getUTCHours() === 0 || n * data[0].interval > 96 ? date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' }) : date.toISOString().slice(11, 16)}</span>`;
  }).join('');
  return `<div class="plot"><div class="plot-ticks">${marks}</div>
    <svg viewBox="0 0 720 184" preserveAspectRatio="none" aria-hidden="true">${grid}${plot}</svg>
    <div class="plot-labels">${labels}</div><div class="pointer" hidden></div>
    <div class="hit-area">${Array.from({ length: n }, (_, i) => {
      const time = new Date((data[0].start + i * data[0].interval) * hour);
      const value = data
        .map((m, j) => {
          const count = series[j][i] || 0;
          const diff = count - (series[0][i] || 0);
          return (
            m.id +
            ' · ' +
            m.call +
            ' ' +
            number(count) +
            (j ? ' (' + (diff > 0 ? '+' : '') + number(diff) + ' vs ' + data[0].id + ')' : '')
          );
        })
        .join(' · ');
      const label = time.toISOString().slice(0, 16).replace('T', ' ') + ' UTC · ' + value;
      return `<button data-index-hour="${i}" aria-label="${label}"></button>`;
    }).join('')}</div></div>`;
}

function map(m, esc) {
  const pt = ({ lat, lon }) => [(lon + 180) * 2, (85 - lat) * 2];
  const origin = m.station;
  const positioned = Number.isFinite(origin?.lat) && Number.isFinite(origin?.lon);
  const [x, y] = positioned ? pt(origin) : [0, 0];
  const paths = [],
    dots = [];
  for (const c of m.countries) {
    const remote = m.contacts.get(c.country);
    if (!remote) continue;
    const [dx, dy] = pt(remote);
    const bend = Math.min(105, Math.abs(dx - x) * 0.28);
    if (positioned)
      paths.push(
        `<path d="M${x} ${y}Q${(dx + x) / 2} ${(dy + y) / 2 - bend} ${dx} ${dy}" opacity="${c.qsos > 40 ? 0.58 : 0.25}"/>`
      );
    const label = esc(c.country) + ' · ' + number(c.qsos) + ' QSOs';
    dots.push(
      `<g role="button" tabindex="0" aria-label="${label}" data-entity="${esc(c.country)}"><title>${label}</title><circle cx="${dx}" cy="${dy}" r="8" fill="transparent"/><circle cx="${dx}" cy="${dy}" r="${c.qsos > 50 ? 4 : 3}"/></g>`
    );
  }
  return `<svg class="reach" viewBox="0 0 720 290" aria-label="Worked countries at approximate DXCC coordinates" role="group" style="--accent:${m.color}">
    <path d="${land}" fill="var(--land)"/>
    <g fill="none" stroke="var(--accent)" stroke-width="1">${paths.join('')}</g>
    <g fill="var(--accent)">${dots.join('')}</g>
    ${positioned ? `<circle cx="${x}" cy="${y}" r="7" stroke="var(--card)" stroke-width="3" fill="var(--warm)"/>` : ''}
    </svg>`;
}

export function createPreview(api) {
  const { state, escapeHtml: esc, setActiveReportById: go } = api;
  const reportDesign = createReportDesign(api);
  const tools = createTools(api);
  let mapSlot = 'A';
  let restoreMapFocus = false;
  const requested = api.concept?.toLowerCase();
  let concept = ['current', 'classic'].includes(requested)
      ? 'classic'
      : ['c', 'nordic', 'minimalistic'].includes(requested)
        ? 'minimalistic'
        : 'analytics',
    dark = new URLSearchParams(location.search).get('theme') === 'dark',
    cumulative = false;
  const body = document.body;
  const side = select('.sidebar');
  const logo = select('.brand-logo-link');
  const nav = select('.nav-buttons');
  const navHome = nav.parentElement;
  const logoHome = logo.parentElement;
  const search = select('#navSearchInput');
  const label = select('.nav-search-label');
  const originalLabel = label.textContent;
  const originalPlaceholder = search.placeholder;
  const usesDashboard = () => concept !== 'classic' && !!select('#contest-name');
  let selection;
  let demoSession = false;
  function syncUrl(url) {
    try {
      history.replaceState(history.state, '', url);
    } catch {
      // A restricted frame can still change its appearance without updating the URL.
    }
  }

  function setDrawer(open, restoreFocus = false) {
    body.classList.toggle('drawer-open', open);
    const button = select('#drawer');
    button.setAttribute('aria-expanded', String(open));
    if (open) search.focus();
    else if (restoreFocus) button.focus({ preventScroll: true });
  }

  function appearance() {
    const styled = usesDashboard();
    setDrawer(false);
    const choices = select('#design-choices');
    if (styled && !body.classList.contains('studio')) {
      side.prepend(logo);
      select('.nav-tools').append(nav);
      search.setAttribute('aria-label', originalLabel);
      select('#shade').before(choices);
      search.placeholder = 'Search reports';
      label.innerHTML = icon('search');
    } else if (!styled) {
      logoHome.append(logo);
      navHome.append(nav);
      search.removeAttribute('aria-label');
      select('.app-topbar-shell .nav-buttons').before(choices);
      search.placeholder = originalPlaceholder;
      label.textContent = originalLabel;
      document.querySelectorAll('#navList .nav-section-summary svg').forEach((svg) => svg.remove());
    }
    body.classList.toggle('studio', styled);
    body.dataset.look = concept;
    body.dataset.shade = dark ? 'dark' : 'light';
    const palette = getComputedStyle(body);
    api.setStationColors(
      Object.fromEntries([...'ABCD'].map((id) => [id, palette.getPropertyValue('--log-' + id).trim()]))
    );
    const url = new URL(location.href);
    url.searchParams.set('design', concept);
    url.searchParams.set('theme', dark ? 'dark' : 'light');
    syncUrl(url);
    select('#shade').innerHTML = icon(dark ? 'sun' : 'moon', 18);
    select('#shade').title = dark ? 'Use light theme' : 'Use dark theme';
    document
      .querySelectorAll('[data-design]')
      .forEach((button) => button.setAttribute('aria-pressed', String(button.dataset.design === concept)));
  }

  async function sample(slot, name) {
    if (api.slot(slot)?.qsoData || !api.isCurrentSlotLoad(slot, undefined)) return false;
    const loadToken = api.beginSlotLoad(slot);
    const current = () => api.isCurrentSlotLoad(slot, loadToken) && state.analysisMode !== 'dxer';
    try {
      const path = 'CQWW/cw/2026/' + name + '.log';
      let response = await fetch('./preview/' + name + '.log');
      if (!response.ok)
        response = await fetch(
          'https://raw.githubusercontent.com/s53zo/Hamradio-Contest-logs-Archives/main/' + path
        );
      if (!response.ok) throw Error('Sample unavailable');
      const text = await response.text();
      if (!current()) return false;
      await api.applyLoadedLogToSlot(slot, text, name + '.log', text.length, 'Demo', null, path, {
        loadToken
      });
      return current();
    } catch (error) {
      if (!current()) return false;
      throw error;
    }
  }

  async function start(demo) {
    if (demo) {
      const url = new URL(location.href);
      url.searchParams.set('demo', '1');
      syncUrl(url);
    }
    if (!select('#design-styles')?.sheet) throw new Error('Design stylesheet unavailable');
    body.insertAdjacentHTML(
      'afterbegin',
      `
      <header class="studio-bar"><button id="drawer" aria-label="Menu">${icon('menu', 20)}</button>
      <span class="event-label">${icon('radio', 19)}<strong id="contest-name"></strong></span>
      <div id="design-choices" class="switcher" role="group" aria-label="Page design"><button data-design="classic">Classic</button><button data-design="analytics">Analytics</button><button data-design="minimalistic">Minimalistic</button></div>
      <button id="shade" aria-label="Toggle light and dark themes"></button>
      <button id="load-now" aria-label="Load log">${icon('file-up')} Load log</button></header>
      <div class="studio-scrim"></div>`
    );
    appearance();
    select('#load-now').onclick = () => {
      state.showLoadPanel = true;
      go('load_logs');
    };
    const drawer = select('#drawer');
    side.id ||= 'report-sidebar';
    drawer.setAttribute('aria-controls', side.id);
    drawer.onclick = () => setDrawer(!body.classList.contains('drawer-open'), true);
    select('.studio-scrim').onclick = () => setDrawer(false, true);
    // The global report search shortcut also reveals the mobile drawer.
    search.addEventListener('focus', () => {
      if (body.classList.contains('drawer-open')) drawer.setAttribute('aria-expanded', 'true');
    });
    select('#shade').onclick = () => {
      dark = !dark;
      appearance();
      if (select('.activity-header')) reportDesign.render(body.dataset.page, true);
    };
    document.querySelectorAll('[data-design]').forEach(
      (button) =>
        (button.onclick = () => {
          if (concept === button.dataset.design) return;
          concept = button.dataset.design;
          appearance();
          refreshDesign();
          button.focus({ preventScroll: true });
        })
    );
    side.addEventListener('click', (event) => {
      if (event.target.closest('[data-index]') && body.classList.contains('drawer-open'))
        setDrawer(false, true);
    });
    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && body.classList.contains('drawer-open')) setDrawer(false, true);
    });
    if (demo) {
      try {
        demoSession = await sample('A', 'tk0c');
        if (demoSession) go('main');
      } catch {
        state.showLoadPanel = true;
        go('load_logs');
      }
    } else refreshDesign();
  }

  function refreshDesign() {
    const id = api.currentReport();
    if (id === 'main') api.renderActiveReport();
    else bind(id);
    window.dispatchEvent(new Event('resize'));
  }

  function restoreClassic() {
    if (!select('#design-choices')) return;
    concept = 'classic';
    reportDesign.reset();
    appearance();
    select('#design-choices').remove();
    select('.studio-bar').remove();
    select('.studio-scrim').remove();
  }

  function overview(entries) {
    const active = entries
      .filter((entry) => entry.ready && entry.snapshot.derived)
      .map((entry, i) => model(entry, api, i));
    if (!active.length || !alignHours(active)) return api.renderOriginal();
    const m = active.find((d) => d.id === mapSlot) || active[0];
    selection = { slot: m.entry.id, start: m.start, interval: m.interval };
    const bands = api.sortBands([...new Set(active.flatMap((d) => d.bands.map((b) => b.band)))]);
    const max = Math.max(1, ...active.flatMap((d) => d.bands.map((b) => b.qsos)));
    const dates = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'UTC',
      day: 'numeric',
      month: 'long',
      year: 'numeric'
    }).formatRange(new Date(m.start * hour), new Date(m.end * hour));
    const stations = active.map((d) => [d.country, d.category].filter(Boolean).join(' · ')).join('  /  ');
    const items = [
      ['Computed score', 'score', 'summary'],
      ['QSOs', 'total', 'log'],
      ['Unique calls', 'unique', 'all_callsigns'],
      ['Unique DXCC', 'countries', 'countries', 'Distinct DXCC entities worked across all selected bands'],
      ...(active.some(d => d.countryMults != null)
        ? [['Country multipliers', 'countryMults', 'multipliers', 'Country credits awarded by the contest rules. CQ WW counts each country once per band.']]
        : []),
      ['Peak QSOs / UTC hour', 'peak', 'qs_by_hour_sheet']
    ];
    const kpis = items
      .map(
        ([label, prop, report, hint]) => `<button class="metric" data-report="${report}"${hint ? ` title="${hint}"` : ''}><span>${label}</span>
      ${active
        .map((d) => {
          const value = prop === 'countries' ? d.countries.length : d[prop];
          return `<b data-log="${d.id}" style="--series:${d.color}">${Number.isFinite(value) ? number(value) : '—'}</b>`;
        })
        .join('')}</button>`
      )
      .join('');
    const bars = bands
      .map(
        (band) =>
          `<button data-pick="${esc(band)}" class="band-stat"><strong>${esc(band.toLowerCase())}</strong><div>${active
            .map((d) => {
              const v = d.bands.find((b) => b.band === band)?.qsos || 0;
              const points = d.bandPoints?.get(band);
              const value = Number.isFinite(points) ? number(points) : !v && d.bandPoints ? '0' : '—';
              const station = active.length > 1 ? `<span style="color:${d.color}">${d.id}</span>` : '';
              return `<div class="bar-item" title="${d.id} · ${d.call} · ${number(v)} QSOs · ${value} QSO points">
                ${station}<div><i style="width:${(100 * v) / max}%;background:${d.color}"></i></div>
                <b>${number(v)}</b><b class="band-points">${value}</b></div>`;
            })
            .join('')}</div></button>`
      )
      .join('');
    const progress = active
      .map((d) => {
        const bins = d.values.map(() => 0);
        for (const credit of d.credits) {
          if (!Number.isFinite(credit.timestamp)) continue;
          const i = Math.floor((credit.timestamp / hour - d.start) / d.interval);
          if (i >= 0 && i < bins.length) bins[i] += credit.weightedCredit ?? 1;
        }
        let total = 0;
        const running = bins.map((v) => (total += v));
        const points = running
          .map((v, i) => ((i + 1) * 100) / bins.length + ',' + (22 - (v * 20) / Math.max(1, total)))
          .join(' ');
        const duration =
          d.minutes == null
            ? '—'
            : Math.floor(d.minutes / 60) + 'h ' + String(d.minutes % 60).padStart(2, '0') + 'm';
        const delta = d.score - active[0].score;
        const gap =
          d !== active[0] && Number.isFinite(d.score) && Number.isFinite(active[0].score)
            ? '<span class="score-gap">' +
              (delta > 0 ? '+' : '') +
              number(delta) +
              ' vs ' +
              active[0].id +
              '</span>'
            : '';
        return `<div class="station-row" style="--series:${d.color}"><strong>${d.id} · ${d.call}</strong>${gap}
        <button data-report="breaks" title="Elapsed time less recorded breaks">Operating <b>${duration}</b></button>
        <button data-report="multipliers" title="Cumulative credited multipliers by UTC interval">Multipliers <b>${Number.isFinite(d.mult) ? number(d.mult) : '—'}</b>
        ${total > 0 ? `<svg aria-hidden="true" viewBox="0 0 100 24"><polyline points="0,22 ${points}" fill="none" stroke="currentColor" stroke-width="2"/></svg>` : ''}</button></div>`;
      })
      .join('');
    const available = new Set(api.getReports().map((r) => r.id));
    const links = [
      ['compare_insights', 'Compare insights'],
      ['rates', 'Peak rates'],
      ['operators', 'Operators'],
      ['multiplier_opportunities', 'Missed multipliers'],
      ['competitor_coach', 'Competitor coach'],
      ['spots', 'Spots'],
      ['rbn_spots', 'RBN signals']
    ]
      .filter(([id]) => available.has(id))
      .map(([id, label]) => `<button data-report="${id}">${label}</button>`)
      .join('');
    const top = m.countries
      .slice(0, 6)
      .map(
        (c, i) =>
          `<button class="country-stat" data-entity="${esc(c.country)}"><span>${String(i + 1).padStart(2, '0')}</span><b>${esc(c.prefixCode || '')}</b><strong>${esc(c.country)}</strong><b>${number(c.qsos)}</b><span>${((c.qsos * 100) / m.total).toFixed(1)}%</span></button>`
      )
      .join('');
    return `<div class="overview ${active.length > 1 ? 'multiple' : ''}">
      <div class="headline"><div><div class="kicker">Contest overview</div>
      <h1>${active.map((d) => `<span style="--series:${d.color}">${d.call}${api.reconstructionBadge?.(d.entry.snapshot.logFile) || ''}</span>`).join('')}</h1>
      <p>${icon('map-pin', 15)} ${stations} <em>·</em> ${dates}</p></div>
      <div class="comparison-actions">
        <button type="button" data-competitors>Select competitors</button>
        <button id="compare-demo">${icon('columns-2')}${state.compareEnabled ? 'Single log' : 'Compare logs'}</button>
      </div></div>
      <div class="metrics">${kpis}</div>
      <div class="station-progress">${progress}</div>
      <div class="dashboard">
        <section class="pane rate-pane"><div class="pane-head"><h2>QSO activity</h2><div class="switcher"><button data-chart="rate" aria-pressed="${!cumulative}">Rate</button><button data-chart="total" aria-pressed="${cumulative}">Cumulative</button></div></div>
          <div class="meta">${cumulative ? 'Running total' : m.interval === 1 ? 'QSOs per hour' : 'QSOs per ' + m.interval + ' hours'} · UTC</div>
          ${chart(active, cumulative, concept === 'minimalistic')}</section>
        <section class="pane band-pane"><div class="pane-head"><h2>QSOs by band</h2><button class="go" data-report="summary" aria-label="Band summary">${icon('arrow-up-right', 19)}</button></div>
          <div class="band-list"><div class="band-head"><span>Band</span><span>QSOs</span><span title="QSO points before multipliers">Points</span></div>${bars}</div></section>
        <section class="pane map-pane"><div class="pane-head"><h2>Contact map</h2><button class="go" data-report="countries" aria-label="All worked countries">${icon('arrow-up-right', 19)}</button></div>
          <div class="meta">${m.call} · ${m.countries.length} countries · Approximate locations</div>
          ${active.length > 1 ? `<div class="switcher map-choices">${active.map((d) => `<button data-map-slot="${d.id}" aria-pressed="${d === m}">${d.id} · ${d.call}</button>`).join('')}</div>` : ''}
          ${m.contacts.size ? map(m, esc) : '<p>Country coordinates are unavailable for this log.</p>'}</section>
        <section class="pane country-pane"><div class="pane-head"><h2>Top countries${active.length > 1 ? ` · ${m.call}` : ''}</h2><button class="go" data-report="countries" aria-label="Countries report">${icon('arrow-up-right', 19)}</button></div>
          <div class="ranked">${top}</div></section>
      </div>
      <nav class="station-links no-print" aria-label="Related reports">${links}</nav>
      <details class="original"><summary>Full station report</summary>${api.renderOriginal()}</details>
    </div>`;
  }

  function bind(reportId) {
    select('.country-explorer')?.remove();
    if (!usesDashboard()) return reportDesign.reset();
    tools(reportId);
    if (reportId === 'countries') {
      const entries = api.filteredSlots(reportId).filter((e) => e.ready && e.snapshot.derived);
      if (entries.length) select('#viewContainer').before(countryExplorer(api, entries));
    }
    reportDesign.render(reportId, concept === 'analytics');
    body.dataset.page = reportId;
    const meta = state.derived?.contestMeta;
    select('#contest-name').textContent =
      meta?.contestId?.startsWith('CQ-WW') && Number.isFinite(state.derived.timeRange?.minTs)
        ? 'CQ World Wide · ' +
          meta.contestId.split('-').at(-1) +
          ' ' +
          new Date(state.derived.timeRange.minTs).getUTCFullYear()
        : meta?.contestId || 'SH6';
    document.querySelectorAll('#navList .nav-section-summary').forEach((el) => {
      if (!el.querySelector('svg'))
        el.insertAdjacentHTML('afterbegin', icon(navIcons[el.textContent.trim()] || 'layers'));
    });
    const root = select('.overview');
    if (!root) return;
    if (restoreMapFocus) {
      root.querySelector('[data-map-slot="' + mapSlot + '"]')?.focus({ preventScroll: true });
      restoreMapFocus = false;
    }
    root.querySelectorAll('[data-map-slot]').forEach(
      (btn) =>
        (btn.onclick = () => {
          mapSlot = btn.dataset.mapSlot;
          restoreMapFocus = true;
          api.renderActiveReport();
        })
    );
    root.querySelectorAll('.reach [data-entity]').forEach(
      (el) =>
        (el.onkeydown = (e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            api.openCountry(el.dataset.entity, selection.slot);
          }
        })
    );
    root.querySelectorAll('[data-report]').forEach(
      (btn) =>
        (btn.onclick = () => {
          const report = btn.dataset.report;
          if (report === 'log') return api.openAll();
          if (report === 'all_callsigns') {
            state.allCallsignsCountryFilter = '';
            state.allCallsignsSlot = '';
          }
          go(report);
        })
    );
    root.querySelectorAll('[data-chart]').forEach(
      (btn) =>
        (btn.onclick = () => {
          cumulative = btn.dataset.chart === 'total';
          api.renderActiveReport();
        })
    );
    root.querySelectorAll('[data-pick]').forEach(
      (btn) =>
        (btn.onclick = () => {
          const band = state.globalBandFilter === btn.dataset.pick ? '' : btn.dataset.pick;
          [...document.querySelectorAll('.band-pill')].find((el) => el.dataset.band === band)?.click();
        })
    );
    root
      .querySelectorAll('[data-entity]')
      .forEach((btn) => (btn.onclick = () => api.openCountry(btn.dataset.entity, selection.slot)));
    const compare = root.querySelector('#compare-demo');
    compare.onclick = async () => {
      compare.disabled = true;
      const enable = !state.compareEnabled;
      if (state.analysisMode === 'dxer') return;
      if (enable && !api.slot('B')?.qsoData) {
        try {
          if (!demoSession || !(await sample('B', '3b9kw'))) {
            if (state.analysisMode === 'dxer' || !compare.isConnected) return;
            api.setCompareCount(2, true);
            select('#load-now').click();
            return;
          }
        } catch {
          if (state.analysisMode === 'dxer' || !compare.isConnected) return;
          api.setCompareCount(2, true);
          select('#load-now').click();
          return;
        }
      }
      api.setCompareCount(enable ? 2 : 1, true);
      go('main');
    };
    const marker = root.querySelector('.pointer');
    for (const button of root.querySelectorAll('[data-index-hour]')) {
      const i = Number(button.dataset.indexHour);
      button.onmouseenter = button.onfocus = () => {
        marker.hidden = false;
        marker.style.left = (100 * (i + 0.5)) / button.parentNode.children.length + '%';
        marker.dataset.side = i > button.parentNode.children.length / 2 ? 'left' : 'right';
        marker.dataset.label = button.getAttribute('aria-label');
      };
      button.onmouseleave = button.onblur = () => (marker.hidden = true);
      button.onclick = () =>
        api.openHour(
          selection.start + (cumulative ? 0 : i) * selection.interval,
          (cumulative ? i + 1 : 1) * selection.interval
        );
    }
  }
  return { start, restoreClassic, overview, bind, usesDashboard };
}
