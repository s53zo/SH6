export function createMultiplierOpportunitiesView(deps = {}) {
  const escapeHtml = deps.escapeHtml || ((value) => String(value ?? ''));
  const escapeAttr = deps.escapeAttr || escapeHtml;
  const formatNumber = deps.formatNumber || ((value) => String(value ?? 0));
  const formatDate = deps.formatDate || ((value) => value == null ? 'N/A' : new Date(value).toISOString());

  function option(value, label, selected) {
    return `<option value="${escapeAttr(value)}"${value === selected ? ' selected' : ''}>${escapeHtml(label)}</option>`;
  }

  function displayMultiplier(row) {
    return row?.dxccPrefix || row?.entityLabel || row?.entityKey || 'N/A';
  }

  function renderSummary(model) {
    const counts = model.confidenceCounts || {};
    const weightedValue = (model.candidates || []).filter((row) => row.confidence !== 'No evidence')
      .reduce((sum, row) => sum + Number(row.weightedValue || 0), 0);
    return `<section class="mult-op-section" aria-labelledby="mult-op-summary-title">
      <div class="mult-op-section-head"><h2 id="mult-op-summary-title">Opportunity summary</h2><p>Opportunities are inferred, not guaranteed contacts.</p></div>
      <dl class="mult-op-metrics">
        <div><dt>Reference</dt><dd>${escapeHtml(model.referenceCallsign)}</dd></div>
        <div><dt>Reference multipliers</dt><dd>${formatNumber(model.referenceWeightedTotal)}</dd></div>
        <div><dt>Comparison leader</dt><dd>${escapeHtml(model.comparisonLeaderCallsign || 'N/A')}</dd></div>
        <div><dt>Leader multipliers</dt><dd>${formatNumber(model.comparisonLeaderWeightedTotal)}</dd></div>
        <div><dt>Scoring rule</dt><dd>${escapeHtml(model.ruleId)}</dd></div>
        <div><dt>Raw gap</dt><dd>${formatNumber(model.rawGap)}</dd></div>
        <div><dt>Weighted gap</dt><dd>${formatNumber(model.weightedGap)}</dd></div>
        <div><dt>High / Medium</dt><dd>${formatNumber(counts.High || 0)} / ${formatNumber(counts.Medium || 0)}</dd></div>
        <div><dt>Plausible weighted value</dt><dd>${formatNumber(weightedValue)}</dd></div>
      </dl>
    </section>`;
  }

  function renderBreakdown(model, candidates, bandFilter) {
    const reference = escapeHtml(model.referenceCallsign);
    const rival = escapeHtml(model.comparisonLeaderCallsign);
    const bands = (model.bandModeGaps || []).filter(gap => !bandFilter || gap.band === bandFilter);
    const showWeights = rival && bands.some(gap => gap.rawGap !== gap.weightedGap);
    const ranks = { High: 3, Medium: 2, Low: 1 };
    function lead(gap) {
      if (!gap) return 'Tied';
      return (gap > 0 ? rival : reference) + ' by ' + formatNumber(Math.abs(gap));
    }
    const headers = ['Band / mode', ...(rival ? ['Multiplier lead'] : []), ...(showWeights ? ['Weighted lead'] : []),
      reference + ' QSOs', ...(rival ? [rival + ' QSOs'] : []), 'First to last QSO',
      'High / Medium / Low', 'Same-band spot matches', 'Top opportunity'];
    const grouped = new Map();
    for (const gap of bands) {
      if (!grouped.has(gap.band)) grouped.set(gap.band, new Map());
      grouped.get(gap.band).set(gap.mode, { candidates: [], matches: 0 });
    }
    function bucket(band, mode) {
      const modes = grouped.get(band);
      if (!modes) return;
      if (!mode || mode === 'UNKNOWN' || mode === 'ALL') {
        return modes.get('ALL') || (modes.size === 1 ? modes.values().next().value : undefined);
      }
      return modes.get(mode) || modes.get('ALL');
    }
    for (const candidate of candidates) {
      bucket(candidate.band, candidate.mode)?.candidates.push(candidate);
      for (const event of candidate.evidence || []) {
        if (!event.referenceActivity?.sameBand) continue;
        const band = event.band || candidate.band;
        const rawMode = String(event.txMode || event.mode || '').toUpperCase();
        const mode = ['USB', 'LSB', 'PH', 'PHONE'].includes(rawMode) ? 'SSB'
          : ['RY', 'RTTY', 'DIGI'].includes(rawMode) ? 'DIG' : rawMode;
        const entry = bucket(band, mode || candidate.mode);
        if (entry) entry.matches++;
      }
    }
    const rows = bands.map(gap => {
      const counts = { High: 0, Medium: 0, Low: 0 };
      const group = grouped.get(gap.band).get(gap.mode);
      let top;
      let ties = 0;
      for (const candidate of group.candidates) {
        if (Object.hasOwn(counts, candidate.confidence)) counts[candidate.confidence]++;
        const rank = ranks[candidate.confidence] || 0;
        const topRank = ranks[top?.confidence] || 0;
        if (!top || rank > topRank || (rank === topRank && candidate.weightedValue > top.weightedValue)) {
          top = candidate;
          ties = 1;
        } else if (rank === topRank && candidate.weightedValue === top.weightedValue) {
          ties++;
        }
      }
      const cells = [escapeHtml(gap.band) + ' ' + escapeHtml(gap.mode || 'ALL'),
        ...(rival ? [lead(gap.rawGap)] : []), ...(showWeights ? [lead(gap.weightedGap)] : []),
        formatNumber(gap.referenceQsos || 0), ...(rival ? [formatNumber(gap.qsosBySlot?.[model.comparisonLeaderSlotId] || 0)] : []),
        gap.referenceQsos ? Number(gap.operatingHours).toFixed(1) + ' h' : '—',
        [counts.High, counts.Medium, counts.Low].map(formatNumber).join(' / '), formatNumber(group.matches),
        top ? escapeHtml(displayMultiplier(top)) + (ties > 1 ? ' (tied with ' + formatNumber(ties - 1) + ')' : '') : '—'];
      return '<tr>' + cells.map(cell => '<td>' + cell + '</td>').join('') + '</tr>';
    });
    return `<section class="mult-op-section" aria-labelledby="mult-op-band-title">
      <div class="mult-op-section-head"><h2 id="mult-op-band-title">Band and mode breakdown</h2>
      <p>${rival ? 'Multiplier lead compares the number of credits earned by ' + reference + ' and ' + rival + '. ' : ''}Opportunity counts and operating span are for ${reference}.</p></div>
      <div class="table-wrap"><table class="sticky-head"><thead><tr>${headers.map(h => '<th scope="col">' + h + '</th>').join('')}</tr></thead>
      <tbody>${rows.join('') || '<tr><td colspan="' + headers.length + '">No QSOs on the selected bands.</td></tr>'}</tbody></table></div>
      <details class="report-more"><summary>How to read this table</summary>
      <p><strong>First to last QSO</strong> measures elapsed time on that band and mode, including breaks and time spent on other bands.</p>
      <p><strong>High / Medium / Low</strong> counts multiplier opportunities by evidence from receivers on ${reference}’s continent. High requires at least two RBN skimmers and activity on the same band. Medium requires at least one RBN skimmer or two cluster spotters and activity on any band. Low means qualifying evidence exists. Mode-specific counts omit opportunities whose mode is unclear on a mixed-mode band. Candidates without qualifying evidence are omitted from these counts.</p>
      <p><strong>Same-band spot matches</strong> counts observations linked to candidates when ${reference} logged a QSO on that band within the selected activity window. One spot can support both a country and a zone.</p>
      <p><strong>Top opportunity</strong> ranks the filtered candidates by confidence, then by multiplier value. The detailed table shows modeled reception separately.</p>
      ${showWeights ? '<p><strong>Weighted lead</strong> applies the contest’s multiplier weights to the credits earned.</p>' : ''}
      </details>
    </section>`;
  }

  function renderPropagationCell(row, propagation, receiver) {
    const estimate = propagation?.results?.get(row.key);
    if (!estimate) {
      const status = propagation?.status;
      if (status === 'ready') return '<span title="Propagation estimates are available for DXCC multipliers only.">—</span>';
      const label = status === 'loading' ? 'Calculating' : status === 'error' ? 'Calculation failed' : 'Not calculated';
      return `<span aria-label="${label}" title="${label}">${status === 'loading' ? '…' : '—'}</span>`;
    }
    const { best, probability, evaluated, count, reason } = estimate;
    if (!best || !Number.isFinite(probability)) {
      return `<span class="mult-op-propagation-unavailable">— ${escapeHtml(reason || 'Model unavailable')}</span>`;
    }
    const pct = Math.round(probability * 100) + '%';
    const tx = best.call || displayMultiplier(row);
    const frequency = Number.isFinite(best.frequencyKHz)
      ? formatNumber(best.frequencyKHz) + ' kHz' : 'Band centre';
    return `<details class="mult-op-propagation-detail">
      <summary aria-label="${escapeAttr('Peak reception ' + pct + ' at ' + receiver + ' for ' + displayMultiplier(row))}">${pct}</summary>
      <div>
        <p><strong>${escapeHtml(tx)} → ${escapeHtml(receiver)}</strong></p>
        <p>${escapeHtml(formatDate(best.ts))} · ${escapeHtml(best.band)} · ${frequency} · ${escapeHtml(best.mode)}</p>
        <p>${escapeHtml(best.source)} · ${escapeHtml(best.locationSource)}${best.grid ? ' (' + escapeHtml(best.grid) + ')' : ''}</p>
        <p>Observations evaluated: ${formatNumber(evaluated)} of ${formatNumber(count)}.</p>
      </div>
    </details>`;
  }

  function renderPropagationControls(propagation) {
    const status = propagation?.status || 'idle';
    if (status === 'ready') return '';
    const loading = status === 'loading';
    const action = status === 'error' ? 'Retry propagation' : 'Calculate propagation';
    const statusText = loading
      ? `Calculating propagation${propagation.total ? ' · ' + formatNumber(propagation.done || 0) + '/' + formatNumber(propagation.total) : '…'}`
      : status === 'error' ? propagation.error || 'Propagation calculation failed.' : '';
    return `<div class="mult-op-propagation-controls">
      <button type="button" class="button" data-mult-op-propagation${loading ? ' disabled' : ' aria-describedby="mult-op-propagation-help"'}>${action}</button>
      ${statusText ? `<span role="status" data-mult-op-progress>${escapeHtml(statusText)}</span>` : ''}
      ${status === 'idle' || status === 'error' ? '<small id="mult-op-propagation-help">Sends station pairs, available grids, times, frequencies and modes to SondaML.</small>' : ''}
    </div>`;
  }

  function renderTable(candidates, propagation, receiver) {
    const visible = candidates.slice(0, 500);
    return `<section class="mult-op-section" aria-labelledby="mult-op-table-title">
      <div class="mult-op-section-head"><h2 id="mult-op-table-title">Opportunity table</h2><p>${formatNumber(candidates.length)} entities${candidates.length > visible.length ? `; first ${formatNumber(visible.length)} shown` : ''}</p></div>
      <p class="mult-op-limitation">Numbers beside candidate calls estimate their yearly appearances in contest logs submitted to Super Check Partial. For each DXCC multiplier, Propagation % shows the highest modeled chance of reception at ${escapeHtml(receiver)} under quiet conditions across the observed times.</p>
      <div class="table-wrap table-wrap--tall"><table class="sticky-head"><thead><tr>
        <th>DXCC / multiplier</th><th>Band</th><th>Value</th><th>Found by</th><th>Candidate calls</th><th>Evidence</th><th>Reference activity</th><th>Confidence</th><th>Propagation %</th><th>Details</th>
      </tr></thead><tbody>${visible.map((row) => `<tr>
        <td title="${escapeAttr(row.entityLabel)}">${escapeHtml(displayMultiplier(row))}</td><td>${escapeHtml(row.band)}</td><td>${formatNumber(row.weightedValue)}</td><td>${escapeHtml(row.creditedSlots.join(', ') || 'Spots')}</td><td>${escapeHtml(row.representativeCallsigns.slice(0, 3).map(call => {
          const activity = deps.scpActivity?.(call);
          if (activity == null) return call;
          const label = typeof activity === 'number' ? formatNumber(activity) + ' per year' : activity;
          return call + ' (' + label + ')';
        }).join(', ') || 'N/A')}</td>
        <td>${escapeHtml(row.strongestEvidenceSource)}${row.strongestEvidenceSource !== 'None' ? ` · ${formatNumber((row.factors?.distinctRbnSkimmers || 0) + (row.factors?.distinctClusterSpotters || 0))} rx` : ''}</td><td>${row.factors?.sameBandActivity ? 'Same band' : (row.factors?.referenceActive ? 'Other band' : 'Off time')}</td>
        <td><span class="mult-op-confidence mult-op-confidence--${escapeAttr(row.confidence.toLowerCase().replace(/\s+/g, '-'))}">${escapeHtml(row.confidence)}</span></td>
        <td>${renderPropagationCell(row, propagation, receiver)}</td>
        <td><button type="button" class="mult-op-inspect" data-candidate-key="${escapeAttr(row.key)}" aria-label="Inspect ${escapeAttr(displayMultiplier(row))}">View</button></td>
      </tr>`).join('') || '<tr><td colspan="10">No opportunities match the active filters.</td></tr>'}</tbody></table></div>
    </section>`;
  }

  function renderDrilldown(candidate) {
    if (!candidate) return `<section class="mult-op-section" aria-labelledby="mult-op-detail-title"><div class="mult-op-section-head"><h2 id="mult-op-detail-title">Evidence drilldown</h2><p>Select an entity from the opportunity table.</p></div></section>`;
    const events = candidate.evidence || [];
    return `<section class="mult-op-section" aria-labelledby="mult-op-detail-title">
      <div class="mult-op-section-head"><h2 id="mult-op-detail-title">${escapeHtml(displayMultiplier(candidate))}${candidate.dxccPrefix && candidate.entityLabel !== candidate.dxccPrefix ? ` · ${escapeHtml(candidate.entityLabel)}` : ''}</h2><p>${escapeHtml(candidate.explanation)}</p></div>
      <dl class="mult-op-detail-facts">
        <div><dt>Multiplier group</dt><dd>${escapeHtml(candidate.group)}</dd></div><div><dt>Scope</dt><dd>${escapeHtml(candidate.countingScope)} / ${escapeHtml(candidate.scopeKey)}</dd></div>
        <div><dt>Comparison credits</dt><dd>${formatNumber(candidate.comparisonCredits.length)}</dd></div><div><dt>Rejected reference credits</dt><dd>${formatNumber(candidate.rejectedCredits.length)}</dd></div>
        <div><dt>RBN skimmers</dt><dd>${formatNumber(candidate.factors.distinctRbnSkimmers)}</dd></div><div><dt>Cluster spotters</dt><dd>${formatNumber(candidate.factors.distinctClusterSpotters)}</dd></div>
      </dl>
      <div class="table-wrap"><table><thead><tr><th>UTC</th><th>Source</th><th>Candidate</th><th>Receiver</th><th>Band</th><th>Frequency</th><th>SNR</th><th>Reference activity</th></tr></thead><tbody>
        ${events.slice(0, 300).map((event) => `<tr><td>${escapeHtml(formatDate(event.ts))}</td><td>${escapeHtml(event.source === 'rbn' ? 'RBN' : 'Cluster')}</td><td>${escapeHtml(event.dxCall)}</td><td>${escapeHtml(event.receiverCall)} (${escapeHtml(event.receiverContinent)})</td><td>${escapeHtml(event.band || candidate.band)}</td><td>${escapeHtml(event.freqKHz ?? event.freqMHz ?? '')}</td><td>${escapeHtml(event.snr ?? '')}</td><td>${event.referenceActivity?.sameBand ? 'Same band' : (event.referenceActivity?.anyBand ? 'Other band' : 'Off time')}</td></tr>`).join('') || '<tr><td colspan="8">No qualifying same-continent evidence loaded.</td></tr>'}
      </tbody></table></div>
    </section>`;
  }

  function render(model, options = {}) {
    if (!model?.supported) return `<div class="report-empty"><h2>Multiplier Opportunities</h2><p>${escapeHtml(model?.reason || 'Multiplier analysis is unavailable.')}</p></div>`;
    const filters = options.filters || {};
    const slots = options.slots || [];
    const bands = Array.from(new Set(model.candidates.map((row) => row.band))).sort();
    const candidates = model.candidates.filter((row) => {
      if (filters.search && !`${row.dxccPrefix || ''} ${row.entityLabel} ${row.entityKey} ${row.representativeCallsigns.join(' ')}`.toUpperCase().includes(filters.search.toUpperCase())) return false;
      if (filters.comparison && !row.creditedSlots.includes(filters.comparison)) return false;
      if (filters.band && row.band !== filters.band) return false;
      if (filters.confidence && row.confidence !== filters.confidence) return false;
      if (filters.evidence && row.strongestEvidenceSource !== filters.evidence) return false;
      return true;
    });
    const selected = candidates.find((row) => row.key === options.selectedCandidateKey) || candidates[0] || null;
    const incompatibilities = model.compatibility.filter((row) => !row.compatible);
    return `<div class="mult-op-report">
      <header class="mult-op-header"><div><h1>Multiplier Opportunities</h1></div>
        <div class="mult-op-controls">
          <label>Reference log<select id="mult-op-reference">${slots.map((slot) => option(slot.id, `${slot.id}: ${slot.callsign || slot.label}`, model.referenceSlotId)).join('')}</select></label>
          <label>Activity window<select id="mult-op-window">${[5, 10, 15, 30, 60].map((value) => option(String(value), `${value} minutes`, String(model.windowMinutes))).join('')}</select></label>
          <button type="button" data-mult-op-rbn${options.rbnStatus === 'loading' ? ' disabled' : ''}>${options.rbnStatus === 'error' ? 'Retry RBN' : 'Check RBN'}</button>
          ${options.rbnStatus === 'loading' ? `<span role="status" data-mult-op-rbn-progress>${escapeHtml(options.rbnProgress || 'Checking RBN…')}</span>` : ''}
          ${options.staticExport || !model.candidates.length ? '' : renderPropagationControls(options.propagation)}
        </div>
      </header>
      ${incompatibilities.length ? `<div class="notice warning">${escapeHtml(incompatibilities.map((row) => `${row.slotId}: ${row.reason}`).join(' '))} Incompatible logs are shown separately and excluded from gap totals.</div>` : ''}
      ${options.dataNotice ? `<div class="notice">${escapeHtml(options.dataNotice)}</div>` : ''}
      ${renderSummary(model)}
      ${renderBreakdown(model, candidates, filters.band)}
      <section class="mult-op-section mult-op-filters" aria-label="Opportunity filters">
        <label>Search<input id="mult-op-search" type="search" value="${escapeAttr(filters.search || '')}" placeholder="DXCC prefix or callsign"></label>
        <label>Comparison log<select id="mult-op-comparison">${option('', 'All comparison logs', filters.comparison || '')}${slots.filter((slot) => slot.id !== model.referenceSlotId).map((slot) => option(slot.id, `${slot.id}: ${slot.callsign || slot.label}`, filters.comparison || '')).join('')}</select></label>
        <label>Band<select id="mult-op-band">${option('', 'All bands', filters.band || '')}${bands.map((value) => option(value, value, filters.band || '')).join('')}</select></label>
        <label>Confidence<select id="mult-op-confidence">${option('', 'All confidence', filters.confidence || '')}${['High', 'Medium', 'Low', 'No evidence'].map((value) => option(value, value, filters.confidence || '')).join('')}</select></label>
        <label>Evidence source<select id="mult-op-evidence">${option('', 'All evidence', filters.evidence || '')}${['RBN + cluster', 'RBN', 'Cluster', 'None'].map((value) => option(value, value, filters.evidence || '')).join('')}</select></label>
      </section>
      ${renderTable(candidates, options.propagation, model.referenceCallsign)}
      ${renderDrilldown(selected)}
      <section class="mult-op-section" aria-labelledby="mult-op-export-title"><div class="mult-op-section-head"><h2 id="mult-op-export-title">Export</h2></div><div class="mult-op-export-actions">
        <button type="button" data-mult-op-export="ledger">Multiplier ledger CSV</button><button type="button" data-mult-op-export="candidates">Candidates CSV</button><button type="button" data-mult-op-export="evidence">Evidence CSV</button><button type="button" data-mult-op-export="bands">Band/mode CSV</button>
      </div></section>
      <details class="report-more"><summary>More</summary><p>Credits follow the implemented contest rules. Opportunity labels use comparison activity and reception evidence. Same-continent reception indicates propagation into the reference continent; it does not prove the reference station could complete a QSO and is not adjudication.</p></details>
    </div>`;
  }

  return { render };
}
