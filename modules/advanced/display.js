export const escape = (value) =>
  String(value ?? '').replace(
    /[&<>"']/g,
    (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]
  );
export const number = (value) =>
  Number.isFinite(value) ? value.toLocaleString('en-US', { maximumFractionDigits: 1 }) : '—';
export const signed = (value) => (Number.isFinite(value) && value > 0 ? '+' + number(value) : number(value));
export const utc = (ts) =>
  Number.isFinite(ts) && Math.abs(ts) <= 8640000000000000
    ? new Date(ts).toISOString().slice(0, 16).replace('T', ' ')
    : '—';
export const radio = (value) => (value === '__MISSING__' ? 'Unknown' : 'R' + value);
export const note = (text) => `<p class="adv-note">${escape(text)}</p>`;
export const action = (name, label) =>
  `<button type="button" class="button" data-adv-action="${name}">${escape(label)}</button>`;
export function select(key, label, values, current) {
  return `<label>${escape(label)} <select data-adv-setting="${key}">${values
    .map((item) => {
      const [value, name] = Array.isArray(item) ? item : [item, item];
      return `<option value="${escape(value)}"${String(current) === String(value) ? ' selected' : ''}>${escape(name)}</option>`;
    })
    .join('')}</select></label>`;
}
export function metrics(items) {
  return `<dl class="adv-metrics">${items.map(([name, value]) => `<div><dt>${escape(name)}</dt><dd>${escape(value)}</dd></div>`).join('')}</dl>`;
}
export const contactHeaders = [
  'Log',
  'QSO',
  'UTC',
  'Call',
  'Band',
  'Mode',
  'kHz',
  'Country',
  'Operator',
  'Style',
  'Points',
  'Credits'
];
export const contactCells = (e) => [
  e.slot,
  e.qsoNumber,
  utc(e.ts),
  e.call,
  e.band,
  e.mode,
  e.qso.freq ? e.qso.freq * 1000 : null,
  e.qso.country,
  e.operator ?? e.qso.op,
  e.style,
  e.points,
  e.credits.map((c) => c.entityLabel || c.entityKey).join(', ')
];

// Each report owns its row models. Materialize only the current page and
// retain the underlying source contacts for the drill-down dialog.
export const pageSize = 40;
const collator = new Intl.Collator('en', { numeric: true });
function sortValue(cell) {
  const value = cell?.open ? cell.label : cell;
  if (value === '—' || value === '' || (cell?.open && value === 'Details')) return null;
  if (typeof value === 'string' && /^[+-]?[\d,.]+%?$/.test(value)) return Number(value.replace(/[,%]/g, ''));
  return value;
}

export function createDisplay(rowsPerPage = pageSize) {
  const tables = [];

  function link(
    label,
    rows,
    title = 'Contributing contacts',
    headers = contactHeaders,
    cells = contactCells
  ) {
    return { label, open: () => ({ title, headers, rows, cells }) };
  }
  function count(rows, title) {
    return rows.length ? link(rows.length, rows, title) : 0;
  }
  function table(headers, rows, cells, empty = 'No matching observations.', initialSort) {
    if (!rows.length) return note(empty);
    const id =
      tables.push({ headers, rows, cells, page: 0, initialSort, column: initialSort?.column, direction: 1 }) -
      1;
    return `<div class="adv-table" data-adv-table="${id}"></div>`;
  }
  function reorder(model) {
    const key =
      model.initialSort && model.column === model.initialSort.column
        ? model.initialSort.key
        : (row) => sortValue(model.cells(row)[model.column]);
    model.ordered = model.rows
      .map((row) => ({ row, value: key(row) }))
      .sort((a, b) => {
        if (a.value == null || b.value == null) return Number(a.value == null) - Number(b.value == null);
        const cmp =
          typeof a.value === 'number' && typeof b.value === 'number'
            ? a.value - b.value
            : collator.compare(String(a.value), String(b.value));
        return model.direction * cmp;
      })
      .map((entry) => entry.row);
  }
  function draw(target, model) {
    const details = [];
    const { headers, rows, cells, page } = model;
    target.dataset.page = String(page);
    const size = rowsPerPage,
      start = page * size;
    const visible = model.ordered || rows;
    model.visible = visible.slice(start, start + size);
    const range =
      rows.length > size
        ? `<div class="adv-pages">
      <button type="button" data-step="-1" ${page ? '' : 'disabled'}>Previous</button>
      ${number(start + 1)}–${number(Math.min(start + size, rows.length))} of ${number(rows.length)}
      <button type="button" data-step="1" ${start + size >= rows.length ? 'disabled' : ''}>Next</button></div>`
        : '';
    target.innerHTML =
      range +
      `<div class="adv-scroll"><table class="mtc"><thead><tr class="thc">${headers
        .map((h, col) => {
          const order = model.column === col ? (model.direction === 1 ? 'ascending' : 'descending') : 'none';
          return `<th scope="col"${order === 'none' ? '' : ' aria-sort="' + order + '"'}><button type="button" class="adv-sort" data-sort="${col}">${escape(h)}${order === 'none' ? '' : order === 'ascending' ? ' ↑' : ' ↓'}</button></th>`;
        })
        .join('')}</tr></thead><tbody>${model.visible
        .map(
          (row, i) =>
            `<tr class="td${i % 2}">${cells(row)
              .map((value) => {
                const text = value?.open ? value.label : value;
                const formatted = typeof text === 'number' ? number(text) : escape(text || '—');
                if (!value?.open) return `<td>${formatted}</td>`;
                const key = details.push(value.open) - 1;
                return `<td><button class="adv-detail" type="button" data-detail="${key}">${formatted}</button></td>`;
              })
              .join('')}</tr>`
        )
        .join('')}</tbody></table></div>`;
    target.onclick = (event) => {
      const button = event.target.closest('button');
      if (!button) return;
      if (button.dataset.sort != null) {
        const col = Number(button.dataset.sort);
        model.direction = model.column === col ? -model.direction : 1;
        model.column = col;
        model.page = 0;
        reorder(model);
        draw(target, model);
        target.querySelector('[data-sort="' + col + '"]').focus({ preventScroll: true });
      }
      if (button.dataset.step) {
        model.page += Number(button.dataset.step);
        draw(target, model);
        const next =
          target.querySelector('[data-step="' + button.dataset.step + '"]:enabled') ||
          target.querySelector('[data-step]:enabled');
        next?.focus({ preventScroll: true });
        target.scrollIntoView({ block: 'nearest' });
      }
      if (button.dataset.detail != null) open(details[Number(button.dataset.detail)]());
    };
  }
  function open(model) {
    const dialog = document.createElement('dialog');
    dialog.className = 'adv-dialog';
    dialog.setAttribute('aria-label', model.title);
    dialog.innerHTML = `<form method="dialog"><button class="button">Close</button></form><h3>${escape(model.title)}</h3><div class="adv-table"></div>`;
    document.body.append(dialog);
    dialog.onclose = () => dialog.remove();
    dialog.showModal();
    draw(dialog.querySelector('.adv-table'), { ...model, page: 0 });
  }
  function mount(root, page = 0) {
    if (tables.length === 1)
      tables[0].page = Math.min(page, Math.ceil(tables[0].rows.length / rowsPerPage) - 1);
    refreshTables(root);
  }
  function visibleRows() {
    return tables[0]?.visible || [];
  }
  function refreshTables(root) {
    root.querySelectorAll('[data-adv-table]').forEach((target) => {
      const model = tables[Number(target.dataset.advTable)];
      // SondaML can fill previously empty cells after the user sorted this column.
      if (model.column != null) reorder(model);
      draw(target, model);
    });
  }
  return { table, count, link, mount, visibleRows, refreshTables };
}
