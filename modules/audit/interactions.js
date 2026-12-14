(function (api) {
  'use strict';

  api.bindAudit = function bindAudit(reportId, deps) {
    const { dom } = deps;
    dom.viewContainer.querySelectorAll('[data-audit-hour]').forEach(link => {
      let keyboardActivation = false, opened = null;
      link.addEventListener('keydown', event => { if (event.key === 'Enter') keyboardActivation = true; });
      link.addEventListener('keyup', event => {
        if (event.key !== 'Enter') return;
        keyboardActivation = false;
        opened?.querySelector('summary')?.focus({ preventScroll: true });
      });
      link.addEventListener('click', event => {
        const target = document.getElementById(link.getAttribute('href').slice(1));
        if (!target || !dom.viewContainer.contains(target)) return;
        event.preventDefault();
        target.open = true;
        opened = target;
        target.scrollIntoView({ block: 'nearest' });
        // Keep held Enter repeats on this idempotent opener until keyup;
        // moving focus immediately could retarget them to the disclosure.
        if (!keyboardActivation) target.querySelector('summary')?.focus({ preventScroll: true });
      });
    });
  };
})(globalThis.SH6ReportFeatures ??= {});
