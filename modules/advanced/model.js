import { buildMultiplierOverviewSource } from '../multipliers/overview-model.js?v=6.14.0';
import { buildScoreHistory } from '../multipliers/score-adapter.js?v=6.14.0';

export const minute = 60000;
export const hour = minute * 60;
export const day = hour * 24;
export const floorTime = (ts, size) => Math.floor(ts / size) * size;

export function group(rows, keyOf) {
  const groups = new Map();
  for (const row of rows) {
    const key = keyOf(row);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(row);
  }
  return groups;
}

export function median(values) {
  const sorted = values.filter(Number.isFinite).sort((a, b) => a - b);
  if (!sorted.length) return null;
  const mid = Math.floor(sorted.length / 2);
  return (sorted[mid] + sorted[sorted.length - 1 - mid]) / 2;
}

export function windowRows(rows, start, end) {
  function lower(ts) {
    let lo = 0,
      hi = rows.length;
    while (lo < hi) {
      const mid = Math.floor((lo + hi) / 2);
      if (rows[mid].ts < ts) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  }
  return rows.slice(lower(start), lower(end));
}

export function summarize(rows) {
  return {
    count: rows.length,
    points: rows.reduce((sum, e) => sum + e.points, 0),
    mults: rows.reduce((sum, e) => sum + e.credits.length, 0),
    calls: new Set(rows.map((e) => e.call).filter(Boolean)).size
  };
}

export function analyzeSlot(entry) {
  const { slot, id } = entry;
  const data = slot.fullQsoData || slot.qsoData;
  const derived = slot.fullDerived || slot.derived;
  const source = buildMultiplierOverviewSource(
    data.qsos,
    derived.scoring || {},
    derived.contestMeta || {},
    data.events
  );
  const computed = source.scoring.computedPointsByIndex;
  const hasPoints =
    source.identityComplete &&
    Array.isArray(computed) &&
    computed.length === source.scoringEvents.length &&
    computed.length > 0;
  for (const event of source.events) {
    event.slot = id;
    // Cabrillo's sent call and ADIF's station fallback identify the station, not an operator.
    const stationOnly = data.type === 'CABRILLO' || (data.type === 'ADIF' && !event.qso.raw?.OPERATOR);
    event.operator = stationOnly ? '' : event.qso.op || '';
    if (!hasPoints) event.points = Number(event.qso.points) || 0;
  }
  return {
    id,
    slot,
    source,
    hasPoints,
    rows: source.dated,
    call: source.meta.stationCallsign || slot.logFile?.name || id,
    start: source.dated[0]?.ts,
    end: source.dated.at(-1)?.ts
  };
}

export function comparable(a, b) {
  return (
    a &&
    b &&
    a.id !== b.id &&
    a.start <= b.end &&
    b.start <= a.end &&
    Boolean(a.source.meta.contestId && a.source.meta.contestId === b.source.meta.contestId)
  );
}

// Reconcile historical scores before displaying any increments. Each scorer
// event contributes once, including events with a common minute timestamp.
export function scorePeriods(a, b, minutes) {
  const size = minutes * minute;
  const first = buildScoreHistory(a.source),
    second = buildScoreHistory(b.source);
  const scored =
    first.supported &&
    second.supported &&
    a.source.scoring.ruleId === b.source.scoring.ruleId &&
    a.source.scoring.multiplierPerspective?.compatibilityKey ===
      b.source.scoring.multiplierPerspective?.compatibilityKey;
  function periods(log, history) {
    const buckets = group(log.rows, (e) => floorTime(e.ts, size));
    const totals = new Map();
    for (const [ts, rows] of buckets)
      totals.set(ts, { ...summarize(rows), rows, gain: scored ? 0 : rows.length });
    if (scored) {
      let last = 0;
      for (const row of history.rows) {
        const ts = floorTime(row.ts, size);
        if (!totals.has(ts)) totals.set(ts, { ...summarize([]), rows: [], gain: 0 });
        totals.get(ts).gain += row.score - last;
        last = row.score;
      }
    }
    return totals;
  }
  const left = periods(a, first),
    right = periods(b, second);
  const empty = { ...summarize([]), rows: [], gain: 0 };
  let balance = 0;
  const rows = [...new Set([...left.keys(), ...right.keys()])]
    .sort((x, y) => x - y)
    .map((ts) => {
      const own = left.get(ts) || empty,
        rival = right.get(ts) || empty;
      const change = own.gain - rival.gain;
      balance += change;
      return { ts, own, rival, change, balance };
    });
  return {
    scored,
    rows,
    reason: first.reason || second.reason || 'Scoring rules or station perspectives differ.'
  };
}

export function overlap(left, right, byBand = true) {
  const key = (e) => (byBand ? e.call + '|' + e.band : e.call);
  const a = group(
      left.filter((e) => e.call),
      key
    ),
    b = group(
      right.filter((e) => e.call),
      key
    );
  return [...new Set([...a.keys(), ...b.keys()])].map((k) => {
    const own = a.get(k) || [],
      rival = b.get(k) || [];
    const sample = own[0] || rival[0];
    return {
      call: sample.call,
      band: byBand ? sample.band : '',
      own,
      rival,
      side: own.length && rival.length ? 'Both' : own.length ? 'Primary only' : 'Reference only',
      delta: own.length && rival.length ? (rival[0].ts - own[0].ts) / minute : null
    };
  });
}

export function bandChanges(rows, minutes) {
  const window = minutes * minute;
  const moves = [];
  for (const [radio, stream] of group(rows, (e) => e.radio)) {
    for (let i = 1; i < stream.length; i++) {
      const current = stream[i],
        previous = stream[i - 1];
      if (
        !current.band ||
        !previous.band ||
        previous.band === current.band ||
        current.ts === previous.ts ||
        current.ts - previous.ts > window
      )
        continue;
      const before = windowRows(stream, current.ts - window, current.ts).filter(
        (e) => e.band === previous.band
      );
      const after = windowRows(stream, current.ts, current.ts + window).filter(
        (e) => e.band === current.band
      );
      moves.push({
        radio,
        ts: current.ts,
        from: previous.band,
        to: current.band,
        before,
        after,
        partial: current.ts - window < stream[0].ts || current.ts + window > stream.at(-1).ts + minute
      });
    }
  }
  return moves.sort((a, b) => a.ts - b.ts);
}

export function runSegments(rows) {
  const runs = [];
  for (const stream of group(rows, (e) => e.radio).values()) {
    let run;
    for (const e of stream) {
      const khz = e.qso.freq * 1000;
      // Scoring groups distinct digital modes as DIG. A mode change breaks a RUN.
      const mode = String(e.qso.raw?.SUBMODE || e.qso.mode || e.mode || '')
        .trim()
        .toUpperCase();
      if (e.style !== 'RUN' || !Number.isFinite(khz) || khz <= 0) {
        run = null;
        continue;
      }
      if (
        !run ||
        e.band !== run.band ||
        mode !== run.mode ||
        Math.abs(khz - run.khz) > 1 ||
        e.ts - run.end > 5 * minute
      ) {
        run = { start: e.ts, end: e.ts, band: e.band, radio: e.radio, mode, khz, rows: [] };
        runs.push(run);
      }
      run.rows.push(e);
      run.end = e.ts;
    }
  }
  return runs.filter((run) => run.rows.length >= 3).sort((a, b) => a.start - b.start);
}

export function operatorMatrix(rows) {
  const operator = (e) => e.operator ?? e.qso.op;
  const name = (e) => operator(e) || 'Unassigned';
  const peers = group(rows, (e) => [floorTime(e.ts, hour), e.band, e.mode].join('|'));
  const cohorts = new Map();
  function minutesActive(list) {
    return new Set(list.map((e) => floorTime(e.ts, minute))).size;
  }
  for (const bucket of peers.values()) {
    const known = bucket.filter(operator);
    const byOp = group(known, name);
    if (byOp.size < 2) continue;
    // Peers transmitting in the same minute each contribute one operator-minute.
    const active = new Map();
    let totalMinutes = 0;
    for (const [op, contacts] of byOp) {
      const minutes = minutesActive(contacts);
      active.set(op, minutes);
      totalMinutes += minutes;
    }
    for (const [op, contacts] of byOp) {
      const cohort = cohorts.get(op) || { matched: 0, actual: 0, expected: 0 };
      const minutes = active.get(op);
      cohort.matched++;
      cohort.actual += contacts.length;
      cohort.expected += (minutes * (known.length - contacts.length)) / (totalMinutes - minutes);
      cohorts.set(op, cohort);
    }
  }
  return [...group(rows, name)]
    .map(([op, events]) => {
      const minutes = minutesActive(events);
      const { matched = 0, actual, expected } = cohorts.get(op) || {};
      return {
        op,
        rows: events,
        minutes,
        matched,
        index: expected ? (100 * actual) / expected : null,
        run: events.filter((e) => e.style === 'RUN').length,
        dupes: events.filter((e) => e.qso.isDupe).length
      };
    })
    .sort((a, b) => b.rows.length - a.rows.length);
}

const identity = (credit) =>
  JSON.stringify([credit.group, credit.countingScope, credit.scopeKey, credit.entityKey]);
export function eligibleRepeats(scoring) {
  return (scoring.multiplierRejections || []).filter(
    (r) =>
      r.reason === 'already_credited' && !r.duplicate && r.validQso !== false && Number.isFinite(r.timestamp)
  );
}

export function survival(log) {
  const repeats = group(eligibleRepeats(log.source.scoring), identity);
  return log.rows.flatMap((event) =>
    event.credits.map((credit) => {
      const later = (repeats.get(identity(credit)) || [])
        .filter((r) => r.timestamp > event.ts)
        .sort((a, b) => a.timestamp - b.timestamp);
      return { event, credit, later };
    })
  );
}

export function planHours(logs, limit) {
  const periods = new Map();
  for (const log of logs) {
    const start = floorTime(log.start, day);
    for (const row of log.rows) {
      if (!row.band) continue;
      const index = (floorTime(row.ts, hour) - start) / hour;
      if (!periods.has(index)) periods.set(index, []);
      periods.get(index).push(row);
    }
  }
  const plan = [...periods].map(([index, rows]) => {
    const choices = [...group(rows, (e) => e.band)]
      .map(([band, events]) => {
        const samples = [...group(events, (e) => e.slot).values()].map(summarize);
        const region = [...group(events, (e) => e.qso.country || 'Unknown')].sort(
          (a, b) => b[1].length - a[1].length
        )[0][0];
        return {
          band,
          region,
          events,
          samples: samples.length,
          rate: median(samples.map((s) => s.count)),
          mults: median(samples.map((s) => s.mults))
        };
      })
      .sort((a, b) => b.rate - a.rate || b.mults - a.mults);
    return { index, best: choices[0], alternative: choices[1] };
  });
  plan.sort((a, b) => b.best.rate - a.best.rate || a.index - b.index);
  plan.forEach((row, i) => {
    row.active = i < limit;
  });
  return plan.sort((a, b) => a.index - b.index);
}
