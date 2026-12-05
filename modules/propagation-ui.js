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
    button.title = value?.error || 'Modeled reception at the log owner’s station. View the signal path and estimate.';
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

  function showDetails(id, n) {
    const job = jobs.get(id);
    const record = job?.records.get(n);
    if (!record?.incoming) return;
    dialog?.close();
    const { qso, incoming } = record;
    const { result, probability, weather } = incoming;
    const prediction = result?.predictions?.[0];
    const tx = result?.tx?.callsign || qso.call;
    const rx = result?.rx?.callsign || job.station.stationCall || 'Log owner';
    const panel = element('dialog');
    dialog = panel;
    panel.className = 'log-propagation-dialog';
    panel.dataset.slot = id;
    const heading = element('h3', tx + ' → ' + rx);
    heading.id = 'log-propagation-title';
    panel.setAttribute('aria-labelledby', heading.id);
    const instant = new Date(qso.ts);
    const time = Number.isFinite(qso.ts) && Number.isFinite(instant.getTime())
      ? instant.toISOString().slice(0, 16).replace('T', ' ') + ' UTC' : '';
    const frequency = qso.freq > 0 ? Number((qso.freq * 1000).toFixed(3)) + ' kHz' : '';
    panel.append(heading, element('p', [time, qso.band, qso.mode, frequency].filter(Boolean).join(' · ')));
    if (Number.isFinite(probability)) {
      panel.append(element('strong', percent(probability) + ' predicted reception'),
        element('p', 'Estimated chance that ' + rx + ' could hear ' + tx + ' under quiet receiving conditions.'));
    } else {
      panel.append(element('p', incoming.error || 'No reception percentage is available for this mode.'));
    }
    if (prediction) {
      const share = prediction.weight_lp;
      if (prediction.lp_evaluated === false) panel.append(element('p', 'Only the short path was evaluated.'));
      else if (Number.isFinite(share)) {
        const path = share < 0.01 ? 'Almost all predicted signal power came over the short path.'
          : share > 0.99 ? 'Almost all predicted signal power came over the long path.'
          : 'The long path contributed ' + percent(share) + ' of the predicted signal power.';
        panel.append(element('p', path));
      }
      const stations = [result.tx, result.rx].filter(station => station?.grid);
      if (stations.length) panel.append(element('p', stations.map(s => s.callsign + ' in ' + s.grid).join(' → ')));
      const details = element('details');
      details.append(element('summary', 'How was this estimated?'));
      const assessment = prediction.mode_assessment;
      const signal = assessment?.adjusted_snr_db;
      const threshold = assessment?.threshold_db;
      if (Number.isFinite(signal) && Number.isFinite(threshold)) {
        const margin = signal - threshold;
        details.append(element('p', 'The estimated signal-to-noise ratio was ' + signal.toFixed(1) + ' dB, '
          + Math.abs(margin).toFixed(1) + ' dB ' + (margin < 0 ? 'below' : 'above')
          + ' the ' + qso.mode + ' reception threshold of ' + threshold + ' dB.'));
      } else if (Number.isFinite(prediction.snr_total_db)) {
        details.append(element('p', 'The model estimated a signal-to-noise ratio of ' + prediction.snr_total_db.toFixed(1) + ' dB on its 100 W WSPR reference.'));
      }
      if (Number.isFinite(prediction.sigma_total_db)) details.append(element('p', 'Model uncertainty was about ' + prediction.sigma_total_db.toFixed(1) + ' dB.'));
      for (const station of stations) {
        if (station.source) details.append(element('p', station.callsign + ' grid source: ' + (station.source === 'sh6' ? 'SH6 callsign lookup' : 'supplied grid (' + station.grid + ')') + '.'));
      }
      const missing = weather?.[prediction.weather_id]?.fallback_inputs;
      if (missing?.length) details.append(element('p', 'Some weather observations were missing. The model used fallback estimates for ' + missing.join(', ') + '.'));
      const copy = element('button', 'Copy technical data');
      copy.type = 'button';
      copy.addEventListener('click', async () => {
        const json = JSON.stringify(incoming, null, 2);
        try { await navigator.clipboard.writeText(json); copy.textContent = 'Copied'; }
        catch {
          const field = element('textarea');
          field.readOnly = true;
          field.value = json;
          field.setAttribute('aria-label', 'Technical data for manual copy');
          copy.replaceWith(field);
          field.select();
        }
      });
      details.append(copy);
      panel.append(details);
    }
    const close = element('button', 'Close');
    close.type = 'button';
    close.addEventListener('click', () => panel.close());
    panel.addEventListener('close', () => { panel.remove(); if (dialog === panel) dialog = null; }, { once: true });
    panel.append(close);
    document.body.append(panel);
    panel.showModal();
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
