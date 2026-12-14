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

  api.bindMaster = function bindMaster(reportId, deps) {
    const { state, renderReportWithLoading } = deps;
    if (reportId === 'not_in_master') {
      const buttons = document.querySelectorAll('.not-master-btn');
      buttons.forEach((btn) => {
        btn.addEventListener('click', () => {
          const list = state.derived?.notInMasterList || [];
          const pageSize = state.notInMasterPageSize || 500;
          const totalPages = Math.max(1, Math.ceil(list.length / pageSize));
          const dir = btn.dataset.dir || '';
          if (dir === 'prev') {
            if (state.notInMasterPage > 0) {
              state.notInMasterPage -= 1;
              renderReportWithLoading(deps.reports[state.activeIndex]);
            }
          } else if (dir === 'next') {
            if (state.notInMasterPage < totalPages - 1) {
              state.notInMasterPage += 1;
              renderReportWithLoading(deps.reports[state.activeIndex]);
            }
          }
        });
      });
    }
  };

  api.bindOperators = function bindOperators(reportId, deps) {
    const { loadOperatorPhotos, dom } = deps;
    if (reportId === 'operators') {
      loadOperatorPhotos(dom.viewContainer);
    }
  };

  api.bindClearFocus = function bindClearFocus(reportId, deps) {
    const { dom, state, applySessionFilters, invalidateCompareLogData, renderActiveReport } = deps;
    dom.viewContainer.querySelector('#multiplier-clear-log-focus')?.addEventListener('click', () => {
      state.multiplierLogFocus = null;
      applySessionFilters({});
      invalidateCompareLogData();
      renderActiveReport();
    });
  };

  api.bindJump = function bindJump(reportId, deps) {
    const { dom, getSlotById, applySessionFilters, state, invalidateCompareLogData, setActiveReport } = deps;
    dom.viewContainer.querySelectorAll('.cqww-ms-qso, .integrity-qso').forEach(button => button.addEventListener('click', () => {
      const slot = getSlotById(button.dataset.slot);
      const qso = (slot?.fullQsoData || slot?.qsoData)?.qsos?.[Number(button.dataset.index)];
      if (!slot || !qso) return;
      const hasTime = window.SH6OperatingAuditEvidence?.minuteOf(qso) != null;
      applySessionFilters({});
      state.multiplierLogFocus = { slotId: button.dataset.slot, index: Number(button.dataset.index), logVersion: slot.logVersion, sourceLabel: button.classList.contains('integrity-qso') ? 'Log integrity review' : 'Operating rules audit', contextMinutes: hasTime ? 15 : undefined };
      state.logPage = 0;
      invalidateCompareLogData();
      const index = deps.reports.findIndex(report => report.id === 'log');
      if (index >= 0) setActiveReport(index);
    }));

  };
})(globalThis.SH6ReportFeatures ??= {});
