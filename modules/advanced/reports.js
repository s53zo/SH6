import {
  minute,
  floorTime,
  hour,
  day,
  group,
  windowRows,
  summarize,
  median,
  scorePeriods,
  overlap,
  bandChanges,
  runSegments,
  operatorMatrix,
  survival,
  eligibleRepeats,
  planHours
} from './model.js?v=6.15.1';
import {
  transmissionMode,
  matchSignals,
  signalsByDirection,
  openingWindows,
  spotImpact
} from './evidence.js?v=6.15.1';
import { escape, utc, radio, signed, number, metrics, note, select, action } from './display.js?v=6.15.1';

const pct = (n) => (Number.isFinite(n) ? number(100 * n) + '%' : '—');
const duration = (a, b) => Math.round((b - a) / minute);
function primaryRegion(rows) {
  const regions = [...group(rows, (e) => e.qso.country || 'Unknown')].sort(
    (a, b) => b[1].length - a[1].length
  );
  return regions.length ? regions[0][0] : '—';
}

function gap({ a, b, settings, ui }) {
  const { rows, scored, reason } = scorePeriods(a, b, settings.minutes);
  const unit = scored ? 'score' : 'QSOs';
  const worst = rows.reduce((x, y) => (x.change < y.change ? x : y));
  const best = rows.reduce((x, y) => (x.change > y.change ? x : y));
  const peak = Math.max(1, Math.abs(worst.change), Math.abs(best.change));
  const list = settings.order === 'loss' ? [...rows].sort((x, y) => x.change - y.change) : rows;
  return (
    metrics([
      ['Final gap · ' + unit, signed(rows.at(-1).balance)],
      ['Largest loss', worst.change < 0 ? utc(worst.ts) + ' · ' + signed(worst.change) : 'None'],
      ['Largest gain', best.change > 0 ? utc(best.ts) + ' · ' + signed(best.change) : 'None']
    ]) +
    note(
      scored
        ? 'Each interval compares changes in reconstructed full-log score. Negative means the reference gained ground. QTCs count in score where applicable.'
        : reason + ' Showing the change in QSO count.'
    ) +
    `<div class="adv-bars" aria-label="Chronological change in gap">${rows.map((r) => `<span title="${utc(r.ts)} UTC · ${signed(r.change)}" style="--height:${(50 * Math.abs(r.change)) / peak}%" class="${r.change < 0 ? 'negative' : 'positive'}"></span>`).join('')}</div>` +
    select(
      'order',
      'Order',
      [
        ['loss', 'Biggest loss first'],
        ['time', 'Chronological']
      ],
      settings.order
    ) +
    ui.table(
      [
        'UTC',
        a.call + ' QSOs',
        b.call + ' QSOs',
        'Δ points',
        'Δ credits',
        'Δ ' + unit,
        'Gap to date',
        'Primary focus',
        'Reference focus'
      ],
      list,
      (r) => {
        const focus = (list) => [...group(list, (e) => e.band)].sort((x, y) => y[1].length - x[1].length)[0];
        const label = (events) => (events.length ? focus(events)[0] + ' · ' + primaryRegion(events) : '—');
        return [
          utc(r.ts),
          ui.count(r.own.rows, a.call),
          ui.count(r.rival.rows, b.call),
          signed(r.own.points - r.rival.points),
          signed(r.own.mults - r.rival.mults),
          signed(r.change),
          signed(r.balance),
          label(r.own.rows),
          label(r.rival.rows)
        ];
      }
    )
  );
}

