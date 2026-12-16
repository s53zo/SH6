// The catalog supplies editions. Category IDs only have meaning in their own file.
export const statuses = {
  ranked: 'Ranked',
  checklog: 'Checklog',
  no_score: 'Missing score',
  zero_score: 'Zero score',
  review: 'Review'
};
const fieldNames = {
  'CATEGORY-OPERATOR': 'Operator',
  'CATEGORY-POWER': 'Power',
  'CATEGORY-BAND': 'Header band',
  'CATEGORY-MODE': 'Header mode',
  'CATEGORY-ASSISTED': 'Assistance',
  'CATEGORY-TRANSMITTER': 'Transmitters',
  'CATEGORY-OVERLAY': 'Overlay',
  'CATEGORY-STATION': 'Station type',
  'CATEGORY-TIME': 'Time class'
};

function safePath(value) {
  return (
    typeof value === 'string' &&
    value.split('/').every((part) => part && part !== '.' && part !== '..' && !/[\\?#%\x00-\x1f]/.test(part))
  );
}

export function readCatalog(data) {
  if (data.schema !== 1 || !Array.isArray(data.editions)) throw new Error('Unsupported archive catalog.');
  const editions = data.editions.map((entry) => {
    const match = /^([\w.-]+)\/(\d{4})$/.exec(entry.edition);
    if (
      !match ||
      !safePath(entry.edition) ||
      !safePath(entry.path) ||
      !/^[a-f0-9]{64}$/.test(entry.sha256) ||
      !Number.isInteger(entry.logs) ||
      (entry.eventYear != null && !/^\d{4}$/.test(entry.eventYear)) ||
      (entry.series != null && typeof entry.series !== 'string')
    )
      throw new Error('Invalid archive edition.');
    const [series, ...parts] = match[1].split('--');
    const round = [...parts, entry.roundNote].filter(Boolean).join(' · ').replaceAll('_', ' ');
    return { ...entry, contest: entry.series || series, year: String(entry.eventYear || match[2]), round };
  });
  if (!editions.length) throw new Error('No contest editions available.');
  return editions.sort((a, b) => b.year.localeCompare(a.year) || a.contest.localeCompare(b.contest));
}

export function suggestedEdition(editions, log) {
  if (!log) {
    const year = String(new Date().getUTCFullYear());
    const latest = editions.find((e) => e.year <= year && e.ranked > 0);
    if (!latest) return editions[0];
    return editions.reduce(
      (best, e) => (e.year === latest.year && e.ranked > best.ranked ? e : best),
      latest
    );
  }
  const byPath = editions.find((e) => log.path?.startsWith(e.path + '/'));
  if (byPath) return byPath;
  const token = (value) =>
    String(value || '')
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, '');
  const id = token(log.contest);
  const alias = {
    ARRLDXCW: 'ARRL-arrl_international_dx_cw_contest',
    ARRLDXSSB: 'ARRL-arrl_international_dx_phone_contest',
    ARRLDXPHONE: 'ARRL-arrl_international_dx_phone_contest',
    ARRL10: 'ARRL-arrl_10_meter_contest',
    ARRL160: 'ARRL-arrl_160_meter_contest',
    ARRLRTTY: 'ARRL-arrl_rtty_roundup',
    IARUHF: 'ARRL-iaru_hf_world_championship',
    WAEDXCW: 'WAE-CW',
    WAEDXSSB: 'WAE-SSB',
    WAEDXRTTY: 'WAE-RTTY',
    KVP: 'ZRS_KVP'
  }[id];
  const matches = editions.filter(
    (e) =>
      e.year === String(log.year) &&
      (e.contest === alias ||
        token(e.contest) === id ||
        (e.contest === '9A-DX' && /^(9A|CROATIAN)DX(CONTEST)?$/.test(id)))
  );
  // A local log without an archive path cannot distinguish multiple rounds.
  return matches.length === 1 ? matches[0] : undefined;
}

export function editionModel(data, edition, lookup) {
  if (
    data.version !== 1 ||
    data.edition !== edition.edition ||
    data.path !== edition.path ||
    data.tree !== edition.tree ||
    !Array.isArray(data.rows) ||
    data.rows.length !== edition.logs ||
    !Array.isArray(data.categories) ||
    data.columns?.join(',') !== 'call,category_id,claimed,file,published_qsos,status'
  )
    throw new Error('Archive index does not match the catalog.');

  const labels = new Map([
    ['group', 'Category'],
    ['continent', 'Continent'],
    ['country', 'DXCC entity']
  ]);
  const categoryNames = new Map();
  const categories = data.categories.map(({ group, fields }) => {
    const values = {};
    const name = group?.join(' · ') || (fields['CATEGORY-OPERATOR'] === 'CHECKLOG' ? 'Checklog' : '');
    if (group) {
      values.group = JSON.stringify(group);
      const full = fields.source_label;
      // The HRS single-band section heading is the entered band. Its activity
      // header may say ALL when the file contains additional check contacts.
      if (group.length === 2 && group[1] === full && /^\d+M$/.test(full)) {
        labels.set('entryBand', 'Single-band entry');
        values.entryBand = full;
      }
      categoryNames.set(values.group, full?.startsWith(group[0] + ' - ') ? full : name);
    }
    for (const [field, value] of Object.entries(fields)) {
      if (!field.startsWith('CATEGORY-') || typeof value !== 'string' || !value) continue;
      values[field] = value.toUpperCase();
      labels.set(field, fieldNames[field] || field.slice(9).replaceAll('-', ' '));
    }
    return { values, name, fields };
  });
  const rows = data.rows.map(([call, category, score, file, qsos, status], index) => {
    if (
      typeof call !== 'string' ||
      !Number.isInteger(category) ||
      !categories[category] ||
      !(qsos === null || (Number.isSafeInteger(qsos) && qsos >= 0)) ||
      typeof status !== 'string' ||
      !safePath(file) ||
      (!/\.(log|cbr)$/i.test(file) && !(edition.path === 'WRTC/2022' && file.endsWith('.txt'))) ||
      !Object.hasOwn(statuses, status) ||
      !(score === null || Number.isSafeInteger(score))
    )
      throw new Error('Invalid competitor entry.');
    const { values, name, fields } = categories[category];
    const geo = call ? lookup(call) : null;
    return {
      index,
      call: call || file.replace(/\.[^.]+$/, '').toUpperCase(),
      score,
      qsos,
      status,
      path: edition.path + '/' + file,
      category: name,
      fields,
      values: { ...values, continent: geo?.continent, country: geo?.country }
    };
  });
  // Assign tied positions within the native category, independent of subsequent filters.
  const groups = new Map();
  for (const row of rows) {
    if (row.status !== 'ranked') continue;
    const key = row.values.group;
    if (!groups.has(key)) groups.set(key, { count: 0 });
    const group = groups.get(key);
    group.count++;
    if (row.score !== group.last) group.place = group.count;
    group.last = row.score;
    row.place = group.place;
  }
  const facets = [];
  for (const [key, label] of labels) {
    const choices = [...new Set(rows.map((r) => r.values[key] || ''))];
    if (choices.length < 2) continue;
    choices.sort((a, b) => (!a ? 1 : !b ? -1 : a.localeCompare(b, 'en', { numeric: true })));
    facets.push({
      key,
      label,
      choices: choices.map((value) => ({
        value,
        label: (key === 'group' ? categoryNames.get(value) : value) || 'Unspecified'
      }))
    });
  }
  return {
    rows,
    facets,
    published: ['organizer', 'vhfmanager'].includes(data.scoreSource),
    hasRanks: groups.size > 0,
    hasScores: rows.some((r) => r.score != null),
    hasQsos: rows.some((r) => r.qsos != null)
  };
}

// OR inside a facet, AND across facets. A facet's counts ignore its own selection.
export function filterEdition(
  model,
  {
    selected = new Map(),
    query = '',
    status = model.hasRanks ? 'ranked' : '',
    min = null,
    max = null,
    sort = model.hasScores ? 'score' : 'call',
    reference = null
  } = {}
) {
  const counts = new Map(model.facets.map((f) => [f.key, new Map()]));
  const search = query.trim().toUpperCase();
  const rows = [];
  const filters = [...selected].filter(([, values]) => values.size);
  for (const row of model.rows) {
    if (
      (status && row.status !== status) ||
      !row.call.includes(search) ||
      (min != null && (row.score == null || row.score < min)) ||
      (max != null && (row.score == null || row.score > max))
    )
      continue;
    let missed = null,
      skip = false;
    for (const [key, values] of filters) {
      if (values.has(row.values[key] || '')) continue;
      if (missed) {
        skip = true;
        break;
      }
      missed = key;
    }
    if (skip) continue;
    if (!missed) rows.push(row);
    for (const [key, bucket] of counts) {
      if (missed && key !== missed) continue;
      const v = row.values[key] || '';
      bucket.set(v, (bucket.get(v) || 0) + 1);
    }
  }
  const number = (r) =>
    sort === 'closest'
      ? r.score == null
        ? Infinity
        : Math.abs(r.score - reference)
      : -(r[sort] ?? -Infinity);
  rows.sort(
    sort === 'call'
      ? (a, b) => a.call.localeCompare(b.call)
      : (a, b) => number(a) - number(b) || a.index - b.index
  );
  return { rows, counts };
}

export async function fetchEdition(base, edition, signal) {
  const res = await fetch(base + '/' + edition.edition + '.json.gz?v=' + edition.sha256, { signal });
  if (!res.ok) throw new Error('Edition download failed (' + res.status + ').');
  const buf = await res.arrayBuffer();
  if (globalThis.crypto?.subtle) {
    const hash = await crypto.subtle.digest('SHA-256', buf);
    const hex = Array.from(new Uint8Array(hash), (x) => x.toString(16).padStart(2, '0')).join('');
    if (hex !== edition.sha256) throw new Error('The archive changed. Refresh the catalog and try again.');
  }
  if (!globalThis.DecompressionStream)
    throw new Error('Your browser cannot open compressed indexes. Try archive search instead.');
  return new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).json();
}
