// node scripts/profile-browser.cjs baseline-url [candidate-url] > trials.json
// See docs/engineering/performance-phase-2.md for fixtures, sampling and limits.
const { chromium } = require('playwright-core');
const { run, dxer, dxerRows, workloads } = require('./benchmark-browser.cjs');
const fs = require('node:fs');
const { execFileSync } = require('node:child_process');
const os = require('node:os');
const path = require('node:path');
const { createHash } = require('node:crypto');
const assert = require('node:assert/strict');

// The baseline and candidate get identical probes without modifying either checkout.
// Keep the disk fixture generator bounded even for the million-contact ramp.
function writeFixture(filename, count) {
  const fd = fs.openSync(filename, 'w');
  try {
    let chunk = '';
    let separator = '';
    for (const row of dxerRows(count)) {
      chunk += separator + row;
      separator = '\n';
      if (chunk.length >= 1024 * 1024) {
        fs.writeFileSync(fd, chunk);
        chunk = '';
      }
    }
    fs.writeFileSync(fd, chunk);
  } finally {
    fs.closeSync(fd);
  }
}

function installTimers() {
  globalThis.stages = [];
  globalThis.measureStage = (name, fn) => {
    const start = performance.now();
    const result = fn();
    if (result instanceof Promise) stages.push({ name: name + 'Sync', start, ms: performance.now() - start });
    const end = () => stages.push({ name, start, ms: performance.now() - start });
    if (result instanceof Promise) result.then(end, end);
    else end();
    return result;
  };
}

function instrument(file, source) {
  function replace(anchor, replacement) {
    assert.ok(source.includes(anchor), 'Missing benchmark anchor ' + anchor);
    source = source.replace(anchor, () => replacement);
  }
  function time(fn) {
    replace(
      'function ' + fn + '(',
      `function ${fn}(...args) {
      return measureStage('${fn}', () => timed_${fn}(...args));
    }
    function timed_${fn}(`
    );
  }
  if (file === '/main.js') {
    for (const fn of [
      'partitionLookupCalls',
      'applyLogFilters',
      'syncPeriodFiltersWithAvailableData',
      'getLogExchangeColumns',
      'renderLogContent',
      'updatePeriodRibbon',
      'updateBandRibbon',
      'buildSessionPayload',
      'buildReportContext',
      'persistDurableSlotLog'
    ])
      time(fn);
    replace(
      'window.SH6 = Object.assign(window.SH6 || {}, {',
      `window.SH6 = Object.assign(window.SH6 || {}, {
      buildSessionPayload, readSessionFile, loadExportRuntimeModule, renderLogExport, withSlotState,
      gridProgress: () => ({ busy: callsignGridInFlight || callsignGridTimer !== null || callsignGridPending.size > 0,
        failed: failedGridCalls.size }),`
    );
    replace(
      'const totalPages = Math.max(1, Math.ceil(filtered.length / state.logPageSize));',
      "if (filters.search === 'K1') window.searchResults = filtered; const totalPages = Math.max(1, Math.ceil(filtered.length / state.logPageSize));"
    );
    replace(
      'const text = new TextDecoder(isEdiFile',
      "const text = measureStage('decode', () => new TextDecoder(isEdiFile"
    );
    replace('.decode(fileBytes);', '.decode(fileBytes));');
  } else if (file === '/modules/ui/navigation-runtime.js') {
    replace(
      "const html = renderReport?.(report) || '';",
      "const html = measureStage('render', () => renderReport?.(report) || ''); const domStart = performance.now();"
    );
    replace(
      "bindReportInteractions?.(report?.id || '');",
      "bindReportInteractions?.(report?.id || ''); stages.push({ name: 'dom', start: domStart, ms: performance.now() - domStart });"
    );
  } else if (file === '/modules/analysis/core.js') {
    for (const fn of ['parseLogFile', 'buildDerivedInternal', 'computeContestScoringSummary']) time(fn);
  } else if (file === '/modules/engine/task-worker.js') {
    source = `(${installTimers})();\n` + source;
    if (source.includes("type: 'analysisSeries'")) {
      replace(
        "type: 'analysisSeries',",
        "type: 'analysisSeries', trace: { sent: performance.timeOrigin + performance.now() },"
      );
    }
    replace(
      "if (payload.type === 'analyzeLog') {",
      "if (payload.type === 'analyzeLog') { stages.length = 0;"
    );
    replace(
      "self.postMessage({ type: 'taskResult', key, data });\n      const stageId",
      `self.postMessage({ type: 'taskResult', key, data,
        trace: { stages, sent: performance.timeOrigin + performance.now() } });
      const stageId`
    );
  }
  return source;
}

