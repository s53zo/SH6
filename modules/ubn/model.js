import { hourCounts } from '../scp/model.js?v=6.15.1';

const mode = (m) => ({ C: 'CW', PH: 'SSB', S: 'SSB', USB: 'SSB', LSB: 'SSB', RY: 'RTTY' })[m] || m;
const key = (x) => [x.call.toUpperCase(), x.band.toLowerCase()].join('|');
function stamp(q) {
  const iso = new Date(q.ts).toISOString();
  return { date: iso.slice(0, 10), time: iso.slice(11, 16).replace(':', '') };
}
function index(qsos) {
  const byCall = new Map();
  for (const q of qsos) {
    if (!Number.isFinite(q.ts) || !q.call || !q.band) continue;
    if (!byCall.has(key(q))) byCall.set(key(q), []);
    byCall.get(key(q)).push(q);
  }
  return (x) => {
    if (!x.time || !x.call || !x.band) return { status: 'Unmatched' };
    const pool = (byCall.get(key(x)) || []).filter((q) => !x.mode || mode(x.mode) === mode(q.mode));
    const exact = pool.filter((q) => {
      const t = stamp(q);
      return (!x.date || x.date === t.date) && x.time === t.time;
    });
    if (exact.length === 1) return { status: x.date ? 'Exact' : 'Probable', q: exact[0] };
    if (exact.length > 1) return { status: 'Ambiguous' };
    if (x.date) {
      const minute = Date.parse(x.date + 'T' + x.time.slice(0, 2) + ':' + x.time.slice(2) + 'Z') / 60000;
      const near = pool.filter((q) => Math.abs(Math.floor(q.ts / 60000) - minute) <= 2);
      if (near.length === 1) return { status: 'Probable', q: near[0] };
      if (near.length > 1) return { status: 'Ambiguous' };
    }
    return { status: 'Unmatched' };
  };
}
function station(q) {
  return q?.raw?.STATION_CALLSIGN?.trim().toUpperCase();
}
function attributes(q) {
  const run = q?.raw?.APP_N1MM_ISRUNQSO;
  return {
    style: run === '1' ? 'Run' : run === '0' ? 'Search & pounce' : '',
    station: q?.raw?.APP_N1MM_NETBIOSNAME || '',
    operator: q?.raw?.OPERATOR?.trim().toUpperCase() || '',
    radio: q?.raw?.APP_DXLOG_STNID || q?.txId || ''
  };
}
function checkStation(report, qsos) {
  const calls = new Set(qsos.map(station).filter(Boolean));
  if (calls.size > 1 || (report.call && calls.size && !calls.has(report.call.toUpperCase())))
    throw Error('Station callsign mismatch. Select the corresponding log or report only.');
  if (report.format === 'CQ') {
    const title = report.title?.toUpperCase() || '';
    const contest = qsos.find((q) => q.raw?.CONTEST_ID || q.raw?.CONTEST)?.raw;
    const id = (contest?.CONTEST_ID || contest?.CONTEST || '').toUpperCase();
    const family = (x) => (/WPX/.test(x) ? 'WPX' : /WORLD WIDE|CQ[- ]?WW/.test(x) ? 'WW' : '');
    if (family(title) && family(id) && family(title) !== family(id))
      throw Error('Contest mismatch. Check CQ WW versus WPX.');
    const expected = title.match(/\b(CW|SSB|RTTY)\b/)?.[1];
    if (expected && qsos.length && !qsos.some((q) => mode(q.mode) === expected))
      throw Error('Contest mode mismatch.');
  }
  const dates = new Set(report.rows.map((x) => x.date).filter(Boolean));
  if (dates.size && qsos.length && !qsos.some((q) => Number.isFinite(q.ts) && dates.has(stamp(q).date)))
    throw Error('Contest dates do not overlap. Check the report and log year.');
}
export function analyse(report, log = [], adif = [], { errorsOnly = false, cabrillo = false } = {}) {
  checkStation(report, log);
  checkStation(report, adif);
  if (log.length && adif.length) checkStation({ call: station(log[0]), rows: [] }, adif);
  const embedded = !log.length && !adif.length && report.contacts?.length > 0;
  const lookup = index(adif);
  let enriched = 0;
  const qsos = (embedded ? report.contacts : log.length ? log : adif)
    .filter((q) => Number.isFinite(q.ts))
    .map((q) => {
      const match = log.length && adif.length ? lookup({ ...q, ...stamp(q) }) : null;
      const attrs = attributes(q);
      if (cabrillo && log.length) attrs.operator = '';
      if (match?.status === 'Exact') {
        enriched++;
        const extra = attributes(match.q);
        attrs.style = extra.style || attrs.style;
        attrs.station = extra.station || attrs.station;
        attrs.operator = extra.operator || attrs.operator;
        attrs.radio = extra.radio || attrs.radio;
      }
      return { ...q, ...attrs };
    });
  const find = index(qsos);
  const findings = errorsOnly
    ? report.rows.filter((row) => ['Error', 'QTC'].includes(row.group))
    : report.rows;
  const rows = findings.map((row) => {
    if (!qsos.length || ['QTC', 'Reverse'].includes(row.group) || !row.time) return { ...row, status: '—' };
    const { q, status } = find(row);
    return { ...row, status, q, operator: q?.operator, radio: q?.radio };
  });
  if (errorsOnly) {
    const count = hourCounts(qsos);
    for (const row of rows) if (row.q) row.hourCount = count(row.q);
    return { ...report, rows, loaded: qsos.length };
  }
  const totals = [];
  for (const dimension of ['operator', 'band', 'radio', 'station', 'style', 'time', 'operatorBand']) {
    const groups = new Map();
    const group = (x) => {
      const name =
        dimension === 'band'
          ? x.band?.toUpperCase()
          : dimension === 'time'
            ? x.time
              ? ((x.date || '') + ' ' + x.time.slice(0, 2) + ':00').trim()
              : ''
            : dimension === 'operatorBand'
              ? x.operator && x.operator + ' · ' + x.band
              : x[dimension];
      if (!name) return;
      if (!groups.has(name))
        groups.set(name, {
          dimension,
          name,
          qsos: 0,
          errors: 0,
          matched: new Set(),
          nil: 0,
          call: 0,
          exchange: 0,
          mults: 0
        });
      return groups.get(name);
    };
    for (const q of qsos) {
      const g = group({ ...q, ...stamp(q) });
      if (g) g.qsos++;
    }
    for (const x of rows.filter((x) => x.group === 'Error' || x.group === 'Multiplier')) {
      const g = group(x.q ? { ...x.q, ...stamp(x.q) } : x);
      if (!g) continue;
      if (x.group === 'Multiplier') {
        g.mults++;
        continue;
      }
      g.errors++;
      if (x.type === 'NIL') g.nil++;
      if (x.type === 'Call') g.call++;
      if (['Exchange', 'District', 'Serial', 'Section'].includes(x.type)) g.exchange++;
      if (x.q) g.matched.add(x.q);
    }
    for (const g of groups.values()) totals.push({ ...g, matched: g.matched.size });
  }
  return {
    ...report,
    rows,
    totals,
    enriched: log.length && adif.length ? enriched : null,
    embedded,
    loaded: qsos.length,
    operators: qsos.filter((q) => q.operator).length
  };
}
export function publicReportQuery(value) {
  const u = new URL(value);
  if (
    u.origin !== 'https://ua9qcq.com' ||
    u.username ||
    u.password ||
    !['/en/ubnlog.php', '/ubnlog.php'].includes(u.pathname)
  )
    throw Error('Only public UA9QCQ report links are supported.');
  const params = new URLSearchParams();
  for (const key of ['testid', 'db_yr', 'db_dt', 'callsign']) {
    const v = u.searchParams.get(key);
    if (
      !v ||
      !(key === 'callsign' ? /^[a-z0-9/]{2,20}$/i : key === 'db_yr' ? /^\d{4}$/ : /^\d{1,8}$/).test(v)
    )
      throw Error('Invalid UA9QCQ report identifier.');
    params.set(key, v);
  }
  return params.toString();
}