function callDistribution(matches, side, primary, reference) {
  const groups = group(matches, (row) => row.side);
  const items = [
    ['', 'All calls', matches.length],
    ['Both', 'Both', groups.get('Both')?.length || 0],
    ['Primary only', primary + ' only', groups.get('Primary only')?.length || 0],
    ['Reference only', reference + ' only', groups.get('Reference only')?.length || 0]
  ];
  const buttons = items
    .map(
      ([value, label, count]) =>
        `<button type="button" data-call-side="${value}" aria-pressed="${side === value}">${escape(label)} <b>${number(count)}</b></button>`
    )
    .join('');
  // Round cumulative boundaries so that the display always contains exactly 100 tiles.
  let total = 0;
  let previous = 0;
  const tiles = items
    .slice(1)
    .map(([value, , count]) => {
      total += count;
      const end = Math.round((100 * total) / (matches.length || 1));
      const cells = `<i data-group="${value}" class="${side && side !== value ? 'dim' : ''}"></i>`.repeat(
        end - previous
      );
      previous = end;
      return cells;
    })
    .join('');
  return `<div class="call-distribution no-print">
    <div role="group" aria-label="Filter calls across all bands">${buttons}</div>
    <div class="call-tiles" aria-hidden="true" title="Each square represents about 1% of matching calls">${tiles}</div>
  </div>`;
}

function common({ a, b, ui, settings, bands }) {
  const byBand = settings.key === 'band';
  const rows = overlap(a.rows, b.rows, byBand);
  const categories = group(rows, (r) => r.side);
  const allCalls = !byBand && !settings.band ? rows : overlap(a.source.dated, b.source.dated, false);
  const extremes = allCalls
    .filter(({ own, rival }) => (own.length >= 3 && !rival.length) || (rival.length >= 3 && !own.length))
    .sort(
      (x, y) => y.own.length + y.rival.length - x.own.length - x.rival.length || x.call.localeCompare(y.call)
    );
  const matches = allCalls.filter((r) => r.call.includes(settings.search));
  const selected = settings.side ? matches.filter((r) => settings.side === r.side) : matches;
  const stats = ['Primary only', 'Both', 'Reference only'].map((side) => [
    side,
    number(categories.get(side)?.length || 0)
  ]);
  stats.push([
    'Within 10 min',
    number(rows.filter((r) => r.delta != null && Math.abs(r.delta) <= 10).length)
  ]);
  const breakdown = [...group(rows, (r) => r.band)].sort(
    ([left], [right]) => bands.indexOf(left) - bands.indexOf(right)
  );
  if (!settings.band) breakdown.push(['All bands', rows]);
  return (
    select(
      'key',
      'Count',
      [
        ['band', 'Call and band'],
        ['call', 'Distinct calls']
      ],
      settings.key
    ) +
    metrics(stats) +
    (byBand
      ? ui.table(
          ['Band', a.call + ' only', 'Both', b.call + ' only', 'Within 10 min'],
          breakdown,
          ([band, items]) => {
            const counts = group(items, (r) => r.side);
            const subset = (values = []) =>
              values.length
                ? ui.link(
                    values.length,
                    values,
                    band + ' · worked calls',
                    ['Call', 'Band', a.call + ' first UTC', b.call + ' first UTC'],
                    (r) => [r.call, r.band, utc(r.own[0]?.ts), utc(r.rival[0]?.ts)]
                  )
                : 0;
            return [
              band,
              subset(counts.get('Primary only')),
              subset(counts.get('Both')),
              subset(counts.get('Reference only')),
              subset(items.filter((r) => r.delta != null && Math.abs(r.delta) <= 10))
            ];
          }
        )
      : '') +
    '<h3>Extremes · 3 or more QSOs in one log and none in the other (all bands)</h3>' +
    ui.table(
      ['Call', a.call + ' QSOs', b.call + ' QSOs'],
      extremes,
      (r) => [r.call, ui.count(r.own, a.call), ui.count(r.rival, b.call)],
      'No calls meet the extremes criteria.'
    ) +
    note(
      'The table below combines all bands by exact logged call, including portable prefixes and suffixes. Select a column heading to sort. A positive delay means the primary worked the call first. Repeats appear in contact details.'
    ) +
    callDistribution(matches, settings.side, a.call, b.call) +
    `<div class="adv-controls">${select('side', 'Show', [['', 'All calls'], 'Both', 'Primary only', 'Reference only'], settings.side)}
      <form data-adv-search><label>Call <input name="search" value="${escape(settings.search)}" type="search"></label> <button type="submit">Search</button></form></div>` +
    ui.table(
      [
        'Call',
        a.call + ' QSOs',
        b.call + ' QSOs',
        'First UTC · primary',
        'First UTC · reference',
        'Delay, min'
      ],
      selected,
      (r) => [
        r.call,
        ui.count(r.own, a.call),
        ui.count(r.rival, b.call),
        utc(r.own[0]?.ts),
        utc(r.rival[0]?.ts),
        signed(r.delta)
      ]
    )
  );
}

