import test from 'node:test';
import assert from 'node:assert/strict';
import '../modules/analysis/core.js';

test('Cabrillo organizer results remain separate from claimed and computed scores', () => {
  const core = globalThis.SH6AnalysisCore;
  for (const [value, expected] of [
    ['24656', 24656],
    ['0', 0],
    ['-1', null],
    ['abc', null],
    ['', null]
  ]) {
    const log = [
      'START-OF-LOG: 3.0',
      'CALLSIGN: S53M',
      'CONTEST: ZRS-KVP',
      'CLAIMED-SCORE: 30000',
      'X-PUBLISHED-SCORE: ' + value,
      'QSO: 3500 CW 2025-11-16 0700 S53M 599 50 S51A 599 55',
      'END-OF-LOG:'
    ].join('\n');
    const parsed = core.parseLogFile(log, 'test.log');
    const derived = core.buildDerived(parsed.qsos, { logFile: { name: 'test.log' } }, {});
    assert.equal(derived.contestMeta.publishedScore, expected);
    assert.equal(Number(derived.contestMeta.claimedScore), 30000);
  }
});
