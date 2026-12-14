(function (api) {
  'use strict';

  api.bindLoad = function bindLoad(reportId, deps) {
    const { state, dom, showLogGuide, selectedSources, updateSourceGuide, renderMapView, bindReportInteractions, setActiveReportById } = deps;
    if (reportId === 'load_logs') {
      const revealLoadPanel = () => {
        state.showLoadPanel = true;
        document.body.classList.remove('landing-only');
        document.body.classList.add('load-active');
        if (dom.loadPanel) dom.loadPanel.style.display = 'block';
        const landingPage = document.querySelector('.landing-page');
        if (landingPage) landingPage.classList.add('is-hidden');
        window.scrollTo({ top: 0, behavior: 'smooth' });
      };
      const landingStart = document.querySelectorAll('.landing-start-link');
      landingStart.forEach((link) => {
        link.addEventListener('click', (evt) => {
          evt.preventDefault();
          if (showLogGuide && dom.loadPanel) {
            selectedSources.clear();
            dom.loadPanel.dataset.guide = 'count';
            updateSourceGuide();
          }
          revealLoadPanel();
          if (dom.loadPanel) {
            dom.loadPanel.scrollIntoView({ behavior: 'smooth', block: 'start' });
          }
        });
      });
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
