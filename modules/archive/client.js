import { fetchArchiveText } from './fetch-text.js?v=6.12.2';
export function createArchiveClient(deps = {}) {
  const {
    sqlJsBaseUrls,
    archiveBaseUrl,
    archiveFallbackBaseUrls,
    buildFetchUrls,
    normalizeCall,
    normalizeArchiveContestToken,
    normalizeArchiveModeToken,
    getArchiveShardUrlsForCallsign,
    withTimeoutPromise,
    ensureDurableStorageReady,
    runEngineTask
  } = deps;

  const archiveShardDbCache = new Map();
  const archiveShardInFlight = new Map();
  const archiveRowsByCallCache = new Map();
  let archiveSqlLoader = null;
  let loadingFromCdn = false;

  // sql.js 1.8.0 caches its first initialization promise, including rejections.
  // Reload the script for each mirror and verify the WASM before instantiation.
  async function initializeArchiveSql() {
    if (!loadingFromCdn && typeof window.initSqlJs === 'function') {
      return window.initSqlJs({ locateFile: file => sqlJsBaseUrls[0] + file });
    }
    loadingFromCdn = true;
    let lastError;
    for (const base of sqlJsBaseUrls) {
      const script = document.createElement('script');
      const controller = new AbortController();
      try {
        script.src = base + 'sql-wasm.js';
        script.crossOrigin = 'anonymous';
        script.integrity = 'sha384-KsfptB549CXfbfsdxZmPo2PlmgCyJ+RNqHTQE1Gj45t3p4DaA1QbZYVyqlni4pOO';
        await withTimeoutPromise(new Promise((resolve, reject) => {
          script.onload = resolve;
          script.onerror = () => reject(new Error('Failed to load ' + script.src));
          document.head.appendChild(script);
        }), 20000, 'Archive SQL script');
        const injectedSqlInitializer = window.initSqlJs;
        if (typeof injectedSqlInitializer !== 'function') throw new Error('Missing sql.js initializer');
        const binary = fetch(base + 'sql-wasm.wasm', {
          signal: controller.signal,
          integrity: 'sha384-AS2JK6pQgcjrHesLM8C6EQ0u87+/VcHqKXIPDFVCgQgO2A258+LHg7ID8d66NgPW'
        }).then(response => {
          if (!response.ok) throw new Error('Archive WASM download failed: HTTP ' + response.status);
          return response.arrayBuffer();
        });
        const bytes = await withTimeoutPromise(binary, 20000, 'Archive WASM download');
        return await withTimeoutPromise(injectedSqlInitializer({ wasmBinary: new Uint8Array(bytes) }),
          20000, 'Archive SQL initialization');
      } catch (error) {
        controller.abort();
        script.remove();
        lastError = error;
      }
    }
    throw lastError || new Error('sql.js not loaded.');
  }

  function loadArchiveSqlJs() {
    if (!archiveSqlLoader) {
      archiveSqlLoader = initializeArchiveSql().catch(error => {
        archiveSqlLoader = null;
        throw error;
      });
    }
    return archiveSqlLoader;
  }

  async function openArchiveShardDbForCallsign(callsign) {
    const shardUrls = getArchiveShardUrlsForCallsign(callsign);
    if (!shardUrls.length) throw new Error('Invalid callsign');
    const cacheKey = shardUrls.join('|');
    if (archiveShardDbCache.has(cacheKey)) return archiveShardDbCache.get(cacheKey);
    if(archiveShardInFlight.has(cacheKey)) return archiveShardInFlight.get(cacheKey);
    const pending=downloadArchiveShard(shardUrls,cacheKey);
    archiveShardInFlight.set(cacheKey,pending);
    try {return await pending;} finally {archiveShardInFlight.delete(cacheKey);}
  }

  async function downloadArchiveShard(shardUrls,cacheKey) {
    const SQL = await loadArchiveSqlJs();
    // Keep the original URL as the cache key and immediate fallback on each host.
    const candidates = shardUrls.flatMap(url => {
      if (typeof DecompressionStream !== 'function') return [url];
      const gzipUrl = url.replace(/(logs_[0-9a-f]{2}\.sqlite)(?=[?#]|$)/i, '$1.gz');
      return gzipUrl === url ? [url] : [gzipUrl, url];
    });
    const fetchUrls = typeof buildFetchUrls === 'function' ? buildFetchUrls(candidates) : candidates;
    let lastErr = null;
    for (const url of fetchUrls) {
      try {
        const response = await withTimeoutPromise(fetch(url, { cache: 'no-store' }), 20000, 'Archive shard download');
        if (!response.ok) throw new Error(`Shard download failed: HTTP ${response.status}`);
        const buffer = await withTimeoutPromise(response.arrayBuffer(), 20000, 'Archive shard read');
        let bytes = new Uint8Array(buffer);
        // Some hosts apply HTTP Content-Encoding and fetch already decoded the body.
        const compressed = /\.sqlite\.gz(?:[?#]|$)/i.test(url) ||
          (bytes[0] === 0x1f && bytes[1] === 0x8b);
        if (bytes[0] === 0x1f && bytes[1] === 0x8b) {
          const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
          bytes = new Uint8Array(await withTimeoutPromise(
            new Response(stream).arrayBuffer(), 20000, 'Archive shard decompression'));
        }
        const db = new SQL.Database(bytes);
        if (compressed) {
          // SQL.js may accept a malformed file until its first query. Validate before caching.
          try {
            db.exec('SELECT path,callsign,contest,year,mode,season,subcontest,detail FROM logs LIMIT 0');
            if (db.exec('PRAGMA quick_check(1)')[0]?.values[0][0] !== 'ok') {
              throw new Error('Invalid compressed archive shard');
            }
          } catch (error) {
            db.close();
            throw error;
          }
        }
        archiveShardDbCache.set(cacheKey, db);
        return db;
      } catch (err) {
        lastErr = err;
      }
    }
    throw lastErr || new Error('Archive shard download failed');
  }

  async function queryExactCallsign(normalized) {
    const db = await openArchiveShardDbForCallsign(normalized);
    const columnRows = db.exec('PRAGMA table_info(logs)');
    const columnNames = new Set((columnRows?.[0]?.values || []).map((row) => row?.[1]).filter(Boolean));
    const optionalColumns = ['subcontest', 'detail'].filter((column) => columnNames.has(column));
    const columns = ['path', 'contest', 'year', 'mode', 'season'].concat(optionalColumns);
    const stmt = db.prepare(`SELECT ${columns.join(', ')} FROM logs WHERE callsign = ?`);
    stmt.bind([normalized]);
    const rows = [];
    try {
      while (stmt.step()) rows.push(stmt.getAsObject());
    } finally {
      stmt.free();
    }
    return rows;
  }

  function canonicalArchiveCall(value) {
    const call = normalizeCall(value).replace(/\s+/g, '');
    // An explicit separator can coexist with a literal hyphen, as in DL/OK2-31097.
    return /[\/_]/.test(call) ? call.replace(/_/g, '/') : call.replace(/-/g, '/');
  }

  function archiveCallAliases(call) {
    const aliases = new Set([call, call.replace(/\//g, '_')]);
    if (!call.includes('-')) aliases.add(call.replace(/\//g, '-'));
    return aliases;
  }

  async function queryRowsByCallsign(callsign, options = {}) {
    const normalized = canonicalArchiveCall(callsign);
    if (!normalized) return [];
    if (archiveRowsByCallCache.has(normalized)) {const rows=archiveRowsByCallCache.get(normalized);return options.withCoverage?{rows,partial:false}:rows;}
    // Archive filenames sometimes encode portable calls with underscores or hyphens. Each
    // spelling hashes to its own shard, so a SQL alias in one DB is insufficient.
    const aliases = [...archiveCallAliases(normalized)];
    const results = await Promise.allSettled(aliases.map(queryExactCallsign));
    const rows = [...new Map(results.flatMap((result) => result.status === 'fulfilled' ? result.value : [])
      .map((row) => [row.path, row])).values()];
    const failed = results.find((result) => result.status === 'rejected');
    if (failed && !rows.length) throw failed.reason;
    // A temporarily unavailable alias must be retried on the next search.
    if (!failed) archiveRowsByCallCache.set(normalized, rows);
    return options.withCoverage?{rows,partial:!!failed}:rows;
  }

  async function queryRowsByCallsigns(callsigns,{concurrency=4,onProgress=()=>{},signal}={}) {
    const results=new Map(),groups=new Map();
    for(const value of callsigns) {
      const normalized=canonicalArchiveCall(value);if(!normalized || results.has(normalized))continue;
      if(archiveRowsByCallCache.has(normalized)){results.set(normalized,{rows:archiveRowsByCallCache.get(normalized),partial:false});continue;}
      results.set(normalized,{rows:[],partial:false});
      for(const alias of archiveCallAliases(normalized)) {
        const urls=getArchiveShardUrlsForCallsign(alias),key=urls.join('|');
        if(!groups.has(key))groups.set(key,{representative:alias,aliases:new Set()});
        groups.get(key).aliases.add(alias);
      }
    }
    const work=[...groups.values()];let cursor=0,completed=0;
    await Promise.all(Array.from({length:Math.max(1,Math.min(8,concurrency))},async()=>{
      while(cursor<work.length) {
        if(signal?.aborted)throw Error('Archive lookup cancelled');
        const group=work[cursor++],aliases=[...group.aliases];
        try {
          const db=await openArchiveShardDbForCallsign(group.representative);
          if(signal?.aborted)throw Error('Archive lookup cancelled');
          const columns=new Set((db.exec('PRAGMA table_info(logs)')?.[0]?.values || []).map(row=>row[1]));
          const selected=['callsign','path','contest','year','mode','season',...['subcontest','detail'].filter(c=>columns.has(c))];
          for(let i=0;i<aliases.length;i+=400) {
            const chunk=aliases.slice(i,i+400),stmt=db.prepare(`SELECT ${selected.join(', ')} FROM logs WHERE callsign IN (${chunk.map(()=>'?').join(', ')})`);
            try {stmt.bind(chunk);while(stmt.step()){const row=stmt.getAsObject(),target=results.get(canonicalArchiveCall(row.callsign));if(target)target.rows.push(row);}} finally {stmt.free();}
          }
        } catch(error) {
          if(signal?.aborted)throw error;
          for(const alias of aliases){const entry=results.get(canonicalArchiveCall(alias));entry.partial=true;entry.error=error.message;}
        }
        onProgress({completed:++completed,total:work.length});
      }
    }));
    for(const [normalized,entry] of results) {
      entry.rows=[...new Map(entry.rows.map(row=>[row.path,row])).values()];
      if(!entry.partial)archiveRowsByCallCache.set(normalized,entry.rows);
    }
    return results;
  }

  function pickHistoryMatch(rows, request) {
    const contestKey = normalizeArchiveContestToken(request?.contestId);
    const modeKey = normalizeArchiveModeToken(request?.mode);
    const year = Number(request?.year);
    const call = normalizeCall(request?.callsign || '');
    if (!contestKey || !Number.isFinite(year) || !call) return null;

    const scored = (rows || [])
      .map((row) => {
        const path = String(row?.path || '');
        const rowContest = normalizeArchiveContestToken(row?.contest);
        const rowYear = Number(row?.year);
        const rowMode = normalizeArchiveModeToken(row?.mode);
        const isReconstructed = /^RECONSTRUCTED_LOGS\//i.test(path);
        const baseName = path.split('/').pop() || '';
        const fileCall = canonicalArchiveCall(baseName.replace(/\.[^.]+$/, ''));
        const fileCallMatch = fileCall && fileCall === canonicalArchiveCall(call);
        let score = 0;
        if (rowContest === contestKey) score += 100;
        if (rowYear === year) score += 80;
        if (modeKey) {
          if (rowMode === modeKey) score += 20;
          else if (!rowMode) score += 8;
          else score -= 30;
        }
        if (!isReconstructed) score += 12;
        if (fileCallMatch) score += 6;
        return {
          row,
          score,
          path,
          isReconstructed,
          fileCallMatch
        };
      })
      .filter((entry) => Number(entry?.score) > 0)
      .filter((entry) => normalizeArchiveContestToken(entry.row?.contest) === contestKey)
      .filter((entry) => Number(entry.row?.year) === year);

    if (!scored.length) return null;
    scored.sort((a, b) => (
      b.score - a.score
      || Number(a.isReconstructed) - Number(b.isReconstructed)
      || Number(b.fileCallMatch) - Number(a.fileCallMatch)
      || a.path.length - b.path.length
      || a.path.localeCompare(b.path)
    ));
    return scored[0].row || null;
  }

  // Only network downloads receive this marker. Older versions could also
  // populate this cache from arbitrary session snapshots.
  const archiveCacheVersion = 2;
  const archiveMaxAgeMs = 24 * 60 * 60 * 1000;

  function looksLikeLog(path, text) {
    if (typeof text !== 'string' || !text.trim() || /^\s*<(?:!doctype\s+html|html\b)/i.test(text)) return false;
    return /^(?:[ \t]*(?:X-)?QSO\s*:|[ \t]*\[QSORecords[ \t]*[;\]])/im.test(text)
      || /<eor>/i.test(text) || /\.cbf$/i.test(path);
  }

  async function fetchArchiveLogText(path, { refresh = false } = {}) {
    if (!path) return null;
    const storage = await ensureDurableStorageReady().catch(() => null);
    const cached = await storage?.loadArchiveLog?.(path).catch(() => null);
    const trusted = cached?.meta?.archiveCacheVersion === archiveCacheVersion && looksLikeLog(path, cached.text);
    if (trusted && !refresh && Date.now() - cached.meta.fetchedAt < archiveMaxAgeMs) {
      return { text: cached.text, source: cached.meta.source };
    }
    const remember = (text, source) => {
      storage?.saveArchiveLog?.(path, text, {
        path, source, archiveCacheVersion, fetchedAt: Date.now()
      }).catch(() => {});
      return { text, source };
    };
    const urls = [];
    const normalizedPath = String(path || '').replace(/^\/+/, '');
    const primary = `${String(archiveBaseUrl || '').replace(/\/+$/, '')}/${normalizedPath}`;
    urls.push(primary);
    (archiveFallbackBaseUrls || []).forEach((baseUrl) => {
      const fallbackUrl = `${String(baseUrl || '').replace(/\/+$/, '')}/${normalizedPath}`;
      if (!urls.includes(fallbackUrl)) urls.push(fallbackUrl);
    });
    const fetchUrls = typeof buildFetchUrls === 'function' ? buildFetchUrls(urls) : urls;
    try {
      const workerResult = await runEngineTask('archiveText', { urls: fetchUrls });
      if (looksLikeLog(path, workerResult?.text)) {
        return remember(workerResult.text, workerResult.url || primary);
      }
    } catch (err) {
      /* fall back to main-thread fetch */
    }
    const fetched = await fetchArchiveText(fetchUrls, text => looksLikeLog(path, text)).catch(() => null);
    if (fetched) return remember(fetched.text, fetched.url);
    return trusted && !refresh ? { text: cached.text, source: 'Browser cache (refresh failed)' } : null;
  }

  return {
    canonicalArchiveCall,
    fetchArchiveLogText,
    pickHistoryMatch,
    queryRowsByCallsign,
    queryRowsByCallsigns
  };
}
