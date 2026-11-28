// Each edition starts at midnight UTC on its first observed date. Logs sharing
// a UTC date use the same origin so late starters retain their clock position.
export function contestDayOrigins(ranges) {
  const dated = ranges.filter(range => Number.isFinite(range.start) && Number.isFinite(range.end) && range.start <= range.end);
  const editions = [];
  for (const { id, start, end, contestId } of dated.sort((a, b) => a.start - b.start)) {
    const midnight = Math.floor(start / 86400000) * 86400000;
    let edition = editions.at(-1);
    // Two part-time entries can cover opposite days of one contest weekend.
    const sameWeekend = edition && contestId && edition.contests.has(contestId)
      && new Date(midnight).getUTCDay() === 0 && midnight - 86400000 <= edition.end;
    if (!edition || (midnight > edition.end && !sameWeekend)) {
      edition = { origin: midnight, ids: [], contests: new Set(), end };
      editions.push(edition);
    }
    edition.end = Math.max(edition.end, end);
    edition.ids.push(id);
    edition.contests.add(contestId);
  }
  const origins = new Map();
  if (editions.length > 1) {
    for (const edition of editions) {
      for (const id of edition.ids) origins.set(id, edition.origin);
    }
  }
  return origins;
}
