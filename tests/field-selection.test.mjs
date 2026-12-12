import {test} from 'node:test';
import assert from 'node:assert/strict';
import '../modules/analysis/core.js';
import '../modules/compare/compare-core.js';
import '../modules/engine/compare-log.js';

test('Fields Map selects the contributing source IDs in the page and worker', () => {
  const adif = '<CALL:5>S51AA<GRIDSQUARE:4>jn76<EOR><CALL:5>S51BB<EOR><CALL:5>K1ABC<EOR>';
  const {qsoData, derived} = SH6AnalysisCore.analyzeLogText(adif, 'sample.adi', {}, {
    callsignGridEntries: [['S51BB', 'JN76JO'], ['K1ABC', 'FN31AA']]
  });
  const rows = qsoData.qsos;
  assert.equal(derived.fieldsSummary.find(row => row.field === 'JN')?.count, 2);
  assert.ok(!rows[1].grid);
  for (const list of [rows, SH6CompareProjection.buildCompareLog(rows)]) {
    const matches = SH6CompareCore.applyLogFilters(list, {fieldFilter:'JN'});
    assert.deepEqual(matches.map(row => row.qsoNumber), [1,2]);
  }
  assert.deepEqual(SH6CompareCore.applyLogFilters([{grid:'jn76'}], {fieldFilter:'JN'}), [{grid:'jn76'}]);
});
