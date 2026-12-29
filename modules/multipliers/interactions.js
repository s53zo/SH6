(function (api) {
  'use strict';

  api.bindMultipliers = function bindMultipliers(reportId, deps) {
    const { dom, state, renderActiveReport, scheduleAutosaveSession, getMultiplierOverviewSlots, invalidateModel, setActiveReport, downloadBlobFile, getSlotById, applySessionFilters, invalidateCompareLogData, getMultiplierOpportunitiesModel, loadOpportunityPropagation, renderReportWithLoading, exportMultiplierOpportunities, loadMultiplierOpportunityRbnEvidence, getMultiplierCandidateCalls, getSpotsDataRuntime } = deps;
    if (reportId === 'multipliers') {
      dom.viewContainer.querySelectorAll('[data-mult-page]').forEach((button) => button.addEventListener('click', () => {
        const settings = state.multiplierOverview || {};
        state.multiplierOverview = { ...settings, tablePages: { ...settings.tablePages, [button.dataset.slot]: Math.max(0, Number(button.dataset.multPage) || 0) } };
        renderActiveReport();
      }));
      dom.viewContainer.querySelectorAll('[data-mult-tradeoff-reset]').forEach((button) => button.addEventListener('click', () => {
        const settings = state.multiplierOverview || {};
        const tradeoffBySlot = { ...settings.tradeoffBySlot };
        delete tradeoffBySlot[button.dataset.multTradeoffReset];
        state.multiplierOverview = { ...settings, tradeoffBySlot };
        renderActiveReport();
        scheduleAutosaveSession();
      }));
      dom.viewContainer.querySelectorAll('[data-mult-tradeoff]').forEach((input) => {
        input.addEventListener('change', () => {
          const { slot, strategy, multTradeoff: key } = input.dataset;
          const settings = state.multiplierOverview || {};
          const previous = settings.tradeoffBySlot?.[slot] || {};
          const value = key === 'at' ? Date.parse(`${input.value}Z`) : input.value;
          const next = strategy ? { ...previous, scenarios: { ...previous.scenarios, [strategy]: { ...previous.scenarios?.[strategy], [key]: value } } } : { ...previous, [key]: value };
          state.multiplierOverview = { ...settings, tradeoffBySlot: { ...settings.tradeoffBySlot, [slot]: next } };
          // Let Tab/click finish moving focus before the navigation renderer
          // snapshots the destination control and replaces the report DOM.
          setTimeout(() => { if (deps.reports[state.activeIndex]?.id === 'multipliers') renderActiveReport(); }, 0);
          scheduleAutosaveSession();
        });
      });
      dom.viewContainer.querySelector('#multiplier-reset-axes')?.addEventListener('click', () => {
        state.multiplierOverview = { ...state.multiplierOverview, yScale: 1 };
        renderActiveReport(); scheduleAutosaveSession();
      });
      const viewTabs = [...dom.viewContainer.querySelectorAll('[data-mult-view]')];
      viewTabs.forEach((tab, index) => {
        tab.addEventListener('click', () => {
          tab.focus();
          if ((state.multiplierOverview?.view || 'hourly') === tab.dataset.multView) return;
          state.multiplierOverview = { ...state.multiplierOverview, tablePages: {}, view: tab.dataset.multView };
          renderActiveReport(); scheduleAutosaveSession();
        });
        tab.addEventListener('keydown', (event) => {
          const next = event.key === 'Home' ? 0 : event.key === 'End' ? viewTabs.length - 1 : event.key === 'ArrowRight' ? (index + 1) % viewTabs.length : event.key === 'ArrowLeft' ? (index + viewTabs.length - 1) % viewTabs.length : -1;
          if (next < 0) return;
          event.preventDefault();
          viewTabs.forEach((item, i) => { item.tabIndex = i === next ? 0 : -1; });
          viewTabs[next].focus();
        });
      });
      dom.viewContainer.querySelectorAll('[data-mult-overview-setting]').forEach((select) => {
        select.addEventListener('change', () => {
          state.multiplierOverview = { ...(state.multiplierOverview || {}), tablePages: {}, [select.dataset.multOverviewSetting]: select.value };
          renderActiveReport();
          scheduleAutosaveSession();
        });
      });
      dom.viewContainer.querySelectorAll('#multiplier-open-opportunities, [data-mult-opportunities-slot]').forEach((button) => button.addEventListener('click', () => {
        const slots = getMultiplierOverviewSlots();
        const source = button.dataset.multOpportunitiesSlot
          ? slots.find((entry) => entry.id === button.dataset.multOpportunitiesSlot && entry.selection?.source.supported)
          : slots.find((entry) => entry.selection?.source.supported);
        if (!source) return;
        const filters = source.selection.filters;
        state.multiplierOpportunitiesReferenceSlotId = source.id;
        state.multiplierOpportunitiesFilters = {
          search: '', comparison: '', group: filters.group || '', band: filters.band || '', mode: filters.mode || '',
          confidence: '', evidence: '', status: ''
        };
        state.multiplierOpportunitiesSelectedKey = '';
        invalidateModel();
        const index = deps.reports.findIndex((report) => report.id === 'multiplier_opportunities');
        if (index >= 0) setActiveReport(index);
        scheduleAutosaveSession();
      }));
      dom.viewContainer.querySelectorAll('.multiplier-overview-csv').forEach((button) => button.addEventListener('click', () => {
        const slot = getMultiplierOverviewSlots().find((entry) => entry.id === button.dataset.slot);
        if (!slot?.selection) return;
        const settings = state.multiplierOverview || {};
        const exportView = button.dataset.multExport || settings.view || 'hourly';
        const csv = deps.multiplierOverviewRuntime.multiplierOverviewCsv(slot.selection, exportView, { ...settings, ...(settings.tradeoffBySlot?.[slot.id] || {}) });
        downloadBlobFile(new Blob([csv], { type: 'text/csv;charset=utf-8' }), `multipliers_${slot.id}_${exportView}.csv`);
      }));
      dom.viewContainer.querySelectorAll('.multiplier-qso-link').forEach((button) => button.addEventListener('click', () => {
        const slot = getSlotById(button.dataset.slot);
        const qso = (slot?.fullQsoData || slot?.qsoData)?.qsos?.[Number(button.dataset.qsoIndex)];
        if (!qso) return;
        applySessionFilters({});
        state.multiplierLogFocus = { slotId: button.dataset.slot, index: Number(button.dataset.qsoIndex), logVersion: slot.logVersion };
        invalidateCompareLogData();
        state.logSearch = qso.call || '';
        state.logRange = { start: Number(qso.qsoNumber), end: Number(qso.qsoNumber) };
        state.logTimeRange = Number.isFinite(qso.ts) ? { startTs: qso.ts, endTs: qso.ts } : null;
        state.logPage = 0;
        const index = deps.reports.findIndex((report) => report.id === 'log');
        if (index >= 0) setActiveReport(index);
      }));
    }
    if (reportId === 'multiplier_opportunities') {
      const propagationModel = getMultiplierOpportunitiesModel();
      if (deps.opportunityPropagation && deps.opportunityPropagation.model !== propagationModel) {
        loadOpportunityPropagation(propagationModel);
      }
      dom.viewContainer.querySelector('[data-mult-op-propagation]')?.addEventListener('click', () => {
        if (deps.opportunityPropagation?.status !== 'loading') loadOpportunityPropagation(getMultiplierOpportunitiesModel());
      });
      const referenceSelect = dom.viewContainer.querySelector('#mult-op-reference');
      const windowSelect = dom.viewContainer.querySelector('#mult-op-window');
      const filterBindings = [
        ['#mult-op-search', 'search', 'input'],
        ['#mult-op-comparison', 'comparison', 'change'],
        ['#mult-op-band', 'band', 'change'],
        ['#mult-op-confidence', 'confidence', 'change'],
        ['#mult-op-evidence', 'evidence', 'change']
      ];
      referenceSelect?.addEventListener('change', () => {
        state.multiplierOpportunitiesReferenceSlotId = String(referenceSelect.value || 'A').toUpperCase();
        state.multiplierOpportunitiesSelectedKey = '';
        invalidateModel();
        renderReportWithLoading(deps.reports[state.activeIndex]);
        scheduleAutosaveSession();
      });
      windowSelect?.addEventListener('change', () => {
        state.multiplierOpportunitiesWindowMinutes = Number(windowSelect.value) || 15;
        invalidateModel();
        renderReportWithLoading(deps.reports[state.activeIndex]);
        scheduleAutosaveSession();
      });
      filterBindings.forEach(([selector, key, eventName]) => {
        const element = dom.viewContainer.querySelector(selector);
        element?.addEventListener(eventName, () => {
          state.multiplierOpportunitiesFilters = { ...state.multiplierOpportunitiesFilters, [key]: element.value || '' };
          if (eventName === 'input') {
            window.clearTimeout(element._multiplierFilterTimer);
            element._multiplierFilterTimer = window.setTimeout(() => renderReportWithLoading(deps.reports[state.activeIndex]), 180);
          } else {
            renderReportWithLoading(deps.reports[state.activeIndex]);
          }
        });
      });
      dom.viewContainer.querySelectorAll('.mult-op-inspect').forEach((button) => button.addEventListener('click', () => {
        state.multiplierOpportunitiesSelectedKey = String(button.dataset.candidateKey || '');
        renderReportWithLoading(deps.reports[state.activeIndex]);
      }));
      dom.viewContainer.querySelectorAll('[data-mult-op-export]').forEach((button) => button.addEventListener('click', () => {
        exportMultiplierOpportunities(button.dataset.multOpExport || 'candidates');
      }));
      const checkRbn = () => {
        loadMultiplierOpportunityRbnEvidence().catch((err) => {
          state.multiplierOpportunitiesRbnStatus = 'error';
          state.multiplierOpportunitiesRbnError = err?.message || String(err);
          renderReportWithLoading(deps.reports[state.activeIndex]);
        });
      };
      dom.viewContainer.querySelector('[data-mult-op-rbn]')?.addEventListener('click', checkRbn);
      const referenceSlot = getSlotById(state.multiplierOpportunitiesReferenceSlotId);
      if (propagationModel.supported && referenceSlot?.qsoData && referenceSlot.spotsState?.status !== 'loading') {
        const expectedKey = Array.from(getMultiplierCandidateCalls()).sort().join(',');
        if (referenceSlot.spotsState?.status !== 'ready' || referenceSlot.spotsState.lastCandidateKey !== expectedKey) {
          getSpotsDataRuntime().loadSpotsForCurrentLog(referenceSlot);
        }
      }
      // The batch loader awaits the cluster request before planning candidate calls.
      if (propagationModel.supported && referenceSlot?.qsoData && state.multiplierOpportunitiesRbnStatus === 'idle') {
        checkRbn();
      }
    }
  };
})(globalThis.SH6ReportFeatures ??= {});
