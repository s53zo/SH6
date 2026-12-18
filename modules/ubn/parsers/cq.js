import { field, count, add, band } from './common.js?v=6.12.0';
function cq(r, s) {
  r.call = field(s, /^Call:\s*(\S+)/im);
  r.title = field(s, /^Contest:\s*(.+)/im);
  for (const m of s.matchAll(
    /^\s*(\d+)\s+(Raw|Final)\s+(QSO points|QSO before|QSO after|zones|countries|mults|score)\b/gim
  )) {
    const key = m[3].replace(/QSO (before|after)/i, 'QSOs').toLowerCase();
    r[m[2].toLowerCase() + key] = +m[1];
  }
  const sections = [
    [/stations receiving/i, 'Reverse NIL', 'Reverse'],
    [/stations copying.*exchange/i, 'Exchange copied incorrectly', 'Reverse'],
    [/stations copying/i, 'Call copied incorrectly', 'Reverse'],
    [/unique calls/i, 'Unique', 'Credit'],
    [/lost multipliers/i, 'Lost multiplier', 'Multiplier'],
    [/band change/i, 'Band change'],
    [/not[ -]in[ -]log|\bNIL\b/i, 'NIL'],
    [/(incorrect|bad|wrong) call/i, 'Call'],
    [/(incorrect|bad|wrong) exchange/i, 'Exchange']
  ];
  r.duplicates = count(s, /^\s*(\d+)\s+\([^)]*\)\s+duplicates removed/im);
  r.errorRate = field(s, /^\s*([\d.]+%) error rate/im);
  let part;
  for (const line of s.split('\n')) {
    if (/^\s*\*{3}/.test(line)) {
      part = sections.find(([re]) => re.test(line));
      continue;
    }
    if (!part || !/^\s*\d/.test(line)) continue;
    const [f, m, d, t, ours, tx, dx, rx, ...note] = line.trim().split(/\s+/);
    if (!rx || !/^\d{4}-\d\d-\d\d$/.test(d)) {
      r.skipped++;
      continue;
    }
    add(
      r,
      part[1],
      part[2] === 'Reverse' ? ours : dx,
      band(f),
      t,
      [ours, tx, dx, rx, ...note].join(' '),
      part[2],
      d,
      m
    );
  }
  for (const [type, label] of [
    ['NIL', 'not in log'],
    ['Call', 'incorrect calls'],
    ['Exchange', 'incorrect exchanges'],
    ['Band change', 'band change violations']
  ]) {
    const total = count(s, new RegExp('^\\s*(\\d+)\\s+(?:\\([^)]*\\)\\s+)?' + label, 'im'));
    if (total != null) r.checks.push([type, total, r.rows.filter((x) => x.type === type).length]);
  }
}
export { cq };
