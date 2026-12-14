import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const main = read('main.js');
const core = read('modules/analysis/core.js');
const context = vm.createContext({});
vm.runInContext(core.replace('const api = {', 'const api = { BAND_DEFS, parseBandFromFreq, baseCall, wpxPrefix, resolveMultiplierCreditPolicy,'), context);
const engine = context.SH6AnalysisCore;
for (const { min, max, label } of engine.BAND_DEFS) {
  assert.equal(engine.parseBandFromFreq(min), label);
  assert.notEqual(engine.parseBandFromFreq(max), label);
}
assert.equal(engine.baseCall('S53F/P'), 'S53F');
assert.equal(engine.wpxPrefix('TK/S53F'), 'TK0');
const extract = name => main.match(new RegExp('  function ' + name + '\\([^]*?\\n  }'))[0];
const ui = vm.runInContext(['normalizeCall','normalizeSpotterBase','normalizeMultiplierCreditPolicy','describeMultiplierCreditPolicy'].map(extract).join('\n') + '\n;({normalizeSpotterBase,describeMultiplierCreditPolicy})', context);
const duplicate = 'valid_qso_allow_duplicates';
assert.equal(engine.resolveMultiplierCreditPolicy({multipliers:{credit_policy:duplicate}}), duplicate);
assert.match(ui.describeMultiplierCreditPolicy(duplicate), /Only positive-point/);
const differences = [];
for (const row of read('tests/fixtures/rbn-receivers.txt').trim().split('\n')) {
  const [input, expected] = row.split(' ');
  if (ui.normalizeSpotterBase(input) !== expected) differences.push(input);
}
assert.deepEqual(differences, ['TK/S53F-U','K1A-#','DL/OK2-31097']);
