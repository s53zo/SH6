import { minute, hour, group, windowRows, median, summarize } from './model.js?v=6.7.0';
import { buildPropagationPair } from '../propagation.js?v=6.7.0';

export function validSpots(state, log) {
  if (state?.status !== 'ready') return [];
  return (state.raw?.ofUsSpots || [])
    .filter(
      (s) =>
        Number.isFinite(s.ts) &&
        s.band &&
        s.dxCall === log.call &&
        s.ts >= log.start - hour &&
        s.ts < log.end + hour
    )
    .sort((a, b) => a.ts - b.ts);
}

// One receiver, one band, one mode. Consume each reference observation once.
export function matchSignals(left, right, location, minutes = 5) {
  const valid = (spots) => spots.filter((s) => Number.isFinite(s.snr) && s.spotter);
  const key = (s) => [s.spotterRaw || s.spotter, s.band, s.txMode || s.mode].join('|');
  const peers = group(valid(right), key);
  const pairs = [];
  for (const [k, observations] of group(valid(left), key)) {
    const matches = peers.get(k);
    if (!matches) continue;
    let j = 0;
    for (const spot of observations) {
      while (j < matches.length && matches[j].ts < spot.ts - minutes * minute) j++;
      while (
        j + 1 < matches.length &&
        Math.abs(matches[j + 1].ts - spot.ts) < Math.abs(matches[j].ts - spot.ts)
      )
        j++;
      if (j >= matches.length || Math.abs(matches[j].ts - spot.ts) > minutes * minute) continue;
      const peer = matches[j++];
      pairs.push({ spot, peer, delta: spot.snr - peer.snr, ...location(spot.spotter) });
    }
  }
  return pairs;
}

export function signalsByDirection(pairs) {
  return [...group(pairs, (p) => p.spot.band + '|' + p.direction).values()]
    .map((list) => {
      const skimmers = group(list, (p) => p.spot.spotterRaw || p.spot.spotter);
      return {
        band: list[0].spot.band,
        direction: list[0].direction,
        pairs: list,
        receivers: skimmers.size,
        delta: median([...skimmers.values()].map((samples) => median(samples.map((p) => p.delta))))
      };
    })
    .sort((a, b) => b.pairs.length - a.pairs.length);
}

export function openingWindows(primary, reference, rbn, cluster, locate) {
  const observations = [];
  function add(row, type, country) {
    if (country && row.band) observations.push({ type, country, ts: row.ts, band: row.band, row });
  }
  for (const row of primary) add(row, 'own', row.qso.country);
  for (const row of reference) add(row, 'peer', row.qso.country);
  for (const row of rbn) add(row, 'rbn', locate(row.spotter)?.country);
  for (const row of cluster) add(row, 'cluster', locate(row.spotter)?.country);
  const windows = [];
  for (const list of group(observations, (e) => e.band + '|' + e.country).values()) {
    list.sort((a, b) => a.ts - b.ts);
    let current;
    for (const e of list) {
      if (!current || e.ts - current.end > 30 * minute) {
        current = {
          country: e.country,
          band: e.band,
          start: e.ts,
          end: e.ts,
          own: [],
          peer: [],
          rbn: [],
          cluster: []
        };
        windows.push(current);
      }
      current.end = e.ts;
      current[e.type].push(e.row);
    }
  }
  return windows.sort((a, b) => a.start - b.start);
}

export function predictionSamples(window, station, gridFor) {
  const contact = window.own[0] || window.peer[0];
  const remote = contact?.call || window.rbn[0]?.spotter || window.cluster[0]?.spotter;
  const samples = [];
  for (let offset = -60; offset <= 30; offset += 15) {
    const ts = window.start + offset * minute;
    const { pair, error } = buildPropagationPair(
      {
        ts,
        band: window.band,
        call: remote,
        mode: contact?.mode || window.rbn[0]?.txMode,
        grid: contact?.qso.grid || gridFor(remote)
      },
      station
    );
    samples.push({ ts, pair, error });
  }
  return samples;
}

export function spotImpact(log, spots) {
  const byBand = group(log.rows, (e) => e.band);
  const result = [];
  for (const [band, observations] of group(spots, (s) => s.band)) {
    const contacts = byBand.get(band) || [];
    const buckets = [];
    for (const spot of observations) {
      let last = buckets.at(-1);
      if (!last || spot.ts - last.ts >= 10 * minute) {
        last = { ts: spot.ts, band, spots: [] };
        buckets.push(last);
      }
      last.spots.push(spot);
    }
    for (const bucket of buckets) {
      const t = bucket.ts;
      const before = windowRows(contacts, t - 5 * minute, t);
      const after = windowRows(contacts, t, t + 5 * minute);
      const newCalls = new Set(after.map((e) => e.call));
      for (const row of before) newCalls.delete(row.call);
      const counts = Array.from(
        { length: 10 },
        (_, i) => windowRows(contacts, t + i * minute, t + (i + 1) * minute).length
      );
      const peak = counts.indexOf(Math.max(...counts));
      const decay = counts.findIndex((value, i) => i > peak && value <= before.length / 5);
      const controls = [];
      for (let i = -6; i <= 6; i++) {
        const start = t + i * 10 * minute;
        if (
          !i ||
          start - 5 * minute < log.start ||
          start + 5 * minute > log.end ||
          windowRows(observations, start - 10 * minute, start + 5 * minute).length
        )
          continue;
        const earlier = windowRows(contacts, start - 5 * minute, start);
        if (!earlier.length || Math.abs(earlier.length - before.length) > Math.max(2, before.length / 2))
          continue;
        controls.push(windowRows(contacts, start, start + 5 * minute).length - earlier.length);
      }
      result.push({
        ...bucket,
        before,
        after,
        summary: summarize(after),
        newCalls: newCalls.size,
        counts,
        peak: counts[peak] ? peak : null,
        decay: decay < 0 ? null : decay,
        control: median(controls),
        partial: t - 5 * minute < log.start || t + 10 * minute > log.end + minute
      });
    }
  }
  return result.sort((a, b) => a.ts - b.ts);
}
