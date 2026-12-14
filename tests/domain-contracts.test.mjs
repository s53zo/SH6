import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const main = read('main.js');
const core = read('modules/analysis/core.js');
const context = vm.createContext({});
vm.runInContext(core, context);
const engine = context.SH6AnalysisCore;
for (const { min, max, label } of engine.radio.bands) {
  assert.equal(engine.radio.parseBandFromFreq(min), label);
  assert.notEqual(engine.radio.parseBandFromFreq(max), label);
}
assert.equal(engine.radio.baseCall('S53F/P'), 'S53F');
assert.equal(engine.radio.wpxPrefix('TK/S53F'), 'TK0');
const extract = name => main.match(new RegExp('  function ' + name + '\\([^]*?\\n  }'))[0];
context.normalizeCall = engine.radio.normalizeCall;
context.getAnalysisCore = () => engine;
const ui = vm.runInContext(['normalizeSpotterBase','describeMultiplierCreditPolicy'].map(extract).join('\n') + '\n;({normalizeSpotterBase,describeMultiplierCreditPolicy})', context);
const duplicate = 'valid_qso_allow_duplicates';
assert.equal(engine.resolveMultiplierCreditPolicy({multipliers:{credit_policy:duplicate}}), duplicate);
assert.match(ui.describeMultiplierCreditPolicy(duplicate), /including duplicates/);
const differences = [];
for (const row of read('tests/fixtures/rbn-receivers.txt').trim().split('\n')) {
  const [input, expected] = row.split(' ');
  if (ui.normalizeSpotterBase(input) !== expected) differences.push(input);
}
assert.deepEqual(differences, []);
const { radio } = engine;
assert.equal(radio.isCallsignToken('JN76AB'), false);
assert.equal(radio.isCallsignToken('S53F'), true);
assert.equal(radio.normalizeBandToken('20 metres'), '20M');
assert.equal(radio.parseBandFromFreq(NaN), '');
const resources = {
  ctyTable: [
    { country: 'Guantanamo Bay', prefix: 'KG4' },
    { country: 'United States', prefix: 'K' },
    { country: 'Corsica', prefix: 'TK' }
  ],
  prefixCache: new Map()
};
assert.equal(radio.lookupPrefix('KG4ABC', resources).country, 'United States');
assert.equal(radio.lookupPrefix('KG4AB', resources).country, 'Guantanamo Bay');
assert.equal(radio.lookupPrefix('S53F/TK1', resources).country, 'Corsica');
assert.equal(radio.lookupPrefix('KG4AB', { ctyTable: [], prefixCache: new Map() }), null);
const standalone = vm.createContext({});
vm.runInContext(read('modules/compare/compare-core.js'), standalone);
for (const mode of ['USB', 'CW', 'FT8', 'unknown', ' ph ']) {
  assert.equal(standalone.SH6CompareCore.modeBucket(mode), radio.modeBucket(mode));
}
