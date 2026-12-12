(() => {
  'use strict';
  /**
   * @typedef {Readonly<{qsos:number,countries:number,bandCounts:ReadonlyMap<string,number>,ituZone?:number,cqZone?:number}>} Summary
   * @param {GeographyContext & Readonly<{field:'itu'|'cq',list:readonly {zone:number}[], summaries:readonly Summary[]}>} input
   * @param {GeographyFormat} format
   */
  function render(input, format) {
    const { list, field, summaries, bands: bandCols } = input;
    const { escapeAttr, escapeHtml, formatNumberSh6, formatBandLabel, mapAllFooter } = format;
    const summaryMap = new Map(summaries.map((row) => [field === 'itu' ? row.ituZone : row.cqZone, row]));
    const scope = field === 'itu' ? 'itu_zone' : 'cq_zone';
    const dataAttr = field === 'itu' ? 'data-itu' : 'data-cq';
    const linkClass = field === 'itu' ? 'log-itu' : 'log-cq';
    const rows = list.map((info, idx) => {
      const z = summaryMap.get(info.zone);
      const zoneText = escapeHtml(String(info.zone ?? ''));
      const zoneAttr = escapeAttr(String(info.zone ?? ''));
      const mapLink = z
        ? `<a href="#" class="map-link" data-scope="${scope}" data-key="${zoneAttr}">map</a>`
        : '';
      const zoneLink = z
        ? `<a href="#" class="${linkClass}" ${dataAttr}="${zoneAttr}">${zoneText}</a>`
        : zoneText;
      const bandCells = bandCols
        .map((b) => {
          const count = z?.bandCounts?.get(b) || 0;
          if (!count) return '<td></td>';
          return `<td><a href="#" class="${linkClass}" ${dataAttr}="${zoneAttr}" data-band="${escapeAttr(b)}">${formatNumberSh6(count)}</a></td>`;
        })
        .join('');
      const allLink = z
        ? `<a href="#" class="${linkClass}" ${dataAttr}="${zoneAttr}">${formatNumberSh6(z.qsos)}</a>`
        : '';
      return `
      <tr class="${idx % 2 === 0 ? 'td1' : 'td0'}">
        <td>${zoneLink}</td>
        <td>${z ? formatNumberSh6(z.countries) : ''}</td>
        ${bandCells}
        <td>${allLink}</td>
        <td class="tac">${mapLink}</td>
      </tr>
    `;
    });
    const bandHeaders = bandCols.map((b) => `<th>${escapeHtml(formatBandLabel(b))}</th>`).join('');
    return {
      rows,
      rowHeight: 28,
      overscan: 10,
      columnCount: bandCols.length + 4,
      emptyHtml: `<tr class="td1"><td colspan="${bandCols.length + 4}">No ${field.toUpperCase()} zone data available.</td></tr>`,
      headerHtml: `<tr class="thc"><th>Zone</th><th>DXCC</th>${bandHeaders}<th>All</th><th>Map</th></tr>`,
      footerHtml: mapAllFooter(bandCols.length + 4)
    };
  }

  Object.assign(globalThis, { SH6Zones: Object.freeze({ render }) });
})();
