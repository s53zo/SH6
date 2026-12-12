const DEFAULT_ROW_HEIGHT = 28;
const DEFAULT_OVERSCAN = 6;
const MIN_ROW_HEIGHT = 16;

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function toFiniteNumber(value, fallback) {
  const next = Number(value);
  return Number.isFinite(next) ? next : fallback;
}

function toPositiveInteger(value, fallback, min = 1) {
  return Math.max(min, Math.round(toFiniteNumber(value, fallback)));
}

function isElement(value) {
  return value && value.nodeType === 1;
}

function isNode(value) {
  return value && typeof value.nodeType === 'number';
}

const BLOCKED_HTML_TAGS = new Set([
  'script',
  'iframe',
  'object',
  'embed',
  'link',
  'meta',
  'base',
  'style'
]);

function isUnsafeUrl(value) {
  const normalized = String(value || '').replace(/[\u0000-\u001F\u007F\s]+/g, '').toLowerCase();
  return normalized.startsWith('javascript:')
    || normalized.startsWith('vbscript:')
    || normalized.startsWith('data:');
}

function isUnsafeStyle(value) {
  return /(?:expression\s*\(|url\s*\(|javascript:|vbscript:|data:text\/html)/i.test(String(value || ''));
}

export function sanitizeTableHtmlFragment(fragment) {
  if (!fragment || typeof fragment.querySelectorAll !== 'function') return fragment;
  fragment.querySelectorAll(Array.from(BLOCKED_HTML_TAGS).join(',')).forEach((node) => node.remove());
  fragment.querySelectorAll('*').forEach((node) => {
    Array.from(node.attributes || []).forEach((attr) => {
      const name = attr.name.toLowerCase();
      const value = attr.value;
      if (name.startsWith('on') || name === 'srcdoc') {
        node.removeAttribute(attr.name);
        return;
      }
      if ((name === 'href' || name === 'src' || name === 'srcset' || name === 'xlink:href' || name === 'action' || name === 'formaction') && isUnsafeUrl(value)) {
        node.removeAttribute(attr.name);
        return;
      }
      if (name === 'style' && isUnsafeStyle(value)) {
        node.removeAttribute(attr.name);
      }
    });
  });
  return fragment;
}

function normalizeRenderer(renderRow) {
  if (typeof renderRow === 'function') return renderRow;
  return (row) => row;
}

function normalizeAlign(align) {
  return align === 'auto' || align === 'center' || align === 'end' ? align : 'start';
}

function createSpacerRow(documentRef, height, columnCount) {
  const safeHeight = Math.max(0, Math.round(height));
  if (!safeHeight) return null;
  const safeColumns = Math.max(1, Math.round(columnCount || 1));

  const row = documentRef.createElement('tr');
  row.className = 'virtual-spacer-row';
  row.setAttribute('aria-hidden', 'true');

  const cell = documentRef.createElement('td');
  cell.colSpan = safeColumns;
  cell.style.padding = '0';
  cell.style.border = '0';
  cell.style.height = `${safeHeight}px`;

  const block = documentRef.createElement('div');
  block.style.height = `${safeHeight}px`;
  cell.append(block);
  row.append(cell);
  return row;
}

function appendRenderedRow(target, output, documentRef, fallbackColumnCount) {
  if (output == null || output === false) return;

  if (Array.isArray(output)) {
    output.forEach((item) => appendRenderedRow(target, item, documentRef, fallbackColumnCount));
    return;
  }

  if (isNode(output)) {
    target.append(output);
    return;
  }

  if (typeof output === 'string') {
    const template = documentRef.createElement('template');
    template.innerHTML = output;
    sanitizeTableHtmlFragment(template.content);
    target.append(template.content);
    return;
  }

  const row = documentRef.createElement('tr');
  const cell = documentRef.createElement('td');
  cell.colSpan = Math.max(1, Math.round(fallbackColumnCount || 1));
  cell.textContent = String(output);
  row.append(cell);
  target.append(row);
}

// Keep the fixed-height fast path until a cell wraps. Store only the extra
// height of measured rows so scrolling never has to mount offscreen records.
function createRowLayout(state) {
  const extras = new Map();

  function offset(index) {
    let top = index * state.rowHeight;
    for (const [row, extra] of extras) {
      if (row < index) top += extra;
    }
    return top;
  }

  function indexAt(top) {
    if (!extras.size) return Math.floor(top / state.rowHeight);
    let low = 0;
    let high = state.rows.length;
    while (low < high) {
      const mid = Math.floor((low + high) / 2);
      if (offset(mid + 1) <= top) low = mid + 1;
      else high = mid;
    }
    return low;
  }

  function measure(rows, start) {
    for (const row of rows) {
      if (row.classList.contains('virtual-spacer-row')) continue;
      const extra = row.getBoundingClientRect().height - state.rowHeight;
      if (extra > 0) extras.set(start, extra);
      else extras.delete(start);
      start++;
    }
  }

  return { offset, indexAt, measure, reset: () => extras.clear() };
}

function resolveRange(scrollTop, viewportHeight, layout, totalRows, overscan) {
  if (!totalRows) {
    return {
      start: 0,
      end: 0,
      visibleStart: 0,
      visibleEnd: 0,
      topHeight: 0,
      bottomHeight: 0
    };
  }

  const maxIndex = totalRows - 1;
  const visibleStart = clamp(layout.indexAt(Math.max(0, scrollTop)), 0, maxIndex);
  const visibleEnd = clamp(layout.indexAt(scrollTop + viewportHeight - 1) + 1, visibleStart + 1, totalRows);
  const start = clamp(visibleStart - overscan, 0, maxIndex);
  const end = clamp(visibleEnd + overscan, start + 1, totalRows);

  return {
    start,
    end,
    visibleStart,
    visibleEnd,
    topHeight: layout.offset(start),
    bottomHeight: layout.offset(totalRows) - layout.offset(end)
  };
}

function applyTableMetrics(tableBody, totalRows) {
  const table = tableBody.closest('table');
  if (!table) return 0;
  // A bare header <tr> can be wrapped in an implicit tbody by the browser.
  const header = table.tHead || table.tBodies[0];
  const leadingRows = header && header !== tableBody ? header.rows.length : 0;
  table.setAttribute('aria-rowcount', String(leadingRows + totalRows + (table.tFoot?.rows.length || 0)));
  return leadingRows;
}

function createNormalizedState(config) {
  const rows = Array.isArray(config.rows) ? config.rows.slice() : [];
  return {
    rows,
    rowHeight: Math.max(MIN_ROW_HEIGHT, toFiniteNumber(config.rowHeight, DEFAULT_ROW_HEIGHT)),
    overscan: toPositiveInteger(config.overscan, DEFAULT_OVERSCAN),
    columnCount: toPositiveInteger(config.columnCount, 1),
    renderRow: normalizeRenderer(config.renderRow),
    emptyHtml: config.emptyHtml == null ? '' : String(config.emptyHtml),
    onRangeChange: typeof config.onRangeChange === 'function' ? config.onRangeChange : null
  };
}

export function mountVirtualTable(config = {}) {
  const scrollHost = config.scrollHost;
  const tableBody = config.tableBody;

  if (!isElement(scrollHost)) {
    throw new Error('mountVirtualTable requires a scrollHost element.');
  }
  if (!isElement(tableBody)) {
    throw new Error('mountVirtualTable requires a tableBody element.');
  }

  const documentRef = tableBody.ownerDocument || document;
  const state = createNormalizedState(config);
  let destroyed = false;
  let rafId = 0;
  let lastRenderKey = '';
  const layout = createRowLayout(state);
  let measuredWidth = 0;
  let lastRange = resolveRange(0, 0, layout, state.rows.length, state.overscan);
  let resizeObserver = null;

  function emitRangeChange(range) {
    if (typeof state.onRangeChange === 'function') {
      state.onRangeChange({
        start: range.start,
        end: range.end,
        visibleStart: range.visibleStart,
        visibleEnd: range.visibleEnd,
        totalRows: state.rows.length,
        rowHeight: state.rowHeight,
        overscan: state.overscan
      });
    }
  }

  function renderRows(range, leadingRows) {
    const fragment = documentRef.createDocumentFragment();
    const topSpacer = createSpacerRow(documentRef, range.topHeight, state.columnCount);
    const bottomSpacer = createSpacerRow(documentRef, range.bottomHeight, state.columnCount);

    if (topSpacer) fragment.append(topSpacer);

    for (let index = range.start; index < range.end; index += 1) {
      appendRenderedRow(
        fragment,
        state.renderRow(state.rows[index], index, state.rows),
        documentRef,
        state.columnCount
      );
    }

    if (bottomSpacer) fragment.append(bottomSpacer);

    const active = documentRef.activeElement;
    const focusedCell = tableBody.contains(active) ? active.closest('td') : null;
    const focusedRow = focusedCell?.parentElement?.getAttribute('aria-rowindex');
    const controlIndex = focusedCell ? [...focusedCell.querySelectorAll('a, button')].indexOf(active) : -1;
    tableBody.replaceChildren(fragment);
    // Spacer arithmetic assumes this minimum height. Compact theme cells must
    // not shrink real rows below it, leaving unrendered gaps in the viewport.
    let rowIndex = leadingRows + range.start;
    Array.from(tableBody.children).forEach((row) => {
      if (!row.classList.contains('virtual-spacer-row')) {
        row.setAttribute('aria-rowindex', String(++rowIndex));
        row.style.height = `${state.rowHeight}px`;
      }
    });
    layout.measure(tableBody.children, range.start);
    if (focusedRow && controlIndex >= 0) {
      const row = tableBody.querySelector(`tr[aria-rowindex="${focusedRow}"]`);
      const replacement = row?.cells[focusedCell.cellIndex]?.querySelectorAll('a, button')[controlIndex];
      if (replacement) {
        replacement.focus({ preventScroll: true });
      } else {
        // A newly visible row is a better Tab starting point than the page header.
        const firstVisible = leadingRows + range.visibleStart + 1;
        tableBody.querySelector(`tr[aria-rowindex="${firstVisible}"] a, tr[aria-rowindex="${firstVisible}"] button`)?.focus({ preventScroll: true });
      }
    }
  }

  function render(force = false) {
    if (destroyed) return;

    const totalRows = state.rows.length;
    const leadingRows = applyTableMetrics(tableBody, totalRows);

    if (!totalRows) {
      const emptyKey = `empty:${state.emptyHtml}`;
      if (force || lastRenderKey !== emptyKey) {
        if (state.emptyHtml) {
          const template = documentRef.createElement('template');
          template.innerHTML = state.emptyHtml;
          sanitizeTableHtmlFragment(template.content);
          tableBody.replaceChildren(template.content);
        } else {
          tableBody.replaceChildren();
        }
        lastRenderKey = emptyKey;
        lastRange = resolveRange(0, 0, layout, 0, state.overscan);
        emitRangeChange(lastRange);
      }
      return;
    }

    if (scrollHost.clientWidth !== measuredWidth) {
      measuredWidth = scrollHost.clientWidth;
      layout.reset();
    }
    const nextRange = resolveRange(
      scrollHost.scrollTop,
      Math.max(scrollHost.clientHeight || 0, state.rowHeight),
      layout,
      totalRows,
      state.overscan
    );
    const nextKey = [
      nextRange.start,
      nextRange.end,
      nextRange.visibleStart,
      nextRange.visibleEnd,
      totalRows,
      state.rowHeight,
      state.columnCount
    ].join(':');

    if (!force && nextKey === lastRenderKey) return;

    // Mounting wrapped rows at the end can extend the estimated scroll area.
    const atBottom = nextRange.end === totalRows && scrollHost.scrollTop > 0
      && scrollHost.scrollTop + scrollHost.clientHeight >= scrollHost.scrollHeight - 1;
    renderRows(nextRange, leadingRows);
    if (atBottom) scrollHost.scrollTop = scrollHost.scrollHeight;
    lastRenderKey = nextKey;
    lastRange = nextRange;
    emitRangeChange(nextRange);
  }

  function scheduleRender(force = false) {
    if (destroyed) return;
    if (force) lastRenderKey = '';
    if (rafId) cancelAnimationFrame(rafId);
    rafId = requestAnimationFrame(() => {
      rafId = 0;
      render(force);
    });
  }

  function onScroll() {
    scheduleRender(false);
  }

  scrollHost.addEventListener('scroll', onScroll, { passive: true });

  if (typeof ResizeObserver === 'function') {
    resizeObserver = new ResizeObserver(() => scheduleRender(true));
    resizeObserver.observe(scrollHost);
  } else {
    window.addEventListener('resize', onScroll);
  }

  render(true);

  return {
    update(next = {}) {
      if (destroyed) return;
      layout.reset();
      if (Array.isArray(next.rows)) state.rows = next.rows.slice();
      if (next.rowHeight != null) {
        state.rowHeight = Math.max(MIN_ROW_HEIGHT, toFiniteNumber(next.rowHeight, state.rowHeight));
      }
      if (next.overscan != null) {
        state.overscan = toPositiveInteger(next.overscan, state.overscan);
      }
      if (next.columnCount != null || next.colspan != null) {
        state.columnCount = toPositiveInteger(
          next.columnCount != null ? next.columnCount : next.colspan,
          state.columnCount
        );
      }
      if (next.renderRow != null || next.rowRenderer != null) {
        state.renderRow = normalizeRenderer(
          next.renderRow != null ? next.renderRow : next.rowRenderer
        );
      }
      if (next.emptyHtml != null) {
        state.emptyHtml = String(next.emptyHtml);
      }
      if (next.onRangeChange != null) {
        state.onRangeChange = typeof next.onRangeChange === 'function' ? next.onRangeChange : null;
      }
      scheduleRender(true);
    },
    refresh() {
      if (destroyed) return;
      scheduleRender(true);
    },
    getState() {
      return {
        rows: state.rows.slice(),
        rowHeight: state.rowHeight,
        overscan: state.overscan,
        columnCount: state.columnCount,
        range: { ...lastRange }
      };
    },
    scrollToIndex(index = 0, options = {}) {
      if (destroyed || !state.rows.length) return;

      const safeIndex = clamp(
        Math.round(toFiniteNumber(index, 0)),
        0,
        Math.max(0, state.rows.length - 1)
      );
      const align = normalizeAlign(typeof options === 'string' ? options : options.align);
      const viewportHeight = Math.max(scrollHost.clientHeight || 0, state.rowHeight);
      const rowTop = layout.offset(safeIndex);
      const rowBottom = layout.offset(safeIndex + 1);
      const viewportTop = scrollHost.scrollTop;
      const viewportBottom = viewportTop + viewportHeight;
      let nextTop = rowTop;

      if (align === 'center') {
        nextTop = Math.max(0, rowTop - Math.floor((viewportHeight - (rowBottom - rowTop)) / 2));
      } else if (align === 'end') {
        nextTop = Math.max(0, rowBottom - viewportHeight);
      } else if (align === 'auto') {
        if (rowTop >= viewportTop && rowBottom <= viewportBottom) return;
        nextTop = rowTop < viewportTop ? rowTop : Math.max(0, rowBottom - viewportHeight);
      }

      scrollHost.scrollTop = nextTop;
      scheduleRender(true);
    },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      if (rafId) cancelAnimationFrame(rafId);
      scrollHost.removeEventListener('scroll', onScroll);
      if (resizeObserver) {
        resizeObserver.disconnect();
      } else {
        window.removeEventListener('resize', onScroll);
      }
    }
  };
}

export function createVirtualTableController(config = {}) {
  return mountVirtualTable({
    scrollHost: config.scrollEl || config.scrollHost,
    tableBody: config.tbody || config.tableBody,
    rows: config.rows,
    rowHeight: config.rowHeight,
    overscan: config.overscan,
    columnCount: config.colspan || config.columnCount,
    renderRow: config.renderRow || config.rowRenderer,
    emptyHtml: config.emptyHtml,
    onRangeChange: config.onRangeChange
  });
}