async function setup(context, page, url) {
  await page.addInitScript(installTimers);
  await page.addInitScript(() => {
    window.tasks = [];
    new PerformanceObserver((list) => {
      for (const task of list.getEntries()) tasks.push({ start: task.startTime, ms: task.duration });
    }).observe({ type: 'longtask' });
    window.framesTrace = [];
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        for (const script of entry.scripts)
          if (script.duration > 90)
            framesTrace.push({
              start: script.startTime,
              ms: script.duration,
              fn: script.sourceFunctionName,
              invoker: script.invoker
            });
      }
    }).observe({ type: 'long-animation-frame' });
    window.Worker = class extends Worker {
      postMessage(message, ...args) {
        super.postMessage(message, ...args);
        if (message.type === 'analyzeLog' && window.replacePending) {
          window.replacePending = false;
          const input = document.querySelector('#fileInput');
          const transfer = new DataTransfer();
          transfer.items.add(new File([window.replacement], 'replacement.adi'));
          input.files = transfer.files;
          input.dispatchEvent(new Event('change', { bubbles: true }));
        }
      }
      constructor(...args) {
        super(...args);
        this.addEventListener('message', (event) => {
          const received = performance.now();
          const trace = event.data.trace;
          if (!trace) return;
          const start = trace.sent - performance.timeOrigin;
          stages.push({
            name: trace.stages ? 'transfer' : 'series',
            start,
            ms: performance.now() - start,
            deserializeMs: performance.now() - received,
            worker: trace.stages
          });
        });
      }
    };
  });
  await context.route(
    /\/(main|modules\/(ui\/navigation-runtime|engine\/task-worker|analysis\/core))\.js(\?|$)/,
    async (route) => {
      if (new URL(route.request().url()).origin !== url.origin) return route.abort();
      const response = await route.fetch({ maxRedirects: 0 });
      const body = instrument(new URL(route.request().url()).pathname, await response.text());
      await route.fulfill({ response, body });
    }
  );
}

// The page CDP session only reports its own isolate. Probe the analysis worker
// separately when requested. A failed attachment must never appear as zero.
async function workerHeap(cdp) {
  const { targetInfos } = await cdp.send('Target.getTargets');
  const target = targetInfos.find((t) => t.type === 'worker' && t.url.includes('/engine/task-worker.js'));
  assert.ok(target, 'Missing analysis worker');
  const { sessionId } = await cdp.send('Target.attachToTarget', { targetId: target.targetId });
  let listener, timer;
  try {
    const response = new Promise((resolve, reject) => {
      timer = setTimeout(() => reject(Error('Worker heap probe timed out')), 5000);
      listener = (event) => {
        if (event.sessionId !== sessionId) return;
        const message = JSON.parse(event.message);
        if (message.id !== 1) return;
        if (message.error) reject(Error(message.error.message));
        else resolve(message.result.usedSize);
      };
      cdp.on('Target.receivedMessageFromTarget', listener);
    });
    const message = JSON.stringify({ id: 1, method: 'Runtime.getHeapUsage' });
    await cdp.send('Target.sendMessageToTarget', { sessionId, message });
    return await response;
  } finally {
    clearTimeout(timer);
    cdp.off('Target.receivedMessageFromTarget', listener);
    await cdp.send('Target.detachFromTarget', { sessionId });
  }
}

async function retainedHeap(cdp) {
  await cdp.send('HeapProfiler.collectGarbage');
  return (await cdp.send('Runtime.getHeapUsage')).usedSize;
}

