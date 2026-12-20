import { createDisplay, escape, number, select } from '../advanced/display.js?v=6.12.1';

// Use the same projected QSOs and exact logged calls as the Countries report.
// Index only the two selected logs. A repeat adds a QSO, never another station.
function index(log) {
  const countries = new Map(log.summaries.map((row) => [row.country, new Map()]));
  for (const q of log.qsos) {
    const calls = countries.get(q.country);
    if (!calls || !q.call) continue;
    calls.set(q.call, (calls.get(q.call) || 0) + 1);
  }
  return countries;
}

export function compareCountries(a, b) {
  const left = index(a);
  const right = index(b);
  const countries = new Map([...a.summaries, ...b.summaries].map((row) => [row.country, row.prefixCode]));
  return [...countries]
    .map(([country, prefix]) => {
      const first = left.get(country) || new Map();
      const second = right.get(country) || new Map();
      let both = 0;
      for (const call of first.keys()) if (second.has(call)) both++;
      return {
        country,
        prefix,
        first,
        second,
        both,
        onlyA: first.size - both,
        onlyB: second.size - both,
        combined: first.size + second.size - both
      };
    })
    .sort((x, y) => x.country.localeCompare(y.country));
}

export function callsFor(row, key) {
  const { first, second } = row;
  const calls =
    key === 'second' || key === 'onlyB'
      ? second.keys()
      : key === 'combined'
        ? new Set([...first.keys(), ...second.keys()])
        : first.keys();
  return [...calls]
    .filter((call) => {
      if (key === 'onlyA') return !second.has(call);
      if (key === 'onlyB') return !first.has(call);
      if (key === 'both') return second.has(call);
      return true;
    })
    .sort()
    .map((call) => [call, first.get(call) || 0, second.get(call) || 0]);
}

export function mount(host, logs, settings) {
  const a = logs.find((log) => log.id === settings.pair[0]) || logs[0];
  const b = logs.find((log) => log !== a && log.id === settings.pair[1]) || logs.find((log) => log !== a);
  if (!a || !b) {
    host.textContent = 'Load two logs to compare callsigns.';
    return;
  }
  settings.pair = [a.id, b.id];
  const options = logs.map((log) => [
    log.id,
    ['Log ' + log.id, log.station, log.year].filter(Boolean).join(' · ')
  ]);
  const labels = [a, b].map((log, i) =>
    logs.length > 2
      ? select(String(i), i ? 'Second log' : 'First log', options, log.id)
      : '<strong>' + escape(options.find(([id]) => id === log.id)[1]) + '</strong>'
  );
  host.innerHTML = `<div class="adv-controls">${labels.join(' ')}
    <input type="search" aria-label="Filter by country or prefix" placeholder="Country or prefix" value="${escape(settings.search)}">
    </div><p>Each callsign counts once across the selected bands and modes. Portable prefixes and suffixes are kept. Select a count to see the callsigns and QSOs per log.</p>
    <div data-country-results></div>`;
  for (const picker of host.querySelectorAll('select'))
    picker.onchange = () => {
      const i = Number(picker.dataset.advSetting);
      if (settings.pair[1 - i] === picker.value) settings.pair.reverse();
      else settings.pair[i] = picker.value;
      mount(host, logs, settings);
      host.querySelectorAll('select')[i].focus();
    };
  const rows = compareCountries(a, b);
  const columns = [
    ['first', a.id + ' unique'],
    ['second', b.id + ' unique'],
    ['onlyA', a.id + ' only'],
    ['both', 'Both'],
    ['onlyB', b.id + ' only'],
    ['combined', 'Combined']
  ];
  const search = host.querySelector('input');
  const results = host.querySelector('[data-country-results]');
  function draw() {
    settings.search = search.value;
    const query = search.value.trim().toUpperCase();
    const visible = rows.filter((row) =>
      [row.country, row.prefix].some((text) => text?.toUpperCase().includes(query))
    );
    const ui = createDisplay(1000);
    results.innerHTML = ui.table(
      ['Prefix', 'Country', ...columns.map(([, label]) => label)],
      visible,
      (row) => [
        row.prefix,
        row.country,
        ...columns.map(([key, label]) => {
          const count = row[key] instanceof Map ? row[key].size : row[key];
          if (!count) return 0;
          return {
            label: count,
            open: () => ({
              title: row.country + ' · ' + label + ' · ' + number(count) + ' callsigns',
              headers: ['Callsign', 'Log ' + a.id + ' QSOs', 'Log ' + b.id + ' QSOs'],
              rows: callsFor(row, key),
              cells: (values) => values
            })
          };
        })
      ],
      'No countries match this search.'
    );
    ui.mount(results);
  }
  search.oninput = draw;
  draw();
}
