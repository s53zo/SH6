import { createDisplay, note, select, utc, number } from '../advanced/display.js?v=6.15.0';
import { buckets, dimensions, distribution, review, rank } from './model.js?v=6.15.0';

function drill(ui, { id, type }, qsos, label) {
  return qsos.length
    ? ui.link(
        label ?? qsos.length,
        qsos,
        'Log ' + id + ' · contributing QSOs',
        ['QSO', 'UTC', 'Call', 'Band', 'Mode', 'Country', 'Operator', 'Radio'],
        (q) => [
          q.qsoNumber,
          utc(q.ts),
          q.call,
          q.band,
          q.mode,
          q.country,
          dimensions.Operator(q, type),
          String(dimensions.Radio(q) ?? '')
        ]
      )
    : 0;
}
function calls(logs, find) {
  const rows = [];
  for (const log of logs) {
    const groups = new Map();
    for (const q of log.qsos) {
      if (!groups.has(q.call)) groups.set(q.call, []);
      groups.get(q.call).push(q);
    }
    for (const [call, qsos] of groups) {
      const info = find(call);
      rows.push({ log, call, qsos, info, ...review(info, qsos, log.contest) });
    }
  }
  return rows;
}
export function mount(root, logs, db, find, prefs, activity, evidence) {
  if (!logs.length) {
    root.textContent = 'Load a log to review callsigns.';
    return;
  }
  const source = db
    ? 'SCP.DB · ' +
      number(db.calls.size) +
      ' calls · ' +
      db.generated.slice(0, 10) +
      ' UTC · Annual sightings for exact calls only.'
    : 'SCP.DB unavailable. MASTER.DTA membership is shown when available. Activity and verification are unavailable.';
  const heading = logs
    .map((l) => l.label + (l.reconstructed ? ' · reconstructed, inferred QSOs' : ''))
    .join('  /  ');
  root.innerHTML =
    note(heading + ' · ' + source) +
    '<div class="adv-controls"></div><div class="advanced-report" data-output></div>';
  const controls = root.querySelector('.adv-controls'),
    output = root.querySelector('[data-output]');
  if (activity) {
    if (!db) {
      output.innerHTML = note('Open Not in master for the fallback review.');
      return;
    }
    controls.innerHTML =
      select('dimension', 'Group by', Object.keys(dimensions), prefs.dimension) +
      select('units', 'Show', ['QSOs', 'Share (%)'], prefs.units);
    function draw() {
      const ui = createDisplay(100);
      const rows = logs.flatMap((log) =>
        distribution(log.qsos, find, prefs.dimension, log.type).map((group) => ({ ...group, log }))
      );
      rows.sort(
        (a, b) => a.key.localeCompare(b.key, 'en', { numeric: true }) || a.log.id.localeCompare(b.log.id)
      );
      output.innerHTML =
        note('Each QSO counts once. Percentages use the row total. Select a value to inspect the contacts.') +
        ui.table([prefs.dimension, 'Log', 'QSOs', ...buckets], rows, (r) => [
          r.key,
          r.log.id,
          drill(ui, r.log, r.bins.flat()),
          ...r.bins.map((bin) =>
            drill(
              ui,
              r.log,
              bin,
              prefs.units === 'QSOs' ? bin.length : number((100 * bin.length) / r.total) + '%'
            )
          )
        ]);
      ui.mount(output);
    }
    controls.onchange = (e) => {
      prefs[e.target.dataset.advSetting] = e.target.value;
      draw();
    };
    draw();
    return;
  }
  const list = calls(logs, find);
  const seen = db ? evidence(list.filter((r) => !r.info.row).map((r) => r.qsos[0])) : null;
  function suggestions(r) {
    if (r.info.row) return '';
    const sample = r.qsos[0];
    return (r.suggestions ??= rank(db, r.call, sample.mode, r.log.contest, seen(sample), 3).join(' '));
  }
  const filters = db
    ? [
        'All',
        'Exact',
        'Base only',
        'Unknown',
        'Source listed',
        'Low activity',
        'Mode absent',
        'Family absent'
      ]
    : ['All'];
  const tabs = document.createElement('div');
  tabs.className = 'adv-controls scp-tabs';
  controls.append(tabs);
  const label = document.createElement('label');
  label.textContent = 'Find call';
  const input = document.createElement('input');
  input.type = 'search';
  input.value = prefs.search;
  label.append(input);
  controls.append(label);
  if (!filters.includes(prefs.filter)) prefs.filter = 'All';
  for (const name of filters) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'band-pill';
    button.value = name;
    button.textContent =
      name +
      ' (' +
      number(name === 'All' ? list.length : list.filter((r) => r.tags.includes(name)).length) +
      ')';
    button.onclick = () => {
      prefs.filter = name;
      draw();
    };
    tabs.append(button);
  }
  function draw() {
    for (const button of tabs.children) {
      const active = button.value === prefs.filter;
      button.classList.toggle('active', active);
      button.setAttribute('aria-pressed', String(active));
    }
    const ui = createDisplay(100);
    const filtered = list.filter(
      (r) =>
        (prefs.filter === 'All' || r.tags.includes(prefs.filter)) &&
        r.call.includes(prefs.search.trim().toUpperCase())
    );
    output.innerHTML =
      '<details><summary>How to read this table</summary>' +
      note(
        'One row per call per log. Select a count for QSOs. ' +
          (db
            ? 'Low activity means fewer than 100 estimated sightings per year in contributed logs. Mode and contest history are independent. Missing evidence does not establish an error. Suggestions are one-character alternatives for review only.'
            : '')
      ) +
      '</details>' +
      ui.table(
        [
          'Log',
          'Call',
          'QSOs',
          'MASTER incl. base',
          ...(db ? ['Match', 'Annual', 'Sources', 'Modes', 'Log family', 'Suggestions'] : [])
        ],
        filtered,
        (r) => [
          r.log.id,
          r.call,
          drill(ui, r.log, r.qsos),
          !r.log.master || r.qsos[0].inMaster == null ? '—' : r.qsos[0].inMaster ? 'Yes' : 'No',
          ...(db
            ? [
                r.info.match + (r.info.bucket === 6 ? ' · ' + r.info.key : ''),
                r.info.rate,
                r.info.rate == null ? '—' : r.sources,
                r.info.rate == null ? '—' : r.modes,
                r.info.rate == null ? '—' : r.family,
                suggestions(r)
              ]
            : [])
        ]
      );
    ui.mount(output);
  }
  input.oninput = () => {
    prefs.search = input.value;
    draw();
  };
  draw();
}
