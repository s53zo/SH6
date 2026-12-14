(function (api) {
  'use strict';

  api.bindSession = function bindSession(reportId, deps) {
    const { buildPermalink, trackEvent, showOverlayNotice, getSessionCodec, buildSessionPayload, state, readSessionFile, loadStoredComparePerspectives, applyStoredComparePerspective, deleteStoredComparePerspective, renderReportWithLoading } = deps;
    if (reportId === 'session') {
      const permalinkBtn = document.querySelector('.session-permalink');
      const saveBtn = document.querySelector('.session-save');
      const loadBtn = document.querySelector('.session-load');
      const fileInput = document.getElementById('sessionFileInput');
      const perspectiveApplyButtons = document.querySelectorAll('.session-perspective-apply');
      const perspectiveDeleteButtons = document.querySelectorAll('.session-perspective-delete');
      if (permalinkBtn) {
        const copyPermalink = async (fullData) => {
          const link = buildPermalink({ fullData });
          try {
            if (navigator.clipboard && navigator.clipboard.writeText) {
              await navigator.clipboard.writeText(link);
              trackEvent('session_permalink_copy', { method: 'clipboard' });
              showOverlayNotice('Permalink copied to clipboard.', 2000);
              return;
            }
          } catch (err) {
            trackEvent('session_permalink_error', {
              method: 'clipboard',
              message: err && err.message ? err.message : 'clipboard failed'
            });
            /* fallback below */
          }
          trackEvent('session_permalink_copy', { method: 'prompt' });
          window.prompt('Copy permalink:', link);
        };
        permalinkBtn.addEventListener('click', () => {
          const descriptions = getSessionCodec().filterDescriptions();
          if (!descriptions.length) return copyPermalink(false);
          const dialog = document.getElementById('permalinkFilterChoice');
          document.getElementById('permalinkFilterSummary').textContent = descriptions.join(' · ');
          dialog.querySelector('form').onsubmit = (event) => {
            const choice = event.submitter?.value;
            if (choice === 'filtered' || choice === 'full') copyPermalink(choice === 'full');
          };
          dialog.showModal();
        });
      }
      if (saveBtn) {
        saveBtn.addEventListener('click', () => {
          try {
            const payload = buildSessionPayload(true);
            const json = JSON.stringify(payload, null, 2);
            const blob = new Blob([json], { type: 'application/json' });
            const ts = new Date();
            const stamp = `${ts.getUTCFullYear()}${String(ts.getUTCMonth() + 1).padStart(2, '0')}${String(ts.getUTCDate()).padStart(2, '0')}-${String(ts.getUTCHours()).padStart(2, '0')}${String(ts.getUTCMinutes()).padStart(2, '0')}`;
            const name = `sh6-session-${stamp}.json`;
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = name;
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            URL.revokeObjectURL(url);
            trackEvent('session_save', {
              size: json.length,
              compare: state.compareEnabled ? 'yes' : 'no',
              compare_count: state.compareCount || 1
            });
            showOverlayNotice('Session saved.', 2000);
          } catch (err) {
            trackEvent('session_save_error', {
              message: err && err.message ? err.message : 'save failed'
            });
            showOverlayNotice('Unable to save session.', 3000);
          }
        });
      }
      if (loadBtn && fileInput) {
        loadBtn.addEventListener('click', () => fileInput.click());
        fileInput.addEventListener('change', async () => {
          const file = fileInput.files && fileInput.files[0];
          if (!file) return;
          try {
            trackEvent('session_load_start', {
              size: file.size || 0
            });
            if (!await readSessionFile(file)) return;
            trackEvent('session_load_success', {
              size: file.size || 0
            });
            showOverlayNotice('Session loaded.', 2000);
          } catch (err) {
            trackEvent('session_load_error', {
              message: err && err.message ? err.message : 'load failed'
            });
            showOverlayNotice('Failed to load session file.', 3000);
          } finally {
            fileInput.value = '';
          }
        });
      }
      perspectiveApplyButtons.forEach((btn) => {
        btn.addEventListener('click', () => {
          const perspectiveId = String(btn.dataset.perspectiveId || '').trim();
          if (!perspectiveId) return;
          const entry = loadStoredComparePerspectives().find((item) => String(item?.id || '') === perspectiveId);
          if (!entry) {
            showOverlayNotice('Saved perspective not found.', 2400);
            return;
          }
          applyStoredComparePerspective(entry);
          showOverlayNotice(`Applied perspective: ${entry.label || 'Saved perspective'}`, 2200);
        });
      });
      perspectiveDeleteButtons.forEach((btn) => {
        btn.addEventListener('click', () => {
          const perspectiveId = String(btn.dataset.perspectiveId || '').trim();
          if (!perspectiveId) return;
          if (!deleteStoredComparePerspective(perspectiveId)) {
            showOverlayNotice('Unable to delete saved perspective.', 2400);
            return;
          }
          renderReportWithLoading(deps.reports[state.activeIndex]);
          showOverlayNotice('Saved perspective deleted.', 2000);
        });
      });
    }
  };
})(globalThis.SH6ReportFeatures ??= {});
