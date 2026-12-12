import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import assert from 'node:assert/strict';

const read = file => readFileSync(file, 'utf8');
const main = read('main.js');
const version = main.match(/const APP_VERSION = 'v(\d+\.\d+\.\d+)'/)?.[1];
assert.ok(version, 'Missing APP_VERSION');
const files = ['index.html', 'worker.js', ...readdirSync('.', {recursive:false}).filter(name => name.endsWith('.js') && name !== 'worker.js')];
for (const name of readdirSync('modules', { recursive: true })) {
  if (name.endsWith('.js')) files.push(join('modules', name));
}
for (const file of files) {
  const source = read(file);
  const versions = [...source.matchAll(/\.(?:js|css)\?v=v?(\d+\.\d+\.\d+)/g)];
  for (const match of versions) assert.equal(match[1], version, 'Inconsistent release asset in ' + file);
  if (['worker.js', 'modules/engine/task-worker.js', 'index.html'].includes(file)) {
    assert.ok(versions.length, 'Missing release tokens in ' + file);
  }
}
assert.ok(read('index.html').includes('main.js?v=' + version), 'Entry point version missing');
assert.match(main, /task-worker\.js\?v=\$\{encodeURIComponent\(APP_VERSION\)\}/);
console.log('Verified release', version, 'across', files.length, 'source files');
