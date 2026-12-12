import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

test('reference smoke rejects missing and corrupt fixtures before launching the browser', (t) => {
  const cache = fs.mkdtempSync(path.join(os.tmpdir(), 'sh6-reference-'));
  t.after(() => fs.rmSync(cache, { recursive: true, force: true }));
  const folder = path.join(cache, 'CQWW/cw/2025');
  fs.mkdirSync(folder, { recursive: true });
  fs.writeFileSync(path.join(folder, 'cq9a.log'), 'invalid-log-content');
  const result = spawnSync(
    process.execPath,
    ['scripts/check-browser-reports.cjs', 'operating-time-reference-ui-smoke.html'],
    {
      cwd: new URL('../', import.meta.url),
      env: { ...process.env, SH6_ARCHIVE: '', SH6_FIXTURE_CACHE: cache },
      encoding: 'utf8'
    }
  );
  assert.equal(result.status, 2);
  assert.match(result.stderr, /INCOMPLETE operating-time-reference-ui-smoke\.html/);
  assert.match(result.stderr, /ef8r\.log \(missing\)/);
  assert.match(result.stderr, /cq9a\.log \(SHA-256 mismatch\)/);
  assert.ok(!result.stderr.includes(cache));
  assert.ok(!result.stderr.includes('invalid-log-content'));
});
