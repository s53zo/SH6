export function createRetainedReportRuntime(deps = {}) {
  const {
    escapeAttr,
    getDom,
    getCurrentReportId,
    isRetainedReport,
    loadVirtualTableModule,
    renderRetainedReportContent,
    bindReportInteractions,
    renderCurrentReportWithLoading
  } = deps;

  const virtualTableControllers = new Map();
  const retainedReportModels = Object.create(null);
  let staticVirtualTableRenderDepth = 0;

  function escapeAttrSafe(value) {
    if (typeof escapeAttr === 'function') return escapeAttr(value);
    return String(value == null ? '' : value).replace(/[&<>"']/g, (ch) => {
      switch (ch) {
        case '&': return '&amp;';
        case '<': return '&lt;';
        case '>': return '&gt;';
        case '"': return '&quot;';
        case "'": return '&#39;';
        default: return ch;
      }
    });
  }

  function getViewContainer() {
    const dom = typeof getDom === 'function' ? getDom() : null;
    return dom?.viewContainer || null;
  }

  function destroyVirtualTableControllers() {
    virtualTableControllers.forEach((controller) => {
      try {
        controller.destroy();
      } catch (err) {
        /* ignore teardown failures */
      }
    });
    virtualTableControllers.clear();
  }

  function setRetainedReportModel(reportId, model) {
    retainedReportModels[String(reportId || '')] = model || null;
  }

  function renderRetainedReportShell(reportId, html) {
    const key = String(reportId || '').split('::')[0];
    return `<div class="retained-report-root" data-retained-root="${escapeAttrSafe(key)}">${html}</div>`;
  }

  function renderStaticBody({ rows, renderRow, emptyHtml }) {
    if (!rows.length) return sanitizeTableHtml(emptyHtml);
    return sanitizeTableHtml((renderRow ? rows.map(renderRow) : rows).join(''));
  }

  function sanitizeTableHtml(html) {
    const template = document.createElement('template');
    template.innerHTML = String(html || '');
    template.content.querySelectorAll('script,iframe,object,embed,link,meta,base,style').forEach((node) => node.remove());
    template.content.querySelectorAll('*').forEach((node) => {
      Array.from(node.attributes || []).forEach((attr) => {
        const name = attr.name.toLowerCase();
        const value = String(attr.value || '').replace(/[\u0000-\u001F\u007F\s]+/g, '').toLowerCase();
        const unsafeUrl = value.startsWith('javascript:')
          || value.startsWith('vbscript:')
          || value.startsWith('data:');
        const unsafeStyle = /(?:expression\s*\(|url\s*\(|javascript:|vbscript:|data:text\/html)/i.test(attr.value || '');
        if (name.startsWith('on') || name === 'srcdoc') {
          node.removeAttribute(attr.name);
        } else if ((name === 'href' || name === 'src' || name === 'srcset' || name === 'xlink:href' || name === 'action' || name === 'formaction') && unsafeUrl) {
          node.removeAttribute(attr.name);
        } else if (name === 'style' && unsafeStyle) {
          node.removeAttribute(attr.name);
        }
      });
    });
    return template.innerHTML;
  }

  function withStaticVirtualTableRender(fn) {
    staticVirtualTableRenderDepth += 1;
    try {
      return fn();
    } finally {
      staticVirtualTableRenderDepth = Math.max(0, staticVirtualTableRenderDepth - 1);
    }
  }

  function renderRetainedVirtualTable(reportId, options = {}) {
    const key = String(reportId || '').split('::')[0];
    const tableKey = options.slotId ? `${key}::${options.slotId}` : key;
    const renderRow = typeof options.renderRow === 'function' ? options.renderRow : null;
    const rows = Array.isArray(options.rows) ? options.rows : [];
    const columnCount = Math.max(1, Number(options.columnCount) || 1);
    const emptyHtml = options.emptyHtml == null ? '' : String(options.emptyHtml);
    const source = options.sourceKey ? ` data-source-key="${escapeAttrSafe(options.sourceKey)}"` : '';
    const tableClass = options.tableClass || 'mtc';
    const tableStyle = options.tableStyle || 'margin-top:5px;margin-bottom:10px;text-align:right;';
    const colgroup = sanitizeTableHtml(options.colgroupHtml || '');
    const header = sanitizeTableHtml(options.headerHtml || '');
    const footer = sanitizeTableHtml(options.footerHtml ? `<tfoot>${options.footerHtml}</tfoot>` : '');
    if (staticVirtualTableRenderDepth > 0) {
      const body = renderStaticBody({ rows, renderRow, emptyHtml });
      return `
        <table class="${escapeAttrSafe(tableClass)}"${source} style="${escapeAttrSafe(tableStyle)}">
          ${colgroup}
          ${header}
          <tbody>${body}</tbody>
          ${footer}
        </table>
      `;
    }
    setRetainedReportModel(tableKey, {
      rows,
      renderRow,
      sortColumns: options.sortColumns,
      // Background refreshes can replace a report while the user is sorting it.
      sort: retainedReportModels[tableKey]?.sort,
      slotId: options.slotId,
      rowHeight: Math.max(20, Number(options.rowHeight) || 28),
      overscan: Math.max(4, Number(options.overscan) || 10),
      colspan: columnCount,
      emptyHtml
    });
    return `
      <div class="virtual-table-shell" data-virtual-table="${escapeAttrSafe(tableKey)}">
        <table class="${escapeAttrSafe(tableClass)}"${source} style="${escapeAttrSafe(tableStyle)}">
          ${colgroup}
          ${header}
          <tbody data-virtual-body="${escapeAttrSafe(tableKey)}"></tbody>
          ${footer}
        </table>
      </div>
    `;
  }

  function bindVirtualTable(reportId) {
    const key = String(reportId || '').split('::')[0];
    const viewContainer = getViewContainer();
    if (!(viewContainer instanceof HTMLElement)) return Promise.resolve();
    const shells = [...viewContainer.querySelectorAll('[data-virtual-table]')].filter(shell => {
      const tableKey = shell.dataset.virtualTable;
      return tableKey === key || tableKey.startsWith(`${key}::`);
    });
    // Rendering precedes teardown, so only discard absent models after mounting the new HTML.
    const activeKeys = new Set(shells.map(shell => shell.dataset.virtualTable));
    for (const id of Object.keys(retainedReportModels)) {
      if (!activeKeys.has(id)) delete retainedReportModels[id];
    }
    return Promise.all(shells.map(shell => bindTableShell(shell, viewContainer)));
  }

  function bindModelSort(shell, model, controller) {
    if (!model.sortColumns || model.rows.length < 2) return;
    const headers = shell.querySelectorAll('th');
    headers.forEach((header, column) => {
      const getValue = model.sortColumns[column];
      if (!getValue) return;
      const label = header.textContent.trim();
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'sort-link';
      button.setAttribute('aria-label', `Sort by ${label === '#' ? 'row number' : label}${model.slotId ? ' in Log ' + model.slotId : ''}`);
      button.textContent = label;
      const indicator = document.createElement('span');
      indicator.className = 'sort-indicator';
      button.append(indicator);
      header.classList.add('sortable');
      header.replaceChildren(button);
      const sort = ascending => {
        model.sort = { label, ascending };
        headers.forEach(cell => {
          cell.removeAttribute('aria-sort');
          cell.classList.remove('sorted-asc', 'sorted-desc');
        });
        header.setAttribute('aria-sort', ascending ? 'ascending' : 'descending');
        header.classList.add(ascending ? 'sorted-asc' : 'sorted-desc');
        // Compare raw counts, including blank bands as zero, before windowing.
        const sorted = model.rows.slice().sort((a, b) => {
          const left = getValue(a);
          const right = getValue(b);
          const result = typeof left === 'number' ? left - right : left.localeCompare(right);
          return ascending ? result : -result;
        });
        shell.scrollTop = 0;
        controller.update({ rows: sorted });
      };
      button.addEventListener('click', () => sort(header.getAttribute('aria-sort') !== 'ascending'));
      if (model.sort?.label === label) sort(model.sort.ascending);
    });
  }

  function bindTableShell(shell, viewContainer) {
    const key = shell.dataset.virtualTable;
    const tbody = shell.querySelector('[data-virtual-body]');
    const model = retainedReportModels[key];
    if (!(shell instanceof HTMLElement) || !(tbody instanceof HTMLElement) || !model || !Array.isArray(model.rows)) {
      return Promise.resolve();
    }
    return Promise.resolve(loadVirtualTableModule?.())
      .then((mod) => {
        if (!viewContainer.contains(shell) || retainedReportModels[key] !== model) return;
        if (!mod?.createVirtualTableController) throw new Error('Virtual table controller unavailable');
        const existing = virtualTableControllers.get(key);
        if (existing) {
          existing.destroy();
          virtualTableControllers.delete(key);
        }
        const controller = mod.createVirtualTableController({
          scrollEl: shell,
          tbody,
          rows: model.rows,
          renderRow: model.renderRow,
          rowHeight: model.rowHeight,
          overscan: model.overscan,
          colspan: model.colspan,
          emptyHtml: model.emptyHtml
        });
        virtualTableControllers.set(key, controller);
        bindModelSort(shell, model, controller);
      })
      .catch(() => {
        if (viewContainer.contains(shell) && retainedReportModels[key] === model) {
          tbody.innerHTML = renderStaticBody(model);
        }
      });
  }

  function refreshCurrentReportView(reportId = getCurrentReportId?.() || '') {
    const key = String(reportId || '').split('::')[0];
    const currentReportId = String(getCurrentReportId?.() || '').split('::')[0];
    const viewContainer = getViewContainer();
    if (!isRetainedReport?.(key) || currentReportId !== key || !(viewContainer instanceof HTMLElement)) {
      renderCurrentReportWithLoading?.();
      return;
    }
    const root = viewContainer.querySelector(`[data-retained-root="${escapeAttrSafe(key)}"]`);
    if (!(root instanceof HTMLElement)) {
      renderCurrentReportWithLoading?.();
      return;
    }
    destroyVirtualTableControllers();
    root.innerHTML = renderRetainedReportContent?.(key) || '';
    bindReportInteractions?.(key);
  }

  return {
    bindVirtualTable,
    destroyVirtualTableControllers,
    refreshCurrentReportView,
    renderRetainedReportShell,
    renderRetainedVirtualTable,
    setRetainedReportModel,
    withStaticVirtualTableRender
  };
}
