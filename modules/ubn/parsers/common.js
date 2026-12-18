const number = (s) => (s == null ? undefined : Number(s.replace(/[.,]/g, '')));
const field = (s, re) => s.match(re)?.[1]?.trim();
const count = (s, re) => number(field(s, re));
function band(khz) {
  return [
    [1800, 2000, 160],
    [3500, 4000, 80],
    [7000, 7300, 40],
    [14000, 14350, 20],
    [21000, 21450, 15],
    [28000, 29700, 10],
    [50000, 54000, 6]
  ].find(([lo, hi]) => khz >= lo && khz <= hi)?.[2];
}
function add(r, type, call, b, time, detail = '', group = 'Error', date = '', mode = '') {
  r.rows.push({
    type,
    call,
    band: b ? b + 'm' : '',
    time: time.replace(':', ''),
    detail: detail.trim(),
    group,
    date,
    mode
  });
}
// Some organizers include every logged contact, including the correct ones.
function contact(r, call, b, time, date, mode) {
  const hhmm = time?.replace(':', '');
  if (!call || !b || !hhmm || !date) {
    r.skipped++;
    return;
  }
  const ts = Date.parse(date + 'T' + hhmm.slice(0, 2) + ':' + hhmm.slice(2) + 'Z');
  if (!Number.isFinite(ts)) {
    r.skipped++;
    return;
  }
  r.contacts.push({ call, band: b + 'M', ts, mode });
  r.records++;
}
export { contact, number, field, count, band, add };
