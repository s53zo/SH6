import { parseReport } from './parser.js?v=6.11.6';
import { analyse, publicReportQuery } from './model.js?v=6.11.6';

let dialog;
const fmt = (n) => (n == null ? '—' : n.toLocaleString('en-US'));
function element(tag, text) {
  const node = document.createElement(tag);
  node.textContent = text;
  return node;
}
function table(headers, rows) {
  const t = document.createElement('table');
  const head = t.createTHead().insertRow();
  for (const label of headers) head.append(element('th', label));
  const body = t.createTBody();
  for (const values of rows) {
    const row = body.insertRow();
    for (const value of values) row.insertCell().textContent = value ?? '—';
  }
  const wrapper = element('div', '');
  wrapper.className = 'ubn-grid';
  wrapper.append(t);
  return wrapper;
}
function render(root, r) {
  root.replaceChildren(element('h2', [r.call, r.title || r.format].filter(Boolean).join(' · ')));
  const summary = element('div', '');
  summary.className = 'ubn-summary';
  for (const [name, n] of [
    ['Final score', r.finalscore],
    ['Score loss', r.rawscore != null && r.finalscore != null ? r.rawscore - r.finalscore : null],
    ['Error entries', r.rows.filter((x) => x.group === 'Error').length],
    ['QTC errors', r.rows.filter((x) => x.group === 'QTC').length],
    ['Lost multiplier entries', r.rows.filter((x) => x.group === 'Multiplier').length]
  ]) {
    if (n == null || (name === 'QTC errors' && r.format !== 'WAE')) continue;
    const card = element('div', name);
    card.append(element('strong', fmt(n)));
    summary.append(card);
  }
  root.append(summary);
  const errors = r.rows.filter((x) => x.group === 'Error');
  if (r.embedded) root.append(element('p', 'Using the contact list embedded in this report.'));
  if (r.loaded)
    root.append(
      element(
        'p',
        fmt(r.loaded) +
          ' logged QSOs · ' +
          fmt(r.operators) +
          ' with operator data. Error matches: ' +
          ['Exact', 'Probable', 'Ambiguous', 'Unmatched']
            .map((k) => k + ' ' + errors.filter((x) => x.status === k).length)
            .join(' · ')
      )
    );
  if (r.enriched !== null)
    root.append(
      element(
        'p',
        fmt(r.enriched) + ' of ' + fmt(r.loaded) + ' logged contacts linked to ADIF by exact minute.'
      )
    );
  if (!r.call || !r.rows.some((x) => x.date))
    root.append(
      element(
        'p',
        'Incomplete station or date metadata. Verify the selected contest and log before interpreting matches.'
      )
    );
  if (r.skipped || r.checks.some(([, a, b]) => a !== b))
    root.append(
      element(
        'strong',
        'Review incomplete import. ' + r.skipped + ' skipped lines. Check organizer totals below.'
      )
    );
  const toolbar = element('div', '');
  toolbar.className = 'ubn-toolbar';
  const view = element('select', '');
  view.setAttribute('aria-label', 'UBN analysis');
  const filter = element('input', '');
  filter.type = 'search';
  filter.placeholder = 'Search calls, errors, operators…';
  filter.setAttribute('aria-label', 'Filter report entries');
  const content = element('section', '');
  toolbar.append(view, filter);
  root.append(toolbar, content);
  const dimensions = {
    operator: 'Operators',
    band: 'Bands',
    operatorBand: 'Operators by band',
    radio: 'Radio',
    station: 'Logging station',
    style: 'Run vs S&P',
    time: 'Timeline · UTC'
  };
  const groups = [...new Set(r.rows.map((x) => x.group))];
  for (const [value, label] of Object.entries({
    summary: 'Overview',
    all: 'All entries',
    ...Object.fromEntries(groups.map((k) => [k, k + ' entries'])),
    ...dimensions
  }))
    view.add(new Option(label, value));
  function draw() {
    const k = view.value;
    content.replaceChildren();
    filter.hidden = k === 'summary' || Object.hasOwn(dimensions, k);
    if (k === 'summary') {
      const metrics = {
        score: 'Score',
        qsos: 'QSOs',
        qtcs: 'QTCs',
        'qso points': 'QSO points',
        mults: 'Multipliers',
        zones: 'Zones',
        countries: 'Countries'
      };
      const values = Object.entries(metrics)
        .filter(([key]) => r['raw' + key] != null || r['final' + key] != null)
        .map(([key, label]) => [label, fmt(r['raw' + key]), fmt(r['final' + key])]);
      if (r.errorRate)
        content.append(
          element('p', 'Official error rate ' + r.errorRate + ' · Duplicates removed ' + fmt(r.duplicates))
        );
      if (r.rawscore > 0 && r.finalscore != null)
        content.append(
          element('p', 'Score reduction ' + (100 * (1 - r.finalscore / r.rawscore)).toFixed(2) + '%')
        );
      if (r.claimed != null) content.append(element('p', 'Claimed score ' + fmt(r.claimed)));
      if (r.bonus != null) content.append(element('p', 'ON bonus ' + fmt(r.bonus)));
      if (values.length) content.append(table(['Organizer totals', 'Raw', 'Final'], values));
      if (r.checks.length) content.append(table(['Reconciliation', 'Reported', 'Parsed'], r.checks));
      const types = new Map();
      for (const x of r.rows) types.set(x.type, (types.get(x.type) || 0) + 1);
      content.append(table(['Finding', 'Entries'], [...types]));
      return;
    }
    if (Object.hasOwn(dimensions, k)) {
      const rows = r.totals
        .filter((x) => x.dimension === k)
        .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
      if (!rows.length) {
        content.append(
          element('p', 'No data for this breakdown. Attach a matching log with the relevant fields.')
        );
        return;
      }
      content.append(
        element(
          'p',
          'Share of loaded QSOs with a matched error, including probable matches. All logged contacts form the denominator, including duplicates. Reverse reports and QTCs are separate.'
        )
      );
      content.append(
        table(
          [
            dimensions[k],
            'Logged',
            'NIL',
            'Call',
            'Exchange',
            'All errors',
            'Lost mult. entries',
            'Affected QSOs',
            'Share'
          ],
          rows.map((g) => [
            g.name,
            g.qsos || '—',
            g.nil,
            g.call,
            g.exchange,
            g.errors,
            g.mults,
            g.matched,
            g.qsos ? ((100 * g.matched) / g.qsos).toFixed(2) + '%' : '—'
          ])
        )
      );
      return;
    }
    const values = r.rows
      .filter((x) => k === 'all' || x.group === k)
      .map((x) => [x.type, x.date, x.time, x.band, x.mode, x.call, x.status, x.operator, x.radio, x.detail])
      .filter((v) => v.join(' ').toUpperCase().includes(filter.value.toUpperCase()));
    content.append(
      element('p', values.length + ' entries'),
      table(
        ['Finding', 'Date', 'UTC', 'Band', 'Mode', 'Call', 'Match', 'Operator', 'Radio', 'Detail'],
        values
      )
    );
  }
  view.onchange = () => {
    filter.value = '';
    draw();
  };
  filter.oninput = draw;
  draw();
}
async function readFile(file) {
  if (file.size > 32 * 1024 * 1024) throw Error('Choose a file under 32 MiB.');
  return file.text();
}
async function fromUrl(value) {
  const query = publicReportQuery(value);
  const base = ['localhost', '127.0.0.1'].includes(location.hostname)
    ? 'http://127.0.0.1:8766'
    : 'https://azure.s53m.com';
  const response = await fetch(base + '/cors/ubn?' + query, {
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
    redirect: 'error',
    signal: AbortSignal.timeout(25000)
  }).catch(() => null);
  if (!response?.ok)
    throw Error('UA9QCQ importer unavailable. Save the original page as HTML and select File.');
  return response.text();
}
export function openWorkspace(slots, parseAdif) {
  if (!dialog) {
    dialog = document.createElement('dialog');
    dialog.id = 'ubn';
    dialog.setAttribute('aria-labelledby', 'ubnTitle');
    document.body.append(dialog);
    dialog.innerHTML = `
 <header><h2 id="ubnTitle">Log checking report · UBN</h2><button type="button" id="ubnClose">Close</button></header>
 <form autocomplete="off">
 <p>Load the organizer’s report by itself or add a matching log to identify operators and radios. Local files and pasted reports stay in this tab.</p>
 <div class="ubn-fields"><label>Contest log<select name="slot"></select></label>
 <label>Operator log · optional ADIF<input name="adi" type="file" accept=".adi,.adif"></label></div>
 <div class="ubn-fields"><label>Official report<select name="source"><option value="file">File</option><option value="paste">Paste text</option><option value="url">UA9QCQ link</option></select></label>
 <label data-source="file">UBN, TXT, LOG or HTML<input name="file" type="file" accept=".ubn,.txt,.log,.html,.htm"></label>
 <label data-source="paste" hidden>Complete report<textarea name="paste" rows="6" spellcheck="false"></textarea></label>
 <label data-source="url" hidden>Public UA9QCQ link<input type="text" name="url">Import sends the contest identifiers and callsign to the SH6 proxy and UA9QCQ.</label></div>
 <button type="submit">Analyse report</button> <button type="reset">Clear all</button>
 <p role="alert"></p></form><article></article>`;
    for (const event of ['dragenter', 'dragover', 'dragleave', 'drop'])
      dialog.addEventListener(event, (e) => {
        e.stopPropagation();
        if (e.target.type !== 'file') e.preventDefault();
      });
    dialog.querySelector('#ubnClose').onclick = () => dialog.close();
  }
  const form = dialog.querySelector('form'),
    fields = form.elements,
    output = dialog.querySelector('article'),
    alert = form.querySelector('[role=alert]');
  const selected = fields.slot.value;
  if (selected && dialog.selectedLog !== slots.find((x) => x.id === selected)?.qsos) output.replaceChildren();
  fields.slot.replaceChildren(new Option('Report / ADIF only', ''));
  for (const { id, qsos } of slots)
    fields.slot.add(
      new Option(
        'Log ' + id + ' · ' + (qsos[0]?.raw?.STATION_CALLSIGN || '') + ' · ' + fmt(qsos.length) + ' QSOs',
        id,
        false,
        selected === id
      )
    );
  function update() {
    for (const label of form.querySelectorAll('[data-source]'))
      label.hidden = label.dataset.source !== fields.source.value;
  }
  function clear() {
    form.token = null;
    output.replaceChildren();
    alert.textContent = '';
    update();
  }
  form.oninput = clear;
  form.onreset = () => {
    dialog.selectedLog = null;
    clear();
    queueMicrotask(update);
  };
  form.onsubmit = async (e) => {
    e.preventDefault();
    clear();
    const token = (form.token = {});
    try {
      const source = fields.source.value;
      const file = fields.file.files[0],
        adi = fields.adi.files[0];
      const log = slots.find((x) => x.id === fields.slot.value)?.qsos || [];
      dialog.selectedLog = fields.slot.value ? log : null;
      alert.textContent = 'Reading report…';
      const text =
        source === 'file'
          ? file && (await readFile(file))
          : source === 'paste'
            ? fields.paste.value
            : await fromUrl(fields.url.value);
      if (!text?.trim()) throw Error('Select or paste an official checking report.');
      const report = parseReport(text);
      const qsos = adi ? parseAdif(await readFile(adi)) : [];
      if (adi && !qsos.some((q) => q.call && Number.isFinite(q.ts)))
        throw Error('No dated ADIF contacts found.');
      if (form.token !== token) return;
      alert.textContent = '';
      render(output, analyse(report, log, qsos));
    } catch (err) {
      if (form.token === token) alert.textContent = err.message;
    }
  };
  dialog.showModal();
}
