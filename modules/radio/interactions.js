(function (api) {
  'use strict';

  api.bindRadio = function bindRadio(reportId, deps) {
    const { state, renderReportWithLoading, RADIO_REPORT_IDS, dom, getSlotById, withSlotState, buildSlotSnapshot, withBandContext, withRadioTimeContext, buildRadioModelForContext, getRadioRuntime, downloadBlobFile, sanitizeFilenameToken, trackEvent } = deps;
    if (reportId === 'radio_band_pairs') {
      ['radioHeatA', 'radioHeatB', 'radioHeatMetric'].forEach((id) => {
        const select = document.getElementById(id);
        if (!select) return;
        select.addEventListener('change', () => {
          state.radioHeatA = String(document.getElementById('radioHeatA')?.value || '');
          state.radioHeatB = String(document.getElementById('radioHeatB')?.value || '');
          state.radioHeatMetric = String(document.getElementById('radioHeatMetric')?.value || 'minutes');
          renderReportWithLoading(deps.reports[state.activeIndex]);
        });
      });
    }
    if (RADIO_REPORT_IDS.has(reportId)) {
      dom.viewContainer.querySelectorAll('.radio-csv-export').forEach((button) => {
        button.addEventListener('click', (evt) => {
          evt.preventDefault();
          const slotId = String(button.dataset.slot || 'A').toUpperCase();
          const slot = getSlotById(slotId);
          if (!slot?.qsoData) return;
          let model = null;
          withSlotState(buildSlotSnapshot(slot), () => withBandContext(reportId, () => withRadioTimeContext(() => { model = buildRadioModelForContext(); })), { slotId });
          const csv = getRadioRuntime().buildRadioCsv(reportId, model);
          const call = slot.derived?.contestMeta?.stationCallsign || slotId;
          downloadBlobFile(new Blob([csv], { type: 'text/csv;charset=utf-8' }), `${sanitizeFilenameToken(call)}_${sanitizeFilenameToken(reportId)}.csv`);
          trackEvent('download_radio_csv', { slot: slotId, report_id: reportId });
        });
      });
    }
  };
})(globalThis.SH6ReportFeatures ??= {});
