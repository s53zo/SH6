// Keep station identity stable even if an intermediate log is missing.
export const slotOf = (id, index) => (/^[ABCD]$/.test(id) ? id : 'ABCD'[index]);
export const series = (id) => 'var(--log-' + id + ')';

function saved(key) {
  try {
    const ids = JSON.parse(localStorage.getItem('sh6-' + key));
    if (Array.isArray(ids)) return ids.filter((id) => typeof id === 'string');
  } catch {
    /* Storage is optional in private windows. */
  }
  return [];
}
function save(key, ids) {
  try {
    localStorage.setItem('sh6-' + key, JSON.stringify(ids));
  } catch {
    /* Session only. */
  }
}

export function createTools(api) {
  const favorites = new Set(saved('favorites'));
  let recent = saved('recent'),
    current;
  const tools = document.createElement('div');
  tools.className = 'report-tools no-print';
  tools.innerHTML =
    '<button type="button" class="pin-report"></button><select aria-label="Favorites and recent reports"></select><button type="button" class="fold-reports"></button>';
  const [pin, jump, fold] = tools.children;
  const search = document.querySelector('#navSearchInput');
  const list = document.querySelector('#navList');
  const groups = () => [...list.querySelectorAll('details.nav-section')];
  function updateFold() {
    const open = groups().some((d) => d.open);
    fold.textContent = open ? '−' : '+';
    fold.title = open ? 'Collapse categories' : 'Expand categories';
    fold.setAttribute('aria-label', fold.title);
  }
  fold.onclick = () => {
    const expand = !groups().some((d) => d.open);
    groups().forEach((d) => (d.open = expand));
    updateFold();
  };
  list.addEventListener('toggle', updateFold, true);
  function refresh() {
    const reports = api.getReports();
    const available = new Map(
      [...list.querySelectorAll('[data-index]')]
        .map((el) => reports[+el.dataset.index])
        .filter(Boolean)
        .map((r) => [r.id, r.title])
    );
    const pinned = favorites.has(current);
    pin.textContent = pinned ? '★' : '☆';
    pin.disabled = !available.has(current);
    pin.title = (pinned ? 'Unpin ' : 'Pin ') + (available.get(current) || 'report');
    pin.setAttribute('aria-label', pin.title);
    pin.setAttribute('aria-pressed', String(pinned));
    jump.replaceChildren(new Option('Quick access', ''));
    for (const [label, ids] of [
      ['Favorites', favorites],
      ['Recent', recent.filter((id) => !favorites.has(id))]
    ]) {
      const group = document.createElement('optgroup');
      group.label = label;
      for (const id of ids) if (available.has(id)) group.append(new Option(available.get(id), id));
      if (group.children.length) jump.append(group);
    }
    updateFold();
  }
  pin.onclick = () => {
    if (favorites.has(current)) favorites.delete(current);
    else favorites.add(current);
    save('favorites', [...favorites]);
    refresh();
  };
  jump.onchange = () => {
    const id = jump.value;
    jump.value = '';
    if (!id) return;
    search.value = '';
    search.dispatchEvent(new Event('input', { bubbles: true }));
    list.querySelector('[data-index="' + api.getReports().findIndex((r) => r.id === id) + '"]')?.click();
  };
  return (id) => {
    if (!tools.isConnected) document.querySelector('.nav-tools').append(tools);
    if (current !== id && id !== 'load_logs') {
      recent = [id, ...recent.filter((r) => r !== id)].slice(0, 6);
      save('recent', recent);
    }
    current = id;
    refresh();
    const slots = [...'ABCD'].slice(0, api.state.compareCount || 1);
    const calls = slots.flatMap((key) => {
      const slot = api.slot(key);
      if (!slot?.derived || slot.skipped) return [];
      return [
        '<span style="--series:' +
          series(key) +
          '">' +
          key +
          ' · ' +
          api.escapeHtml(slot.derived.contestMeta?.stationCallsign || 'Loaded') +
          '</span>'
      ];
    });
    let legend = document.querySelector('.station-key');
    if (!legend) {
      legend = document.createElement('div');
      legend.className = 'station-key';
      document.querySelector('#contest-name').after(legend);
    }
    legend.innerHTML = calls.join('');
    legend.title = Array.from(legend.children, (e) => e.textContent).join(' / ');
  };
}

// A separate sorted view keeps the original virtualized country table intact.
export function countryExplorer(api, entries) {
  const box = document.createElement('details');
  box.className = 'country-explorer no-print';
  box.innerHTML =
    '<summary>Explore countries</summary><div class="explore-fields"><input type="search" aria-label="Filter countries" placeholder="Country or prefix"><select aria-label="Rank countries by"><option value="count">Most QSOs</option><option value="name">Country A–Z</option><option value="gap">Largest QSO gap</option></select></div><div class="explore-list"></div>';
  const input = box.querySelector('input'),
    sort = box.querySelector('select'),
    list = box.lastElementChild;
  const rows = new Map();
  entries.forEach(({ snapshot }, i) => {
    for (const c of snapshot.derived.countrySummary) {
      if (!rows.has(c.country))
        rows.set(c.country, { name: c.country, prefix: c.prefixCode || '', counts: entries.map(() => 0) });
      rows.get(c.country).counts[i] = c.qsos;
    }
  });
  sort.lastElementChild.disabled = entries.length < 2;
  function show() {
    const term = input.value.trim().toLowerCase();
    const rank = (r) =>
      sort.value === 'gap'
        ? Math.max(...r.counts) - Math.min(...r.counts)
        : r.counts.reduce((a, b) => a + b, 0);
    const matches = [...rows.values()].filter((r) => (r.name + ' ' + r.prefix).toLowerCase().includes(term));
    matches.sort((a, b) =>
      sort.value === 'name' ? a.name.localeCompare(b.name) : rank(b) - rank(a) || a.name.localeCompare(b.name)
    );
    list.replaceChildren();
    if (!matches.length) list.textContent = 'No countries match. Try a shorter name or prefix.';
    for (const r of matches) {
      const row = document.createElement('div');
      const name = document.createElement('strong');
      name.textContent = r.name;
      row.append(name);
      r.counts.forEach((value, i) => {
        const id = slotOf(entries[i].id, i);
        const button = document.createElement('button');
        button.textContent = id + ' · ' + value.toLocaleString();
        button.style.setProperty('--series', series(id));
        button.disabled = !value;
        button.title = 'Log ' + id + ' · ' + r.name + ' · ' + value + ' QSOs';
        button.onclick = () => api.openCountry(r.name, id);
        row.append(button);
      });
      list.append(row);
    }
  }
  box.ontoggle = () => {
    if (box.open) show();
  };
  input.oninput = sort.onchange = show;
  return box;
}
