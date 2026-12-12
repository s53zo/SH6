// The only network step for the reference smoke test. The browser driver
// imports loadFixtures, which reads and verifies local bytes exclusively.
const { createHash, randomUUID } = require('node:crypto');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');

const revision = 'da639b87e2a8aa31d235431f9826c0a1f4cd96a6';
const archiveUrl = 'https://raw.githubusercontent.com/s53zo/Hamradio-Contest-logs-Archives/' + revision;
const folder = 'CQWW/cw/2025';
const checksums = {
  'ef8r.log': 'fbc5f55879d91ca3b19b692071ad1e75e14f8dcf1d39e51b1d2bcc105c81f53a',
  'cq9a.log': '1f1e2f1b87f555e64cdcd53904926c58e61d5c23875b8efca9fa9ad59b13fa04'
};
const cache = process.env.SH6_FIXTURE_CACHE || path.join(os.homedir(), '.cache/sh6/browser-fixtures');

async function loadFixtures(prepare = false) {
  const fixtures = new Map();
  const problems = [];
  for (const [name, hash] of Object.entries(checksums)) {
    const file = folder + '/' + name;
    let operation = 'unreadable';
    try {
      let bytes;
      if (prepare && !process.env.SH6_ARCHIVE) {
        operation = 'download failed';
        const response = await fetch(archiveUrl + '/' + file, { signal: AbortSignal.timeout(30000) });
        if (!response.ok) throw Error();
        bytes = Buffer.from(await response.arrayBuffer());
      } else {
        bytes = await fs.readFile(path.join(process.env.SH6_ARCHIVE || cache, file));
      }
      if (createHash('sha256').update(bytes).digest('hex') !== hash) {
        problems.push(name + ' (SHA-256 mismatch)');
        continue;
      }
      if (prepare) {
        operation = 'cannot write cache';
        const target = path.join(cache, file);
        await fs.mkdir(path.dirname(target), { recursive: true });
        const tmp = target + '.' + randomUUID();
        try {
          await fs.writeFile(tmp, bytes, { flag: 'wx' });
          await fs.rename(tmp, target);
        } finally {
          await fs.rm(tmp, { force: true });
        }
      }
      fixtures.set(file, bytes);
    } catch (error) {
      if (error.code === 'ENOENT' && operation === 'unreadable') operation = 'missing';
      problems.push(name + ' (' + operation + ')');
    }
  }
  return { fixtures, problems };
}

module.exports = { loadFixtures };

if (require.main === module) {
  const args = process.argv.slice(2);
  if (args.length > 1 || (args.length && args[0] !== '--check')) {
    console.error('Usage: node scripts/prepare-browser-fixtures.cjs [--check]');
    process.exit(1);
  }
  loadFixtures(args.length === 0).then(({ fixtures, problems }) => {
    for (const file of fixtures.keys()) console.log('VERIFIED', file);
    if (problems.length) {
      console.error('INCOMPLETE', problems.join(', '));
      if (args.length) console.error('Run node scripts/prepare-browser-fixtures.cjs');
      process.exitCode = 2;
    }
  });
}
