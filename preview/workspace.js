import { createReportDesign } from './reports.js?v=6.11.1';
import { icon } from './icons.js?v=6.11.1';
import { land } from '../modules/geography/land.js?v=6.11.1';

const number = (value) => Math.round(value).toLocaleString('en-US');
const hour = 3600000;
const colors = ['#3368ed', '#e37d38', '#12a68b', '#a16ae1'];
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
  const call = api.escapeHtml(meta.stationCallsign || entry.label);
  return {
    entry,
    call,
    countries,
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
    color: index ? colors[index] : 'var(--accent)'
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
        <path d="${line}" stroke="${color}" stroke-linejoin="round" stroke-width="2.4" fill="none" vector-effect="non-scaling-stroke"/>`;
      if (j === 0 || n === 1) {
        const peak = values.indexOf(Math.max(...values));
        plot += `<circle cx="${x(peak)}" cy="${y(values[peak])}" r="4" fill="${color}" stroke="var(--card)" stroke-width="2"/>`;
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
      const value = data.map((m, j) => m.call + ' ' + number(series[j][i] || 0)).join(' · ');
      const label = time.toISOString().slice(0, 16).replace('T', ' ') + ' UTC · ' + value;
      return `<button data-index-hour="${i}" aria-label="${label}" title="${label}"></button>`;
    }).join('')}</div></div>`;
}

function map(m) {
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
    dots.push(`<circle cx="${dx}" cy="${dy}" r="${c.qsos > 50 ? 3.5 : 2.1}"/>`);
  }
  return `<svg class="reach" viewBox="0 0 720 290" aria-label="Worked countries at approximate DXCC coordinates" role="img">
    <path d="${land}" fill="var(--land)"/>
    <g fill="none" stroke="var(--accent)" stroke-width="1">${paths.join('')}</g>
    <g fill="var(--accent)">${dots.join('')}</g>
    ${positioned ? `<circle cx="${x}" cy="${y}" r="7" stroke="var(--card)" stroke-width="3" fill="var(--warm)"/>` : ''}
    </svg>`;
}

export function createPreview(api) {
  const { state, escapeHtml: esc, setActiveReportById: go } = api;
  const reportDesign = createReportDesign(api);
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
    const sheet = document.createElement('link');
    sheet.rel = 'stylesheet';
    sheet.href = './preview/design.css?v=6.11.1';
    await new Promise((resolve, reject) => {
      sheet.onload = resolve;
      sheet.onerror = reject;
      document.head.append(sheet);
    });
    body.insertAdjacentHTML(
      'afterbegin',
      `
      <header class="studio-bar"><button id="drawer" aria-label="Menu">${icon('menu', 20)}</button>
      <span class="event-label">${icon('radio', 19)}<strong id="contest-name"></strong></span>
      <div id="design-choices" class="switcher" role="group" aria-label="Page design"><button data-design="classic">Classic</button><button data-design="analytics">Analytics</button><button data-design="minimalistic">Minimalistic</button></div>
      <button id="shade" aria-label="Toggle light and dark themes"></button>
      <button type="button" data-competitors title="Find competitors" aria-label="Find competitors">${icon('layers')}<span>Find competitors</span></button>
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
      if (event.target.closest('[data-index]') && body.classList.contains('drawer-open')) setDrawer(false, true);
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
    const m = active[0];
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
      ['Countries', 'countries', 'countries'],
      ['Peak QSOs / UTC hour', 'peak', 'qs_by_hour_sheet']
    ];
    const kpis = items
      .map(
        ([label, prop, report]) => `<button class="metric" data-report="${report}"><span>${label}</span>
      ${active
        .map((d) => {
          const value = prop === 'countries' ? d.countries.length : d[prop];
          return `<b style="--series:${d.color}">${Number.isFinite(value) ? number(value) : '—'}</b>`;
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
              return `<div class="bar-item"><div><i style="width:${(100 * v) / max}%;background:${d.color}"></i></div><b>${number(v)}</b></div>`;
            })
            .join('')}</div></button>`
      )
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
      <h1>${active.map((d) => `<span style="--series:${d.color}">${d.call}</span>`).join('')}</h1>
      <p>${icon('map-pin', 15)} ${stations} <em>·</em> ${dates}</p></div>
      <div class="comparison-actions">
        <button type="button" data-competitors>Select competitors</button>
        <button id="compare-demo">${icon('columns-2')}${state.compareEnabled ? 'Single log' : 'Compare logs'}</button>
      </div></div>
      <div class="metrics">${kpis}</div>
      <div class="dashboard">
        <section class="pane rate-pane"><div class="pane-head"><h2>QSO activity</h2><div class="switcher"><button data-chart="rate" aria-pressed="${!cumulative}">Rate</button><button data-chart="total" aria-pressed="${cumulative}">Cumulative</button></div></div>
          <div class="meta">${cumulative ? 'Running total' : m.interval === 1 ? 'QSOs per hour' : 'QSOs per ' + m.interval + ' hours'} · UTC</div>
          ${chart(active, cumulative, concept === 'minimalistic')}</section>
        <section class="pane band-pane"><div class="pane-head"><h2>QSOs by band</h2><button class="go" data-report="summary" aria-label="Band summary">${icon('arrow-up-right', 19)}</button></div>
          <div class="band-list">${bars}</div></section>
        <section class="pane map-pane"><div class="pane-head"><h2>Contact map</h2><button class="go" data-report="countries" aria-label="All worked countries">${icon('arrow-up-right', 19)}</button></div>
          <div class="meta">${m.call} · ${m.countries.length} countries · Approximate locations</div>${map(m)}</section>
        <section class="pane country-pane"><div class="pane-head"><h2>Top countries${active.length > 1 ? ` · ${m.call}` : ''}</h2><button class="go" data-report="countries" aria-label="Countries report">${icon('arrow-up-right', 19)}</button></div>
          <div class="ranked">${top}</div></section>
      </div>
      <details class="original"><summary>Full station report</summary>${api.renderOriginal()}</details>
    </div>`;
  }

  function bind(reportId) {
    if (!usesDashboard()) return reportDesign.reset();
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