function openings(ctx) {
  const { a, b, settings, ui, geo } = ctx;
  const windows = openingWindows(a.rows, b?.rows || [], a.rbn, a.cluster, geo.receiver);
  const candidates = windows.filter(
    (w) => w.own.length + w.peer.length + w.rbn.length + w.cluster.length >= settings.minimum
  );

  const delay = (w) => (w.own.length ? Math.floor((w.own[0].ts - w.start) / minute) : null);
  const signals = (spots, title) =>
    spots.length
      ? ui.link(spots.length, spots, title, ['UTC', 'Spotter', 'kHz', 'SNR'], (s) => [
          utc(s.ts),
          s.spotter,
          s.freqKHz,
          s.snr
        ])
      : 0;
  return (
    note(
      'A 30-minute silence starts a new window for the same country and band. Evidence includes contacts in the selected logs and reports of the primary station from that country. Receiver location is approximate. An earlier observation does not establish a missed QSO.'
    ) +
    select('minimum', 'Minimum observations', [1, 2, 3, 5], settings.minimum) +
    metrics([
      ['Windows', number(candidates.length)],
      ['First QSO ≥ 10 min later', number(candidates.filter((w) => delay(w) >= 10).length)],
      ['No primary QSO', number(candidates.filter((w) => !w.own.length).length)]
    ]) +
    note(
      'Calculate SondaML to send a representative remote call, primary station call, available grids, UTC, band and mode for each window on the current page. The estimate models reception at the primary station. Select a probability for 15-minute samples from one hour before to 30 minutes after the first observation. The first sample at or above 50% is a comparison point, not a confirmed opening.'
    ) +
    (candidates.length ? action('predict', 'Calculate SondaML') : '') +
    `<div data-adv-predictions></div>` +
    ui.table(
      [
        'Observed UTC',
        'Country',
        'Band',
        'Last UTC',
        'Primary first',
        'Delay, min',
        'Primary QSOs',
        'Peer QSOs',
        'RBN',
        'Cluster',
        'SondaML at start',
        'First sample ≥ 50% UTC'
      ],
      candidates,
      (w) => {
        const samples = ctx.predictions.get(ctx.keyFor(w));
        const first = samples?.find((s) => s.ts === w.start);
        const prediction = samples
          ? ui.link(
              first?.probability != null ? pct(first.probability) : 'Details',
              samples,
              w.country + ' · ' + w.band,
              ['UTC', 'From', 'To', 'Reception', 'Model / status'],
              (s) => [
                utc(s.ts),
                s.pair?.tx,
                s.pair?.rx,
                pct(s.probability),
                s.error || s.model || 'Unavailable'
              ]
            )
          : null;
        return [
          utc(w.start),
          w.country,
          w.band,
          utc(w.end),
          utc(w.own[0]?.ts),
          delay(w),
          ui.count(w.own, a.call),
          ui.count(w.peer, b?.call),
          signals(w.rbn, 'RBN observations'),
          signals(w.cluster, 'Cluster observations'),
          prediction,
          utc(samples?.find((s) => s.probability >= 0.5)?.ts)
        ];
      }
    )
  );
}

