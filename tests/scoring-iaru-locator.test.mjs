import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import '../modules/analysis/core.js';

const core = globalThis.SH6AnalysisCore;
const read = (file) => readFileSync(new URL('../' + file, import.meta.url), 'utf8');
const env = {
  ctyTable: core.parseCtyDat(read('cty.dat')),
  scoringSpec: JSON.parse(read('data/contest_scoring_spec.json'))
};

function points(stationGrid) {
  const log = [
    '[REG1TEST;1]',
    'TName=IARU Region 1 VHF',
    'TDate=20250906;20250907',
    'PCall=S50A',
    'PWWLo=' + stationGrid,
    'PSect=SO',
    'PBand=144 MHz',
    '[QSORecords;4]',
    '250906;1400;S51A;1;59;001;59;001;;junkJN77AA;999;;;;',
    '250906;1401;S51A;1;59;002;59;002;;jn77aa;999;;;;',
    '250906;1402;S52A;1;59;003;59;001;;JN77AAX;999;;;;',
    '250906;1403;S53A;1;59;004;59;001;JN77AA;;999;;;;'
  ].join('\n');
  return core.analyzeLogText(log, 'test.edi', {}, env).derived.scoring.computedPointsByIndex;
}

test('IARU 145 MHz EDI requires a complete received locator in the WWL field before reserving a station', () => {
  assert.deepEqual(points('JN76AA'), [0, 112, 0, 0]);
});

test('IARU 145 MHz EDI requires a complete station locator in PWWLo', () => {
  assert.deepEqual(points('invalidJN76AA'), [0, 0, 0, 0]);
});
