(function (api) {
  'use strict';

  api.bindOperating = function bindOperating(reportId, deps) {
    const { dom, state, scheduleAutosaveSession, renderReportWithLoading, getSlotById, withSlotState, buildSlotSnapshot, withBandContext, buildOperatingTimeModel, downloadBlobFile, sanitizeFilenameToken, canvasToBlobAsync } = deps;
    if (reportId === 'breaks' || reportId === 'run_sp_inband') {
      dom.viewContainer.querySelectorAll('.operating-time-gap').forEach((slider) => {
        slider.addEventListener('input', () => {
          state.operatingTimeGap = window.SH6OperatingTime.normalizeGap(slider.value);
          dom.viewContainer.querySelectorAll('.operating-time-gap-value').forEach(el => { el.textContent = state.operatingTimeGap; });
        });
        slider.addEventListener('change', () => {
          scheduleAutosaveSession();
          renderReportWithLoading(deps.reports[state.activeIndex]);
        });
      });
      dom.viewContainer.querySelectorAll('.operating-time-csv').forEach(button => button.addEventListener('click', () => {
        const slotId = button.dataset.slot || 'A';
        const slot = getSlotById(slotId);
        if (!slot?.derived) return;
        withSlotState(buildSlotSnapshot(slot), () => withBandContext(reportId, () => {
          const csv = window.SH6OperatingTime.csv(buildOperatingTimeModel(state.qsoData?.qsos || [], state.derived));
          downloadBlobFile(new Blob([csv], { type: 'text/csv;charset=utf-8' }), `operating_time_${slotId}.csv`);
        }), { slotId });
      }));
      dom.viewContainer.querySelectorAll('.operating-time-image').forEach(button => button.addEventListener('click', async () => {
        const slotId = button.dataset.slot || 'A';
        const slot = getSlotById(slotId);
        if (!slot?.derived) return;
        const actions = button.parentElement;
        const status = actions.querySelector('.operating-time-image-status');
        const buttons = actions.querySelectorAll('button');
        buttons.forEach(el => { el.disabled = true; });
        status.textContent = 'Preparing image…';
        try {
          const format = button.dataset.format === 'jpg' ? 'jpg' : 'png';
          const { canvas, filename } = withSlotState(buildSlotSnapshot(slot), () => withBandContext(reportId, () => {
            const model = buildOperatingTimeModel(state.qsoData?.qsos || [], state.derived);
            const meta = state.derived?.contestMeta || {};
            return {
              canvas: window.SH6OperatingTime.timelineCanvas(model, { station: meta.stationCallsign || `Log ${slotId}`, contest: meta.contestId || '' }),
              filename: `operating_timeline_${sanitizeFilenameToken(meta.stationCallsign, slotId)}_${sanitizeFilenameToken(meta.contestId, 'contest')}_${new Date(model.start).toISOString().slice(0,10)}.${format}`
            };
          }), { slotId });
          const blob = await canvasToBlobAsync(canvas, format === 'jpg' ? 'image/jpeg' : 'image/png', 0.95);
          downloadBlobFile(blob, filename);
          status.textContent = '';
        } catch (error) {
          console.error('Timeline image export failed', error);
          status.textContent = 'Could not export image. Please try again.';
        } finally {
          buttons.forEach(el => { el.disabled = false; });
        }
      }));
    }
    if (reportId === 'breaks') {
      const sliders = dom.viewContainer.querySelectorAll('.break-threshold');
      const values = dom.viewContainer.querySelectorAll('.break-threshold-value');
      const updateDisplay = (next) => {
        const text = String(next);
        values.forEach((el) => { el.textContent = text; });
        sliders.forEach((el) => {
          if (Number(el.value) !== next) el.value = text;
        });
      };
      sliders.forEach((slider) => {
        slider.addEventListener('input', () => {
          const next = Number(slider.value) || 60;
          state.breakThreshold = next;
          updateDisplay(next);
        });
        slider.addEventListener('change', () => {
          renderReportWithLoading(deps.reports[state.activeIndex]);
        });
      });
    }
    if (reportId === 'passed_qsos') {
      const sliders = dom.viewContainer.querySelectorAll('.passed-window');
      const values = dom.viewContainer.querySelectorAll('.passed-window-value');
      const updateDisplay = (next) => {
        const text = String(next);
        values.forEach((el) => { el.textContent = text; });
        sliders.forEach((el) => {
          if (Number(el.value) !== next) el.value = text;
        });
      };
      sliders.forEach((slider) => {
        slider.addEventListener('input', () => {
          const next = Number(slider.value) || 10;
          state.passedQsoWindow = next;
          updateDisplay(next);
        });
        slider.addEventListener('change', () => {
          renderReportWithLoading(deps.reports[state.activeIndex]);
        });
      });
    }
  };

  api.bindInband = function bindInband(reportId, deps) {
    const { dom, updateDataStatus, invokeOptionalRuntime, getSpotsActionsRuntime } = deps;
    if (reportId === 'run_sp_inband') {
      if (dom.spotsStatusRow) dom.spotsStatusRow.classList.remove('hidden');
      if (dom.rbnStatusRow) dom.rbnStatusRow.classList.remove('hidden');
      updateDataStatus();
      invokeOptionalRuntime('spots actions runtime', () => {
        const runtime = getSpotsActionsRuntime();
        runtime.bindSpotControls('spots');
        runtime.bindSpotControls('rbn');
      });
    }
  };

  api.bindInbandControls = function bindInbandControls(reportId, deps) {
    const { state, renderReportWithLoading } = deps;
    if (reportId === 'run_sp_inband') {
      const compareButtons = document.querySelectorAll('.compare-window-btn');
      compareButtons.forEach((btn) => {
        btn.addEventListener('click', (evt) => {
          evt.preventDefault();
          if (btn.disabled) return;
          const size = state.operatingStyleCompareWindowSize || 100;
          const dir = btn.dataset.dir || '';
          if (dir === 'prev') {
            state.operatingStyleCompareWindowStart = Math.max(0, (state.operatingStyleCompareWindowStart || 0) - size);
          } else {
            state.operatingStyleCompareWindowStart = (state.operatingStyleCompareWindowStart || 0) + size;
          }
          renderReportWithLoading(deps.reports[state.activeIndex]);
        });
      });
    }
  };
})(globalThis.SH6ReportFeatures ??= {});