function signal({ a, b, ui, geo, settings, sortBands }) {
  const origin = geo.origin(a);
  const matches = matchSignals(
    a.rbn,
    b.rbn,
    (call) => {
      const loc = geo.receiver(call);
      if (!origin || !loc) return { direction: 'Unknown' };
      const heading = geo.bearing(origin, loc);
      return { direction: ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][Math.round(heading / 45) % 8] };
    },
    settings.minutes
  );
  const bins = signalsByDirection(matches);
  // RBN can include bands absent from the submitted logs.
  const bands = sortBands([...new Set(bins.map((row) => row.band))]);
  return (
    note(
      'Chronological one-to-one observations from the same receiver ID, band and mode. Positive dB favours the primary. Each receiver has equal weight in the sector median. Direction uses approximate locations from the primary station. Power, paths and antennas all affect reception.'
    ) +
    metrics([
      ['Matched pairs', number(matches.length)],
      ['Receivers', number(new Set(matches.map((p) => p.spot.spotterRaw || p.spot.spotter)).size)],
      ['Median pair Δ', matches.length ? signed(median(matches.map((p) => p.delta))) + ' dB' : '—']
    ]) +
    ui.table(
      [
        'Band',
        'Direction',
        'Receivers',
        'Pairs',
        a.call + ' median dB',
        b.call + ' median dB',
        'Sector Δ dB',
        'Sample'
      ],
      bins,
      (r) => [
        r.band,
        r.direction,
        r.receivers,
        ui.link(
          r.pairs.length,
          r.pairs,
          'Matched reception reports',
          ['Receiver', 'Primary UTC', 'Reference UTC', 'Primary dB', 'Reference dB', 'Δ dB'],
          (p) => [
            p.spot.spotterRaw || p.spot.spotter,
            utc(p.spot.ts),
            utc(p.peer.ts),
            p.spot.snr,
            p.peer.snr,
            signed(p.delta)
          ]
        ),
        median(r.pairs.map((p) => p.spot.snr)),
        median(r.pairs.map((p) => p.peer.snr)),
        signed(r.delta),
        r.receivers < 3 || r.pairs.length < 10 ? 'Sparse' : 'Multiple receivers'
      ],
      'No matched RBN reports for this selection. Check the station statuses or try a wider time window.',
      { column: 0, key: (row) => bands.indexOf(row.band) }
    )
  );
}

function changes({ a, b, ui, settings }) {
  const moves = bandChanges(a.rows, settings.minutes);
  const factor = 60 / settings.minutes;
  return (
    note(
      'Each radio is evaluated separately. Compare the old band before the switch with the new band afterwards. Simultaneous timestamps and gaps longer than the window are excluded. Partial windows touch the edge of the radio log.'
    ) +
    ui.table(
      [
        'UTC',
        'Radio',
        'Move',
        'Before QSOs',
        'After QSOs',
        'Before /h',
        'After /h',
        'Δ points',
        'New credits',
        'Peer on old band',
        'Coverage'
      ],
      moves,
      (m) => {
        const before = summarize(m.before),
          after = summarize(m.after);
        const peer = b
          ? windowRows(b.rows, m.ts, m.ts + settings.minutes * minute).filter((e) => e.band === m.from)
          : null;
        return [
          utc(m.ts),
          radio(m.radio),
          m.from + ' → ' + m.to,
          ui.count(m.before, 'Before'),
          ui.count(m.after, 'After'),
          before.count * factor,
          after.count * factor,
          signed(after.points - before.points),
          after.mults,
          peer ? ui.count(peer, b.call) : null,
          m.partial ? 'Partial' : 'Full'
        ];
      },
      'No timed band changes in the selected window.'
    )
  );
}

function runs({ a, ui, settings }) {
  // A contact on a hidden band still interrupts a run on this transmitter.
  const segments = runSegments(a.source.dated).filter((r) => !settings.band || r.band === settings.band);
  const list = segments
    .map((r) => {
      const from = floorTime(r.start, minute);
      const until = floorTime(r.end, minute) + minute;
      return { ...r, ...summarize(r.rows), from, until, minutes: (until - from) / minute };
    })
    .sort((x, y) => y.count - x.count);
  return (
    note(
      'At least three consecutive inferred RUN contacts per radio within 1 kHz of the starting frequency and gaps up to five minutes. Rates and matching RBN samples use inclusive UTC minutes. RBN medians require a matching transmission mode. Rounded band-only frequencies limit precision.'
    ) +
    ui.table(
      [
        'UTC',
        'Band',
        'Radio',
        'kHz',
        'Minutes',
        'QSOs',
        'QSOs/h',
        'Points/min',
        'Credits',
        'Top country',
        'Median RBN dB'
      ],
      list,
      (r) => {
        const mode = transmissionMode(r);
        const heard = windowRows(a.rbn, r.from, r.until).filter(
          (s) => mode && s.band === r.band && Math.abs(s.freqKHz - r.khz) <= 1 && transmissionMode(s) === mode
        );
        return [
          utc(r.start),
          r.band,
          radio(r.radio),
          r.khz,
          r.minutes,
          ui.count(r.rows, 'RUN contacts'),
          (60 * r.count) / r.minutes,
          r.points / r.minutes,
          r.mults,
          primaryRegion(r.rows),
          median(heard.map((s) => s.snr))
        ];
      },
      'No qualifying RUN with logged frequencies was found.'
    )
  );
}

