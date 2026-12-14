(function (api) {
  'use strict';

  api.bindLoad = function bindLoad(reportId, deps) {
    const { state, dom, renderMapView, bindReportInteractions, setActiveReportById } = deps;
    if (reportId === 'load_logs') {
      const shortcuts = document.querySelectorAll('.report-shortcut');
      shortcuts.forEach((link) => {
        link.addEventListener('click', (evt) => {
          evt.preventDefault();
          const reportId = link.dataset.report;
          const mapScope = link.dataset.map;
          if (mapScope) {
            state.mapContext = { scope: mapScope, key: '' };
            dom.viewTitle.textContent = 'Map';
            dom.viewContainer.innerHTML = renderMapView();
            bindReportInteractions('map_view');
            return;
          }
          if (!reportId) return;
          setActiveReportById(reportId, { silent: true });
        });
      });
    }
  };
})(globalThis.SH6ReportFeatures ??= {});
