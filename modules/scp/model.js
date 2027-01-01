import { getQsoRadioId } from '../radio/runtime.js?v=6.15.1';
const modes = ['CW', 'Phone', 'FM', 'RTTY', 'Digital'];
const families =
  'CQ-WW CQ-WPX CQ-160 ARRL-DX ARRL-SS ARRL-10 ARRL-160 ARRL-RTTY ARRL-FIELD-DAY ARRL-VHF NAQP IARU-HF DARC-WAEDC RSGB CW-OPS RDXC SAC NA-SPRINT STEW-PERRY WW-DIGI PACC WAG HA-DX LZ-DX SP-DX OK-OM-DX EUDXC'.split(
    ' '
  );
const sources = ['Submitted log', 'Received list', 'Regulatory', 'LoTW', 'QRZ', 'HamQTH', 'Manual'];
const flags = (bits, names) => names.filter((_, i) => bits & (1 << i)).join(', ') || '—';
const modeBit = (m) =>
  ({
    CW: 1,
    SSB: 2,
    USB: 2,
    LSB: 2,
    PH: 2,
    PHONE: 2,
    FM: 4,
    RTTY: 8,
    RY: 8,
    DIG: 16,
    DIGITAL: 16,
    FT8: 16,
    FT4: 16
  })[m] || 0;