function operators({ a, ui }) {
  return (
    note(
      'Active minutes contain at least one QSO. The peer index compares contacts per active minute with other operators on the same UTC hour, band and mode. 100 is parity. Only per-contact operators are compared. Cabrillo station calls and missing operator fields appear as Unassigned.'
    ) +
    ui.table(
      [
        'Operator',
        'Active min',
        'QSOs',
        'QSOs/active h',
        'Points/active h',
        'Credits/active h',
        'RUN',
        'Dupes',
        'Matched hours × bands × modes',
        'Peer index'
      ],
      operatorMatrix(a.rows),
      (r) => {
        const s = summarize(r.rows);
        return [
          r.op,
          r.minutes,
          ui.count(r.rows, r.op),
          (60 * s.count) / r.minutes,
          (60 * s.points) / r.minutes,
          (60 * s.mults) / r.minutes,
          pct(r.run / s.count),
          pct(r.dupes / s.count),
          r.matched,
          r.index
        ];
      }
    )
  );
}

function survivalReport({ a, b, ui, scpActivity }) {
  if (!a.source.supported) return note(a.source.reason);
  const list = survival(a);
  const peer =
    b?.source.supported &&
    a.source.scoring.ruleId === b.source.scoring.ruleId &&
    a.source.scoring.multiplierPerspective?.compatibilityKey ===
      b.source.scoring.multiplierPerspective?.compatibilityKey
      ? b
      : null;
  const peerCredits = group(
    peer ? [...(peer.source.scoring.multiplierCredits || []), ...eligibleRepeats(peer.source.scoring)] : [],
    (c) => JSON.stringify([c.group, c.countingScope, c.scopeKey, c.entityKey])
  );
  return (
    metrics([
      ['First credits', number(list.length)],
      ['No later repeat', number(list.filter((r) => !r.later.length).length)]
    ]) +
    note(
      'Yearly appearances estimate how often the first call appears in contest logs submitted to Super Check Partial. Repeats follow the scorer’s exact multiplier group and counting scope. Peer contacts are evidence of activity only. A missing repeat cannot establish that the multiplier was unavailable.'
    ) +
    ui.table(
      [
        'First UTC',
        'Multiplier',
        'Type',
        'Scope',
        'First call',
        'Yearly appearances',
        'Later QSOs',
        'Next, min',
        'Last UTC',
        'Later peer evidence'
      ],
      list,
      (r) => {
        const c = r.credit;
        const others = peerCredits.get(c.identity)?.filter((e) => e.timestamp > r.event.ts) || [];
        return [
          utc(r.event.ts),
          c.entityLabel || c.entityKey,
          c.group,
          c.scopeKey,
          ui.link(r.event.call, [r.event]),
          scpActivity?.(r.event.call),
          r.later.length
            ? ui.link(
                r.later.length,
                r.later,
                'Later eligible contacts',
                ['UTC', 'Call', 'Band', 'QSO'],
                (v) => [utc(v.timestamp), v.callsign, v.band, v.qsoNumber]
              )
            : 0,
          r.later.length ? duration(r.event.ts, r.later[0].timestamp) : null,
          utc(r.later.at(-1)?.timestamp),
          peer ? others.length : null
        ];
      }
    )
  );
}

