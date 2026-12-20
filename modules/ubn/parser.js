import { cq } from './parsers/cq.js?v=6.12.1';
import { darc } from './parsers/darc.js?v=6.12.1';
import { uba } from './parsers/uba.js?v=6.12.1';
import { uk } from './parsers/ukeicc.js?v=6.12.1';
import { ua, rrtc } from './parsers/annotated.js?v=6.12.1';
export function parseReport(input) {
  const s = input.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  const selected = [
    ['RRTC', /^CONTEST:\s*RRTC\b/im, rrtc],
    ['UKEICC', /Contest: *UKEICC/i, uk],
    ['UBA', /UBA DX Contest/i, uba],
    ['WAG', /Worked All Germany Contest/i, darc],
    ['WAE', /QTC Errors|QSOs,\s+QTCs,\s+Multipliers/i, darc],
    ['UA9QCQ', /Decoding the color scheme|ua9qcq\.com - UBN/i, ua],
    ['CQ', /^\*+\s*(?:Summary|Not In Log|Incorrect Call)/im, cq]
  ].find(([, re]) => re.test(s));
  if (!selected) throw Error('Unrecognized report. Include the complete organizer report, with headings.');
  const [format, , parse] = selected;
  const r = { format, rows: [], contacts: [], checks: [], records: 0, skipped: 0 };
  parse(r, s);
  if (!r.rows.length && !r.records && (r.finalscore == null || format === 'UA9QCQ'))
    throw Error('No checking data found. For UA9QCQ use the original HTML file.');
  if (['RRTC', 'UKEICC', 'UA9QCQ'].includes(format) && r.rawqsos != null)
    r.checks.push(['QSO rows', r.rawqsos, r.records]);
  return r;
}