function familyBit(name) {
  const token = String(name || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
  const index = families.findIndex((f) => {
    const prefix = f.replaceAll('-', '');
    return (
      token.startsWith(prefix) &&
      ['', 'CW', 'SSB', 'PH', 'PHONE', 'RTTY', 'DIGI', 'MIXED'].includes(token.slice(prefix.length))
    );
  });
  return index < 0 ? 0 : 1 << index;
}
export function parse({ generated, rows, sha256 }) {
  if (
    typeof generated !== 'string' ||
    typeof sha256 !== 'string' ||
    !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/.test(generated) ||
    !Number.isFinite(Date.parse(generated)) ||
    !/^[a-f0-9]{64}$/.test(sha256) ||
    !Array.isArray(rows) ||
    !rows.length ||
    rows.length > 300000
  )
    throw Error('Invalid SCP reference');
  const calls = new Map();
  for (const row of rows) {
    if (
      !Array.isArray(row) ||
      row.length !== 5 ||
      typeof row[0] !== 'string' ||
      !/^[A-Z0-9/]{2,24}$/.test(row[0]) ||
      calls.has(row[0]) ||
      [2147483647, 31, 2147483647, 127].some(
        (max, i) => !Number.isInteger(row[i + 1]) || row[i + 1] < 0 || row[i + 1] > max
      )
    )
      throw Error('Invalid SCP record');
    calls.set(row[0], row);
  }
  return { calls, generated };
}
export const buckets = [
  '10,000+',
  '2,000–9,999',
  '500–1,999',
  '100–499',
  '1–99',
  '0',
  'Base only',
  'Unknown'
];
export function lookup(db, call, baseCall) {
  const exact = db?.calls.get(call);
  let base;
  if (db && !exact && call?.includes('/')) {
    const portable = call.replace(/\/(P|M|MM|AM|QRP)$/, '');
    const candidates = portable.split('/').filter((part) => /[0-9][A-Z]+$/.test(part));
    const key = candidates.length === 1 ? candidates[0] : baseCall(portable);
    base = db.calls.get(key);
  }
  const row = exact || base;
  const rate = exact?.[1];
  return {
    match: exact ? 'Exact' : base ? 'Base only' : 'Unknown',
    key: row?.[0],
    rate,
    bucket: base ? 6 : !exact ? 7 : [10000, 2000, 500, 100, 1, 0].findIndex((x) => rate >= x),
    row
  };
}
export const activityHelp =
  'Yearly appearances estimate how often each exact callsign appears in contest logs submitted to Super Check Partial. QSO totals come from your own log.';
export function matchLabel(info) {
  return info.match === 'Base only' ? 'Base only · ' + info.key : info.match;
}
export function modeLabel(info) {
  return info.rate == null ? '—' : flags(info.row[2], modes);
}
export function describe(info) {
  if (info.rate == null) return matchLabel(info);
  const noun = info.rate === 1 ? 'appearance' : 'appearances';
  return 'About ' + info.rate.toLocaleString('en-US') + ' ' + noun + ' per year in submitted contest logs';
}
export function review(info, qsos, contest) {
  const [, rate, m, c, v] = info.row || [];
  const family = familyBit(contest);
  const tags = [info.match];
  if (info.match === 'Exact') {
    if (v) tags.push('Source listed');
    if (rate < 100) tags.push('Low activity');
    if (m && qsos.some((q) => modeBit(q.mode) && !(m & modeBit(q.mode)))) tags.push('Mode absent');
    if (c && family && !(c & family)) tags.push('Family absent');
  }
  return {
    tags,
    modes: flags(m, modes),
    sources: flags(v, sources),
    family: !family || !c ? '—' : c & family ? 'Seen' : 'Absent'
  };
}
export const dimensions = {
  Total: () => 'All',
  Band: (q) => q.band,
  Continent: (q) => q.continent,
  Country: (q) => q.country,
  'UTC hour': (q) =>
    Number.isFinite(q.ts) ? new Date(q.ts).toISOString().slice(0, 13).replace('T', ' ') + ':00' : null,
  Operator: (q, type) =>
    type === 'CABRILLO'
      ? ''
      : String(q.raw?.OPERATOR || (type === 'ADIF' ? '' : q.operator || q.op || ''))
          .trim()
          .toUpperCase(),
  'RUN / S&P': (q) =>
    ({ RUN: 'RUN', SEARCH: 'S&P', INBAND: 'S&P', OFFBAND: 'S&P' })[q.operatingStyleRole] ||
    { 1: 'RUN', 0: 'S&P' }[q.raw?.APP_N1MM_ISRUNQSO],
  Radio: (q) => getQsoRadioId(q) ?? q.raw?.APP_DXLOG_STNID ?? q.radio
};
export function distribution(qsos, find, dimension, type) {
  const groups = new Map();
  for (const q of qsos) {
    const key = String(dimensions[dimension](q, type) ?? '').trim() || 'Unknown';
    if (!groups.has(key)) groups.set(key, { key, total: 0, bins: buckets.map(() => []) });
    const group = groups.get(key);
    group.total++;
    group.bins[find(q.call).bucket].push(q);
  }
  return [...groups.values()];
}
// Generate substitutions instead of scanning the entire reference per suspect.
export function rank(db, call, mode, contest, seen, limit = 5) {
  if (!call || call.length > 24) return [];
  const results = [];
  const family = familyBit(contest);
  const similar =
    mode === 'CW'
      ? ['ESHI', 'TMO', 'UV', 'BD', 'AN', 'WU', '56', '89', '01']
      : modeBit(mode) === 2
        ? ['BPD', 'MN', 'FV', 'SZ', 'TX', '09']
        : [];
  for (let i = 0; i < call.length; i++) {
    if (call[i] === '/') continue;
    for (const ch of 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789') {
      if (ch === call[i]) continue;
      const candidate = call.slice(0, i) + ch + call.slice(i + 1);
      const row = db.calls.get(candidate);
      if (!row) continue;
      const [, rate, m, c, v] = row;
      const score =
        Math.log10(1 + rate) +
        (m & modeBit(mode) ? 2 : 0) +
        (c & family ? 2 : 0) +
        (v ? 1 : 0) +
        (seen?.has(candidate) ? 3 : 0) +
        (similar.some((s) => s.includes(ch) && s.includes(call[i])) ? 1 : 0);
      results.push({ candidate, score });
    }
  }
  return results
    .sort((a, b) => b.score - a.score || a.candidate.localeCompare(b.candidate))
    .slice(0, limit)
    .map((r) => r.candidate);
}
export function hourCounts(qsos) {
  const counts = new Map();
  for (const q of qsos) {
    if (!Number.isFinite(q.ts) || q.isQtc) continue;
    const hour = Math.floor(q.ts / 3600000);
    counts.set(hour, (counts.get(hour) || 0) + 1);
  }
  return (q) => counts.get(Math.floor(q?.ts / 3600000));
}
