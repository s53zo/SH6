import {
  readCatalog,
  suggestedEdition,
  fetchEdition,
  editionModel,
  filterEdition,
  statuses
} from './edition-model.js?v=6.11.4';

const slots = ['A', 'B', 'C', 'D'];
const fmt = (n) => (n == null ? '—' : n.toLocaleString('en-US'));
const pageSize = 40;
const template = `
<header><div><h2 id="competitor-title">Find competitors</h2><small data-source>Public logs</small></div>
<button type="button" data-close aria-label="Close competitor finder">Close ×</button></header>
<div class="rc-tools">
<label hidden>Find contest<input type="search" data-find placeholder="Filter contests" autocomplete="off"></label>
<label><span>Contest<span data-found></span></span><select data-contest></select></label>
<label>Year<select data-year></select></label>
<label hidden>Round / band<select data-round></select></label>
<label>Callsign<input type="search" data-query placeholder="Search calls" autocomplete="off"></label>
<label>Entries<select data-status></select></label>
<label>Sort by<select data-sort></select></label>
</div>
<div class="rc-message" role="status" data-info></div>
<div class="rc-content" hidden>
<aside>
<div class="rc-line"><strong>Filters</strong><button data-reset>Clear all</button></div>
<div data-same></div>
<div class="rc-range"><label>Min score<input data-min type="number" min="0" placeholder="0"></label>
<label>Max score<input data-max type="number" min="0" placeholder="Any"></label></div>
<div data-facets></div>
</aside>
<section>
<div class="rc-line"><button data-toggle aria-expanded="false">Filters</button><strong data-count aria-live="polite"></strong><small data-place>Place in category</small></div>
<div data-scroll><table><thead></thead><tbody></tbody></table></div>
<div class="rc-line"><button data-prev>‹ Previous</button><small data-page></small><button data-next>Next ›</button></div>
</section>
</div>
<footer>
<div class="rc-line"><strong data-target></strong><small>Choose a slot to replace its log</small></div>
<div data-slots></div>
<div class="rc-line"><span data-feedback role="status"></span><button data-load disabled>Load selected</button></div>
</footer>`;

