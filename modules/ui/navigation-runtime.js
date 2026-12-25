export function createNavigationRuntime(deps = {}) {
  const {
    getDom,
    getState,
    getReports,
    navSections,
    navSectionByReport,
    trackEvent,
    renderReport,
    bindReportInteractions,
    destroyVirtualTableControllers,
    renderRetainedReportContent,
    isRetainedReport,
    escapeAttr,
    trackRenderPerf,
    trackReportReady,
    renderMapView,
    scheduleAutosaveSession,
    shouldPeriodFilterReport,
    updatePeriodRibbon,
    analysisModeDxer
  } = deps;

  let navStickyBottomBound = false;
  let navSearchBound = false;
  let renderSeq = 0;
  let pendingMultiplierFocus = null;
  let pendingCompareFocus = null;
  let renderedReportId = null;

  function escapeHtmlSafe(value) {
    return String(value == null ? '' : value)
      .replaceAll('&', '&amp;')
      .replaceAll('<', '&lt;')
      .replaceAll('>', '&gt;')
      .replaceAll('"', '&quot;')
      .replaceAll("'", '&#39;');
  }

  function getDomSafe() {
    return getDom?.() || {};
  }

  function getStateSafe() {
    return getState?.() || {};
  }

  function getReportsSafe() {
    return Array.isArray(getReports?.()) ? getReports() : [];
  }

  function escapeAttrSafe(value) {
    if (typeof escapeAttr === 'function') return escapeAttr(value);
    return String(value == null ? '' : value);
  }

  function buildNavSearchText(report, title) {
    const parts = [String(title || '').trim()];
    const synonyms = {
      log: 'contacts qso grid', countries: 'dxcc entities geography', rates: 'peak speed qso per hour',
      breaks: 'operating time off time', multipliers: 'mults worked credits',
      multiplier_opportunities: 'missed mults', operators: 'ops activity', rbn_spots: 'reverse beacon network signals',
      competitor_coach: 'rivals advice', spots: 'cluster', main: 'dashboard overview'
    };
    parts.push(report?.id?.replaceAll('_',' ') || '', synonyms[report?.id] || '');
    const recommendation = report?.menuRecommendation || null;
    if (recommendation?.label) parts.push(String(recommendation.label || '').trim());
    return parts.filter(Boolean).join(' ').trim().toLowerCase();
  }

  function appendNavItemContent(node, report, title) {
    if (!(node instanceof HTMLElement)) return;
    node.textContent = '';
    const body = document.createElement('span');
    body.className = 'nav-item-body';

    const label = document.createElement('span');
    label.className = 'nav-item-label';
    label.textContent = title;
    body.appendChild(label);

    const recommendation = report?.menuRecommendation || null;
    if (recommendation?.href) {
      const link = document.createElement('a');
      link.className = 'nav-item-recommendation';
      link.href = String(recommendation.href || '').trim();
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      link.textContent = String(recommendation.label || 'Recommended').trim() || 'Recommended';
      link.addEventListener('click', (evt) => {
        evt.stopPropagation();
      });
      link.addEventListener('keydown', (evt) => {
        evt.stopPropagation();
      });
      body.appendChild(link);
    }

    node.appendChild(body);
  }

  function bindNavStickyBottom() {
    const dom = getDomSafe();
    if (navStickyBottomBound || !dom.navList) return;
    navStickyBottomBound = true;
    const scrollEl = dom.navList;
    const bottomThresholdPx = 10;
    let shouldStick = false;

    const isNearBottom = () => {
      const remaining = scrollEl.scrollHeight - (scrollEl.scrollTop + scrollEl.clientHeight);
      return remaining <= bottomThresholdPx;
    };

    scrollEl.addEventListener('click', (evt) => {
      const target = evt.target instanceof Element ? evt.target : null;
      if (!target) return;
      const summary = target.closest('summary');
      if (!summary || !scrollEl.contains(summary)) return;
      shouldStick = isNearBottom();
    }, true);

    scrollEl.addEventListener('toggle', (evt) => {
      const details = evt.target;
      if (!(details instanceof HTMLDetailsElement)) return;
      if (!scrollEl.contains(details)) return;
      if (!details.open) return;
      if (!shouldStick) return;
      requestAnimationFrame(() => {
        scrollEl.scrollTop = scrollEl.scrollHeight;
        shouldStick = false;
      });
    }, true);
  }

  function applyNavSearchFilter(rawTerm = '') {
    const dom = getDomSafe();
    const state = getStateSafe();
    if (!dom.navList) return;
    const rawValue = String(rawTerm || '').trim();
    const term = rawValue.toLowerCase();
    state.navSearch = term;
    const navNodes = Array.from(dom.navList.querySelectorAll('[data-index], [data-nav-action]'));
    navNodes.forEach((el) => {
      const text = String(el.dataset.searchText || el.textContent || '').trim().toLowerCase();
      const visible = !term || term.split(/\s+/).every(word => text.includes(word));
      el.classList.toggle('nav-hidden', !visible);
    });

    const groups = Array.from(dom.navList.querySelectorAll('.nav-group'));
    groups.forEach((details) => {
      const visibleChildren = details.querySelectorAll('[data-index]:not(.nav-hidden)');
      const visible = visibleChildren.length > 0;
      details.classList.toggle('nav-hidden', !visible);
      if (term && visible) details.open = true;
    });

    const sectionItems = Array.from(dom.navList.querySelectorAll('.nav-section-item'));
    sectionItems.forEach((item) => {
      const visibleNodes = item.querySelectorAll('[data-index]:not(.nav-hidden), [data-nav-action]:not(.nav-hidden)');
      const visible = visibleNodes.length > 0;
      item.classList.toggle('nav-hidden', !visible);
      const sectionDetails = item.querySelector('.nav-section');
      if (sectionDetails && term && visible) sectionDetails.open = true;
    });

    if (dom.navSearchEmpty) {
      const finalVisibleCount = navNodes.filter((el) => !el.classList.contains('nav-hidden') && !el.closest('.nav-hidden')).length;
      const showEmpty = Boolean(term) && finalVisibleCount === 0;
      dom.navSearchEmpty.hidden = !showEmpty;
      dom.navSearchEmpty.setAttribute('aria-hidden', showEmpty ? 'false' : 'true');
      dom.navSearchEmpty.textContent = showEmpty
        ? `No reports match "${rawValue}". Try a shorter term or press Esc to clear.`
        : '';
    }
  }

  function setupNavSearch() {
    const dom = getDomSafe();
    const state = getStateSafe();
    if (!dom.navSearchInput || navSearchBound) return;
    navSearchBound = true;
    dom.navSearchInput.value = state.navSearch || '';
    dom.navSearchInput.addEventListener('input', () => {
      applyNavSearchFilter(dom.navSearchInput.value);
    });
    dom.navSearchInput.addEventListener('keydown', (evt) => {
      if (evt.key === 'Enter' && !evt.isComposing && dom.navSearchInput.value.trim()) {
        const first = dom.navList.querySelector('[data-index]:not(.nav-hidden)');
        if (first) { evt.preventDefault(); first.click(); }
        return;
      }
      if (evt.key !== 'Escape') return;
      evt.preventDefault();
      dom.navSearchInput.value = '';
      applyNavSearchFilter('');
    });
    document.addEventListener('keydown', (evt) => {
      if (evt.defaultPrevented) return;
      const target = evt.target instanceof HTMLElement ? evt.target : null;
      const inInput = target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable);
      if (inInput) return;
      if (evt.key === '/' || ((evt.ctrlKey || evt.metaKey) && evt.key.toLowerCase() === 'k')) {
        evt.preventDefault();
        if (document.body.classList.contains('studio') && !dom.navSearchInput.getClientRects().length) {
          document.body.classList.add('drawer-open');
        }
        dom.navSearchInput.focus();
        dom.navSearchInput.select();
      }
    });
  }

  function updateNavHighlight() {
    const dom = getDomSafe();
    const state = getStateSafe();
    if (!dom.navList) return;
    const items = dom.navList.querySelectorAll('[data-index]');
    const mapActive = !!state.mapViewActive;
    items.forEach((el) => {
      const isActive = !mapActive && Number(el.dataset.index) === state.activeIndex;
      el.classList.toggle('active', isActive);
      const base = el.dataset.baseClass;
      if (base) el.classList.add(base);
      el.classList.toggle('sli', isActive);
      if (isActive) el.setAttribute('aria-current', 'page');
      else el.removeAttribute('aria-current');
      if (isActive) {
        const details = el.closest('details');
        if (details && !el.classList.contains('nav-summary')) details.open = true;
      }
    });
  }

  function updatePrevNextButtons() {
    const dom = getDomSafe();
    const state = getStateSafe();
    const reports = getReportsSafe();
    if (dom.prevBtn) dom.prevBtn.disabled = state.activeIndex === 0;
    if (dom.nextBtn) dom.nextBtn.disabled = state.activeIndex === reports.length - 1;
  }

  function showLoadingState(message) {
    const dom = getDomSafe();
    if (!dom.viewContainer) return;
    document.body.classList.add('is-loading');
    dom.viewContainer.setAttribute('aria-busy', 'true');
    dom.viewContainer.innerHTML = `
      <div class="loading-state" role="status" aria-live="polite">
        <div class="loading-spinner"></div>
        <div class="loading-text">${message}</div>
      </div>
    `;
  }

  function clearLoadingState() {
    const dom = getDomSafe();
    document.body.classList.remove('is-loading');
    if (dom.viewContainer) dom.viewContainer.setAttribute('aria-busy', 'false');
  }

  function renderReportWithLoading(report) {
    const dom = getDomSafe();
    const state = getStateSafe();
    const compareFocused = renderedReportId === report?.id
      && dom.viewContainer?.contains(document.activeElement)
      && document.activeElement.closest('details.report-more[open]')
      && document.activeElement.matches('[data-compare-toggle], [data-compare-score-mode], [data-compare-range-action]')
      ? document.activeElement : null;
    if (compareFocused) {
      pendingCompareFocus = { reportId: report.id, identity: { ...compareFocused.dataset } };
    } else if (pendingCompareFocus?.reportId !== report?.id || document.activeElement !== document.body) {
      pendingCompareFocus = null;
    }
    const compareFocusIdentity = pendingCompareFocus?.identity;
    const focused = report?.id === 'multipliers' && dom.viewContainer?.contains(document.activeElement)
      && document.activeElement.matches('[data-mult-tradeoff], [data-mult-overview-setting], [data-mult-page-action], [data-mult-view]') ? document.activeElement : null;
    if (focused) {
      const identity = { ...focused.dataset };
      if (identity.multPageAction) delete identity.multPage;
      pendingMultiplierFocus = { identity, selection: typeof focused.selectionStart === 'number' ? [focused.selectionStart, focused.selectionEnd] : null };
    } else if (report?.id !== 'multipliers' || document.activeElement !== document.body) pendingMultiplierFocus = null;
    // A superseding render may see BODY because the preceding loading state
    // removed the control. Carry its identity until a render actually finishes.
    const focusIdentity = pendingMultiplierFocus?.identity;
    const selection = pendingMultiplierFocus?.selection;
    const seq = ++renderSeq;
    const title = report?.title || 'report';
    const reportStartedAt = (typeof performance !== 'undefined' && typeof performance.now === 'function')
      ? performance.now()
      : Date.now();
    showLoadingState(`Preparing ${title}...`);
    requestAnimationFrame(() => {
      setTimeout(() => {
        if (seq !== renderSeq) return;
        try {
          const startedAt = (typeof performance !== 'undefined' && typeof performance.now === 'function')
            ? performance.now()
            : Date.now();
          const html = renderReport?.(report) || '';
          const elapsedMs = (typeof performance !== 'undefined' && typeof performance.now === 'function')
            ? (performance.now() - startedAt)
            : (Date.now() - startedAt);
          trackRenderPerf?.(report?.id, elapsedMs, html?.length || 0);
          if (seq !== renderSeq) return;
          destroyVirtualTableControllers?.();
          const retainedKey = String(report?.id || '').split('::')[0];
          const retainedRoot = isRetainedReport?.(retainedKey) && dom.viewContainer instanceof HTMLElement
            ? dom.viewContainer.querySelector(`[data-retained-root="${escapeAttrSafe(retainedKey)}"]`)
            : null;
          if (retainedRoot instanceof HTMLElement) {
            retainedRoot.innerHTML = renderRetainedReportContent?.(retainedKey) || '';
          } else if (dom.viewContainer) {
            dom.viewContainer.innerHTML = html;
          }
          renderedReportId = report?.id;
          bindReportInteractions?.(report?.id || '');
          if (compareFocusIdentity && document.activeElement === document.body) {
            const replacement = Array.from(dom.viewContainer.querySelectorAll('[data-compare-toggle], [data-compare-score-mode], [data-compare-range-action]'))
              .find((element) => Object.entries(compareFocusIdentity).every(([key, value]) => element.dataset[key] === value));
            const disclosure = replacement?.closest('details.report-more')
              || Array.from(dom.viewContainer.querySelectorAll('details.report-more'))
                .find((element) => element.querySelector('[data-compare-toggle]'));
            if (disclosure) disclosure.open = true;
            (replacement || disclosure?.querySelector('summary'))?.focus({ preventScroll: true });
          }
          if (focusIdentity && (document.activeElement === document.body || document.activeElement === focused)) {
            const replacement = Array.from(dom.viewContainer.querySelectorAll('[data-mult-tradeoff], [data-mult-overview-setting], [data-mult-page-action], [data-mult-view]'))
              .find((element) => Object.entries(focusIdentity).every(([key, value]) => element.dataset[key] === value));
            (replacement?.disabled ? replacement.closest('nav') : replacement)?.focus({ preventScroll: true });
            if (selection && typeof replacement?.setSelectionRange === 'function') {
              try { replacement.setSelectionRange(...selection); } catch { /* Numeric/date inputs do not expose text selection. */ }
            }
          }
          if (dom.loadPanel) {
            if (report?.id === 'load_logs') {
              dom.loadPanel.style.display = state.showLoadPanel ? 'block' : 'none';
            } else {
              dom.loadPanel.style.display = 'none';
              state.showLoadPanel = false;
            }
          }
          if (dom.bandRibbon) {
            dom.bandRibbon.style.display = report?.id === 'load_logs' ? 'none' : '';
          }
          if (dom.periodFilterRibbon) {
            const isPeriodReport = report && shouldPeriodFilterReport?.(report.id);
            const shouldShow = report?.id !== 'load_logs' && isPeriodReport && state.analysisMode === analysisModeDxer;
            dom.periodFilterRibbon.style.display = shouldShow ? '' : 'none';
            if (shouldShow) {
              updatePeriodRibbon?.();
            }
          }
          const isLoadReport = report?.id === 'load_logs';
          document.body.classList.toggle('landing-only', isLoadReport && !state.showLoadPanel);
          document.body.classList.toggle('load-active', isLoadReport && state.showLoadPanel);
          const landingPage = document.querySelector('.landing-page');
          if (landingPage) {
            landingPage.classList.toggle('is-hidden', isLoadReport && state.showLoadPanel);
          }
          scheduleAutosaveSession?.();
        } catch (err) {
          console.error(`SH6 render failed for report ${report?.id || ''}`, err);
          if (dom.viewContainer) {
            dom.viewContainer.innerHTML = `
              <section class="state-card state-error">
                <h3>Unable to render ${escapeHtmlSafe(title)}</h3>
                <p>${escapeHtmlSafe(err && err.message ? err.message : 'Unknown render error.')}</p>
              </section>
            `;
          }
        } finally {
          if (seq === renderSeq) {
            pendingMultiplierFocus = null;
            pendingCompareFocus = null;
            clearLoadingState();
            requestAnimationFrame(() => {
              requestAnimationFrame(() => {
                if (seq !== renderSeq) return;
                const reportFinishedAt = (typeof performance !== 'undefined' && typeof performance.now === 'function')
                  ? performance.now()
                  : Date.now();
                trackReportReady?.(report?.id || '', {
                  durationMs: reportFinishedAt - reportStartedAt
                });
              });
            });
          }
        }
      }, 0);
    });
  }

  function renderActiveReport() {
    const dom = getDomSafe();
    const state = getStateSafe();
    const reports = getReportsSafe();
    if (state.mapViewActive) {
      if (dom.viewTitle) dom.viewTitle.textContent = 'Map';
      destroyVirtualTableControllers?.();
      if (dom.viewContainer) dom.viewContainer.innerHTML = renderMapView?.() || '';
      bindReportInteractions?.('map_view');
      return;
    }
    const report = reports[state.activeIndex];
    if (!report) return;
    renderReportWithLoading(report);
  }

  function setActiveReport(idx) {
    const dom = getDomSafe();
    const state = getStateSafe();
    const reports = getReportsSafe();
    state.mapViewActive = false;
    document.body.classList.remove('map-view', 'map-full');
    state.activeIndex = idx;
    const report = reports[idx];
    if (!report) return;
    if (dom.viewTitle) dom.viewTitle.textContent = report.title;
    updateNavHighlight();
    updatePrevNextButtons();
    renderReportWithLoading(report);
  }

  function initNavigation() {
    const dom = getDomSafe();
    const state = getStateSafe();
    const reports = getReportsSafe();
    if (!dom.navList) return;
    dom.navList.innerHTML = '';
    const groups = new Map();
    reports.forEach((report, index) => {
      if (!report?.parentId || report.hideFromMenu) return;
      if (!groups.has(report.parentId)) groups.set(report.parentId, []);
      groups.get(report.parentId).push({ report, index });
    });
    const groupParentIds = new Set(groups.keys());
    const sections = Array.isArray(navSections) ? navSections : [];
    const sectionMap = new Map(sections.map((section) => [section.id, { ...section, items: [] }]));
    const fallbackSectionId = sections[0]?.id || 'load_core';
    const bindKeyboardActivation = (el, onActivate) => {
      if (!el || typeof onActivate !== 'function') return;
      el.tabIndex = 0;
      el.setAttribute('role', 'button');
      el.addEventListener('keydown', (evt) => {
        if (evt.key !== 'Enter' && evt.key !== ' ') return;
        evt.preventDefault();
        onActivate();
      });
    };
    const getSectionIdForReport = (report) => {
      const direct = navSectionByReport?.[report?.id];
      if (direct) return direct;
      if (report?.parentId && navSectionByReport?.[report.parentId]) return navSectionByReport[report.parentId];
      return fallbackSectionId;
    };

    const makeNavItem = (report, index, title, baseClass) => {
      const li = document.createElement('li');
      li.dataset.index = index;
      li.dataset.baseClass = baseClass;
      li.dataset.searchText = buildNavSearchText(report, title);
      li.classList.add(baseClass);
      appendNavItemContent(li, report, title);
      const activate = () => {
        const activeReport = getReportsSafe()[index];
        if (activeReport?.id === 'load_logs') {
          state.showLoadPanel = false;
        }
        trackEvent?.('menu_click', {
          report_id: activeReport?.id || '',
          report_title: activeReport?.title || title || ''
        });
        setActiveReport(index);
      };
      li.addEventListener('click', activate);
      bindKeyboardActivation(li, activate);
      return li;
    };

    const makeSummary = (report, index, title, baseClass) => {
      const summary = document.createElement('summary');
      summary.dataset.index = index;
      summary.dataset.baseClass = baseClass;
      summary.dataset.searchText = buildNavSearchText(report, title);
      summary.classList.add(baseClass, 'nav-summary');
      appendNavItemContent(summary, report, title);
      summary.addEventListener('click', () => {
        const activeReport = getReportsSafe()[index];
        trackEvent?.('menu_click', {
          report_id: activeReport?.id || '',
          report_title: activeReport?.title || title || '',
          group: 'summary'
        });
        setActiveReport(index);
      });
      return summary;
    };

    reports.forEach((report, index) => {
      if (report?.parentId || report?.hideFromMenu) return;
      const sectionId = getSectionIdForReport(report);
      if (!sectionMap.has(sectionId)) {
        sectionMap.set(sectionId, { id: sectionId, title: sectionId, openByDefault: false, items: [] });
      }
      sectionMap.get(sectionId).items.push({ report, index });
    });

    sections.forEach((section, sectionIndex) => {
      const bucket = sectionMap.get(section.id);
      if (!bucket?.items?.length && !section.actions?.length) return;
      const wrapper = document.createElement('li');
      wrapper.classList.add('nav-section-item');
      const details = document.createElement('details');
      details.classList.add('nav-section');
      if (section.openByDefault || sectionIndex === 0) details.open = true;

      const summary = document.createElement('summary');
      summary.classList.add('nav-section-summary');
      summary.textContent = section.title;
      details.appendChild(summary);

      const sectionList = document.createElement('ol');
      sectionList.classList.add('nav-section-list');
      bucket.items.forEach(({ report, index }) => {
        if (!report || index == null) return;
        if (groupParentIds.has(report.id)) {
          const group = groups.get(report.id) || [];
          const groupDetails = document.createElement('details');
          groupDetails.classList.add('nav-group');
          groupDetails.appendChild(makeSummary(report, index, report.title, 'mli'));
          const sublist = document.createElement('ol');
          sublist.classList.add('nav-sublist');
          group.forEach((child) => {
            if (!child || child.index == null) return;
            sublist.appendChild(makeNavItem(child.report, child.index, child.report.title, 'cli'));
          });
          groupDetails.appendChild(sublist);
          const groupWrap = document.createElement('li');
          groupWrap.classList.add('nav-group-item');
          groupWrap.appendChild(groupDetails);
          sectionList.appendChild(groupWrap);
          return;
        }
        sectionList.appendChild(makeNavItem(report, index, report.title, 'mli'));
      });
      for (const action of section.actions || []) {
        const li = document.createElement('li');
        li.classList.add('mli');
        li.id = action.id;
        li.dataset.navAction = action.id;
        li.setAttribute('aria-haspopup', 'dialog');
        appendNavItemContent(li, action, action.title);
        li.addEventListener('click', action.activate);
        bindKeyboardActivation(li, action.activate);
        sectionList.appendChild(li);
      }
      details.appendChild(sectionList);
      wrapper.appendChild(details);
      dom.navList.appendChild(wrapper);
    });

    updateNavHighlight();
    applyNavSearchFilter(state.navSearch || dom.navSearchInput?.value || '');
    updatePrevNextButtons();
    bindNavStickyBottom();
  }

  return {
    applyNavSearchFilter,
    clearLoadingState,
    initNavigation,
    renderActiveReport,
    renderReportWithLoading,
    setActiveReport,
    setupNavSearch,
    showLoadingState,
    updateNavHighlight,
    updatePrevNextButtons
  };
}
