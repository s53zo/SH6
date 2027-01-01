import { parseReport } from './parser.js?v=6.15.1';
import { analyse, publicReportQuery } from './model.js?v=6.15.1';

import { createDisplay } from '../advanced/display.js?v=6.15.1';

// Reattach the same form on navigation to preserve private files in this tab.
let workspace;
const fmt = (n) => (n == null ? '—' : n.toLocaleString('en-US'));
function element(tag, text) {
  const node = document.createElement(tag);
  node.textContent = text;
  return node;
}
function render(root, report, scpActivity) {
  const title = [report.call, report.title || report.format].filter(Boolean).join(' · ');
  root.replaceChildren(element('h3', title));
  if (report.skipped || report.checks.some(([, a, b]) => a !== b)) {
    root.append(
      element('p', 'Some entries could not be verified. Check the original report for missing errors.')
    );
  }
  if (!report.rows.length) {
    root.append(element('p', 'No QSO or QTC errors found in the imported entries.'));
    return;
  }
  if (report.loaded && (!report.call || !report.rows.some((x) => x.date))) {
    root.append(element('p', 'Station or date missing. Check that the selected log matches the contest.'));
  }
  const toolbar = element('div', '');
  toolbar.className = 'ubn-toolbar';
  const filter = element('input', '');
  filter.type = 'search';
  filter.placeholder = 'Search errors…';
  filter.setAttribute('aria-label', 'Search errors');
  const types = element('div', '');
  types.className = 'ubn-types';
  types.setAttribute('role', 'group');
  types.setAttribute('aria-label', 'Error type');
  let selectedType = '';
  for (const name of ['', ...new Set(report.rows.map((row) => row.type))]) {
    const button = element('button', name || 'All errors');
    button.type = 'button';
    button.className = 'band-pill';
    button.value = name;
    button.onclick = () => {
      selectedType = name;
      draw();
    };
    types.append(button);
  }
  const operator = element('select', '');
  operator.setAttribute('aria-label', 'Operator');
  operator.add(new Option('All operators', ''));
  const operators = [...new Set(report.rows.map((row) => row.operator).filter(Boolean))].sort();
  for (const call of operators) operator.add(new Option(call, call));
  if (report.rows.some((row) => !row.operator)) operator.add(new Option('Unassigned', 'unassigned'));
  const content = element('section', '');
  if (operators.length) toolbar.append(operator);
  toolbar.append(filter);
  if (scpActivity && report.rows.some((row) => row.group === 'Error' && row.call)) {
    root.append(
      element(
        'p',
        'Yearly appearances estimate how often the reported call appears in contest logs submitted to Super Check Partial. The hourly count is from your matched log.'
      )
    );
  }
  root.append(types, toolbar, content);
  const columns = [
    ['Error', (x) => x.type],
    ['Call', (x) => x.call],
    ['Date', (x) => x.date],
    ['UTC', (x) => x.time],
    ['Band', (x) => x.band],
    ['Mode', (x) => x.mode],
    ['Match', (x) => x.status],
    ['QSO #', (x) => x.q?.qsoNumber],
    ['Operator', (x) => x.operator],
    ['QSOs in UTC hour', (x) => x.hourCount],
    ['Yearly appearances', (x) => (x.group === 'Error' && x.call ? scpActivity?.(x.call) : null)],
    ['Radio', (x) => x.radio],
    ['Detail', (x) => x.detail]
  ].filter(([, read]) =>
    report.rows.some((row) => {
      const value = read(row);
      return value != null && value !== '' && value !== '—';
    })
  );
  function draw() {
    for (const button of types.children) {
      const active = selectedType === button.value;
      button.classList.toggle('active', active);
      button.setAttribute('aria-pressed', String(active));
    }
    const query = filter.value.trim().toUpperCase();
    const rows = report.rows.filter(
      (row) =>
        (!selectedType || row.type === selectedType) &&
        (!operator.value || (row.operator || 'unassigned') === operator.value) &&
        (!query ||
          columns.some(([, read]) =>
            String(read(row) ?? '')
              .toUpperCase()
              .includes(query)
          ))
    );
    const display = createDisplay(1000);
    content.innerHTML = display.table(
      columns.map(([label]) => label),
      rows,
      (row) => columns.map(([, read]) => read(row)),
      'No errors match these filters.'
    );
    display.mount(content);
  }
  operator.onchange = filter.oninput = draw;
  draw();
  return draw;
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
export function mountReport(host, slots, parseAdif, scpActivity) {
  if (!workspace) {
    workspace = document.createElement('section');
    workspace.id = 'ubn';
    workspace.innerHTML = `
 <details open><summary>Import log checking report</summary>
 <form autocomplete="off">
 <p>Select the organizer’s checking report below. SH6 uses the selected contest log to match errors to QSOs, operators and radios. Local files and pasted reports stay in this tab.</p>
 <div class="ubn-fields"><label>Contest log<select name="slot"></select></label>
 <label>Additional ADIF · optional<input name="adi" type="file" accept=".adi,.adif"></label></div>
 <div class="ubn-fields"><label>Official report<select name="source"><option value="file">File</option><option value="paste">Paste text</option><option value="url">UA9QCQ link</option></select></label>
 <label data-source="file">UBN, TXT, LOG or HTML<input name="file" type="file" accept=".ubn,.txt,.log,.html,.htm"></label>
 <label data-source="paste" hidden>Complete report<textarea name="paste" rows="6" spellcheck="false"></textarea></label>
 <label data-source="url" hidden>Public UA9QCQ link<input type="text" name="url">Import sends the contest identifiers and callsign to the SH6 proxy and UA9QCQ.</label></div>
 <button class="button" type="submit">Analyse report</button> <button class="button" type="reset">Clear all</button>
 <p role="alert"></p></form></details><article></article>`;
    for (const event of ['dragenter', 'dragover', 'dragleave', 'drop'])
      workspace.addEventListener(event, (e) => {
        e.stopPropagation();
        if (e.target.type !== 'file') e.preventDefault();
      });
  }
  host.replaceChildren(workspace);
  const importer = workspace.querySelector('details');
  const form = workspace.querySelector('form'),
    fields = form.elements,
    output = workspace.querySelector('article'),
    alert = form.querySelector('[role=alert]');
  // Keep explicit choices, including report-only mode. An empty selector
  // before the first log is loaded is not a user choice.
  const defaultSlot = slots.length === 1 ? slots[0].id : '';
  const previous = fields.slot.value;
  const selected = slots.some((slot) => slot.id === previous)
    ? previous
    : workspace.reportOnly || fields.adi.files.length
      ? ''
      : defaultSlot;
  if (
    (workspace.selectedLog && workspace.selectedLog !== slots.find((x) => x.id === selected)?.qsos) ||
    (previous !== selected && (form.token || output.childElementCount))
  ) {
    form.token = null;
    workspace.selectedLog = null;
    output.refreshScp = null;
    output.replaceChildren();
    importer.open = true;
    alert.textContent = 'The selected log changed. Analyse again to refresh the matches.';
  }
  fields.slot.replaceChildren(new Option('Report / ADIF only', '', !defaultSlot, !selected));
  for (const { id, filename, qsos } of slots)
    fields.slot.add(
      new Option(
        ['Log ' + id, qsos[0]?.raw?.STATION_CALLSIGN, filename, fmt(qsos.length) + ' QSOs']
          .filter(Boolean)
          .join(' · '),
        id,
        defaultSlot === id,
        selected === id
      )
    );
  function update() {
    for (const label of form.querySelectorAll('[data-source]'))
      label.hidden = label.dataset.source !== fields.source.value;
  }
  function clear() {
    form.token = null;
    output.refreshScp = null;
    output.replaceChildren();
    alert.textContent = '';
    update();
  }
  form.oninput = (event) => {
    if (event.target === fields.slot) workspace.reportOnly = !fields.slot.value;
    workspace.selectedLog = null;
    clear();
  };
  form.onreset = () => {
    workspace.reportOnly = false;
    workspace.selectedLog = null;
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
      const slot = slots.find((x) => x.id === fields.slot.value);
      const log = slot?.qsos || [];
      workspace.selectedLog = fields.slot.value ? log : null;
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
      output.refreshScp = render(
        output,
        analyse(report, log, qsos, { errorsOnly: true, cabrillo: slot?.type === 'CABRILLO' }),
        scpActivity
      );
      importer.open = false;
    } catch (err) {
      if (form.token === token) alert.textContent = err.message;
    }
  };
  update();
  return () => output.refreshScp?.();
}
