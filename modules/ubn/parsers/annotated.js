import { contact, number, count, band, add } from './common.js?v=6.12.0';
const codes = {
  WC: 'Call',
  WRE: 'Exchange',
  NL: 'NIL',
  LM: 'Missing log',
  WB: 'Band',
  WM: 'Mode',
  WT: 'Time',
  BC: 'Band change',
  WYC: 'Call copied incorrectly',
  WTE: 'Exchange copied incorrectly',
  Dupe: 'Duplicate',
  FDC: 'False duplicate',
  FDE: 'False duplicate'
};
function annotated(r, values, flags, detail) {
  const [f, m, d, t, ours, , call] = values;
  r.call ||= ours;
  if (flags === 'Reverse NIL') {
    add(r, flags, call, band(f), t, detail, 'Reverse', d, m);
    return;
  }
  contact(r, call, band(f), t, d, m);
  for (const k of flags.split(/[;, ]+/).filter(Boolean)) {
    const group = ['WYC', 'WTE'].includes(k)
      ? 'Reverse'
      : k === 'Dupe'
        ? 'Duplicate'
        : k === 'LM'
          ? 'Unconfirmed'
          : codes[k]
            ? 'Error'
            : 'Review';
    add(r, codes[k] || k, call, band(f), t, k + ' ' + detail, group, d, m);
  }
}
function rrtc(r, s) {
  const totals = s.match(/^Total\s+(\d+)\s+(\d+)/m);
  r.rawqsos = number(totals?.[1]);
  r.finalqsos = number(totals?.[2]);
  r.finalscore = count(s, /FINAL SCORE:.*=\s*(\d+)/);
  for (const line of s.split('\n')) {
    if (!line.startsWith('QSO:')) continue;
    const [f, m, d, t, ours, , tx, call] = line.slice(4).trim().split(/\s+/);
    const note = line.match(/\s((?:WYC|WC|WTE|WRE|NL|LM|WB|WM|WT|FDC|FDE|Dupe)(?:;\w+)*)(?:\s+(.*))?\s*$/);
    annotated(r, [f, m, d, t, ours, tx, call], note?.[1] || '', note?.[2] || '');
  }
}
// Read text cells only. Never mount untrusted HTML or fetch embedded resources.
const plain = (s) =>
  s
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;|&#160;/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
function ua(r, s) {
  const header = plain(s.slice(0, 100000));
  const total = header.match(/Total (\d+) \d+ \d+ \d+ (\d+) /);
  r.rawqsos = number(total?.[1]);
  r.finalqsos = number(total?.[2]);
  r.finalscore = count(header, /Total score:.*?= ([\d,]+)/i);
  for (const chunk of s.split(/<tr\s+bgcolor=/i)) {
    if (!/\d{4}-\d\d-\d\d/.test(chunk)) continue;
    const cells = chunk
      .split(/<td\b[^>]*>/i)
      .slice(1)
      .map(plain);
    if (cells.length < 13 || !/^\d+$/.test(cells[0])) {
      r.skipped++;
      continue;
    }
    const call = cells[6] || cells[7];
    if (!call) {
      r.skipped++;
      continue;
    }
    const detail = cells.at(-1);
    annotated(
      r,
      [...cells.slice(0, 6), call],
      /not in your log/i.test(detail) ? 'Reverse NIL' : cells.at(-2),
      detail
    );
  }
}
export { ua, rrtc };
