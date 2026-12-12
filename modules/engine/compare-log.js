// Loaded as a classic script by the page and a side-effect import by the worker.
(() => {
  'use strict';

  /**
   * @typedef {object} CompareContact
   * @property {number} i Original position within the slot.
   * @property {string} call
   * @property {string} wpxPrefix
   * @property {string} grid
   * @property {string | null} maidenheadField
   * @property {string} band
   * @property {string} mode
   * @property {string} op
   * @property {string} country
   * @property {string} continent
   * @property {number | null | undefined} cqZone
   * @property {number | null | undefined} ituZone
   * @property {number | undefined} qsoNumber
   * @property {number | null | undefined} ts
   * @property {number | null | undefined} bearing
   * @property {number | null | undefined} distance
   * @property {number | undefined} callCount
   * @property {boolean} isDupe
   * @property {string} operatingStyleRole
   * @property {string} operatingStyleBand
   * @property {string | null} txId
   */

  /**
   * Keep the transfer payload independent of parser metadata and raw log fields.
   * @param {ReadonlyArray<Readonly<Partial<Omit<CompareContact, 'i'>>>> | null | undefined} qsos
   * @returns {CompareContact[]}
   */
  function buildCompareLog(qsos) {
    return (qsos || []).map((q, index) => ({
      i: index,
      call: q.call || '',
      wpxPrefix: q.wpxPrefix || '',
      grid: q.grid || '',
      maidenheadField: q.maidenheadField ?? null,
      band: q.band || '',
      mode: q.mode || '',
      op: q.op || '',
      country: q.country || '',
      continent: q.continent || '',
      cqZone: q.cqZone,
      ituZone: q.ituZone,
      qsoNumber: q.qsoNumber,
      ts: q.ts,
      bearing: q.bearing,
      distance: q.distance,
      callCount: q.callCount,
      isDupe: Boolean(q.isDupe),
      operatingStyleRole: q.operatingStyleRole || '',
      operatingStyleBand: q.operatingStyleBand || q.band || '',
      txId: q.txId ?? null
    }));
  }

  Object.assign(globalThis, { SH6CompareProjection: Object.freeze({ buildCompareLog }) });
})();
