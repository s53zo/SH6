(() => {
  'use strict';
  /**
   * @typedef {Readonly<{continent: string}>} Continent
   * @typedef {Continent & WorkedSummary} Summary
   * @param {GeographyContext & Readonly<{list:readonly Continent[], summaries:readonly Summary[]}>} input
   * @param {GeographyFormat} format
   */
  function render(input, format) {
    const { list, summaries, bands: bandCols, total: totalQsos } = input;
    const {
      normalizeContinent,
      continentLabel,
      continentClass,
      escapeAttr,
      escapeHtml,
      formatNumberSh6,
      formatBandLabel,
      mapAllFooter
    } = format;
    const summaryMap = new Map(summaries.map((row) => [normalizeContinent(row.continent), row]));
    const rows = list.map((info, idx) => {
      const contKey = normalizeContinent(info.continent);
      const c = summaryMap.get(contKey);
      const pct = c && totalQsos ? ((c.qsos / totalQsos) * 100).toFixed(1) : '';
      const contText = escapeHtml(contKey);
      const contAttr = escapeAttr(contKey);
      const contLabel = escapeHtml(continentLabel(contKey));
      const bandCells = bandCols
        .map((b) => {
          const count = c?.bandCounts?.get(b) || 0;
          if (!count) return '<td></td>';
          return `<td><a href="#" class="log-continent-band" data-continent="${contAttr}" data-band="${escapeAttr(b)}">${formatNumberSh6(count)}</a></td>`;
        })
        .join('');
      const allLink = c
        ? `<a href="#" class="log-continent" data-continent="${contAttr}">${formatNumberSh6(c.qsos)}</a>`
        : '';
      /** @param {number|undefined} count @param {string} mode */
      const modeCount = (count, mode) =>
        count
          ? `<a href="#" class="log-continent" data-continent="${contAttr}" data-mode="${mode}">${formatNumberSh6(count)}</a>`
          : '';
      const cw = modeCount(c?.cw, 'CW');
      const digital = modeCount(c?.digital, 'Digital');
      const phone = modeCount(c?.phone, 'Phone');
      const contClass = continentClass(contKey);
      const mapLink = c
        ? `<a href="#" class="map-link" data-scope="continent" data-key="${contAttr}">map</a>`
        : '';
      return `
        <tr class="${idx % 2 === 0 ? 'td1' : 'td0'}">
          <td>${formatNumberSh6(idx + 1)}</td>
          <td class="${contClass}">${contText}</td>
          <td style="text-align:left">${contLabel}</td>
          ${bandCells}
          <td>${allLink}</td>
          <td><i>${pct}</i></td>
          <td>${cw}</td>
          <td>${digital}</td>
          <td>${phone}</td>
          <td class="tac">${mapLink}</td>
        </tr>
      `;
    });
    const qsoCols = bandCols.length + 5;
    const bandHeaders = bandCols.map((b) => `<th>${escapeHtml(formatBandLabel(b))}</th>`).join('');
    return {
      rows,
      rowHeight: 28,
      overscan: 10,
      columnCount: bandCols.length + 9,
      emptyHtml: `<tr class="td1"><td colspan="${bandCols.length + 9}">No continent data available.</td></tr>`,
      colgroupHtml: `<colgroup><col width="40px"/><col width="30px"/><col width="200px"/><col span="${qsoCols}" width="120px"/><col width="56px"/></colgroup>`,
      headerHtml: `
        <tr class="thc"><th rowspan="2">#</th><th colspan="2" rowspan="2">Continent</th><th colspan="${qsoCols}">QSOs</th><th rowspan="2">Map</th></tr>
        <tr class="thc">${bandHeaders}<th>All</th><th>%</th><th>CW</th><th>Digital</th><th>Phone</th></tr>
      `,
      footerHtml: mapAllFooter(bandCols.length + 9)
    };
  }

  Object.assign(globalThis, { SH6Continents: Object.freeze({ render }) });
})();
