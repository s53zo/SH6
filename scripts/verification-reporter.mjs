// Emit only aggregate counts and repository test basenames. Individual tests
// can print arbitrary paths, log excerpts or network diagnostics to stderr.
import { basename } from 'node:path';

export default async function* verificationReporter(source) {
  const failures = new Set();
  for await (const { type, data } of source) {
    if (type === 'test:fail' && data.file) failures.add(basename(data.file));
    if (type === 'test:summary' && !data.file) {
      yield JSON.stringify({counts: data.counts, failures: [...failures]}) + '\n';
    }
  }
}
