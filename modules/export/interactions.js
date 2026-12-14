(function (api) {
  'use strict';

  api.bindExports = function bindExports(reportId, deps) {
    const { openExportDialog, exportCbrForSlot } = deps;
    if (reportId === 'export') {
      const exportButtons = document.querySelectorAll('.export-action');
      exportButtons.forEach((btn) => {
        btn.addEventListener('click', (evt) => {
          evt.preventDefault();
          const mode = btn.dataset.export;
          if (mode === 'pdf' || mode === 'html') {
            openExportDialog(mode);
            return;
          }
          if (mode === 'cbr') {
            const slotId = btn.dataset.slot || 'A';
            exportCbrForSlot(slotId);
          }
        });
      });
    }
  };

  api.bindLabels = function bindLabels(reportId, deps) {
    const { openQslLabelTool } = deps;
    if (reportId === 'qsl_labels') {
      const btn = document.querySelector('.qsl-open-btn');
      if (btn) {
        btn.addEventListener('click', (evt) => {
          evt.preventDefault();
          openQslLabelTool();
        });
      }
    }
  };
})(globalThis.SH6ReportFeatures ??= {});
