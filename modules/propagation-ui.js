import { buildPropagationPair, createPropagationClient } from './propagation.js?v=6.3.74';

const percent = value => Number.isFinite(value) ? Math.round(value * 100) + '%' : '—';

export function createPropagationUI(onProgress) {
  const client = createPropagationClient();
  const jobs = new Map();
  const cells = new Set();
  let dialog;
  let frame = 0;

  function active(slot, id, peer = null) {
    const job = jobs.get(id);
    return Boolean(slot?.logFile && job?.file === slot.logFile
      && job.peerId === (peer?.id || null) && job.peerFile === (peer?.slot?.logFile || null));
  }

  function cellHtml(qso, slotId) {
    if (!jobs.has(slotId) || !Number.isInteger(qso?.qsoNumber)) return '<td>—</td>';
    return '<td><sh6-propagation data-slot="' + slotId + '" data-qso="' + qso.qsoNumber + '"></sh6-propagation></td>';
  }

  function updateCell(cell) {
    const job = jobs.get(cell.dataset.slot);
    const record = job?.records.get(Number(cell.dataset.qso));
    if (!job || !record) {
      cell.replaceChildren();
      return;
    }
    const stations = job.stations;
    if (cell.childElementCount !== stations.length) {
      cell.replaceChildren();
      stations.forEach((station, i) => {
        if (i) cell.append(' / ');
        const button = element('button');
        button.type = 'button';
        button.addEventListener('click', () => showDetails(cell.dataset.slot, Number(cell.dataset.qso), i));
        cell.append(button);
      });
    }
    stations.forEach((station, i) => {
      const value = record.values[i];
      const receiver = value?.result?.rx?.callsign || station.stationCall || 'log owner';
      const button = cell.children[i];
      button.textContent = value ? percent(value.probability) : '…';
      button.disabled = !value;
      button.title = record.qso.call + ' → ' + receiver + (value?.error ? ' · ' + value.error : '');
      button.setAttribute('aria-label', button.title + ' · ' + button.textContent);
    });
  }

  function update() {
    if (frame) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      cells.forEach(updateCell);
      if (onProgress) {
        const progress = { total: 0, done: 0, unavailable: 0, errors: 0 };
        for (const job of jobs.values()) {
          progress.total += job.records.size * job.stations.length;
          progress.done += job.done;
          progress.unavailable += job.unavailable;
          progress.errors += job.errors;
        }
        onProgress(jobs.size ? progress : null);
      }
    });
  }

  function cancelJob(id) {
    const job = jobs.get(id);
    if (!job) return;
    job.controller.abort();
    jobs.delete(id);
    if (dialog?.dataset.slot === id) dialog.close();
    update();
  }

  function stop(id) {
    for (const [key, job] of jobs) {
      if (key === id || job.peerId === id) cancelJob(key);
    }
  }

  function stationFor(slot) {
    const qsos = (slot.fullQsoData || slot.qsoData).qsos;
    const stationCall = (slot.fullDerived || slot.derived)?.contestMeta?.stationCallsign || qsos[0]?.raw?.STATION_CALLSIGN;
    let stationGrid = slot.rawLogText?.match(/^(?:HQ-)?GRID-LOCATOR:[ \t]*(\S+)/im)?.[1];
    if (!stationGrid) {
      const grids = new Set();
      for (const q of qsos) {
        const grid = q.raw?.MY_GRIDSQUARE || q.myGrid;
        if (grid && (!q.raw?.STATION_CALLSIGN || q.raw.STATION_CALLSIGN === stationCall)) grids.add(grid.trim().toUpperCase());
        if (grids.size > 1) break;
      }
      if (grids.size === 1) stationGrid = grids.values().next().value;
    }
    return { stationCall, stationGrid };
  }

  async function start(id, slot, peer = null) {
    if (!slot?.logFile || active(slot, id, peer)) return;
    cancelJob(id);
    const stations = [stationFor(slot)];
    if (peer) stations.push(stationFor(peer.slot));
    const job = { file: slot.logFile, peerId: peer?.id || null, peerFile: peer?.slot?.logFile || null,
      stations, records: new Map(), controller: new AbortController(), done: 0, unavailable: 0, errors: 0 };
    jobs.set(id, job);
    const pending = [], pairs = [];
    function recordResult(request, value, serviceError = Boolean(value.error)) {
      request.record.values[request.receiver] = value;
      job.done++;
      if (!Number.isFinite(value.probability)) job.unavailable++;
      if (serviceError) job.errors++;
      update();
    }
    for (const qso of (slot.fullQsoData || slot.qsoData).qsos) {
      const record = { qso, values: [] };
      job.records.set(qso.qsoNumber, record);
      stations.forEach((station, receiver) => {
        // Preserve the transmitter, frequency, mode and instant. The row's
        // station-side ADIF fields belong only to its own receiving station.
        const pathQso = receiver === 0 ? qso : {
          ...qso, myGrid: station.stationGrid,
          raw: { ...qso.raw, STATION_CALLSIGN: station.stationCall, MY_GRIDSQUARE: station.stationGrid }
        };
        const built = buildPropagationPair(pathQso, station);
        const request = { record, receiver };
        if (built.error) recordResult(request, built, false);
        else {
          pending.push(request);
          pairs.push(built.pair);
        }
      });
    }
    update();
    try {
      await client.predict(pairs, { signal: job.controller.signal, onResult: (i, value) => recordResult(pending[i], value) });
    } catch (error) {
      if (!job.controller.signal.aborted) {
        for (const request of pending) {
          if (!request.record.values[request.receiver]) recordResult(request, { error: error.message });
        }
      }
    }
    update();
  }

  function element(tag, text) {
    const el = document.createElement(tag);
    if (text != null) el.textContent = text;
    return el;
  }

  function showDetails(id, n, receiver) {
    const job = jobs.get(id);
    const record = job?.records.get(n);
    const incoming = record?.values[receiver];
    if (!incoming) return;
    dialog?.close();
    const { qso } = record;
    const { result, probability, weather } = incoming;
    const prediction = result?.predictions?.[0];
    const tx = result?.tx?.callsign || qso.call;
    const rx = result?.rx?.callsign || job.stations[receiver].stationCall || 'Log owner';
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
      cells.add(this);
      updateCell(this);
    }
    disconnectedCallback() { cells.delete(this); }
  });

  return { active, cellHtml, start, stop, update };
}
