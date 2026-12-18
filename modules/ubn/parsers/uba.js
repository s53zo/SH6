import { field, count, band, add } from './common.js?v=6.12.0';
function uba(r, s) {
  r.call = field(s, /Confirmed results for (\S+)/);
  r.finalscore = count(s, /Total score\s*=\s*(\d+)/);
  r.finalqsos = count(s, /You have (\d+) valid QSO/);
  r.finalmults = count(s, /Total multipliers\s*=\s*(\d+)/);
  r.bonus = count(s, /ON Bonus points\s*=\s*(\d+)/);
  let type, prior;
  for (const line of s.split('\n')) {
    if (/^\*+ +[a-z]/i.test(line)) {
      type = [
        ['BAD CALL', 'Call'],
        ['BAD SERIAL', 'Serial'],
        ['BAD OR MISSING', 'Section'],
        ['BAD QSO', 'Invalid'],
        ['DUPLICATE', 'Duplicate'],
        ['QSO NOT FOUND', 'NIL'],
        ['UNIQUE CALL', 'Unique'],
        ['YOUR CALL', 'Call copied incorrectly']
      ].find(([k]) => line.toUpperCase().includes(k))?.[1];
      prior = null;
    }
    if (!line.includes('QSO:')) continue;
    if (/Correct:/.test(line)) {
      if (prior) prior.detail += ' → ' + line.split('QSO:')[1].trim();
      continue;
    }
    const [f, m, d, t, ours, ...rest] = line.split('QSO:')[1].trim().split(/\s+/);
    if (!type || rest.length < 3) {
      r.skipped++;
      continue;
    }
    const reverse = type === 'Call copied incorrectly';
    add(
      r,
      type,
      reverse ? ours : rest[2],
      band(f),
      t,
      rest.join(' '),
      reverse ? 'Reverse' : type === 'Unique' ? 'Credit' : type === 'Duplicate' ? 'Duplicate' : 'Error',
      d,
      m
    );
    prior = r.rows.at(-1);
  }
}
export { uba };