function planner({ a, logs, settings, ui }) {
  const plan = planHours(logs, settings.limit);
  const target = plan.filter((p) => p.active).reduce((s, p) => s + p.best.rate, 0);
  return (
    note(
      'Historical plan by UTC hour from each log’s first observed UTC date. The busiest median band wins each hour. Choose an hour budget to prioritize productive periods. Blank hours have no sample. Confirm the contest’s operating restrictions separately.'
    ) +
    `<label>Operating hours <input type="number" min="1" max="168" value="${settings.limit}" data-adv-setting="limit"></label>` +
    metrics([
      ['Operating hours', number(plan.filter((r) => r.active).length)],
      ['Historical QSO target', number(target)],
      ['Primary', a.call]
    ]) +
    ui.table(
      [
        'Day',
        'UTC',
        'Plan',
        'Band',
        'Alternate',
        'Target',
        'Median QSOs',
        'Median credits',
        'Logs sampled',
        'Source QSOs'
      ],
      plan,
      (p) => [
        Math.floor(p.index / 24) + 1,
        String(p.index % 24).padStart(2, '0') + ':00',
        p.active ? 'Operate' : 'Rest',
        p.best.band,
        p.alternative?.band,
        p.best.region,
        p.best.rate,
        p.best.mults,
        p.best.samples,
        ui.count(p.best.events, 'Historical samples')
      ]
    )
  );
}

function impact({ a, ui }) {
  const rows = spotImpact(a, a.cluster);
  return (
    note(
      'Cluster spots on a band are grouped for ten minutes. Compare five minutes either side of the first spot. Peak and decay use one-minute bins through minute ten. Decay requires a peak above the pre-spot rate and an observed return to that rate or lower. Controls are nearby unspotted windows on that band with a similar starting rate. Minute precision and overlapping activity limit causal interpretation.'
    ) +
    ui.table(
      [
        'UTC',
        'Band',
        'First spotter',
        'Spots',
        'Before',
        'After',
        'Δ QSOs',
        'New callers',
        'Peak minute',
        'Decay minute',
        'Points',
        'Credits',
        'Control Δ',
        'Coverage'
      ],
      rows,
      (r) => [
        utc(r.ts),
        r.band,
        r.spots[0].spotter,
        r.spots.length,
        ui.count(r.before, 'Before the spot'),
        ui.count(r.after, 'After the spot'),
        signed(r.after.length - r.before.length),
        r.newCalls,
        r.peak == null ? null : r.peak + 1,
        r.decay == null ? null : r.decay + 1,
        r.summary.points,
        r.summary.mults,
        signed(r.control),
        r.partial ? 'Partial' : 'Full'
      ],
      'No cluster spots for this station in the current selection.'
    )
  );
}

function mapReport({ logs, settings, bands }) {
  const start = Math.min(...logs.map((l) => l.start));
  const end = Math.max(...logs.map((l) => l.end));
  if (end - start > 7 * day) return note('Choose one contest week for a shared UTC replay.');
  return (
    `<div class="adv-controls"><button type="button" class="button" data-replay-play>Play</button>
    <input type="range" min="0" step="1" data-replay-time aria-label="Replay time">
    ${select('band', 'Band', [['', 'All bands'], ...bands], settings.band)}
    ${select(
      'path',
      'Path',
      [
        ['short', 'Short'],
        ['long', 'Long']
      ],
      settings.path
    )}
    ${select(
      'speed',
      'Step every',
      [
        [1000, '1 second'],
        [500, '½ second'],
        [200, '⅕ second']
      ],
      settings.speed
    )}</div>
    <div data-replay></div>` +
    note(
      'Five-minute steps. Squares show stations, filled circles show contacts and rings show spotters. Gold marks approximate daylight. Positions use grids or country centres. Paths illustrate the selected route. Land data from Natural Earth, public domain.'
    )
  );
}

export const reports = {
  gap,
  overlap: common,
  openings,
  map: mapReport,
  signal,
  changes,
  runs,
  operators,
  survival: survivalReport,
  plan: planner,
  impact
};