async function finish({ page, cdp, files, report, name }, count) {
  const measured = await page.evaluate(() => ({ stages, tasks, framesTrace }));
  const inputs = files.map((file) => createHash('sha256').update(fs.readFileSync(file)).digest('hex'));
  const extra = { measured, inputs };
  assert.equal(
    measured.stages.filter((s) => s.worker).length,
    files.length,
    'Expected one worker result per file'
  );
  const expected = name === 'DXer' ? count : name === 'CQWW' ? 64600 : 38701;
  const total = await page.evaluate(() =>
    SH6.getPerformance()
      .events.filter((e) => e.name === 'log_ready')
      .reduce((n, e) => n + e.qsoCount, 0)
  );
  assert.equal(total, expected);
  if (name === 'DXer') {
    extra.searchCount = await page.evaluate(() => {
      const result = window.searchResults || [];
      const source = SH6.getSlotById('A').qsoData.qsos;
      if (
        !result.every((q, i) => q === source[i * 8] && q.qsoNumber === i * 8 + 1 && q.call.startsWith('K1'))
      ) {
        throw Error('K1 search selected incorrect source rows');
      }
      delete window.searchResults;
      return result.length;
    });
    assert.equal(extra.searchCount, count / 8);
    if (process.env.WORKER_HEAP === '1') extra.workerRevisitBytes = await workerHeap(cdp);
    if (count > 100000) return extra;
    extra.gridAtRevisit = await page.evaluate(() => SH6.gridProgress());
    if (process.env.SETTLE_GRID === '1') {
      await page.waitForFunction(() => !SH6.gridProgress().busy);
    }
    extra.gridBefore = await page.evaluate(() => SH6.gridProgress());
    extra.beforeBytes = await retainedHeap(cdp);
    const blocks = Number(process.env.RETENTION_BLOCKS || 1);
    assert.ok(Number.isInteger(blocks) && blocks >= 1);
    extra.retainedBytes = [extra.beforeBytes];
    for (let block = 0; block < blocks; block++) {
      for (let i = 0; i < 10; i++) {
        await report('cycleCalls', 'all_callsigns', 'All callsigns');
        await report('cycleLog', 'log', 'Log');
      }
      extra.retainedBytes.push(await retainedHeap(cdp));
    }
    extra.afterBytes = extra.retainedBytes[1];
    extra.gridAfter = await page.evaluate(() => SH6.gridProgress());
    if (process.env.WORKER_HEAP === '1') extra.workerAfterBytes = await workerHeap(cdp);
    for (let i = 0; i < 2; i++) {
      await report('month', 'log', { selector: '[data-period-kind="month"][data-period-value="1"]' });
      await report('band', 'log', { selector: '.band-pill[data-band]:not([data-band=""])' });
      await report('allBands', 'log', { selector: '.band-pill[data-band=""]' });
      await report('allMonths', 'log', { selector: '[data-period-kind="all-months"]' });
    }
    extra.navigation = await page.evaluate(
      ({ stage, task }) => ({
        stages: stages.slice(stage),
        tasks: tasks.slice(task)
      }),
      { stage: measured.stages.length, task: measured.tasks.length }
    );
    extra.session = await exerciseSession(page, files[0]);
  }
  extra.outputs = await fingerprint(page, files.length);
  return extra;
}

async function fingerprint(page, slots) {
  return page.evaluate(async (slots) => {
    async function hash(text) {
      const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
      return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
    }
    await SH6.loadExportRuntimeModule();
    const results = [];
    for (const id of 'ABCD'.slice(0, slots)) {
      const slot = SH6.getSlotById(id);
      const qsos = slot.qsoData.qsos;
      const parts = [];
      const legacyParts = [];
      for (let i = 0; i < qsos.length; i += 1000) {
        const batch = qsos.slice(i, i + 1000);
        parts.push(await hash(JSON.stringify(batch)));
        // Keep the full fingerprint for restore and pair comparisons. The earlier
        // release did not store the derived field used by Fields Map.
        const legacy = batch.map(({ maidenheadField, ...contact }) => contact);
        legacyParts.push(await hash(JSON.stringify(legacy)));
      }
      const scoring = slot.derived.scoring;
      const series = [];
      for (const field of [
        'hourSeries',
        'minuteSeries',
        'activityMinuteSeries',
        'hourPointSeries',
        'minutePointSeries',
        'tenMinuteSeries',
        'notInMasterList',
        'allCallsList'
      ]) {
        const text = JSON.stringify(slot.derived[field], (_, v) => (v instanceof Map ? [...v] : v));
        series.push(await hash(text));
      }
      results.push({
        series: await hash(series.join('')),
        contacts: await hash(parts.join('')),
        legacyContacts: await hash(legacyParts.join('')),
        credits: await hash(JSON.stringify(scoring?.multiplierCredits || [])),
        score: scoring?.computedScore,
        logHtml: await hash(SH6.withSlotState(slot, () => SH6.renderLogExport(), { slotId: id }))
      });
    }
    return results;
  }, slots);
}

