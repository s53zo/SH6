import { multiplierFocusedQsos, multiplierRadio } from '../multipliers/overview-model.js?v=6.15.0';

export function createExportRuntime(deps = {}) {
  const {
    getState,
    reconstructionWarning = () => '',
    getReports,
    navSections = [],
    navSectionByReport = {},
    getSlotById,
    getActiveCompareSlots,
    withBandContext,
    withStaticVirtualTableRender,
    renderReport,
    renderMultiplierExport,
    logGeographyColumns,
    renderLogGeographyCell,
    renderPlaceholder,
    showOverlayNotice,
    trackEvent,
    formatNumberSh6,
    formatNumberHtmlSh6,
    formatDateSh6,
    formatBandLabel,
    formatFrequency,
    bandClass,
    modeClass,
    continentClass,
    escapeCall,
    escapeCountry,
    escapeHtml,
    escapeAttr
  } = deps;

  const EXPORT_EXCLUDE_IDS = new Set(['load_logs', 'export', 'ubn', 'scp_review', 'scp_activity']);
  const canExport = id => !EXPORT_EXCLUDE_IDS.has(id) && !id.startsWith('advanced_');

  function getStateSafe() {
    return getState?.() || {};
  }

  function getReportsSafe() {
    return Array.isArray(getReports?.()) ? getReports() : [];
  }

  function formatNumberHtml(value) {
    if (typeof formatNumberHtmlSh6 === 'function') return formatNumberHtmlSh6(value);
    if (typeof escapeHtml === 'function') return escapeHtml(formatNumberSh6?.(value) ?? value ?? '');
    return String(formatNumberSh6?.(value) ?? value ?? '');
  }

  function buildExportFilename(ext) {
    const state = getStateSafe();
    const call = state.derived?.contestMeta?.stationCallsign || 'CALL';
    const contest = state.derived?.contestMeta?.contestId || 'CONTEST';
    const year = state.derived?.timeRange?.minTs ? new Date(state.derived.timeRange.minTs).getUTCFullYear() : 'YEAR';
    const safe = (val) => String(val || '').trim().replace(/[^A-Za-z0-9_-]+/g, '_');
    return `${safe(call)}_${safe(contest)}_${year}.${ext}`;
  }

  function buildExportFilenameForSlot(ext, slotId = 'A') {
    const state = getStateSafe();
    const key = String(slotId || 'A').toUpperCase();
    const slot = getSlotById?.(key) || state;
    const call = slot?.derived?.contestMeta?.stationCallsign || 'CALL';
    const contest = slot?.derived?.contestMeta?.contestId || 'CONTEST';
    const year = slot?.derived?.timeRange?.minTs ? new Date(slot.derived.timeRange.minTs).getUTCFullYear() : 'YEAR';
    const safe = (val) => String(val || '').trim().replace(/[^A-Za-z0-9_-]+/g, '_');
    const suffix = key === 'A' ? '' : `_${safe(key)}`;
    return `${safe(call)}_${safe(contest)}_${year}${suffix}.${ext}`;
  }

  function downloadTextFile(text, filename, mimeType = 'text/plain;charset=utf-8') {
    const blob = new Blob([text instanceof Uint8Array ? text : String(text || '')], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  }

  function renderLogExport() {
    const state = getStateSafe();
    if (!state.qsoData) return renderPlaceholder({ id: 'log', title: 'Log' });
    const focus = state.multiplierLogFocus;
    const source = focus ? getSlotById?.(focus.slotId) : state;
    const qsos = focus ? multiplierFocusedQsos(source, focus, focus.slotId) : state.qsoData.qsos;
    const showRadio = (source?.fullQsoData?.qsos || source?.qsoData?.qsos || []).some((q) => multiplierRadio(q) !== '__MISSING__');
    const geography = logGeographyColumns?.(source) || [];
    const rows = qsos.map((q, idx) => {
      const call = escapeCall(q.call || '');
      const op = escapeHtml(q.op || '');
      const country = escapeCountry(q.country || '');
      const mode = escapeHtml(q.mode || '');
      const band = escapeHtml(formatBandLabel(q.band || ''));
      const cont = escapeHtml(q.continent || '');
      const flags = escapeHtml(q.isQtc ? 'QTC' : `${q.inMaster === false ? 'NOT-IN-MASTER' : ''}${q.sourceDuplicate ? ' SOURCE-DUP' : ''}${q.isDupe ? ' DUPE' : ''}`.trim());
      const time = escapeHtml(q.time || '');
      const freq = escapeHtml(formatFrequency(q.freq));
      return `
      <tr class="${idx % 2 === 0 ? 'td1' : 'td0'}">
        <td class="log-qso c1">${formatNumberHtml(q.qsoNumber || '')}</td>
        <td>${q.ts ? formatDateSh6(q.ts) : time}</td>
        <td class="${bandClass(q.band)}">${band}</td>
        <td class="${modeClass(q.mode)}">${mode}</td>
        <td class="${bandClass(q.band)}">${freq}</td>
        <td class="tl">${call}</td>
        <td>${formatNumberHtml(q.rstSent || '')}</td>
        <td>${formatNumberHtml(q.rstRcvd || '')}</td>
        <td>${formatNumberHtml(q.stx || q.exchSent || '')}</td>
        <td>${formatNumberHtml(q.srx || q.exchRcvd || '')}</td>
        <td>${op}</td>
        <td class="tl">${country}</td>
        <td class="tac ${continentClass(q.continent)}">${cont}</td>
        ${geography.map(id => renderLogGeographyCell(q, id, source?.derived?.scoring?.ruleId)).join('')}
        <td class="tl">${flags}</td>
        ${showRadio ? `<td>${escapeHtml(multiplierRadio(q) === '__MISSING__' ? 'Missing' : /^R/.test(multiplierRadio(q)) ? multiplierRadio(q) : `R${multiplierRadio(q)}`)}</td>` : ''}
      </tr>
    `;
    }).join('');
    return `
      <table class="mtc log-table" style="margin-top:5px;margin-bottom:10px;text-align:right;">
        ${focus ? `<caption>Multiplier source: Log ${escapeHtml(focus.slotId)}, original QSO ${escapeHtml(String(qsos[0]?.qsoNumber ?? focus.index + 1))}${qsos.length ? '' : ' — source no longer available'}</caption>` : ''}
        <tr class="thc"><th>#</th><th>Time</th><th>Band</th><th>Mode</th><th>Freq</th><th>Call</th><th>RST S</th><th>RST R</th><th>Exch Sent</th><th>Exch Rcvd</th><th>Op</th><th>Country</th><th>Cont.</th>${geography.map(id => `<th>${id === 'grid' ? 'Grid' : id.toUpperCase()}</th>`).join('')}<th>Flags</th>${showRadio ? '<th>Radio</th>' : ''}</tr>
        ${rows}
      </table>
    `;
  }

  function exportCbrForSlot(slotId = 'A') {
    const state = getStateSafe();
    const key = String(slotId || 'A').toUpperCase();
    const slot = getSlotById?.(key) || state;
    const rawText = slot?.rawLogText || '';
    if (!rawText) {
      showOverlayNotice?.(`No raw log available in Log ${key}.`, 2400);
      return;
    }
    const sourceName = String(slot?.logFile?.name || '').trim();
    const sourceExt = sourceName.includes('.') ? sourceName.split('.').pop().toLowerCase() : '';
    const isEdi = sourceExt === 'edi' || String(slot?.qsoData?.type || '').toUpperCase() === 'EDI';
    const outputExt = isEdi ? 'edi' : 'cbr';
    const filename = buildExportFilenameForSlot(outputExt, key);
    downloadTextFile(slot?.rawLogBytes || rawText, filename, 'text/plain;charset=utf-8');

    const compareSlots = getActiveCompareSlots?.() || [];
    const logParams = {};
    compareSlots.forEach((entry) => {
      logParams[`log_${entry.id.toLowerCase()}`] = entry.slot?.derived?.contestMeta?.stationCallsign || '';
    });
    trackEvent?.('download_cbr', {
      ...logParams,
      slot: key,
      compare: state.compareEnabled ? 'yes' : 'no',
      compare_count: state.compareCount || 1
    });
    showOverlayNotice?.(`Exported ${filename}.`, 1800);
  }

  function stripLinks(html, staticMultiplier = false, expandDetails = true) {
    const wrapper = document.createElement('div');
    wrapper.innerHTML = typeof globalThis.SH6ReportCleanup === 'function'
      ? globalThis.SH6ReportCleanup(html) : html;
    // Comparison settings have no behavior in a static document.
    wrapper.querySelectorAll('.report-more-controls').forEach((element) => element.remove());
    if (expandDetails) wrapper.querySelectorAll('details').forEach((details) => details.setAttribute('open', ''));
    if (staticMultiplier) {
      const activeTab = wrapper.querySelector('.multiplier-view-tabs [aria-selected="true"]');
      const panel = wrapper.querySelector('#multiplier-view-panel');
      if (panel) {
        if (activeTab) {
          const heading = document.createElement('h3');
          heading.textContent = activeTab.textContent;
          panel.prepend(heading);
        }
        panel.removeAttribute('role');
        panel.removeAttribute('aria-labelledby');
        panel.removeAttribute('tabindex');
      }
    }
    wrapper.querySelectorAll('.no-print').forEach((element) => element.remove());
    wrapper.querySelectorAll('input, select, button, textarea').forEach((control) => {
      if (control.tagName === 'INPUT' && control.type === 'hidden') {
        control.remove();
        return;
      }
      const span = document.createElement('span');
      span.textContent = control.tagName === 'SELECT'
        ? Array.from(control.selectedOptions).map(option => option.textContent || '').join(', ')
        : control.tagName === 'INPUT' && ['checkbox', 'radio'].includes(control.type)
          ? (control.checked ? 'On' : 'Off')
          : ['INPUT', 'TEXTAREA'].includes(control.tagName)
            ? control.value || 'Not specified'
            : control.textContent || '';
      control.replaceWith(span);
    });
    wrapper.querySelectorAll('details.report-more').forEach((details) => {
      const content = Array.from(details.childNodes)
        .filter((node) => !(node.nodeType === Node.ELEMENT_NODE && node.tagName === 'SUMMARY'));
      if (!content.some((node) => node.textContent.trim() || (node.nodeType === Node.ELEMENT_NODE && node.querySelector('img, svg, table')))) details.remove();
    });
    wrapper.querySelectorAll('a').forEach((link) => {
      // Supporting references remain useful in HTML and PDF; navigation does not.
      if (link.closest('details.report-more') && /^https?:\/\//i.test(link.getAttribute('href') || '')) return;
      const span = document.createElement('span');
      span.textContent = link.textContent || '';
      const title = link.getAttribute('title');
      if (title) span.setAttribute('title', title);
      link.replaceWith(span);
    });
    return wrapper.innerHTML;
  }

  function renderReportExport(report, expandDetails = true) {
    // Static Log exports contain just the primary or focused station.
    const slot = report.id === 'log' ? getStateSafe().multiplierLogFocus?.slotId || 'A' : undefined;
    return reconstructionWarning(slot) + renderExportContent(report, expandDetails);
  }

  function renderExportContent(report, expandDetails) {
    if (report.id === 'log') return renderLogExport();
    if (report.id === 'multipliers' && renderMultiplierExport) return stripLinks(renderMultiplierExport(), true, expandDetails);
    if (report.id === 'map_view') {
      return '<p>Map view is interactive and not included in exports. Use the in-app map or KMZ files.</p>';
    }
    const html = withStaticVirtualTableRender(() => renderReport(report));
    return stripLinks(html, report.id === 'run_sp_inband' || report.id === 'breaks', expandDetails);
  }

  function resolveExportReports(reportIds) {
    const reports = getReportsSafe();
    const allowed = reports.filter((r) => canExport(r.id));
    if (!Array.isArray(reportIds) || reportIds.length === 0) return allowed;
    const map = new Map(allowed.map((r) => [r.id, r]));
    return reportIds.map((id) => map.get(id)).filter(Boolean);
  }

  function buildExportHtmlSections(reportList) {
    if (!reportList || reportList.length === 0) {
      return '<section class="export-section"><div class="export-header"><div class="export-title">No sections selected</div><div class="export-page"></div></div><p>No content selected for export.</p></section>';
    }
    return reportList.map((r) => `
      <section class="export-section">
        <div class="export-header">
          <div class="export-title">${escapeHtml(r.title)}</div>
          <div class="export-page"></div>
        </div>
        ${withBandContext(r.id, () => renderReportExport(r))}
      </section>
    `).join('');
  }

  async function getStyleText() {
    try {
      const res = await fetch('style.css', { cache: 'no-store' });
      if (!res.ok) throw new Error('style fetch failed');
      return await res.text();
    } catch (err) {
      console.warn('Style fetch failed:', err);
      return '';
    }
  }

  function buildReportSite(reportList, styleText) {
    const sections = navSections.length ? navSections : [{ id: 'reports', title: 'Reports', openByDefault: true }];
    const titles = new Map(getReportsSafe().map(report => [report.id, report.title]));
    const entries = reportList.map(report => ({
      report,
      id: 'sh6-report-' + encodeURIComponent(report.id),
      title: report.parentId && titles.has(report.parentId) ? `${titles.get(report.parentId)} · ${report.title}` : report.title,
      group: navSectionByReport[report.id] || navSectionByReport[report.parentId] || sections[0].id
    }));
    const groups = sections.map(section => ({ section, items: entries.filter(entry => entry.group === section.id) }))
      .filter(group => group.items.length);
    const ordered = groups.flatMap(group => group.items);
    const menu = groups.map(({ section, items }, index) => `<details class="nav-section"${section.openByDefault || index === 0 ? ' open' : ''}>
      <summary class="nav-section-summary">${escapeHtml(section.title)}</summary><ul>${items.map(entry =>
        `<li><a href="#${escapeAttr(entry.id)}">${escapeHtml(entry.title)}</a></li>`).join('')}</ul></details>`).join('');
    const pages = ordered.map(({ report, id, title }, i) => `<section id="${escapeAttr(id)}" class="export-section" tabindex="-1">
      <header><h1 class="view-title">${escapeHtml(title)}</h1><nav aria-label="Adjacent reports">${i ? `<a href="#${escapeAttr(ordered[i - 1].id)}">‹ Previous</a>` : ''}
      ${i + 1 < ordered.length ? `<a href="#${escapeAttr(ordered[i + 1].id)}">Next ›</a>` : ''}</nav></header>
      ${withBandContext(report.id, () => renderReportExport(report, false))}
    </section>`).join('');
    const meta = getStateSafe().derived?.contestMeta || {};
    const title = ['SH6', meta.stationCallsign, meta.contestId].filter(Boolean).join(' · ');
    return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
      <title>${escapeHtml(title)}</title><style>${styleText}</style>
      <style>
        .report-site { margin:0; font:14px var(--sh6-font-family,system-ui,sans-serif); color:#17283c; background:#eef3f9 }
        .site-brand { display:block; padding:.85rem 1rem; background:#18497c; color:white; font-size:1.15rem }
        .site-layout { display:grid; grid-template-columns:minmax(14rem,20rem) minmax(0,1fr); gap:1rem; padding:1rem }
        .site-menu { align-self:start; position:sticky; top:.5rem; max-height:calc(100vh - 2rem); overflow:auto; background:white; border:1px solid #c8d5e4; border-radius:6px; padding:.75rem }
        .site-menu input { box-sizing:border-box; width:100%; margin-bottom:.5rem; padding:.45rem }
        .site-menu ul { list-style:none; margin:0; padding:.2rem 0 .5rem }
        .site-menu summary { cursor:pointer; font-weight:bold; padding:.45rem }
        .site-menu a { display:block; padding:.3rem .6rem; color:#174c80; text-decoration:none; border-radius:3px }
        .site-menu a:hover,.site-menu a:focus-visible { text-decoration:underline }
        .site-menu a[aria-current=page] { background:#174c80; color:#fff }
        .site-pages { min-width:0; font-size:inherit }
        .site-pages > section { margin:0; padding:.75rem; background:white; border:1px solid #c8d5e4; border-radius:6px; overflow:auto }
        .site-pages > section > header { display:flex; align-items:center; justify-content:space-between; gap:1rem; margin-bottom:.75rem }
        .site-pages > section > header nav { display:flex; gap:.75rem; white-space:nowrap }
        .site-pages > section > header h1 { flex:1; margin:0; font-size:1.15rem }
        @media(max-width:700px){.site-layout{grid-template-columns:minmax(0,1fr);gap:.5rem;padding:.5rem}.site-menu{position:static;max-height:25vh}}
        @media print {.site-layout{display:block;padding:0}.site-menu,.site-pages > section > header nav{display:none}.site-pages > section{overflow:visible;border:none;break-before:auto;break-inside:auto}}
      </style></head><body class="ui-theme-nt report-site"><strong class="site-brand">${escapeHtml(title)}</strong>
      <div class="site-layout"><nav class="site-menu" aria-label="Reports"><input hidden type="search" aria-label="Find a report" placeholder="Find a report"><p hidden>No matching reports.</p>${menu}</nav><main class="site-pages export-doc">${pages}</main></div>
      <script>
        (() => {
          const pages = Array.from(document.querySelector('.site-pages').children);
          const menu = document.querySelector('.site-menu');
          const links = Array.from(menu.querySelectorAll('a'));
          const search = menu.querySelector('input');
          const groups = Array.from(menu.querySelectorAll('details'));
          const initialOpen = groups.map(group => group.open);
          function filterMenu() {
            const query = search.value.trim().toLowerCase();
            for (const link of links) link.parentElement.hidden = !link.textContent.toLowerCase().includes(query);
            groups.forEach((group, i) => {
              group.hidden = !group.querySelector('li:not([hidden])');
              group.open = query ? !group.hidden : initialOpen[i] || !!group.querySelector('[aria-current]');
            });
            menu.querySelector('p').hidden = groups.some(group => !group.hidden);
          }
          search.hidden = links.length < 2;
          search.addEventListener('input', filterMenu);
          function showReport() {
            const requested = location.hash.slice(1);
            const page = pages.find(item => item.id === requested) || pages[0];
            if (!page) return;
            for (const item of pages) item.hidden = item !== page;
            for (const link of links) {
              if (link.hash.slice(1) === page.id) {
                link.setAttribute('aria-current', 'page');
                link.closest('details').open = true;
              } else link.removeAttribute('aria-current');
            }
            if (search.value) {
              search.value = '';
              filterMenu();
            }
            if (requested) page.focus({preventScroll:true});
            window.scrollTo(0, 0);
          }
          window.addEventListener('hashchange', showReport);
          showReport();
        })();
      </script></body></html>`;
  }

  async function exportHtmlFile(reportIds) {
    const state = getStateSafe();
    if (!state.qsoData) return;
    const styleText = await getStyleText();
    const html = buildReportSite(resolveExportReports(reportIds), styleText);
    const blob = new Blob([html], { type: 'text/html' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = buildExportFilename('html');
    a.click();
    URL.revokeObjectURL(url);
  }

  async function exportPdf(reportIds) {
    const state = getStateSafe();
    if (!state.qsoData) return;
    const styleText = await getStyleText();
    const body = `<div class="export-doc">${buildExportHtmlSections(resolveExportReports(reportIds))}</div>`;
    const html = `<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"><title>SH6 Export</title><style>${styleText}</style></head><body>${body}</body></html>`;
    const win = window.open('', '_blank');
    if (!win) return;
    win.document.open();
    win.document.write(html);
    win.document.close();
    win.document.title = buildExportFilename('pdf').replace(/\.pdf$/, '');
    const triggerPrint = () => {
      win.focus();
      win.print();
    };
    win.addEventListener('load', () => {
      const fonts = win.document.fonts;
      if (fonts && typeof fonts.ready?.then === 'function') {
        fonts.ready.then(() => setTimeout(triggerPrint, 0));
      } else {
        setTimeout(triggerPrint, 0);
      }
    });
  }

  function openExportDialog(type) {
    const state = getStateSafe();
    if (!state.qsoData) return;
    const existing = document.getElementById('exportDialog');
    if (existing) existing.remove();
    const reportOptions = resolveExportReports().map((r) => `
      <label class="export-option">
        <input type="checkbox" data-report-id="${escapeAttr(r.id)}" checked>
        <span>${escapeHtml(r.title)}</span>
      </label>
    `).join('');
    const overlay = document.createElement('div');
    overlay.id = 'exportDialog';
    overlay.className = 'export-dialog-overlay no-print';
    overlay.innerHTML = `
      <div class="export-dialog">
        <div class="export-dialog-head">
          <strong>Export ${type === 'pdf' ? 'PDF' : 'HTML'}</strong>
        </div>
        <p>Select sections to include.</p>
        <div class="export-dialog-actions">
          <button type="button" id="exportSelectAll">Select all</button>
          <button type="button" id="exportSelectNone">Select none</button>
          <button type="button" id="exportCurrent">Current report only</button>
        </div>
        <div class="export-dialog-list">
          ${reportOptions}
        </div>
        <div class="export-dialog-footer">
          <button type="button" id="exportDoIt">Export selected</button>
          <button type="button" id="exportCancel">Cancel</button>
        </div>
      </div>
    `;
    document.body.appendChild(overlay);
    const getChecks = () => Array.from(overlay.querySelectorAll('input[type="checkbox"][data-report-id]'));
    const setAll = (checked) => getChecks().forEach((cb) => { cb.checked = checked; });
    const close = () => overlay.remove();
    const exportSelected = (reportIds) => {
      const compareSlots = getActiveCompareSlots?.() || [];
      const logParams = {};
      compareSlots.forEach((entry) => {
        logParams[`log_${entry.id.toLowerCase()}`] = entry.slot?.derived?.contestMeta?.stationCallsign || '';
      });
      trackEvent?.(type === 'pdf' ? 'download_pdf' : 'download_html', {
        ...logParams,
        compare: state.compareEnabled ? 'yes' : 'no',
        compare_count: state.compareCount || 1
      });
      if (type === 'pdf') {
        exportPdf(reportIds);
      } else {
        exportHtmlFile(reportIds);
      }
      close();
    };
    overlay.addEventListener('click', (evt) => {
      if (evt.target === overlay) close();
    });
    const selectAllBtn = overlay.querySelector('#exportSelectAll');
    const selectNoneBtn = overlay.querySelector('#exportSelectNone');
    const exportCurrentBtn = overlay.querySelector('#exportCurrent');
    const exportBtn = overlay.querySelector('#exportDoIt');
    const cancelBtn = overlay.querySelector('#exportCancel');
    if (selectAllBtn) selectAllBtn.addEventListener('click', () => setAll(true));
    if (selectNoneBtn) selectNoneBtn.addEventListener('click', () => setAll(false));
    if (exportCurrentBtn) {
      exportCurrentBtn.addEventListener('click', () => {
        const reports = getReportsSafe();
        const report = reports[state.activeIndex];
        if (!report) return;
        if (!canExport(report.id)) {
          window.alert('The current view cannot be exported. Please select sections manually.');
          return;
        }
        exportSelected([report.id]);
      });
    }
    if (exportBtn) {
      exportBtn.addEventListener('click', () => {
        const selected = getChecks().filter((cb) => cb.checked).map((cb) => cb.dataset.reportId);
        if (!selected.length) {
          window.alert('Select at least one section to export.');
          return;
        }
        exportSelected(selected);
      });
    }
    if (cancelBtn) cancelBtn.addEventListener('click', close);
  }

  return {
    buildExportFilename,
    buildExportFilenameForSlot,
    exportCbrForSlot,
    openExportDialog,
    renderLogExport,
    renderReportExport
  };
}
