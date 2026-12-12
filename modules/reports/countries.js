// Countries reads the same band/radio/period projection used by the active report.
// The controller owns navigation and supplies the current slot and revision.
(() => {
  'use strict';
  /**
   * @typedef {Readonly<{country:string, continent?:string, prefixCode?:string}>} Country
   * @typedef {Country & Readonly<{cw:number, digital:number, phone:number, qsos:number,
   *   uniques:number, distanceAvg?:number, bandCounts:ReadonlyMap<string,number>}>} Summary
   * @typedef {Readonly<{slot:string, revision:number, bands:readonly string[], total:number,
   *   countries:readonly Country[], summaries:readonly Summary[],
   *   filters:Readonly<{band:string, radio:string, years:readonly number[], months:readonly number[]}>}>} Input
   * @typedef {Readonly<{escapeHtml:(value:string)=>string, escapeAttr:(value:string)=>string,
   *   formatNumberSh6:(value:number|string)=>string, formatBandLabel:(band:string)=>string,
   *   continentClass:(continent:string)=>string, mapAllFooter:(count:number)=>string}>} Format
   */

  /** @param {Input} input @param {Format} format */
  function render(input, format) {
    const { escapeHtml, escapeAttr, formatNumberSh6, formatBandLabel, continentClass, mapAllFooter } = format;
    const { bands, total, countries, summaries } = input;
    const summary = new Map(summaries.map((row) => [row.country, row]));
    const columns = bands.length + 13;
    const headerHtml = `
      <tr class="thc">
        <th rowspan="2">#</th>
        <th rowspan="2">Cont.</th>
        <th colspan="2" rowspan="2">Country</th>
        <th rowspan="2">Distance, km</th>
        <th colspan="${bands.length + 6}">QSOs</th>
        <th rowspan="2">Bands</th>
        <th rowspan="2">Map</th>
      </tr>
      <tr class="thc">
        <th>CW</th><th>DIG</th><th>SSB</th>
        ${bands.map((band) => `<th>${escapeHtml(formatBandLabel(band))}</th>`).join('')}
        <th>All</th><th>Unique</th><th>%</th>
      </tr>`;
    const rows = countries.map((info, index) => {
      const row = summary.get(info.country);
      const continent = row?.continent || info.continent || '';
      const prefix = row?.prefixCode || info.prefixCode || '';
      const country = escapeAttr(info.country);
      const label = escapeHtml(info.country);
      const percent = row && total ? ((100 * row.qsos) / total).toFixed(1) : '';
      const worked = bands.filter((band) => row?.bandCounts.get(band)).length;
      /** @param {number|undefined} value */
      const cell = (value, band = '', mode = '') =>
        value
          ? `<td><a href="#" class="log-country-filter" data-country="${country}" data-band="${escapeAttr(band)}" data-mode="${mode}">${formatNumberSh6(value)}</a></td>`
          : '<td></td>';
      return `<tr class="${index % 2 === 0 ? 'td1' : 'td0'}">
        <td>${formatNumberSh6(index + 1)}</td>
        <td class="${continentClass(continent)}">${escapeHtml(continent)}</td>
        <td>${escapeHtml(prefix)}</td>
        <td class="tl">${row ? `<a href="#" class="log-country" data-country="${country}">${label}</a>` : label}</td>
        <td>${row?.distanceAvg ? formatNumberSh6(row.distanceAvg.toFixed(0)) : ''}</td>
        ${cell(row?.cw, '', 'CW')}
        ${cell(row?.digital, '', 'Digital')}
        ${cell(row?.phone, '', 'Phone')}
        ${bands.map((band) => cell(row?.bandCounts.get(band), band)).join('')}
        ${cell(row?.qsos)}
        <td>${row?.uniques ? `<a href="#" class="log-country-unique" data-country="${country}">${formatNumberSh6(row.uniques)}</a>` : ''}</td>
        <td><i>${percent}</i></td>
        <td class="q${Math.min(6, Math.max(1, worked))}">${worked || ''}</td>
        <td class="tac">${row ? `<a href="#" class="map-link" data-scope="country" data-key="${country}">map</a>` : ''}</td>
      </tr>`;
    });
    return {
      rows,
      headerHtml,
      columnCount: columns,
      rowHeight: 28,
      overscan: 12,
      emptyHtml: `<tr class="td1"><td colspan="${columns}">No country data available.</td></tr>`,
      colgroupHtml: `<colgroup><col width="40px" span="3" align="center"/><col align="left"/><col span="${columns - 4}" width="40px" align="center"/></colgroup>`,
      footerHtml: mapAllFooter(columns)
    };
  }
  Object.assign(globalThis, { SH6Countries: Object.freeze({ render }) });
})();
