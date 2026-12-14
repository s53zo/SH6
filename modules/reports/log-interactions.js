(function (api) {
  'use strict';

  api.bindLog = function bindLog(reportId, deps) {
    const { dom, toggleLogPropagation, state, updateRadioRibbon, invalidateCompareLogData, renderReportWithLoading, applyLogFilters, getLogFilters, clearReportFilters } = deps;
    if (reportId === 'log') {
      const propagationToggle = dom.viewContainer.querySelector('[data-toggle-propagation]');
      if (propagationToggle) propagationToggle.onclick = () => toggleLogPropagation(propagationToggle);
      deps.propagationUI?.update();
      const prev = document.getElementById('logPrev');
      const next = document.getElementById('logNext');
      const pageLinks = document.querySelectorAll('.log-page');
      const searchForm = document.getElementById('logSearchForm');
      const searchInput = document.getElementById('logSearchInput');
      const searchClear = document.getElementById('logSearchClear');
      const radioFilterSelect = document.getElementById('logRadioFilter');
      const clearFilters = document.getElementById('logClearFilters');
      if (radioFilterSelect) {
        radioFilterSelect.addEventListener('change', () => {
          state.logRadioFilter = String(radioFilterSelect.value || '').trim().toUpperCase();
          state.globalRadioFilter = state.logRadioFilter;
          updateRadioRibbon();
          state.logPage = 0;
          state.compareLogWindowStart = 0;
          invalidateCompareLogData();
          renderReportWithLoading(deps.reports[state.activeIndex]);
        });
      }
      if (prev) prev.addEventListener('click', () => {
        if (state.logPage > 0) {
          state.logPage -= 1;
          renderReportWithLoading(deps.reports[state.activeIndex]);
        }
      });
      if (next) next.addEventListener('click', () => {
        const filteredCount = applyLogFilters(state.qsoData?.qsos || [], getLogFilters()).length;
        const totalPages = Math.max(1, Math.ceil(filteredCount / state.logPageSize));
        if (state.logPage < totalPages - 1) {
          state.logPage += 1;
          renderReportWithLoading(deps.reports[state.activeIndex]);
        }
      });
      pageLinks.forEach((link) => {
        link.addEventListener('click', (evt) => {
          evt.preventDefault();
          const page = parseInt(link.dataset.page, 10);
          if (Number.isFinite(page)) {
            state.logPage = page;
            renderReportWithLoading(deps.reports[state.activeIndex]);
          }
        });
      });
      if (searchForm) {
        searchForm.addEventListener('submit', (evt) => {
          evt.preventDefault();
          state.logSearch = (searchInput?.value || '').trim().toUpperCase();
          state.logFieldFilter = '';
          state.logBandFilter = '';
          state.logModeFilter = '';
          state.logSearchKind = '';
          state.logMonthOfYear = null;
          state.logReportSlot = '';
          state.logRadioFilter = '';
          state.globalRadioFilter = '';
          updateRadioRibbon();
          state.logOpFilter = '';
          state.logCallLenFilter = null;
          state.logCallStructFilter = '';
          state.logCountryFilter = '';
          state.logContinentFilter = '';
          state.logCqFilter = '';
          state.logItuFilter = '';
          state.logOperatingStyleFilter = null;
          state.logRange = null;
          state.logTimeRange = null;
          state.logHeadingRange = null;
          state.logStationQsoRange = null;
          state.logDistanceRange = null;
          state.logPage = 0;
          renderReportWithLoading(deps.reports[state.activeIndex]);
        });
      }
      if (searchClear) {
        searchClear.addEventListener('click', () => {
          state.logSearch = '';
          state.logFieldFilter = '';
          state.logBandFilter = '';
          state.logModeFilter = '';
          state.logSearchKind = '';
          state.logMonthOfYear = null;
          state.logReportSlot = '';
          state.logRadioFilter = '';
          state.globalRadioFilter = '';
          updateRadioRibbon();
          state.logOpFilter = '';
          state.logCallLenFilter = null;
          state.logCallStructFilter = '';
          state.logCountryFilter = '';
          state.logContinentFilter = '';
          state.logCqFilter = '';
          state.logItuFilter = '';
          state.logOperatingStyleFilter = null;
          state.logRange = null;
          state.logTimeRange = null;
          state.logHeadingRange = null;
          state.logStationQsoRange = null;
          state.logDistanceRange = null;
          state.logPage = 0;
          renderReportWithLoading(deps.reports[state.activeIndex]);
        });
      }
      if (clearFilters) {
        clearFilters.addEventListener('click', (evt) => {
          evt.preventDefault();
          clearReportFilters();
        });
      }
      const compareButtons = document.querySelectorAll('.compare-window-btn');
      compareButtons.forEach((btn) => {
        btn.addEventListener('click', (evt) => {
          evt.preventDefault();
          if (btn.disabled) return;
          const parsedSize = Number(btn.dataset.windowSize);
          const size = Number.isFinite(parsedSize) && parsedSize > 0 ? parsedSize : 1000;
          const dir = btn.dataset.dir || '';
          if (dir === 'prev') {
            state.compareLogWindowStart = Math.max(0, (state.compareLogWindowStart || 0) - size);
          } else {
            state.compareLogWindowStart = (state.compareLogWindowStart || 0) + size;
          }
          renderReportWithLoading(deps.reports[state.activeIndex]);
        });
      });
    }
  };

  api.bindRawLog = function bindRawLog(reportId, deps) {
    const { getSlotById, copyToClipboard } = deps;
    if (reportId === 'raw_log') {
      const buttons = document.querySelectorAll('.raw-log-console');
      const copyButtons = document.querySelectorAll('.raw-log-copy');
      buttons.forEach((btn) => {
        btn.addEventListener('click', () => {
          const slotId = btn.dataset.slot;
          const slotState = getSlotById(slotId);
          const text = slotState?.rawLogText || '';
          if (text) {
            console.log(text);
          } else {
            console.log('No raw log text available.');
          }
        });
      });
      copyButtons.forEach((btn) => {
        btn.addEventListener('click', async () => {
          const slotId = btn.dataset.slot;
          const slotState = getSlotById(slotId);
          const text = slotState?.rawLogText || '';
          if (!text) return;
          const original = btn.textContent;
          const ok = await copyToClipboard(text);
          btn.textContent = ok ? 'Copied!' : 'Copy failed';
          setTimeout(() => {
            btn.textContent = original;
          }, 1200);
        });
      });
    }
  };
})(globalThis.SH6ReportFeatures ??= {});
