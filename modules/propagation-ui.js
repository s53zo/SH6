import { buildPropagationPair, createPropagationClient } from './propagation.js?v=6.3.68';

const percent = value => Number.isFinite(value) ? Math.round(value * 100) + '%' : '—';

export function createPropagationUI() {
  const client = createPropagationClient();
  const jobs = new Map();
  const cells = new Set();
  let dialog;
  let frame = 0;

  function active(slot, id) {
    return Boolean(slot?.logFile && jobs.get(id)?.file === slot.logFile);
  }

  function cellHtml(qso, slotId) {
    if (!jobs.has(slotId) || !Number.isInteger(qso?.qsoNumber)) return '<td>—</td>';
    return '<td><sh6-propagation data-slot="' + slotId + '" data-qso="' + qso.qsoNumber + '"></sh6-propagation></td>';
  }

  function updateCell(cell) {
    const record = jobs.get(cell.dataset.slot)?.records.get(Number(cell.dataset.qso));
    const value = record?.incoming;
    const button = cell.firstElementChild;
    button.textContent = value ? percent(value.probability) : '…';
    button.disabled = !value;
    button.title = value?.error || 'Modeled reception at the log owner’s station. View both directions and prediction data.';
    button.setAttribute('aria-label', 'Propagation for QSO ' + cell.dataset.qso + ': ' + button.textContent);
  }

  function update() {
    if (frame) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      cells.forEach(updateCell);
      for (const status of document.querySelectorAll('[data-propagation-progress]')) {
        const ids = status.dataset.propagationProgress.split(',');
        const counts = ids.map(id => jobs.get(id)).filter(Boolean);
        if (!counts.length) continue;
        const total = counts.reduce((sum, job) => sum + job.records.size, 0);
        const done = counts.reduce((sum, job) => sum + job.done, 0);
        const unavailable = counts.reduce((sum, job) => sum + job.unavailable, 0);
        status.textContent = done + '/' + total + ' QSOs assessed' + (unavailable ? ' · ' + unavailable + ' without a percentage' : '');
      }
    });
  }

  function stop(id) {
    const job = jobs.get(id);
    if (!job) return;
    job.controller.abort();
    jobs.delete(id);
    if (dialog?.dataset.slot === id) dialog.close();
  }

  async function start(id, slot) {
    if (!slot?.logFile || active(slot, id)) return;
    stop(id);
    const data = slot.fullQsoData || slot.qsoData;
    const headerGrid = slot.rawLogText?.match(/^(?:HQ-)?GRID-LOCATOR:[ \t]*(\S+)/im)?.[1];
    const station = {
      stationCall: (slot.fullDerived || slot.derived)?.contestMeta?.stationCallsign,
      stationGrid: headerGrid
    };
    const job = { file: slot.logFile, station, records: new Map(), controller: new AbortController(), done: 0, unavailable: 0 };
    jobs.set(id, job);
    const pending = [], pairs = [];
    function recordResult(record, value) {
      record.incoming = value;
      job.done++;
      if (!Number.isFinite(value.probability)) job.unavailable++;
      update();
    }
    for (const qso of data.qsos) {
      const record = { qso };
      job.records.set(qso.qsoNumber, record);
      const built = buildPropagationPair(qso, station);
      if (built.error) recordResult(record, built);
      else {
        pending.push(record);
        pairs.push(built.pair);
      }
    }
    try {
      await client.predict(pairs, { signal: job.controller.signal, onResult: (i, value) => recordResult(pending[i], value) });
    } catch (error) {
      if (!job.controller.signal.aborted) {
        for (const record of pending) if (!record.incoming) recordResult(record, { error: error.message });
      }
    }
    update();
  }

  function element(tag, text) {
    const el = document.createElement(tag);
    if (text != null) el.textContent = text;
    return el;
  }

  function directionSummary(label, value) {
    if (value?.error) return label + ' · ' + value.error;
    const result = value?.result;
    if (!result) return label + ' · Loading…';
    const direction = [result.tx, result.rx].map(station => {
      const source = station?.source ? ' (' + station.source + ')' : '';
      return [station?.callsign, station?.grid].filter(Boolean).join(' ') + source;
    }).join(' → ');
    const assessment = Number.isFinite(value.probability) ? percent(value.probability) : 'No calibrated percentage for this mode';
    return label + ' · ' + direction + ' · ' + assessment;
  }

  async function showDetails(id, n) {
    const job = jobs.get(id);
    const record = job?.records.get(n);
    if (!record?.incoming) return;
    dialog?.close();
    const panel = element('dialog');
    dialog = panel;
    panel.className = 'log-propagation-dialog';
    panel.dataset.slot = id;
    const heading = element('h3', 'Propagation · QSO ' + n + ' · ' + record.qso.call);
    heading.id = 'log-propagation-title';
    panel.setAttribute('aria-labelledby', heading.id);
    const instant = new Date(record.qso.ts);
    const time = Number.isFinite(record.qso.ts) && Number.isFinite(instant.getTime()) ? instant.toISOString().slice(0, 16).replace('T', ' ') + ' UTC' : '';
    const frequency = record.qso.freq > 0 ? Number((record.qso.freq * 1000).toFixed(3)) + ' kHz' : record.qso.band + ' band centre';
    const incoming = element('p', directionSummary('At the log owner', record.incoming));
    const outgoing = element('p');
    const signal = element('table');
    signal.className = 'mtc';
    const signalDetails = element('details');
    signalDetails.append(element('summary', 'Signal and paths'), signal);
    const details = element('details');
    const raw = element('pre');
    details.append(element('summary', 'View prediction JSON'), raw);
    const copy = element('button', 'Copy JSON');
    copy.type = 'button';
    copy.addEventListener('click', async () => {
      try { await navigator.clipboard.writeText(raw.textContent); copy.textContent = 'Copied'; }
      catch { details.open = true; copy.textContent = 'Select JSON to copy'; }
    });
    details.append(copy);
    function refresh() {
      outgoing.textContent = directionSummary('At the worked station', record.outgoing);
      signal.replaceChildren();
      const names = [element('th', 'Modeled signal'), element('th', 'At log owner'), element('th', 'At worked station')];
      const header = signal.insertRow();
      header.append(...names);
      for (const [label, field, sigma] of [
        ['Short path', 'snr_sp_db', 'sigma_sp_db'],
        ['Long path', 'snr_lp_db', 'sigma_lp_db'],
        ['Combined', 'snr_total_db', 'sigma_total_db']
      ]) {
        const row = signal.insertRow();
        row.append(element('th', label));
        for (const direction of [record.incoming, record.outgoing]) {
          const prediction = direction?.result?.predictions?.[0];
          const snr = prediction?.[field], spread = prediction?.[sigma];
          let text = '—';
          if (Number.isFinite(snr) && !(field === 'snr_lp_db' && prediction.lp_evaluated === false)) {
            text = snr.toFixed(1) + (Number.isFinite(spread) ? ' ± ' + spread.toFixed(1) : '') + ' dB';
          }
          row.append(element('td', text));
        }
      }
      raw.textContent = JSON.stringify({ incoming: record.incoming, outgoing: record.outgoing || null }, null, 2);
    }
    const close = element('button', 'Close');
    close.type = 'button';
    close.addEventListener('click', () => panel.close());
    panel.addEventListener('close', () => { panel.remove(); if (dialog === panel) dialog = null; }, { once: true });
    panel.append(heading, element('p', [time, frequency, record.qso.mode].filter(Boolean).join(' · ')),
      incoming, outgoing, element('p', 'Percentage is the modeled chance of exceeding the mode’s reception threshold under quiet receiving conditions.'), signalDetails, details, close);
    refresh();
    document.body.append(panel);
    panel.showModal();
    if (!record.outgoing || record.outgoing.error) {
      const built = buildPropagationPair(record.qso, job.station, true);
      try {
        record.outgoing = built.error ? built : (await client.predict([built.pair], {signal: job.controller.signal}))[0];
      } catch (error) { record.outgoing = { error: error.message }; }
      refresh();
    }
  }

  customElements.define('sh6-propagation', class extends HTMLElement {
    connectedCallback() {
      if (!this.firstElementChild) {
        const button = element('button');
        button.type = 'button';
        button.addEventListener('click', () => showDetails(this.dataset.slot, Number(this.dataset.qso)));
        this.append(button);
      }
      cells.add(this);
      updateCell(this);
    }
    disconnectedCallback() { cells.delete(this); }
  });

  return { active, cellHtml, start, stop, update };
}
