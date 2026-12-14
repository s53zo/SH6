import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const read = file => readFileSync(new URL('../' + file, import.meta.url), 'utf8');
const html = read('index.html').split('<script src="main.js')[0];
const context = vm.createContext({ document: { getElementById: () => target } });
for (const [, file] of html.matchAll(/src="(modules\/[^"]+\/(?:[\w-]*interactions|report)\.js)\?/g)) {
  vm.runInContext(read(file), context);
}
const api = context.SH6ReportFeatures;
for (const [, method] of read('main.js').matchAll(/reportFeatures\.(\w+)\(/g)) {
  assert.equal(typeof api[method], 'function', method);
}
const target = { scrollIntoView() {}, querySelector: () => ({ focus() {} }) };
for (let visit = 0; visit < 3; visit++) {
  const events = new Map();
  const link = {
    addEventListener(type, handler) {
      assert.equal(events.has(type), false);
      events.set(type, handler);
    },
    getAttribute: () => '#hour'
  };
  const dom = { viewContainer: { contains: () => true, querySelectorAll: () => [link] } };
  api.bindAudit('audit', { dom });
  target.open = false;
  events.get('keydown')({ key: 'Enter' });
  events.get('click')({ preventDefault() {} });
  events.get('keyup')({ key: 'Enter' });
  assert.equal(target.open, true);
}
assert.equal(api.renderSpots({}, { state: {}, renderStateCard: card => card.title }), 'Spots unavailable');
