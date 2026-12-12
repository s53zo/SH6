(() => {
  'use strict';
  /**
   * @typedef {{startTs:number, endTs:number}} Interval
   * @typedef {Readonly<{slot:string, band:string, lock?:Interval|null}>} Context
   * @typedef {{timeRange?:Interval, callLenFilter?:number, headingRange?:{start:number,end:number},
   *   rangeFilter?:{start:number,end:number,excludeDupes:boolean}, distanceRange?:{start:number,end:number},
   *   stationQsoRange?:{min:number,max:number}, operatingStyleFilter?:{band:string,role:string}}} Ranges
   */

  /** @param {Pick<GeographyContext, 'slot'|'revision'|'filters'>} context */
  function sourceKey({ slot, revision, filters }) {
    return JSON.stringify([slot, revision, filters.band, filters.radio, filters.years, filters.months]);
  }

  /**
   * Decode the existing report markup without reading the active page or changing the session.
   * @param {Readonly<Record<string, string|undefined>>} data
   * @param {string} kind
   * @param {Context} context
   */
  function filtersFor(data, kind, context) {
    const band = (data.band || '').trim().toUpperCase();
    /** @type {Ranges} */
    const ranges = {};
    if (data.len != null) ranges.callLenFilter = Number(data.len);
    if (data.heading != null) {
      const start = Number(data.heading);
      ranges.headingRange = { start, end: start + (Number(data.headingSpan) || 10) - 1 };
    }
    if (data.hour != null || data.minute != null) {
      const unit = data.hour != null ? 3600000 : 60000;
      const startTs = Number(data.hour ?? data.minute) * unit;
      ranges.timeRange = { startTs, endTs: startTs + unit - 1 };
    }
    if (data.period) {
      const [year, month] = data.period.split('-').map(Number);
      ranges.timeRange = {
        startTs: Date.UTC(year, (month || 1) - 1),
        endTs: (month ? Date.UTC(year, month) : Date.UTC(year + 1, 0)) - 1
      };
    }
    switch (kind) {
      case 'operating-time-drill':
        ranges.timeRange = { startTs: Number(data.start), endTs: Number(data.end) - 1 };
        break;
      case 'log-range':
        ranges.rangeFilter = {
          start: Number(data.start),
          end: Number(data.end),
          excludeDupes: data.excludeDupes === '1'
        };
        if (data.startTs != null && data.endTs != null) {
          ranges.timeRange = { startTs: Number(data.startTs), endTs: Number(data.endTs) };
        }
        break;
      case 'log-distance':
        ranges.distanceRange = { start: Number(data.start), end: Number(data.end) };
        break;
      case 'log-station-qso':
        ranges.stationQsoRange = { min: Number(data.min), max: Number(data.max) };
        break;
      case 'operating-style-drilldown':
        ranges.operatingStyleFilter = { band: data.band || 'ALL', role: data.role || 'ALL' };
        break;
    }
    if (context.lock && ranges.timeRange) {
      ranges.timeRange.startTs = Math.max(ranges.timeRange.startTs, context.lock.startTs);
      ranges.timeRange.endTs = Math.min(ranges.timeRange.endTs, context.lock.endTs);
    }
    return {
      ...ranges,
      reportSlot: context.slot,
      fieldFilter: data.field,
      search: data.call || data.prefix,
      searchKind: data.call ? 'call' : data.prefix ? 'wpx' : '',
      opFilter: data.op,
      callStructFilter: data.struct,
      bandFilter: band && band !== 'ALL' ? band : context.band,
      modeFilter: data.mode === 'All' ? '' : data.mode,
      countryFilter: data.country,
      continentFilter: data.continent,
      cqFilter: data.cq,
      ituFilter: data.itu,
      monthOfYear: Number(data.monthOfYear) || null
    };
  }
  Object.assign(globalThis, { SH6ReportSelection: Object.freeze({ filtersFor, sourceKey }) });
})();
