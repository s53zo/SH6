(function (api) {
  'use strict';

  api.bindMap = function bindMap(reportId, deps) {
    const { state, renderActiveReport, setActiveReport, initLeafletMap } = deps;
    const kmzLinks = document.querySelectorAll('.kmz-link');
    kmzLinks.forEach((link) => {
      link.addEventListener('click', () => {
        const band = link.dataset.band || '';
        const mapSvg = document.getElementById('mapSvg');
        if (mapSvg) {
          const label = mapSvg.querySelector('text');
          if (label) label.textContent = band ? `Map preview (KMZ ${band === 'All' ? 'All QSOs' : `${band}m`} selected)` : 'Map preview (placeholder)';
        }
      });
    });

    const clearAllCallsCountryLinks = document.querySelectorAll('.all-calls-clear-country');
    clearAllCallsCountryLinks.forEach((link) => {
      link.addEventListener('click', (evt) => {
        evt.preventDefault();
        state.allCallsignsSlot = '';
        state.allCallsignsCountryFilter = '';
        renderActiveReport();
      });
    });


    if (reportId === 'map_view') {
      const backBtn = document.getElementById('mapBack');
      if (backBtn) {
        backBtn.addEventListener('click', () => {
          setActiveReport(state.activeIndex);
        });
      }
      initLeafletMap(state.mapContext);
    }
  };
})(globalThis.SH6ReportFeatures ??= {});
