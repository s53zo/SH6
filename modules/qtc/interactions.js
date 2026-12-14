(function (api) {
  'use strict';

  api.bindQtc = function bindQtc(reportId, deps) {
    const { dom, getSlotById, withSlotState, buildSlotSnapshot, withBandContext, state, getQtcRuntime, sanitizeFilenameToken, downloadBlobFile, trackEvent } = deps;
    if (reportId === 'qtc_export') {
      const buttons = dom.viewContainer.querySelectorAll('.qtc-export-btn');
      buttons.forEach((btn) => {
        btn.addEventListener('click', (evt) => {
          evt.preventDefault();
          const slotId = String(btn.dataset.slot || 'A').toUpperCase();
          const slot = getSlotById(slotId);
          let qtc = null;
          if (slot?.qsoData) {
            withSlotState(buildSlotSnapshot(slot), () => withBandContext('qtc_export', () => {
              qtc = state.derived?.qtc || null;
            }), { slotId });
          }
          if (!qtc?.items?.length) return;
          const exportType = btn.dataset.qtcExport === 'series' ? 'series' : 'items';
          const csv = exportType === 'series'
            ? getQtcRuntime().buildQtcSeriesCsv(qtc.series || [])
            : getQtcRuntime().buildQtcItemsCsv(qtc.items || []);
          const station = slot.derived?.contestMeta?.stationCallsign || slotId;
          const contest = slot.derived?.contestMeta?.contestId || 'wae';
          const filename = `${sanitizeFilenameToken(station)}_${sanitizeFilenameToken(contest)}_qtc_${exportType}.csv`;
          downloadBlobFile(new Blob([csv], { type: 'text/csv;charset=utf-8' }), filename);
          trackEvent('download_qtc_csv', {
            slot: slotId,
            export_type: exportType,
            qtc_count: qtc.items.length,
            compare: state.compareCount > 1 ? 'yes' : 'no',
            compare_count: Number(state.compareCount) || 1
          });
        });
      });
    }
    if (reportId === 'qtc_partners') {
      dom.viewContainer.querySelectorAll('.qtc-partner-search').forEach((input) => {
        input.addEventListener('input', () => {
          const panel = input.closest('.compare-panel') || dom.viewContainer;
          const term = String(input.value || '').trim().toUpperCase();
          panel.querySelectorAll('[data-qtc-partner-row]').forEach((row) => {
            row.hidden = Boolean(term) && !String(row.dataset.qtcPartner || '').toUpperCase().includes(term);
          });
        });
      });
    }
  };
})(globalThis.SH6ReportFeatures ??= {});