async function exerciseSession(page, file) {
  const before = await fingerprint(page, 1);
  const started = await page.evaluate((replacement) => {
    window.sessionFile = new File([JSON.stringify(SH6.buildSessionPayload(true))], 'session.json');
    window.replacement = replacement;
    window.replacePending = true;
    return performance.now();
  }, dxer(8).buffer.toString());
  await page.setInputFiles('#fileInput', file);
  await page.waitForFunction(() => SH6.getSlotById('A').logFile.name === 'replacement.adi');
  const timing = await page.evaluate(async (started) => {
    const restoreStart = performance.now();
    const loaded = SH6.getPerformance().events.filter((e) => e.name === 'log_ready' && e.atMs >= started);
    if (loaded.length !== 1 || loaded[0].qsoCount !== 8) throw Error('Stale analysis committed');
    if (!(await SH6.readSessionFile(sessionFile))) throw Error('Session superseded');
    return {
      replacementMs: restoreStart - started,
      restoreStart,
      restoreMs: performance.now() - restoreStart
    };
  }, started);
  await page.waitForFunction(
    (start) =>
      SH6.getPerformance().events.some(
        (e) => e.name === 'report_ready' && e.reportId === 'log' && e.atMs >= start
      ),
    timing.restoreStart
  );
  return { before, ...timing };
}

function metrics(result) {
  const { measured, samples, session } = result;
  const stages = measured.stages.flatMap((s) => [s, ...(s.worker || [])]);
  const sum = (name) => stages.filter((s) => s.name === name).reduce((n, s) => n + s.ms, 0);
  const values = {
    longestMs: Math.max(0, ...measured.tasks.map((t) => t.ms)),
    loadMs: samples.filter((s) => /^[ABCD]$/.test(s.step)).reduce((n, s) => n + s.ms, 0),
    deserializeMs: stages.reduce((n, s) => n + (s.deserializeMs || 0), 0),
    peakBytes: Math.max(...samples.map((s) => s.heapBytes))
  };
  for (const name of [
    'decode',
    'parseLogFile',
    'buildDerivedInternal',
    'computeContestScoringSummary',
    'persistDurableSlotLogSync',
    'persistDurableSlotLog',
    'partitionLookupCalls',
    'applyLogFilters',
    'syncPeriodFiltersWithAvailableData',
    'render',
    'dom'
  ])
    values[name + 'Ms'] = sum(name);
  // A chunk can be deserialized while the worker is sending later results.
  // Time each transfer from the first send until the final message is read.
  let start;
  values.transferMs = 0;
  for (const entry of measured.stages) {
    if (entry.name === 'series') start ??= entry.start;
    if (entry.name === 'transfer') {
      values.transferMs += entry.start + entry.ms - (start ?? entry.start);
      start = undefined;
    }
  }
  for (const sample of samples) {
    const key = sample.step + 'Ms';
    values[key] = Math.max(values[key] || 0, sample.ms);
  }
  if (session) {
    assert.deepEqual(result.outputs, session.before, 'Restored data differs');
    values.restoreMs = session.restoreMs;
    values.replacementMs = session.replacementMs;
    values.retainedDeltaBytes = result.afterBytes - result.beforeBytes;
    values.navigationLongestMs = Math.max(0, ...result.navigation.tasks.map((t) => t.ms));
  }
  return values;
}

function summarize(rows) {
  return Object.fromEntries(
    Object.keys(rows[0]).map((key) => {
      const sorted = rows.map((r) => r[key]).sort((a, b) => a - b);
      const mid = (sorted.length - 1) / 2;
      return [key, { median: (sorted[Math.floor(mid)] + sorted[Math.ceil(mid)]) / 2, worst: sorted.at(-1) }];
    })
  );
}

