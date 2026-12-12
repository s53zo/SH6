import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { checkRelease } from '../scripts/check-release.mjs';

test('release check verifies each page, dynamic, nested and worker asset independently', (t) => {
  const root = mkdtempSync(join(tmpdir(), 'sh6-release-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  mkdirSync(join(root, 'modules/engine'), { recursive: true });
  const files = {
    'index.html': '<link href="style.css?v=1.2.3"><script src="main.js?v=1.2.3"></script>',
    'style.css': '',
    'main.js': [
      "const APP_VERSION = 'v1.2.3';",
      "const LOAD_URL = './modules/load.js?v=1.2.3';",
      'import(LOAD_URL);',
      'new Worker(`./modules/engine/task-worker.js?v=${encodeURIComponent(APP_VERSION)}`);'
    ].join('\n'),
    'worker.js': "import './modules/load.js?v=1.2.3';",
    'modules/engine/task-worker.js': "import '../load.js?v=1.2.3'; import '../core.js?v=1.2.3';",
    'modules/load.js': "export { data } from './core.js?v=1.2.3';",
    'modules/core.js': 'export const data = 1;'
  };
  const write = (file, source) => writeFileSync(join(root, file), source);
  for (const [file, source] of Object.entries(files)) write(file, source);
  assert.deepEqual(checkRelease(root), { version: '1.2.3', files: 5 });
  for (const [file, original, replacement, expected] of [
    ['index.html', '?v=1.2.3', '', /Invalid release token/],
    ['main.js', '?v=1.2.3', '?v=1.2.2', /Invalid release token/],
    ['main.js', 'task-worker.js', 'missing.js', /Missing release target/],
    ['worker.js', '?v=1.2.3', '?v=1.2.3bad', /Invalid release token/],
    ['modules/engine/task-worker.js', '?v=1.2.3', '', /Invalid release token/],
    ['modules/load.js', '?v=1.2.3', '?v=broken', /Invalid release token/],
    ['modules/load.js', 'core.js', 'gone.js', /Missing release target/]
  ]) {
    write(file, files[file].replace(original, replacement));
    assert.throws(() => checkRelease(root), expected, file);
    write(file, files[file]);
  }
});
