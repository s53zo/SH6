import { field, count, number, add } from './common.js?v=6.12.1';
function darc(r, s) {
  const wae = r.format === 'WAE';
  r.call = field(s, /Report Station ([^, ]+)/i);
  r.claimed = count(s, /=>\s*([\d.]+)/);
  let stage = 'raw',
    section = '';
  const labels = wae
    ? {
        a: 'Call',
        b: 'Exchange',
        c: 'NIL',
        d: 'Band',
        e: 'Time',
        f: 'Duplicate',
        g: 'Removed',
        h: 'Checker',
        x: 'Rare'
      }
    : { a: 'Call', b: 'Unverified', c: 'Band change', d: 'Mode', e: 'Removed', f: 'Duplicate' };
  for (const line of s.split('\n')) {
    if (/Your final score/i.test(line)) stage = 'final';
    const totals = line.match(/^\s*(?:Total|Summe)\s+(\d+)\s+(\d+)\s+(\d+)\s+==>\s*([\d.]+)/);
    if (totals) {
      r[stage + 'qsos'] = +totals[1];
      r[stage + (wae ? 'qtcs' : 'qso points')] = +totals[2];
      r[stage + 'mults'] = +totals[3];
      r[stage + 'score'] = number(totals[4]);
    }
    const lost = line.match(/^\s*(\d+) m.*Lost:\s*(\S.*)/);
    if (lost)
      for (const mult of lost[2].trim().split(/\s+/))
        add(r, 'Lost multiplier', '', lost[1], '', mult, 'Multiplier');
    const heading = line.match(/^(\d+[a-z]?)\)/);
    if (heading) {
      section = heading[1];
      continue;
    }
    const m = line.match(/^\s*(\d{4})z:\s+(\d+)\s+(?:([CS])\s+)?(?:#(\d+)\s+)?(\S+)\s+(.*)/i);
    if (!m) {
      if (/\d{4}z:/i.test(line)) r.skipped++;
      continue;
    }
    const [, t, b, mode, id, call, info] = m;
    let type = labels[section[1]],
      group = 'Error';
    if (wae && section === '5') {
      group = 'QTC';
      type = 'QTC ' + (field(info, /\b(call|time|number|serial) was bad/i) || 'error');
    } else if (section === '4x' || (!wae && section === '5a')) {
      type = 'Rare';
      group = 'Credit';
    } else if (section.startsWith(wae ? '6' : '5')) {
      group = 'Reverse';
      type = section === '6b' ? 'Exchange copied incorrectly' : 'Call copied incorrectly';
    } else if (!wae && section === '3a' && info.includes('!=')) type = 'Exchange';
    else if (/not in log/i.test(info)) type = 'NIL';
    if (type === 'Duplicate') group = 'Duplicate';
    add(r, type || 'Other', call, b, t, (id ? '#' + id + ' ' : '') + info, group, '', mode);
  }
}
export { darc };