// macOS excludes reclaimable file cache from freemem. Credit at most half
// of file-backed or inactive memory, and only under normal memory pressure.
function rampMemory() {
  const free = os.freemem();
  if (os.platform() !== 'darwin') return { free, allowance: free };
  const level = Number(execFileSync('/usr/sbin/sysctl', ['-n', 'kern.memorystatus_vm_pressure_level']));
  const stats = execFileSync('/usr/bin/vm_stat', { encoding: 'utf8' });
  const pageSize = Number(stats.match(/page size of (\d+)/)?.[1]) || 0;
  const filePages = Number(stats.match(/File-backed pages:\s*(\d+)/)?.[1]) || 0;
  const inactive = Number(stats.match(/Pages inactive:\s*(\d+)/)?.[1]) || 0;
  const allowance = level === 1 ? free + (Math.min(filePages, inactive) * pageSize) / 2 : 0;
  return { free, level, allowance };
}

(async () => {
  const [base, candidate] = process.argv.slice(2);
  const urls = [base, candidate].filter(Boolean).map((u) => new URL(u));
  assert.ok(
    urls.length && urls.every((u) => u.hostname === '127.0.0.1' && u.pathname === '/'),
    'Usage: node scripts/profile-browser.cjs http://127.0.0.1:18832/ [http://127.0.0.1:18833/]'
  );
  const trials = Number(process.env.TRIALS || (candidate ? 5 : 1));
  assert.ok(Number.isInteger(trials) && trials > 0);
  const names = (process.env.CASES || 'DXer,CQWW,CQWPX').split(',');
  const sizes = [100000, 250000, 500000, 1000000];
  const limit = Number(process.env.MAX_QSOS || sizes[0]);
  assert.ok(sizes.includes(limit));
  const browser = await chromium.launch({ channel: 'chrome' });
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sh6-profile-'));
  const output = {
    hardware: { cpu: os.cpus()[0].model, cores: os.cpus().length, ramBytes: os.totalmem() },
    runtime: {
      os: os.platform(),
      arch: os.arch(),
      release: os.release(),
      node: process.version,
      chrome: browser.version(),
      playwright: require('playwright-core/package.json').version
    },
    trials,
    runs: [],
    summary: {},
    ramp: []
  };
  try {
    for (const name of names) {
      assert.ok(Object.hasOwn(workloads, name));
      for (const count of name === 'DXer' ? sizes.filter((n) => n <= limit) : [null]) {
        const input = path.join(dir, 'dxer.adi');
        if (count) {
          writeFixture(input, count);
        }
        let reference;
        const groups = {};
        for (let i = 0; i < trials; i++) {
          for (const [j, url] of urls.entries()) {
            const id = [name, count, j ? 'candidate' : 'baseline'].filter(Boolean).join('-');
            console.error(id, i + 1);
            if (count > sizes[0]) {
              const memory = rampMemory();
              output.ramp.push({ id, trial: i + 1, ...memory });
              assert.ok(
                os.totalmem() >= 16000 * count && memory.allowance >= 4800 * count,
                'Insufficient available memory to advance to ' + count
              );
            }
            const result = await run(browser, name, {
              url,
              input,
              archive: process.env.ARCHIVE,
              profile: { setup, finish: (context) => finish(context, count) }
            });
            const parity = { inputs: result.inputs, outputs: result.outputs };
            if (process.env.SH6_CHECK_REFERENCE === '1' && count <= sizes[0]) {
              const expected = require('../docs/engineering/performance-pairs.json').fixtures[name];
              assert.equal(result.outputs.length, expected.length);
              for (const [index, actual] of result.outputs.entries()) {
                const earlier = expected[index];
                assert.equal(result.inputs[index], earlier.sha256, 'Source bytes changed');
                assert.equal(actual.legacyContacts, earlier.contacts, 'Legacy contact fields changed');
                for (const key of ['series', 'credits', 'score', 'logHtml']) {
                  assert.equal(actual[key], earlier[key], 'Changed ' + key + ' for ' + earlier.name);
                }
              }
            }
            reference ||= parity;
            assert.deepEqual(parity, reference, 'Input or output hash changed');
            const values = metrics(result);
            (groups[id] ||= []).push(values);
            output.runs.push({ id, trial: i + 1, values, ...result });
            output.summary[id] = summarize(groups[id]);
            console.error(JSON.stringify({ id, trial: i + 1, values }));
          }
        }
      }
    }
    output.complete = true;
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
    await browser.close();
    console.log(JSON.stringify(output));
  }
})();
