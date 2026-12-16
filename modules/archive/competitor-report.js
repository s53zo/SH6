import {
  readCatalog,
  suggestedEdition,
  fetchEdition,
  editionModel,
  filterEdition
} from './edition-model.js?v=6.11.4';

// The same report can be rendered repeatedly as unrelated data sources finish.
// Share in-flight reads between slots and keep at most four editions.
let catalog;
const indexes = new Map();
function readEditions(base) {
  if (catalog?.base === base && catalog.until > Date.now()) return catalog.promise;
  const promise = fetch(base + '/manifest.json', { cache: 'no-cache' }).then(async (response) => {
    if (!response.ok) throw new Error('Contest catalog unavailable.');
    return readCatalog(await response.json());
  });
  catalog = { base, promise, until: Date.now() + 300000 };
  promise.catch(() => {
    if (catalog?.promise === promise) catalog = null;
  });
  return promise;
}

function readIndex(base, edition, lookup) {
  const key = base + '/' + edition.sha256;
  if (!indexes.has(key)) {
    if (indexes.size >= 4) indexes.delete(indexes.keys().next().value);
    const promise = fetchEdition(base, edition).then((data) => editionModel(data, edition, lookup));
    indexes.set(key, promise);
    promise.catch(() => {
      if (indexes.get(key) === promise) indexes.delete(key);
    });
  }
  return indexes.get(key);
}

export async function showArchiveRows(root, { base, loaded, targetSlot, lookup, escapeHtml: esc, load }) {
  const log = loaded[root.dataset.archiveComparison];
  if (!log) {
    root.textContent = 'Load a log or browse the archive to select an edition.';
    return;
  }
  const editions = await readEditions(base);
  if (!root.isConnected) return;
  const edition = suggestedEdition(editions, log);
  if (!edition) {
    root.textContent = 'Choose the contest, year and round to find comparable logs.';
    return;
  }
  const model = await readIndex(base, edition, lookup);
  if (!root.isConnected) return;
  const sameCall = model.rows.filter((r) => r.call === log.call);
  const self = model.rows.find((r) => r.path === log.path) || (sameCall.length === 1 ? sameCall[0] : null);
  const group = self?.values.group;
  const active = new Map(Object.entries(loaded).map(([id, l]) => [l.path, id]));
  if (self) active.set(self.path, root.dataset.archiveComparison);
  const title = [
    edition.contest.replaceAll('_', ' '),
    edition.year === '0000' ? 'Undated' : edition.year,
    edition.round
  ]
    .filter(Boolean)
    .join(' · ');
  const peers =
    group &&
    model.rows.some(
      (r) => r.values.group === group && (!model.hasRanks || r.status === 'ranked') && r.path !== self.path
    );
  const canCompare = model.hasRanks && self?.score > 0;
  root.innerHTML = `<strong>${esc(title)}</strong>
    <div class="archive-choices">
      ${peers ? '<label><input type="checkbox" checked> Same category as ' + esc(log.call) + '</label>' : ''}
      ${canCompare ? '<select aria-label="Order competitors"><option value="score">Highest scores</option><option value="closest">Closest to ' + esc(log.call) + '</option></select>' : ''}
    </div>
    <div class="cqapi-history-wrap"></div><small role="status"></small>`;
  const format = (n) => (n == null ? '—' : n.toLocaleString('en-US'));
  const message = root.querySelector('[role=status]');
  const draw = () => {
    const selected = root.querySelector('input')?.checked
      ? new Map([['group', new Set([group])]])
      : undefined;
    const { rows } = filterEdition(model, {
      selected,
      sort: root.querySelector('select')?.value,
      reference: self?.score
    });
    const body = rows
      .slice(0, 10)
      .map((row) => {
        const slot = active.get(row.path);
        const buttons = slot
          ? 'Log ' + slot
          : (targetSlot ? [targetSlot] : ['B', 'C', 'D'])
              .map((id) => {
                const action = loaded[id]
                  ? 'Replace ' + loaded[id].call + ' in Log ' + id + ' with ' + row.call
                  : 'Load ' + row.call + ' into Log ' + id;
                return `<button type="button" class="archive-slot" data-row="${row.index}" data-target="${id}" title="${esc(action)}" aria-label="${esc(action)}">${id}</button>`;
              })
              .join('');
        return `<tr class="${slot ? 'cqapi-history-current' : 'td0'}">
        ${model.hasRanks ? '<td>' + format(row.place) + '</td>' : ''}
        <td><strong>${esc(row.call)}</strong></td><td>${esc(row.category || '—')}</td>
        ${model.hasScores ? '<td>' + format(row.score) + '</td>' : ''}
        <td class="cqapi-load-cell">${buttons}</td></tr>`;
      })
      .join('');
    root.querySelector('.cqapi-history-wrap').innerHTML = `<table class="mtc cqapi-history">
      <tr class="thc">${model.hasRanks ? '<th>Category place</th>' : ''}<th>Callsign</th><th>Category</th>
      ${model.hasScores ? (model.published ? '<th>Published score</th>' : '<th>Claimed score</th>') : ''}<th>Load to log</th></tr>${body}</table>`;
    message.textContent =
      (model.published
        ? 'VHFManager published results. '
        : model.hasRanks
          ? 'Claimed scores before adjudication. '
          : 'No ranked scores. ') +
      'Showing ' +
      format(Math.min(10, rows.length)) +
      ' of ' +
      format(rows.length) +
      ' logs.';
  };
  root.onchange = draw;
  root.onclick = async (event) => {
    const button = event.target.closest('button[data-row]');
    if (!button || root.inert) return;
    const row = model.rows[button.dataset.row];
    const id = button.dataset.target;
    root.inert = true;
    try {
      await load([[id, row]], (text) => {
        message.textContent = text;
      });
    } catch (error) {
      message.textContent = error.message;
    } finally {
      root.inert = false;
    }
  };
  draw();
}
