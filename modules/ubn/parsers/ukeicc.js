import { contact, field, count, add } from './common.js?v=6.11.6';
function uk(r, s) {
  r.call = field(s, /Callsign:\s*(\S+)/);
  r.rawqsos = count(s, /Total QSOs:\s*(\d+)/);
  r.finalscore = count(s, /^Score:\s*(\d+)/m);
  r.finalmults = count(s, /^Multipliers:\s*(\d+)/m);
  const year = field(s, /Date:.*(\d{4})/);
  const mode = field(s, /^Mode:\s*(\S+)/im) || 'SSB';
  const corrections = new Map();
  for (const line of s.split('\n')) {
    const bust = line.match(/^\S+\s+(\d+)\s+.*Bust /);
    if (bust) corrections.set(bust[1], line.trim().replace(/\s+/g, ' '));
    const m = line.match(/^(\d+)\s+(\S+)\s+\S+\s+(\d\d)-(\d\d)\s+(\d{4})\s+(\d+)m\s+(.+)/);
    if (!m) continue;
    const [, id, call, day, month, t, b, tail] = m;
    contact(r, call, b, t, year + '-' + month + '-' + day, mode);
    if (/Valid QSO/i.test(tail)) continue;
    const type = /dupe/i.test(tail)
      ? 'Duplicate'
      : /Bust Serial/i.test(tail)
        ? 'Serial'
        : /Bust District/i.test(tail)
          ? 'District'
          : /Bust call/i.test(tail)
            ? 'Call'
            : /not in log|NIL/i.test(tail)
              ? 'NIL'
              : /points awarded/i.test(tail)
                ? 'Awarded'
                : /Bust band/i.test(tail)
                  ? 'Band'
                  : /Disallowed/i.test(tail)
                    ? 'Disallowed'
                    : 'Other';
    add(
      r,
      type,
      call,
      b,
      t,
      corrections.get(id) || tail,
      type === 'Duplicate' ? 'Duplicate' : type === 'Awarded' ? 'Credit' : 'Error',
      year ? year + '-' + month + '-' + day : '',
      mode
    );
  }
}
export { uk };
