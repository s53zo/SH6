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
const { receiverCall } = await import('../modules/spots/receiver.js');
context.getAnalysisCore = () => engine;
const ui = vm.runInContext(['describeMultiplierCreditPolicy'].map(extract).join('\n') + '\n;({describeMultiplierCreditPolicy})', context);
const duplicate = 'valid_qso_allow_duplicates';
assert.equal(engine.resolveMultiplierCreditPolicy({multipliers:{credit_policy:duplicate}}), duplicate);
assert.match(ui.describeMultiplierCreditPolicy(duplicate), /including duplicates/);
const differences = [];
for (const row of read('server/rbn-proxy/tests/fixtures/rbn-receivers.txt').trim().split('\n')) {
  const [input, expected] = row.split(' ');
  if (receiverCall(input) !== expected) differences.push(input);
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
const { createSpotMultiplierMapper } = await import('../modules/multipliers/spot-identity.js');
const map = createSpotMultiplierMapper(engine, () => ({ country: 'Slovenia', cqZone: 15 }));
const spot = { dxCall: 'S53F', band: '20M', mode: 'CW' };
const projection = (scope, credits = []) => map(spot, { derived: { scoring: {
  multiplierModelSupported: true, multiplierPerspective: { countingScope: scope, groups: ['wpx_prefix', 'cqp_location'] },
  multiplierCredits: credits
} } });
for (const scope of ['once_total', 'per_band', 'per_mode', 'per_band_per_mode']) {
  const rows = projection(scope);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].entityKey, 'S53');
  assert.equal(rows[0].scopeKey, engine.multiplierScopeKey(scope, '20M', 'CW'));
  assert.equal(projection(scope, rows).length, 0);
}
assert.equal(projection('per_hf_band_group')[0].scopeKey, 'HIGH_HF');
assert.equal(engine.multiplierScopeKey('per_hf_band_group', '20M'), 'HIGH');

const limits = read('server/rbn-proxy/tests/fixtures/band-limits-khz.txt').trim().split('\n');
assert.equal(limits.length, radio.bands.length);
for (const line of limits) {
  const [label, min, max] = line.split(' ');
  assert.notEqual(radio.parseBandFromFreq((Number(min) - 0.001) / 1000), label);
  assert.equal(radio.parseBandFromFreq(min / 1000), label);
  assert.equal(radio.parseBandFromFreq((Number(max) - 0.001) / 1000), label);
  assert.notEqual(radio.parseBandFromFreq(max / 1000), label);
}
for (const alias of ['valid_qso_zero_points', 'valid_qso_allow_zero_point', 'valid_qso_allow_zero_points']) {
  assert.match(ui.describeMultiplierCreditPolicy(alias), /even with zero/);
}
assert.equal(ui.describeMultiplierCreditPolicy(''), 'N/A');
assert.match(ui.describeMultiplierCreditPolicy('unknown'), /Only positive-point/);
