(function (api) {
  'use strict';

  api.bindHunter = function bindHunter(reportId, deps) {
    const { dom, updateDataStatus, loadSpotHunterModule, state } = deps;
    if (reportId === 'spot_hunter') {
      if (dom.spotHunterStatusRow) dom.spotHunterStatusRow.classList.remove('hidden');
      updateDataStatus();
      loadSpotHunterModule()
        .then(() => {
          if (typeof window.SpotHunterRender === 'function') {
            window.SpotHunterRender();
          }
        })
        .catch((err) => {
          console.error(err);
          state.spotHunterStatus = 'error';
          state.spotHunterError = err.message;
          updateDataStatus();
          const containers = dom.viewContainer.querySelectorAll('.spot-hunter');
          containers.forEach((el) => {
            el.innerHTML = '<p>Unable to load Spot hunter module.</p>';
          });
        });
    }
  };

  api.bindSpots = function bindSpots(reportId, deps) {
    const { invokeOptionalRuntime, getSpotsActionsRuntime, getRbnCompareRuntime } = deps;
    invokeOptionalRuntime('spots actions runtime', () => getSpotsActionsRuntime().bindSpotReport(reportId));
    invokeOptionalRuntime('rbn compare runtime', () => getRbnCompareRuntime().bindRbnCompareSignalReport(reportId));
  };
})(globalThis.SH6ReportFeatures ??= {});
