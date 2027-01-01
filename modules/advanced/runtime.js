import { analyzeSlot, comparable } from './model.js?v=6.15.1';
import { validSpots, predictionSamples } from './evidence.js?v=6.15.1';
import { reports } from './reports.js?v=6.15.1';
import { mountReplay } from './replay.js?v=6.15.1';
import { createDisplay, escape, action, select, note } from './display.js?v=6.15.1';
import { createPropagationClient } from '../propagation.js?v=6.15.1';

const requiredPeer = new Set(['gap', 'overlap', 'signal']);
const optionalPeer = new Set(['openings', 'changes', 'survival', 'map', 'plan']);
const sources = {
  openings: ['rbn', 'spots'],
  map: ['rbn', 'spots'],
  signal: ['rbn'],
  runs: ['rbn'],
  impact: ['spots']
};
const windows = { gap: [15, 30, 60], map: [5, 15, 30, 60], signal: [1, 2, 5, 10], changes: [5, 10, 15, 30] };
const bandReports = new Set(['overlap', 'openings', 'signal', 'runs', 'operators', 'survival', 'impact']);

export function createAdvancedReports(api) {
  const cache = new WeakMap();
  const identities = new WeakMap();
  let client;
  const options = new Map();
  let active, stopPlayback, primary, reference, pending, restoreFocus;
  let predictions = new Map();
  let previousLogs = [];
  // A file can be reloaded, or absent in a restored session. Track the parsed
  // log identity without keeping replaced files and their contacts alive.
  function logIdentity({ id, slot }) {
    const data = slot.fullQsoData || slot.qsoData;
    if (!identities.has(data)) identities.set(data, {});
    return { id, token: identities.get(data) };
  }
  const geo = {
    origin: (log) => log.origin,
    remote: (q) => api.deriveRemoteLatLon(q, api.lookupPrefix(q.call)),
    receiver: (call) => api.lookupPrefix(call),
    bearing: (a, b) => api.bearingDeg(a.lat, a.lon, b.lat, b.lon)
  };

  function source(entry) {
    const { slot } = entry;
    const data = slot.fullQsoData || slot.qsoData;
    const derived = slot.fullDerived || slot.derived;
    let item = cache.get(data);
    if (!item || item.derived !== derived || item.id !== entry.id || item.version !== slot.logVersion) {
      const header = slot.rawLogText?.match(/^(?:HQ-)?GRID-LOCATOR:[ \t]*(\S+)/im)?.[1];
      const location = header && api.gridToLatLon(header);
      const origin = location || api.deriveStation(data.qsos);
      item = {
        ...analyzeSlot(entry),
        derived,
        origin,
        version: slot.logVersion,
        grid: location ? header : ['grid', 'lookup'].includes(origin?.source) ? origin.value : ''
      };
      cache.set(data, item);
    }
    return item;
  }

  function project(log, band) {
    const include = (e) => !band || e.band === band;
    const history = (type) => validSpots(api.getSpotStateBySource(log.slot, type), log).filter(include);
    const rbn = history('rbn'),
      cluster = history('spots');
    return {
      ...log,
      rows: log.rows.filter(include),
      rbn,
      cluster,
      spots: [...rbn, ...cluster].sort((a, b) => a.ts - b.ts)
    };
  }

  function needsRetry(s) {
    return (
      s.status === 'error' || (s.status === 'ready' && (s.errors?.length || s.truncatedOfUs || s.notFound))
    );
  }

  function historyStatus(s, log, type) {
    if (s.status === 'idle' || s.status === 'loading') return 'loading…';
    if (s.status === 'qrx') return 'waiting to retry';
    if (s.status !== 'ready') return s.error || s.status || 'unavailable';
    if (s.notFound) return 'no archive';
    const count = (type === 'rbn' ? log.rbn : log.cluster).length;
    const days = type === 'rbn' && s.selectedDays?.length ? ' · ' + s.selectedDays.join(', ') : '';
    const error = s.errors?.[0]?.error;
    const partial = needsRetry(s)
      ? ' (' + (count ? 'partial' : 'unavailable') + (error ? ' · ' + error : '') + ')'
      : '';
    return count + (count === 1 ? ' report' : ' reports') + partial + days;
  }

  function evidenceControls(key, logs) {
    return (sources[key] || [])
      .map((type) => {
        const name = type === 'rbn' ? 'RBN' : 'Cluster';
        const states = logs.map((log) => api.getSpotStateBySource(log.slot, type));
        const info = states.map((s, i) => logs[i].call + ' · ' + historyStatus(s, logs[i], type));
        const retry = states.some(needsRetry) ? action(type, 'Retry ' + name) : '';
        return `<div class="adv-controls"><strong>${name}</strong><span role="status">${escape(info.join(' / '))}</span>${retry}</div>`;
      })
      .join('');
  }

  function render(reportId, entries) {
    const key = reportId.slice('advanced_'.length);
    const available = entries.filter((e) => e.slot.derived);
    const logs = available.map(logIdentity);
    if (
      logs.length !== previousLogs.length ||
      logs.some(({ id, token }, i) => id !== previousLogs[i].id || token !== previousLogs[i].token)
    ) {
      pending?.abort();
      pending = null;
      predictions = new Map();
      client = createPropagationClient();
      previousLogs = logs;
      restoreFocus = null;
      options.clear();
    }
    if (active && active.reportId !== reportId) {
      pending?.abort();
      pending = null;
    }
    if (!options.has(key))
      options.set(key, {
        key: 'band',
        side: '',
        band: '',
        search: '',
        order: 'loss',
        minutes: key === 'signal' ? 5 : 15,
        limit: null,
        minimum: 1,
        path: 'short',
        speed: 500,
        position: 0,
        include: true
      });
    const settings = options.get(key);
    const ui = createDisplay(key === 'overlap' ? 1000 : undefined);
    const ctx = { scpActivity: api.scpActivity, key, settings, ui, geo, predictions, reportId, sortBands: api.sortBands };
    active = ctx;
    const wrap = (html) => `<section class="advanced-report" data-advanced="${key}">${html}</section>`;
    if (!available.length)
      return wrap(note('Load a contest log to start this analysis.') + action('start', 'Load logs'));
    const first = available.find((e) => e.id === primary) || available[0];
    primary = first.id;
    const peers = available.filter((e) => e.id !== first.id);
    const second = peers.find((e) => e.id === reference) || peers[0];
    const needs = requiredPeer.has(key);
    const canCompare = needs || optionalPeer.has(key);
    const logOptions = (list) =>
      list.map((e) => [
        e.id,
        e.label + ' · ' + (e.slot.derived.contestMeta?.stationCallsign || e.slot.logFile?.name || '')
      ]);
    const toolbar = [select('primary', 'Primary', logOptions(available), primary)];
    if (canCompare && peers.length) {
      const choices = logOptions(peers);
      if (!needs) choices.unshift(['', 'Primary only']);
      toolbar.push(select('reference', 'Reference', choices, needs || settings.include ? second.id : ''));
    }
    const a = source(first);
    const b = canCompare && second && (needs || settings.include) ? source(second) : null;
    if (b) reference = b.id;
    const controls = () => `<div class="adv-controls">${toolbar.join('')}</div>`;
    if (needs && !b)
      return wrap(
        controls() +
          note('Choose two or more logs on Start, then load the reference station.') +
          action('start', 'Load reference log')
      );
    if (!a.rows.length || (b && !b.rows.length))
      return wrap(controls() + note('Each selected log needs dated contacts.'));
    if (b && !['plan', 'overlap'].includes(key) && !comparable(a, b)) {
      return wrap(controls() + note('Choose logs from the same contest with overlapping UTC times.'));
    }
    if (b && key === 'plan' && a.source.meta.contestId !== b.source.meta.contestId)
      return wrap(controls() + note('Select the same contest for both logs or use Primary only.'));
    const bands = api.sortBands([...new Set([a, b].filter(Boolean).flatMap((log) => log.source.bands))]);
    if (!bands.includes(settings.band)) settings.band = '';
    if (bandReports.has(key))
      toolbar.push(select('band', 'Band', [['', 'All bands'], ...bands], settings.band));
    if (windows[key])
      toolbar.push(
        select(
          'minutes',
          key === 'signal' ? 'Pair within' : 'Window',
          windows[key].map((m) => [m, m + ' min']),
          settings.minutes
        )
      );
    if (!settings.limit) settings.limit = /ARRL.*10/i.test(a.source.meta.contestId) ? 36 : 48;
    ctx.bands = bands;
    ctx.a = project(a, settings.band);
    ctx.b = b ? project(b, settings.band) : null;
    ctx.logs = [ctx.a, ctx.b].filter(Boolean);
    ctx.evidenceLogs = ['signal', 'map'].includes(key) ? ctx.logs : [ctx.a];
    ctx.keyFor = (w) => {
      const remote = w.own[0]?.call || w.peer[0]?.call || w.rbn[0]?.spotter || w.cluster[0]?.spotter;
      return JSON.stringify([
        a.id,
        a.source.meta.stationCallsign,
        a.grid,
        api.getCallsignGrid(remote),
        b?.id,
        w.start,
        w.country,
        w.band,
        w.own[0]?.call,
        w.peer[0]?.call,
        w.rbn[0]?.spotter,
        w.cluster[0]?.spotter
      ]);
    };
    const missing = ctx.logs.reduce((sum, l) => sum + l.source.undated.length, 0);
    const help = missing ? note(missing + ' undated contacts excluded.') : '';
    const scoreHelp = ['gap', 'changes', 'runs', 'operators', 'plan', 'impact'].includes(key)
      ? note(
          'Credits are first awards from full-log scoring. ' +
            ctx.logs
              .map(
                (l) =>
                  l.call +
                  ': ' +
                  (l.hasPoints ? 'computed points' : 'logged points where available') +
                  (l.source.supported ? '' : ', multiplier credits unavailable')
              )
              .join(' · ')
        )
      : '';
    const required = key === 'signal' || key === 'impact' ? sources[key][0] : null;
    const history = required
      ? ctx.evidenceLogs.map((log) => api.getSpotStateBySource(log.slot, required))
      : [];
    let content;
    if (history.some((s) => ['idle', 'loading', 'qrx'].includes(s.status))) {
      content = note(
        key === 'signal' ? 'Loading RBN observations for both stations…' : 'Loading cluster spots…'
      );
    } else if (history.some((s) => s.status === 'error' || (needsRetry(s) && !s.raw?.ofUsSpots?.length))) {
      content = note('History unavailable. Retry the failed source to calculate this report.');
    } else {
      content = reports[key](ctx);
    }
    return wrap(controls() + evidenceControls(key, ctx.evidenceLogs) + help + scoreHelp + content);
  }

  async function predict(ctx, root, button) {
    const status = root.querySelector('[data-adv-predictions]');
    pending?.abort();
    const visible = ctx.ui.visibleRows();
    // Display labels may fall back to a filename or slot letter. Never send
    // either of those identifiers to the propagation service.
    const stationCall = ctx.a.source.meta.stationCallsign;
    if (!stationCall) {
      status.textContent = 'A primary station callsign is required for SondaML.';
      return;
    }
    const station = { stationCall, stationGrid: ctx.a.grid };
    const jobs = visible.map((w) => ({
      key: ctx.keyFor(w),
      samples: predictionSamples(w, station, api.getCallsignGrid)
    }));
    const valid = jobs.flatMap((j) => j.samples).filter((s) => s.pair);
    const controller = new AbortController();
    pending = controller;
    button.disabled = true;
    status.textContent = 'Calculating ' + valid.length + ' historical path samples…';
    try {
      const result = await client.predict(
        valid.map((s) => s.pair),
        { signal: controller.signal }
      );
      if (controller.signal.aborted || pending !== controller) return;
      valid.forEach((s, i) => Object.assign(s, result[i]));
      for (const job of jobs) ctx.predictions.set(job.key, job.samples);
      if (active?.reportId === ctx.reportId && active.a?.id === ctx.a.id && active.b?.id === ctx.b?.id) {
        ctx.settings.notice = valid.length
          ? valid.filter((s) => s.probability != null).length +
            ' of ' +
            valid.length +
            ' predictions available. Select a result for details.'
          : 'No supported historical paths in this page. SondaML covers 80m through 10m.';
        if (root.isConnected) {
          ctx.ui.refreshTables(root);
          status.textContent = ctx.settings.notice;
        } else api.refresh();
      }
    } catch (error) {
      if (!controller.signal.aborted) status.textContent = error.message;
    } finally {
      if (pending === controller) pending = null;
      button.disabled = false;
    }
  }

  function bind(container, reportId) {
    stopPlayback?.();
    stopPlayback = null;
    const focus = restoreFocus;
    restoreFocus = null;
    const root = container.querySelector('[data-advanced]');
    if (!root || !active || active.reportId !== reportId) {
      pending?.abort();
      pending = null;
      active = null;
      return;
    }
    const ctx = active;
    const settings = ctx.settings;
    ctx.ui.mount(root);
    // Start only after a valid report is mounted. Exports and incomplete comparisons never fetch.
    if (ctx.evidenceLogs && sources[ctx.key]) {
      queueMicrotask(() => {
        if (active !== ctx || !root.isConnected) return;
        for (const source of sources[ctx.key]) api.ensureSpotHistory?.(source, ctx.evidenceLogs);
      });
    }
    if (focus?.reportId === reportId && root.ownerDocument.activeElement === root.ownerDocument.body) {
      const control =
        focus.name === 'callSide'
          ? root.querySelector('[data-call-side][aria-pressed="true"]')
          : focus.name
            ? [...root.querySelectorAll('[data-adv-setting]')].find(
                (el) => el.dataset.advSetting === focus.name
              )
            : root.querySelector('[data-adv-search] input');
      control?.focus({ preventScroll: true });
    }
    const status = root.querySelector('[data-adv-predictions]');
    if (status) status.textContent = settings.notice || '';
    if (root.querySelector('[data-replay]')) stopPlayback = mountReplay(root, ctx.logs, settings, geo);
    function refresh(changed) {
      const focused = root.ownerDocument?.activeElement;
      if (
        focused &&
        root.contains(focused) &&
        (changed ? focused.dataset.advSetting === changed : focused.closest('[data-adv-search]'))
      ) {
        restoreFocus = { reportId, name: changed };
      }
      settings.notice = '';
      if (!['speed', 'path', 'band'].includes(changed)) settings.position = 0;
      pending?.abort();
      api.refresh();
    }
    root.onchange = (event) => {
      const name = event.target.dataset.advSetting;
      if (!name) return;
      const value = event.target.value;
      if (name === 'primary') {
        if (value === ctx.b?.id) reference = primary;
        primary = value;
      } else if (name === 'reference') {
        if (value) reference = value;
        settings.include = Boolean(value);
      } else if (name === 'limit')
        settings.limit = Math.max(1, Math.min(168, Math.round(Number(value) || 1)));
      else settings[name] = ['minutes', 'speed', 'minimum'].includes(name) ? Number(value) : value;
      refresh(name);
    };
    root.onsubmit = (event) => {
      if (!event.target.matches('[data-adv-search]')) return;
      event.preventDefault();
      settings.search = event.target.elements.search.value.trim().toUpperCase();
      refresh();
    };
    root.onclick = (event) => {
      const filter = event.target.closest('[data-call-side]');
      if (filter?.dataset.callSide != null && active === ctx) {
        settings.side = filter.dataset.callSide;
        restoreFocus = { reportId, name: 'callSide' };
        refresh('callSide');
        return;
      }
      const button = event.target.closest('[data-adv-action]');
      if (!button || active !== ctx) return;
      const name = button.dataset.advAction;
      if (name === 'start') api.openStart();
      if (name === 'predict') predict(ctx, root, button);
      if (name === 'rbn' || name === 'spots') {
        button.disabled = true;
        const load = name === 'rbn' ? api.loadRbnForCurrentLog : api.loadSpotsForCurrentLog;
        Promise.allSettled(
          ctx.evidenceLogs
            .filter((l) => needsRetry(api.getSpotStateBySource(l.slot, name)))
            .map((l) => load(l.slot, true))
        ).then(() => {
          if (active === ctx) api.refresh();
        });
      }
    };
  }
  function activityLogs(reportId) {
    if (active?.reportId !== reportId || !active.logs) return [];
    return active.logs.map((log) => ({
      name: log.call,
      logFile: log.slot.logFile,
      rows: log.rows,
      range: { minTs: log.start, maxTs: log.end }
    }));
  }
  return { render, bind, activityLogs };
}
