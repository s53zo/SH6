(function (api) {
  'use strict';

  api.renderSpots = function renderSpots(options, deps) {
    const { state, renderStateCard, escapeAttr, escapeHtml, resolveSpotDisplayRange, getSpotHeatmapHours, formatDateSh6, buildSpotDayList, formatSpotDayLabel, getSpotsState, normalizeBandToken, slotHasRadioData, formatNumberSh6, SPOT_TABLE_LIMIT, getBandsFromDerived, sortBands, bandClass, formatBandLabel, getRadioRuntime, renderBars, getSpotsDiagnosticsRuntime, getSpotsCoachSummaryRuntime, getSpotsChartsRuntime, getSpotsDrilldownRuntime, renderReportIntroCard, renderAnalysisStepHeading } = deps;
    if (!state.qsoData || !state.derived) {
      return renderStateCard({
        type: 'info',
        title: 'Spots unavailable',
        message: 'Load a log to enable spots analysis for this report.'
      });
    }
    const source = options.source || 'spots';
    const sourceAttr = escapeAttr(source);
    const title = options.title || 'Spots';
    const intro = options.intro || 'Analyze spots for your callsign and your spotter activity.';
    const loadLabel = options.loadLabel || 'Load spots';
    const loadingLabel = options.loadingLabel || 'Loading spots...';
    const readyLabel = options.readyLabel || 'Spots loaded.';
    const fileListLabel = options.fileListLabel || 'Spot files';
    const errorLabel = options.errorLabel || 'Day errors';
    const extraNote = options.note || '';
    const topNoticeHtml = options.topNoticeHtml || '';
    const dayPickerHtml = options.dayPickerHtml || '';
    const hideRbnExtras = source === 'rbn';
    const hideControls = Boolean(options.hideControls);
    const slotId = state.renderSlotId || 'A';
    const slotAttr = escapeAttr(slotId);
    const sectionIdBase = `spots-${String(source || 'spots').toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${String(slotId || 'a').toLowerCase()}`;
    const sectionIds = {
      bandHour: `${sectionIdBase}-band-hour`,
      topSpotters: `${sectionIdBase}-top-spotters`,
      missedMults: `${sectionIdBase}-missed-mults`
    };
    const call = escapeHtml(state.derived.contestMeta?.stationCallsign || 'N/A');
    const displayRange = resolveSpotDisplayRange(state);
    const minTs = Number.isFinite(displayRange.minTs) ? displayRange.minTs : state.derived.timeRange?.minTs;
    const maxTs = Number.isFinite(displayRange.maxTs) ? displayRange.maxTs : state.derived.timeRange?.maxTs;
    const heatmapHours = getSpotHeatmapHours(minTs, maxTs);
    const start = Number.isFinite(minTs) ? formatDateSh6(minTs) : 'N/A';
    const end = Number.isFinite(maxTs) ? formatDateSh6(maxTs) : 'N/A';
    const days = buildSpotDayList(minTs, maxTs);
    const dayList = options.dayList != null
      ? options.dayList
      : days.map((d) => formatSpotDayLabel(d)).join(', ');
    const spotsState = options.spotsState || getSpotsState();
    const windowMinutes = Number(spotsState.windowMinutes) || 15;
    const bandFilterSet = new Set(spotsState.bandFilter || []);
    const drillBand = normalizeBandToken(spotsState.drillBand || '') || '';
    const drillHour = Number.isFinite(Number(spotsState.drillHour)) ? Number(spotsState.drillHour) : null;
    const drillContinent = String(spotsState.drillContinent || '').trim().toUpperCase();
    const drillCqZone = String(spotsState.drillCqZone || '').trim().toUpperCase();
    const drillItuZone = String(spotsState.drillItuZone || '').trim().toUpperCase();
    const stats = spotsState.stats;
    const statusText = spotsState.status === 'loading'
      ? loadingLabel
      : (spotsState.status === 'qrx'
          ? 'QRX (rate limited). Retrying...'
          : (spotsState.status === 'error'
              ? `Error: ${escapeHtml(spotsState.error || '')}`
              : (spotsState.status === 'ready' ? readyLabel : 'Not loaded')));
    const totalOfUs = Number.isFinite(spotsState.totalOfUs) ? spotsState.totalOfUs : (stats?.ofUs || 0);
    const totalByUs = Number.isFinite(spotsState.totalByUs) ? spotsState.totalByUs : (stats?.byUs || 0);
    const truncated = Boolean(spotsState.truncatedOfUs || spotsState.truncatedByUs);
    const capPerSide = Number.isFinite(spotsState.capPerSide) ? spotsState.capPerSide : null;
    const summaryOnly = Boolean(spotsState.summaryOnly);
    const showSpotRadio = slotHasRadioData(state);
    const truncatedNote = truncated
      ? `Large dataset detected. Showing first ${formatNumberSh6(capPerSide || SPOT_TABLE_LIMIT)} per side; stats are based on this sample.`
      : '';
    const summaryNote = summaryOnly
      ? 'Spot lists are hidden to protect your browser. Narrow by band/time to reveal lists.'
      : '';
    const errorList = Array.isArray(spotsState.errors) ? spotsState.errors : [];
    const errorSummary = errorList.length
      ? (() => {
        const max = 5;
        const items = errorList.slice(0, max).map((e) => {
          const day = escapeHtml(e?.day || '');
          const msg = escapeHtml(e?.error || 'error');
          return `${day}: ${msg}`;
        }).filter(Boolean);
        if (!items.length) return '';
        const more = errorList.length > max ? ` (+${errorList.length - max} more)` : '';
        return `${items.join('; ')}${more}`;
      })()
      : '';
    const baseBands = getBandsFromDerived(state.derived).filter((b) => b && String(b).toLowerCase() !== 'unknown');
    if (stats?.bandStats?.some((b) => b.band === 'unknown') && !baseBands.includes('unknown')) {
      baseBands.push('unknown');
    }
    const bandOptions = sortBands(baseBands);
    const summarizeGroups = (spots, keyField) => {
      const map = new Map();
      (spots || []).forEach((s) => {
        const key = s[keyField];
        if (!key) return;
        if (!map.has(key)) {
          map.set(key, { name: key, count: 0, matched: 0, matchedDx: 0, deltas: [], dxDeltas: [], bandCounts: new Map() });
        }
        const entry = map.get(key);
        entry.count += 1;
        if (s.matched) {
          entry.matched += 1;
          if (Number.isFinite(s.delta)) entry.deltas.push(s.delta);
        }
        if (s.matchedDx) {
          entry.matchedDx += 1;
          if (Number.isFinite(s.deltaDx)) entry.dxDeltas.push(s.deltaDx);
        }
        if (s.band) {
          entry.bandCounts.set(s.band, (entry.bandCounts.get(s.band) || 0) + 1);
        }
      });
      const median = (list) => {
        if (!list.length) return null;
        const sorted = list.slice().sort((a, b) => a - b);
        const mid = Math.floor(sorted.length / 2);
        if (sorted.length % 2) return sorted[mid];
        return (sorted[mid - 1] + sorted[mid]) / 2;
      };
      const out = [];
      map.forEach((entry) => {
        const topBand = entry.bandCounts.size
          ? Array.from(entry.bandCounts.entries()).sort((a, b) => b[1] - a[1])[0][0]
          : '';
        out.push({
          name: entry.name,
          count: entry.count,
          matched: entry.matched,
          matchedDx: entry.matchedDx,
          conv: entry.count ? (entry.matched / entry.count) * 100 : 0,
          convDx: entry.count ? (entry.matchedDx / entry.count) * 100 : 0,
          median: median(entry.deltas),
          avg: entry.deltas.length ? entry.deltas.reduce((a, b) => a + b, 0) / entry.deltas.length : null,
          medianDx: median(entry.dxDeltas),
          avgDx: entry.dxDeltas.length ? entry.dxDeltas.reduce((a, b) => a + b, 0) / entry.dxDeltas.length : null,
          topBand
        });
      });
      return out.sort((a, b) => b.count - a.count);
    };

    const renderSpotterTable = (entries) => {
      if (!entries || !entries.length) return '<p>None.</p>';
      const rows = entries.slice(0, 15).map((e, idx) => {
        const cls = idx % 2 === 0 ? 'td1' : 'td0';
        return `
          <tr class="${cls}">
            <td>${escapeHtml(e.name)}</td>
            <td>${formatNumberSh6(e.count)}</td>
            <td class="${bandClass(e.topBand)}">${escapeHtml(formatBandLabel(e.topBand || ''))}</td>
          </tr>
        `;
      }).join('');
      return `
        <table class="mtc" style="margin-top:5px;margin-bottom:10px;text-align:right;">
          <tr class="thc"><th>Spotter</th><th>Spots</th><th>Top band</th></tr>
          ${rows}
        </table>
      `;
    };

    const renderDxTable = (entries) => {
      if (!entries || !entries.length) return '<p>None.</p>';
      const rows = entries.slice(0, 15).map((e, idx) => {
        const cls = idx % 2 === 0 ? 'td1' : 'td0';
        return `
          <tr class="${cls}">
            <td>${escapeHtml(e.name)}</td>
            <td>${formatNumberSh6(e.count)}</td>
            <td class="${bandClass(e.topBand)}">${escapeHtml(formatBandLabel(e.topBand || ''))}</td>
          </tr>
        `;
      }).join('');
      return `
        <table class="mtc" style="margin-top:5px;margin-bottom:10px;text-align:right;">
          <tr class="thc"><th>DX</th><th>Spots</th><th>Top band</th></tr>
          ${rows}
        </table>
      `;
    };
    const renderBandConversionTable = (bandStats) => {
      if (!bandStats || !bandStats.length) return '<p>No band data.</p>';
      const bands = sortBands(bandStats.map((b) => b.band).filter(Boolean));
      const rows = bands.map((band, idx) => {
        const entry = bandStats.find((b) => b.band === band) || { ofUs: 0, byUs: 0 };
        const cls = idx % 2 === 0 ? 'td1' : 'td0';
        return `
          <tr class="${cls}">
            <td class="${bandClass(band)}"><b>${escapeHtml(formatBandLabel(band))}</b></td>
            <td>${formatNumberSh6(entry.ofUs)}</td>
            <td>${formatNumberSh6(entry.byUs)}</td>
          </tr>
        `;
      }).join('');
      return `
        <table class="mtc" style="margin-top:5px;margin-bottom:10px;text-align:right;">
          <tr class="thc"><th>Band</th><th>Spots of you</th><th>Spots by you</th></tr>
          ${rows}
        </table>
      `;
    };
    const renderRadioSpotAttributionTable = (ofUsSpots, byUsSpots) => {
      if (!showSpotRadio) return '';
      const ids = getRadioRuntime().discoverRadioIds(state.qsoData?.qsos || []);
      const countByRadio = (spots) => {
        const counts = new Map(ids.map((id) => [id, 0]));
        (spots || []).forEach((spot) => {
          const id = getRadioRuntime().normalizeRadioId(spot?.matchedRadioId);
          if (id && counts.has(id)) counts.set(id, (counts.get(id) || 0) + 1);
        });
        return counts;
      };
      const ofUs = countByRadio(ofUsSpots);
      const byUs = countByRadio(byUsSpots);
      const ofUsTotal = Array.from(ofUs.values()).reduce((sum, value) => sum + value, 0);
      const byUsTotal = Array.from(byUs.values()).reduce((sum, value) => sum + value, 0);
      const rows = ids.map((id, index) => {
        const ofCount = ofUs.get(id) || 0;
        const byCount = byUs.get(id) || 0;
        return `<tr class="${index % 2 === 0 ? 'td1' : 'td0'}"><td>${escapeHtml(getRadioRuntime().formatRadioLabel(id))}</td><td>${formatNumberSh6(ofCount)}</td><td>${ofUsTotal ? `${(ofCount / ofUsTotal * 100).toFixed(1)}%` : '—'}</td><td>${formatNumberSh6(byCount)}</td><td>${byUsTotal ? `${(byCount / byUsTotal * 100).toFixed(1)}%` : '—'}</td></tr>`;
      }).join('');
      return `<div class="export-actions export-note"><b>Matched-QSO attribution by radio (inferred)</b></div><div class="export-actions export-note">Only matched spots can be associated with a recorded transmitter ID. Shares use matched, attributable spots as the denominator; they are not physical-radio detection or conversion rates for unmatched spots.</div><table class="mtc" style="margin-top:5px;margin-bottom:10px;text-align:right;"><tr class="thc"><th>Radio</th><th>Spots of you matched</th><th>Share</th><th>Spots by you matched</th><th>Share</th></tr>${rows}</table>`;
    };
    const renderResponseHistogram = (values, windowMinutes) => {
      if (!values || !values.length) return '<p>No matched spots to analyze.</p>';
      const maxWindow = Math.max(1, Number(windowMinutes) || 15);
      const steps = [1, 3, 5, 10];
      const bins = [];
      let start = 0;
      for (const step of steps) {
        if (step >= maxWindow) {
          bins.push({ label: `${start}-${maxWindow}m`, min: start, max: maxWindow });
          start = maxWindow;
          break;
        }
        bins.push({ label: `${start}-${step}m`, min: start, max: step });
        start = step;
      }
      if (start < maxWindow) {
        bins.push({ label: `${start}-${maxWindow}m`, min: start, max: maxWindow });
      }
      const data = bins.map((b) => ({
        label: b.label,
        count: values.filter((v) => v >= b.min && v < b.max + 1e-6).length
      }));
      return renderBars(data, 'label', 'count');
    };
    const renderUnansweredTable = (spots, limit = SPOT_TABLE_LIMIT) => {
      if (!spots || !spots.length) return '<p>None.</p>';
      const clipped = spots.slice(0, limit);
      const truncated = spots.length > limit;
      const rows = clipped.map((s, idx) => {
        const cls = idx % 2 === 0 ? 'td1' : 'td0';
        return `
          <tr class="${cls}">
            <td>${escapeHtml(formatDateSh6(s.ts))}</td>
            <td class="${bandClass(s.band)}">${escapeHtml(formatBandLabel(s.band || ''))}</td>
            <td>${escapeHtml(String(s.freqKHz || ''))}</td>
            <td>${escapeHtml(s.spotter || '')}</td>
            <td class="tl">${escapeHtml(s.comment || '')}</td>
          </tr>
        `;
      }).join('');
      const note = truncated ? `<div class="export-actions export-note">Showing first ${formatNumberSh6(limit)} of ${formatNumberSh6(spots.length)} rows.</div>` : '';
      return `
        ${note}
        <table class="mtc" style="margin-top:5px;margin-bottom:10px;text-align:right;">
          <tr class="thc"><th>Time (UTC)</th><th>Band</th><th>Freq</th><th>Spotter</th><th>Comment</th></tr>
          ${rows}
        </table>
      `;
    };
    const renderAllSpotsTable = (spots, isOfUs, limit = SPOT_TABLE_LIMIT) => {
      if (!spots || !spots.length) return '<p>None.</p>';
      const clipped = spots.slice(0, limit);
      const truncated = spots.length > limit;
      const rows = clipped.map((s, idx) => {
        const cls = idx % 2 === 0 ? 'td1' : 'td0';
        const time = escapeHtml(formatDateSh6(s.ts));
        const bandLabel = escapeHtml(formatBandLabel(s.band || ''));
        const freq = escapeHtml(String(s.freqKHz || ''));
        const comment = escapeHtml(s.comment || '');
        if (isOfUs) {
          return `
            <tr class="${cls}">
              <td>${time}</td>
              <td class="${bandClass(s.band)}">${bandLabel}</td>
              <td>${freq}</td>
              <td>${escapeHtml(s.spotter || '')}</td>
              <td class="tl">${comment}</td>
              ${showSpotRadio ? `<td>${escapeHtml(s.matchedRadioId ? getRadioRuntime().formatRadioLabel(s.matchedRadioId) : '—')}</td>` : ''}
            </tr>
          `;
        }
        return `
          <tr class="${cls}">
            <td>${time}</td>
            <td class="${bandClass(s.band)}">${bandLabel}</td>
            <td>${freq}</td>
            <td>${escapeHtml(s.dxCall || '')}</td>
            <td class="tl">${comment}</td>
            ${showSpotRadio ? `<td>${escapeHtml(s.matchedRadioId ? getRadioRuntime().formatRadioLabel(s.matchedRadioId) : '—')}</td>` : ''}
          </tr>
        `;
      }).join('');
      const headers = isOfUs
        ? `<tr class="thc"><th>Time (UTC)</th><th>Band</th><th>Freq</th><th>Spotter</th><th>Comment</th>${showSpotRadio ? '<th>Matched radio (inferred)</th>' : ''}</tr>`
        : `<tr class="thc"><th>Time (UTC)</th><th>Band</th><th>Freq</th><th>DX</th><th>Comment</th>${showSpotRadio ? '<th>Matched radio (inferred)</th>' : ''}</tr>`;
      const note = truncated ? `<div class="export-actions export-note">Showing first ${formatNumberSh6(limit)} of ${formatNumberSh6(spots.length)} rows.</div>` : '';
      return `
        ${note}
        <table class="mtc" style="margin-top:5px;margin-bottom:10px;text-align:right;">
          ${headers}
          ${rows}
        </table>
      `;
    };
    const buildAnalysisContext = () => getSpotsDiagnosticsRuntime().buildAnalysisContext({
      qsos: state.qsoData?.qsos || [],
      bandFilter: spotsState.bandFilter || []
    });
    const renderUnworkedRateTable = (spots) => getSpotsDiagnosticsRuntime().renderUnworkedRateTable(spots);
    const renderTimeToFirstQsoTable = (spots, analysis) => getSpotsDiagnosticsRuntime().renderTimeToFirstQsoTable(spots, analysis);
    const renderSpotUpliftTable = (spots, analysis) => getSpotsDiagnosticsRuntime().renderSpotUpliftTable(spots, analysis);
    const renderSpottingFunnelTable = (spots, analysis) => getSpotsDiagnosticsRuntime().renderSpottingFunnelTable(spots, analysis);
    const renderBandChangeEfficiencyTable = (analysis) => getSpotsDiagnosticsRuntime().renderBandChangeEfficiencyTable(analysis);
    const computeSpotterReliabilityEntries = (spots, minSpots = 3) => getSpotsCoachSummaryRuntime().computeSpotterReliabilityEntries(spots, minSpots);

    const buildMissedMultEntries = (spots, analysis) => getSpotsCoachSummaryRuntime().buildMissedMultEntries(spots, analysis);

    const renderSpotterReliabilityTable = (spots) => getSpotsDiagnosticsRuntime().renderSpotterReliabilityTable(spots);
    const hasConcurrentBands = (qsos) => getSpotsDiagnosticsRuntime().hasConcurrentBands(qsos);
    const renderMissedMultTable = (spots, analysis) => getSpotsDiagnosticsRuntime().renderMissedMultTable(spots, analysis);
    const renderOpenCloseTable = (spots) => getSpotsDiagnosticsRuntime().renderOpenCloseTable(spots);
    const renderPileupWindowTable = (spots, analysis) => getSpotsDiagnosticsRuntime().renderPileupWindowTable(spots, analysis);
    const renderFrequencyAgilityTable = (spots, analysis) => getSpotsDiagnosticsRuntime().renderFrequencyAgilityTable(spots, analysis);
    const buildTenMinuteSeries = (derived, bandSet) => getSpotsChartsRuntime().buildTenMinuteSeries({
      derived,
      qsos: state.qsoData?.qsos || [],
      bandFilter: Array.from(bandSet || [])
    });
    const renderSpotRateTimeline = (derived, spots) => getSpotsChartsRuntime().renderSpotRateTimeline({
      derived,
      qsos: state.qsoData?.qsos || [],
      bandFilter: spotsState.bandFilter || [],
      spots
    });
    const renderHeatmap = (heatmapData) => getSpotsChartsRuntime().renderHeatmap({
      heatmapData,
      heatmapHours,
      drillBand,
      drillHour,
      slotAttr,
      sourceAttr
    });

    const renderSpotsCoachCards = (statsData, analysis) => getSpotsCoachSummaryRuntime().renderSpotsCoachCards({
      statsData,
      analysis,
      sourceAttr,
      slotAttr,
      sectionIds
    });

    const renderSpotBucketDetail = (spots) => getSpotsDrilldownRuntime().renderSpotBucketDetail({
      spots,
      drillBand,
      drillHour,
      drillContinent,
      drillCqZone,
      drillItuZone,
      slotAttr,
      sourceAttr
    });
    const analysisContext = stats ? buildAnalysisContext() : null;
    const spotsCoachCards = stats && analysisContext ? renderSpotsCoachCards(stats, analysisContext) : '';
    const spotsIntro = renderReportIntroCard(
      `${title} analysis`,
      intro,
      [
        `Call ${state.derived.contestMeta?.stationCallsign || 'N/A'}`,
        `Window ±${windowMinutes}m`,
        `${formatDateSh6(minTs)} to ${formatDateSh6(maxTs)}`
      ]
    );

    return `
      <div class="mtc export-panel spots-panel" data-slot="${slotAttr}">
        <div class="gradient">&nbsp;${escapeHtml(title)}</div>
        <div class="sh6-advanced-analysis">
          ${topNoticeHtml}
          ${spotsIntro}
          <div class="export-actions">
            <span><b>Callsign</b>: ${call} (exact match)</span>
          </div>
          <div class="export-actions">
            <span><b>Time window</b>: ${start} → ${end} (±${windowMinutes} minutes, same frequency band)</span>
          </div>
          ${extraNote ? `<div class="export-actions export-note">${escapeHtml(extraNote)}</div>` : ''}
          ${renderAnalysisStepHeading(1, 'Filters and data load', 'Tune match window/bands, then refresh spot files for this slot.')}
        </div>
        ${hideControls ? '' : `
        <div class="spots-controls">
          <label for="spotsWindow-${slotAttr}">Match window (minutes): <span class="spots-window-value" data-slot="${slotAttr}" data-source="${sourceAttr}">${windowMinutes}</span></label>
          <input id="spotsWindow-${slotAttr}" class="spots-window" data-slot="${slotAttr}" data-source="${sourceAttr}" type="range" min="1" max="60" step="1" value="${windowMinutes}">
        </div>
        <div class="spots-filters">
          <label class="spots-filter">
            <input type="checkbox" class="spots-band-filter" data-slot="${slotAttr}" data-source="${sourceAttr}" data-band="ALL" ${bandFilterSet.size ? '' : 'checked'}>
            <span>All bands</span>
          </label>
          ${bandOptions.map((band) => {
            const label = band === 'unknown' ? 'Unknown' : formatBandLabel(band);
            const checked = bandFilterSet.has(band) ? 'checked' : '';
            const cls = band === 'unknown' ? '' : bandClass(band);
            return `
              <label class="spots-filter ${cls}">
                <input type="checkbox" class="spots-band-filter" data-slot="${slotAttr}" data-source="${sourceAttr}" data-band="${escapeAttr(band)}" ${checked}>
                <span>${escapeHtml(label)}</span>
              </label>
            `;
          }).join('')}
        </div>
        `}
        ${dayPickerHtml}
        <div class="export-actions">
          <span><b>${escapeHtml(fileListLabel)}</b>: ${dayList || 'N/A'}</span>
        </div>
        <div class="export-actions">
          <span>${statusText}</span>
        </div>
        ${truncatedNote ? `<div class="export-actions export-note">${escapeHtml(truncatedNote)}</div>` : ''}
        ${summaryNote ? `<div class="export-actions export-note">${escapeHtml(summaryNote)}</div>` : ''}
        ${errorSummary ? `<div class="export-actions export-note"><b>${escapeHtml(errorLabel)}</b>: ${errorSummary}</div>` : ''}
        ${stats ? `
        <div class="sh6-advanced-analysis">
          ${renderAnalysisStepHeading(2, 'Summary snapshot', 'Validate current conversion quality before deeper analysis.')}
          <div class="export-actions export-note"><b>Spots coach summary</b></div>
          ${spotsCoachCards}

          <div class="export-actions export-note">
            <span><b>Total spots scanned</b>: ${formatNumberSh6(stats.total)}</span>
          </div>
          <div class="export-actions export-note">
            <span><b>Spots of you</b>: ${formatNumberSh6(totalOfUs)} (matched to QSOs: ${formatNumberSh6(stats.ofUsMatched)})</span>
          </div>
          <div class="export-actions export-note">
            <span><b>Spots by you</b>: ${formatNumberSh6(totalByUs)} (matched to QSOs: ${formatNumberSh6(stats.byUsMatched)})</span>
          </div>

          ${renderAnalysisStepHeading(3, 'Primary table and drill-down', 'Click band/hour values, then filter detail rows by continent and zones.')}
        </div>
        <div id="${escapeAttr(sectionIds.bandHour)}" class="export-actions export-note"><b>Spots of you by band/hour</b><span class="spots-click-hint">Click a value to inspect actual spots and filter by Continent, CQ zone, and ITU zone.</span></div>
        ${renderHeatmap(stats.heatmap)}
        ${summaryOnly ? '' : renderSpotBucketDetail(stats.ofUsSpots)}

        ${renderAnalysisStepHeading(4, 'Advanced diagnostics', 'Use timeline and opportunity reports to plan next operating changes.')}

        <div class="export-actions export-note"><b>Spot→Rate timeline (10‑min rate with spot markers)</b></div>
        ${renderSpotRateTimeline(state.derived, stats.ofUsSpots)}

        <div class="export-actions export-note"><b>Conversion by band</b></div>
        ${renderBandConversionTable(stats.bandStats)}

        ${renderRadioSpotAttributionTable(stats.ofUsSpots, stats.byUsSpots)}

        <div class="export-actions export-note"><b>Response time distribution (minutes)</b></div>
        ${renderResponseHistogram(stats.responseTimes, windowMinutes)}

        <div id="${escapeAttr(sectionIds.topSpotters)}" class="export-actions export-note"><b>Top spotters for you</b></div>
        ${renderSpotterTable(summarizeGroups(stats.ofUsSpots, 'spotter'))}

        <div class="export-actions export-note"><b>Top DX you spotted</b></div>
        ${renderDxTable(summarizeGroups(stats.byUsSpots, 'dxCall'))}

        ${hideRbnExtras ? '' : `
        <div class="export-actions export-note"><b>Unanswered spots (no QSO within ${windowMinutes} minutes)</b></div>
        ${summaryOnly ? '<p>Lists hidden for large datasets.</p>' : renderUnansweredTable((stats.ofUsSpots || []).filter((s) => !s.matched))}
        `}

        ${(() => {
          const analysis = analysisContext;
          if (!analysis) return '';
          const concurrentBands = hasConcurrentBands(state.qsoData?.qsos || []);
          return `
            ${hideRbnExtras ? '' : `
            <div class="export-actions export-note"><b>Unworked-after-spot rate (band/hour)</b></div>
            <p data-report-note data-note-title="Unworked-after-spot rate">Share of spots of you without a QSO in the match window, by band/hour. Lower is better.</p>
            ${renderUnworkedRateTable(stats.ofUsSpots)}
            `}

            <div class="export-actions export-note"><b>Time-to-first-QSO after spot (band)</b></div>
            <p data-report-note data-note-title="Time to first QSO">Delay from the first spot in a band’s cluster to its first QSO. Lower is better.</p>
            ${renderTimeToFirstQsoTable(stats.ofUsSpots, analysis)}

            <div class="export-actions export-note"><b>Spot-to-rate uplift (10 min before vs after)</b></div>
            <p data-report-note data-note-title="Spot-to-rate uplift">QSO rate in the 10 minutes before versus after a spot. Association does not establish causation.</p>
            ${renderSpotUpliftTable(stats.ofUsSpots, analysis)}

            ${hideRbnExtras ? '' : `
            <div class="export-actions export-note"><b>DX spot conversion funnel</b></div>
            <p data-report-note data-note-title="DX spot conversion">Spots you sent followed by a QSO, new call, new band or new country.</p>
            ${renderSpottingFunnelTable(stats.byUsSpots, analysis)}
            `}

            ${concurrentBands ? '' : `
            <div class="export-actions export-note"><b>Band change efficiency</b></div>
            <p data-report-note data-note-title="Band change efficiency">Rate change in the 10 minutes following a band change.</p>
            ${renderBandChangeEfficiencyTable(analysis)}
            `}

            <div class="export-actions export-note"><b>Peak spotter reliability</b></div>
            <p data-report-note data-note-title="Spotter reliability">Spotters ranked by the share of their spots followed by QSOs.</p>
            ${renderSpotterReliabilityTable(stats.ofUsSpots)}

            <div id="${escapeAttr(sectionIds.missedMults)}" class="export-actions export-note"><b>Missed mult opportunities</b></div>
            <p data-report-note data-note-title="Missed multiplier opportunities">Unworked stations you spotted that appeared to offer a new country at the time; inferred opportunities, not guaranteed contacts.</p>
            ${renderMissedMultTable(stats.byUsSpots, analysis)}

            <div class="export-actions export-note"><b>Opening/closing windows by day</b></div>
            <p data-report-note data-note-title="Opening/closing windows">First and last recorded spots per band/day; the span does not establish continuous propagation.</p>
            ${renderOpenCloseTable(stats.ofUsSpots)}

            <div class="export-actions export-note"><b>Pileup window profiling</b></div>
            <p data-report-note data-note-title="Pileup windows">Spots and QSOs in ten-minute windows.</p>
            ${renderPileupWindowTable(stats.ofUsSpots, analysis)}

            <div class="export-actions export-note"><b>Frequency agility view</b></div>
            <p data-report-note data-note-title="Frequency agility">Observed QSO rates after spots when changing frequency versus staying put; not a causal strategy comparison.</p>
            ${renderFrequencyAgilityTable(stats.ofUsSpots, analysis)}
          `;
        })()}

        <div class="export-actions export-note"><b>All spots of you</b></div>
        ${summaryOnly ? '<p>Lists hidden for large datasets.</p>' : renderAllSpotsTable(stats.ofUsSpots, true)}

        <div class="export-actions export-note"><b>All spots by you</b></div>
        ${summaryOnly ? '<p>Lists hidden for large datasets.</p>' : renderAllSpotsTable(stats.byUsSpots, false)}
        ` : ''}
      </div>
    `;
  };
})(globalThis.SH6ReportFeatures ??= {});