export async function openCompetitors({
  base,
  loaded,
  referenceSlot = 'A',
  targetSlot,
  lookup,
  escapeHtml: esc,
  load
}) {
  if (document.getElementById('competitor-finder')) return;
  const dialog = document.createElement('dialog');
  dialog.id = 'competitor-finder';
  dialog.setAttribute('aria-labelledby', 'competitor-title');
  dialog.innerHTML = template;
  document.body.append(dialog);
  const el = (k) => dialog.querySelector('[data-' + k + ']');
  const content = dialog.querySelector('.rc-content');
  const options = (node, list, value) => {
    node.replaceChildren(...list.map(([key, label]) => new Option(label, key)));
    if (value != null) node.value = value;
  };
  const draft = new Map(),
    selected = new Map();
  const current = (id) => draft.get(id) || loaded[id];
  const next = () => slots.find((id) => !current(id));
  let target = targetSlot || next(),
    contests,
    editions,
    edition,
    model,
    reference,
    controller,
    busy = false,
    page = 0,
    items = [];
  const message = (text) => {
    el('feedback').textContent = text;
  };
  const info = (text) => {
    el('info').textContent = text;
    el('info').hidden = !text;
  };
  const selection = () => slots.map((id) => [id, draft.get(id)]).filter(([, row]) => row);
  function tray() {
    el('slots').innerHTML = slots
      .map((id) => {
        const row = current(id);
        const old = loaded[id];
        const note = draft.has(id)
          ? old
            ? 'Replaces ' + old.call
            : draft.get(id).edition
          : old
            ? 'Loaded'
            : 'Empty';
        return `<div><button data-slot="${id}" aria-pressed="${target === id}"><b>${id} · ${esc(row?.call || 'Add log')}</b><small>${esc(note)}</small></button>${draft.has(id) ? `<button data-undo="${id}" aria-label="Undo Log ${id}">×</button>` : ''}</div>`;
      })
      .join('');
    el('target').textContent = target ? 'Next selection → Log ' + target : 'All slots filled';
    el('load').disabled = !draft.size || busy;
    el('close').disabled = busy;
    el('load').textContent = busy
      ? 'Loading…'
      : draft.size
        ? 'Load ' + draft.size + ' selected'
        : 'Load selected';
  }

  function table() {
    const visible = items.slice(page * pageSize, (page + 1) * pageSize);
    const chosen = new Map();
    for (const id of slots) {
      const row = current(id);
      if (row?.path) chosen.set(row.path, id);
      else if (
        row &&
        row.year === edition.year &&
        row === loaded[referenceSlot] &&
        row.call === reference?.call
      )
        chosen.set(reference.path, id);
    }
    const cells = visible
      .map((row) => {
        const slot = chosen.get(row.path);
        const action = slot ? 'Log ' + slot : target ? 'Add to ' + target : 'Choose slot';
        const detail = Object.entries(row.fields)
          .map(([k, v]) => k.replace('CATEGORY-', '') + ' ' + v)
          .join(' · ');
        const caption = row.values['CATEGORY-OVERLAY'];
        return `<tr class="${slot ? 'rc-chosen' : ''}">
        <td ${model.hasRanks ? '' : 'hidden'}>${fmt(row.place)}</td><td><strong>${esc(row.call)}</strong><small>${esc(row.values.country || '')}</small><small class="rc-mobile">${esc(row.category)}${caption ? ' · ' + esc(caption) : ''}</small></td>
        <td title="${esc(detail)}">${esc(row.category || '—')}${caption ? '<small>' + esc(caption) + '</small>' : ''}</td>
        ${model.hasQsos ? '<td class="rc-qsos">' + fmt(row.qsos) + '</td>' : ''}
        <td>${model.hasScores ? fmt(row.score) : ''}${row.qsos == null ? '' : '<small class="rc-mobile">' + fmt(row.qsos) + ' QSOs</small>'}${row.status === 'ranked' ? '' : '<small>' + statuses[row.status] + '</small>'}</td>
        <td><button data-pick="${row.index}" aria-label="${action} · ${esc(row.call)}" ${slot || !target ? 'disabled' : ''}>${action}</button></td></tr>`;
      })
      .join('');
    dialog.querySelector('tbody').innerHTML =
      cells || '<tr><td colspan="6">No matches. Change the filters or clear all.</td></tr>';
    el('page').textContent = items.length
      ? `${fmt(page * pageSize + 1)}–${fmt(page * pageSize + visible.length)} of ${fmt(items.length)}`
      : '0 results';
    el('prev').disabled = !page;
    el('next').disabled = (page + 1) * pageSize >= items.length;
  }

  function apply() {
    if (!model) return;
    page = 0;
    const result = filterEdition(model, {
      selected,
      query: el('query').value,
      status: el('status').value,
      min: el('min').valueAsNumber || null,
      max: el('max').value === '' ? null : el('max').valueAsNumber,
      sort: el('sort').value,
      reference: reference?.score
    });
    items = result.rows;
    el('count').textContent = fmt(items.length) + ' of ' + fmt(model.rows.length) + ' logs';
    el('scroll').scrollTop = 0;
    if (!content.classList.contains('rc-expanded')) {
      const n = [...selected.values()].reduce((sum, set) => sum + set.size, 0);
      el('toggle').textContent = n ? 'Filters (' + n + ')' : 'Filters';
    }
    const same = el('same').querySelector('button');
    if (same)
      same.setAttribute(
        'aria-pressed',
        String(selected.get('group')?.size === 1 && selected.get('group').has(reference.values.group))
      );
    model.facets.forEach(({ key, choices }, index) => {
      const panel = dialog.querySelector('[data-facet="' + index + '"]');
      const set = selected.get(key);
      panel.querySelector('summary span').textContent = set?.size ? ' (' + set.size + ')' : '';
      panel.querySelectorAll('input[type=checkbox]').forEach((input, i) => {
        const value = choices[i].value,
          count = result.counts.get(key).get(value) || 0;
        input.checked = !!set?.has(value);
        input.disabled = !count && !input.checked;
        input.parentElement.querySelector('small').textContent = fmt(count);
      });
    });
    table();
  }
  function reset() {
    selected.clear();
    for (const name of ['min', 'max']) el(name).value = '';
    el('status').value = model.hasRanks ? 'ranked' : '';
    el('sort').value = model.hasScores ? 'score' : 'call';
    el('facets')
      .querySelectorAll('input[type=search]')
      .forEach((node) => {
        node.value = '';
        node.dispatchEvent(new Event('input', { bubbles: true }));
      });
  }
  function refreshReference() {
    const a = current(referenceSlot);
    reference =
      a && (a.edition === edition.edition || (!a.edition && suggestedEdition(editions, a) === edition))
        ? model.rows.find((r) => r.path === a.path) || model.rows.find((r) => r.call === a.call)
        : null;
    const note = model.hasRanks
      ? ''
      : model.hasScores
        ? 'No entries qualify for ranking. Check entry status before comparing.'
        : 'No scores. Browse logs by callsign.';
    info(
      [a && !reference ? 'Log ' + referenceSlot + ' is outside this edition.' : '', note]
        .filter(Boolean)
        .join(' ')
    );
    el('same').innerHTML = reference?.values.group
      ? `<button data-match>Same category as ${esc(reference.call)} · ${esc(reference.category)}</button>`
      : '';
    const lastSort = el('sort').value;
    options(el('sort'), [
      ...(model.hasScores ? [['score', 'Highest score']] : []),
      ['call', 'Callsign'],
      ...(model.hasQsos ? [['qsos', 'Most QSOs']] : []),
      ...(reference?.score > 0 ? [['closest', 'Closest to ' + reference.call]] : [])
    ]);
    el('sort').parentElement.hidden = el('sort').options.length < 2;
    if ([...el('sort').options].some((opt) => opt.value === lastSort)) el('sort').value = lastSort;
  }

  function filters() {
    el('facets').innerHTML = model.facets
      .map(
        ({ label, choices, key }, i) => `
      <details data-facet="${i}" ${key === 'group' ? 'open' : ''}><summary>${esc(label)}<span></span></summary>
        ${choices.length > 9 ? `<input type="search" placeholder="Find ${esc(label.toLowerCase())}" aria-label="Search ${esc(label)}">` : ''}
        <div>${choices.map(({ label: text }, j) => `<label><input type="checkbox" value="${j}"><span>${esc(text)}</span><small></small></label>`).join('')}</div>
      </details>`
      )
      .join('');
    const available = new Set(model.rows.map((row) => row.status));
    options(el('status'), [
      ...Object.entries(statuses).filter(([id]) => available.has(id)),
      ['', 'All entries']
    ]);
    el('place').hidden = !model.hasRanks;
    dialog.querySelector('.rc-range').hidden = !model.hasScores;
    refreshReference();
    el('source').textContent = model.published
      ? 'Public logs · VHFManager published results'
      : 'Public logs · Claimed scores before adjudication';
    dialog.querySelector('thead').innerHTML =
      `<tr><th ${model.hasRanks ? '' : 'hidden'}>Place</th><th>Callsign</th><th>Category</th>` +
      (model.hasQsos ? '<th class="rc-qsos">QSOs</th>' : '') +
      `<th>${model.hasScores ? (model.published ? 'Published score' : 'Claimed') : 'Status'}</th><th>Log</th></tr>`;
    reset();
    if (reference?.status === 'ranked' && reference.values.group)
      selected.set('group', new Set([reference.values.group]));
    apply();
  }

  async function changeEdition() {
    controller?.abort();
    controller = new AbortController();
    const { signal } = controller;
    model = null;
    content.hidden = true;
    if (edition) el('query').value = '';
    el('source').textContent = 'Public logs';
    edition = editions.find((e) => e.edition === el('round').value);
    if (!edition) return info('Choose a round to find competitors.');
    info('Loading competitor index…');
    try {
      const data = await fetchEdition(base, edition, signal);
      if (signal.aborted) return;
      model = editionModel(data, edition, lookup);
      filters();
      content.hidden = false;
    } catch (error) {
      if (!signal.aborted) failure(error);
    }
  }
  function failure(error) {
    info(error.message + ' You can still search the archive by callsign. ');
    el('info').insertAdjacentHTML('beforeend', '<button data-retry>Retry</button>');
  }
  function rounds(initial) {
    const matches = editions.filter((e) => e.contest === el('contest').value && e.year === el('year').value);
    if (matches.every((e) => /^\d{4}-\d{2}-\d{2}/.test(e.round))) matches.reverse();
    options(
      el('round'),
      matches.map((e) => [e.edition, e.round || 'Main event']),
      initial?.edition
    );
    el('round').parentElement.hidden = matches.length === 1 && !matches[0].round;
    const ref = loaded[referenceSlot];
    if (!initial && matches.length > 1 && ref && matches.some((e) => suggestedEdition([e], ref))) {
      const placeholder = new Option('Choose round', '', true, true);
      placeholder.disabled = true;
      el('round').prepend(placeholder);
    }
    return changeEdition();
  }
  function years(initial) {
    const available = new Set(editions.filter((e) => e.contest === el('contest').value).map((e) => e.year));
    options(
      el('year'),
      [...available].map((y) => [y, y === '0000' ? 'Undated' : y]),
      initial?.year ||
        (available.has(String(loaded[referenceSlot]?.year)) ? String(loaded[referenceSlot].year) : undefined)
    );
    return rounds(initial);
  }
  function listContests(current) {
    const tokens = (value) => value.toLowerCase().replace(/[^a-z0-9]/g, '');
    const query = tokens(el('find').value);
    const matches = contests.filter((name) => tokens(name).includes(query));
    // Keep the active edition selected until the user actually chooses another.
    const label = (name) => name.replace(/^ARRL-arrl_/, 'ARRL ').replaceAll('_', ' ');
    const choices = matches.map((c) => [c, label(c)]);
    options(el('contest'), choices, current);
    if (!current) {
      const placeholder = new Option('Choose contest', '', true, true);
      placeholder.disabled = true;
      el('contest').prepend(placeholder);
    } else if (query && !matches.includes(current)) {
      const active = new Option('Current · ' + label(current), current, true, true);
      active.disabled = true;
      el('contest').prepend(active);
    }
    el('found').textContent = query ? ' (' + matches.length + ' found)' : '';
  }
  async function init() {
    controller?.abort();
    controller = new AbortController();
    const { signal } = controller;
    info('Loading contest catalog…');
    try {
      const res = await fetch(base + '/manifest.json', { signal, cache: 'no-cache' });
      if (!res.ok) throw new Error('Contest catalog unavailable.');
      editions = readCatalog(await res.json());
      const initial = suggestedEdition(editions, loaded[referenceSlot]);
      contests = [...new Set(editions.map((e) => e.contest))].sort((a, b) => a.localeCompare(b));
      el('find').parentElement.hidden = contests.length < 20;
      el('find').value = '';
      listContests(initial?.contest);
      if (!initial) return info('Choose the contest and year for this log.');
      await years(initial);
    } catch (error) {
      if (!signal.aborted) failure(error);
    }
  }
  dialog.oncancel = (e) => {
    if (busy) e.preventDefault();
  };
  dialog.onclose = () => {
    controller?.abort();
    dialog.remove();
  };
  dialog.onkeydown = (event) => {
    if (event.target !== el('find') || event.key !== 'Enter' || !contests) return;
    event.preventDefault();
    const contest = el('contest');
    const choices = [...contest.options].filter((o) => !o.disabled);
    if (choices.length === 1) {
      contest.value = choices[0].value;
      contest.dispatchEvent(new Event('change', { bubbles: true }));
    }
    contest.focus();
  };
  dialog.oninput = ({ target: node }) => {
    if (node === el('find') && contests) listContests(el('contest').value);
    if (node.matches('[data-query],[data-min],[data-max]')) apply();
    if (node.matches('details input[type=search]')) {
      for (const row of node.parentElement.querySelectorAll('label'))
        row.hidden = !row.querySelector('span').textContent.toLowerCase().includes(node.value.toLowerCase());
    }
  };
  dialog.onchange = ({ target: node }) => {
    if (!editions || !node.matches('select, input[type=checkbox]')) return;
    if (node === el('contest')) {
      el('find').value = '';
      listContests(node.value);
      return years();
    }
    if (node === el('year')) return rounds();
    if (node === el('round')) return changeEdition();
    if (node === el('status') && node.value === 'checklog' && el('same').querySelector('[aria-pressed=true]'))
      selected.delete('group');
    if (node.type === 'checkbox') {
      const facet = model.facets[node.closest('details').dataset.facet];
      const set = selected.get(facet.key) || new Set();
      const value = facet.choices[node.value].value;
      if (node.checked) set.add(value);
      else set.delete(value);
      selected.set(facet.key, set);
    }
    apply();
  };
  dialog.onclick = async (event) => {
    const button = event.target.closest('button');
    if (!button || busy) return;
    const d = button.dataset;
    if ('close' in d) return dialog.close();
    if ('retry' in d) return init();
    if ('toggle' in d) {
      const expanded = content.classList.toggle('rc-expanded');
      button.setAttribute('aria-expanded', String(expanded));
      button.textContent = expanded ? 'Show logs' : 'Filters';
      return;
    }
    if ('load' in d) {
      busy = true;
      tray();
      dialog.querySelector('.rc-tools').inert = content.inert = true;
      try {
        await load(selection(), message);
        dialog.close();
      } catch (error) {
        message(error.message);
      } finally {
        busy = false;
        tray();
        dialog.querySelector('.rc-tools').inert = content.inert = false;
      }
      return;
    }
    if ('reset' in d) {
      el('query').value = '';
      reset();
      return apply();
    }
    if ('match' in d) {
      if (button.getAttribute('aria-pressed') === 'true') selected.delete('group');
      else selected.set('group', new Set([reference.values.group]));
      return apply();
    }
    if ('prev' in d || 'next' in d) {
      page += 'prev' in d ? -1 : 1;
      el('scroll').scrollTop = 0;
      return table();
    }
    const referenceChanged = d.undo === referenceSlot || (d.pick && target === referenceSlot);
    if (d.slot) target = d.slot;
    if (d.undo) {
      draft.delete(d.undo);
      target = d.undo;
    }
    if (d.pick && target && model) {
      draft.set(target, { ...model.rows[d.pick], edition: edition.edition });
      target = next();
    }
    message(target && loaded[target] ? 'Select a row to replace Log ' + target + ' when you load.' : '');
    tray();
    if (model && referenceChanged) {
      if (el('same').querySelector('[aria-pressed=true]')) selected.delete('group');
      refreshReference();
      apply();
    } else if (model) table();
  };

  tray();
  if (targetSlot && loaded[targetSlot]) {
    message('Select a row to replace Log ' + targetSlot + ' when you load.');
  }
  dialog.showModal();
  await init();
}
