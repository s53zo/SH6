/* Completed-QSO evidence estimates activity; it does not measure TX/RX duration. */
(() => {
  'use strict';
  const MINUTE = 60000;
  const LABELS = { RUN: 'RUN only', RUN_INBAND: 'RUN + INBAND S&P', RUN_SEARCH: 'RUN + off-band S&P', RUN_BOTH: 'RUN + INBAND + off-band S&P', SP: 'S&P only', UNKNOWN: 'Uncertain time', BREAK: 'Station inactivity' };
  const stateRole = roles => {
    // Unknown evidence must not be silently credited to one of the five styles.
    if (!roles.size || roles.has('UNKNOWN')) return 'UNKNOWN';
    if (!roles.has('RUN')) return 'SP';
    if (roles.has('INBAND') && roles.has('SEARCH')) return 'RUN_BOTH';
    if (roles.has('INBAND')) return 'RUN_INBAND';
    return roles.has('SEARCH') ? 'RUN_SEARCH' : 'RUN';
  };
  const normalizeGap = (value) => Math.max(1, Math.min(15, Math.round(Number(value) || 5)));
  const roleOf = (q) => !q.isQtc && Number.isFinite(q.freq) && ['RUN', 'INBAND', 'SEARCH'].includes(q.operatingStyleRole) ? q.operatingStyleRole : 'UNKNOWN';
  function radioOf(q, meta) {
    const explicit = q.radioId ?? q.txId ?? q.raw?.TX_ID ?? q.raw?.TRANSMITTER_ID ?? q.raw?.RADIO_ID ?? q.raw?.RADIO;
    if (explicit !== null && explicit !== undefined && explicit !== '') return String(explicit);
    // The existing Cabrillo parser intentionally consumes TX tails only for
    // multi-op logs. Read the unambiguous standard CQWW single-op tail solely
    // as supporting evidence, leaving parsed exchanges and scoring unchanged.
    const tokens = String(q.rawLine || '').trim().split(/\s+/);
    if (/CQ[- ]?WW|CQ-WW/i.test(meta.contestId || '') && tokens.length === 12 && tokens[0] === 'QSO:' && /^(0|1)$/.test(tokens[11])) return tokens[11];
    return null;
  }
  function build(qsos, meta = {}, options = {}) {
    const gap = normalizeGap(options.gapMinutes);
    const threshold = Math.max(2, Number(options.breakThreshold) || 15);
    const valid = (qsos || []).filter((q) => Number.isFinite(q?.ts)).slice().sort((a,b) => a.ts-b.ts || (a.qsoNumber || 0)-(b.qsoNumber || 0));
    const empty = { available: false, gap, threshold, rows: [], bands: [], hours: [], periods: [], sessions: [], dualMinutes: 0, missingTime: (qsos || []).length-valid.length };
    if (!valid.length) return empty;
    const first = Math.floor(valid[0].ts/MINUTE), last = Math.floor(valid[valid.length-1].ts/MINUTE);
    // Refuse pathological multi-year minute grids instead of blocking the UI.
    if (last-first > 1100000) return { ...empty, reason: 'Observation interval exceeds two years. Select a shorter period.' };
    const minutes = new Map(), streams = new Map();
    const add = (minute, band, role) => {
      if (!minutes.has(minute)) minutes.set(minute, new Map());
      const bands = minutes.get(minute);
      if (!bands.has(band)) bands.set(band, new Set());
      bands.get(band).add(role);
    };
    for (const q of valid) {
      const minute = Math.floor(q.ts/MINUTE), role = roleOf(q), band = q.band || 'Unknown';
      add(minute, band, role);
      if (q.isQtc) continue;
      const key = `${band}|${q.mode || ''}`;
      if (!streams.has(key)) streams.set(key, []);
      streams.get(key).push(q);
    }
    for (const stream of streams.values()) {
      for (let i=1; i<stream.length; i++) {
        const a=stream[i-1], b=stream[i], role=roleOf(a);
        if (role==='UNKNOWN' || role!==roleOf(b) || b.ts-a.ts>gap*MINUTE) continue;
        // A change of RUN frequency is a transition, not evidence of continued CQing.
        const radius = /SSB|PHONE/i.test(a.mode || '') ? .004 : .002;
        if (role==='RUN' && Math.abs(a.freq-b.freq)>radius+1e-9) continue;
        for (let m=Math.floor(a.ts/MINUTE)+1; m<Math.floor(b.ts/MINUTE); m++) add(m,a.band || 'Unknown',role);
      }
    }
    const occupied=Array.from(new Set(valid.map(q=>Math.floor(q.ts/MINUTE))));
    const breaks=new Set();
    for (let i=1; i<occupied.length; i++) {
      if (occupied[i]-occupied[i-1]>threshold) {
        for(let m=occupied[i-1]+1;m<occupied[i];m++) breaks.add(m);
      }
    }
    const totals=Object.fromEntries(Object.keys(LABELS).map(k=>[k,0]));
    const bandTotals=new Map(), hours=new Map(), states=[];
    for(let m=first;m<=last;m++) {
      const bands=minutes.get(m) || new Map(), roles=new Set();
      const runBands=[];
      for(const [band,set] of bands) {
        set.forEach(r=>roles.add(r));
        if (!bandTotals.has(band)) bandTotals.set(band,Object.fromEntries(Object.keys(LABELS).map(k=>[k,0])));
        if (!breaks.has(m)) bandTotals.get(band)[stateRole(set)]++;
        if(set.size===1 && set.has('RUN')) runBands.push(band);
      }
      const role=breaks.has(m)?'BREAK':roles.size?stateRole(roles):'UNKNOWN';
      totals[role]++;
      const hour=Math.floor(m/60)*60;
      if(!hours.has(hour)) hours.set(hour,{minute:hour,...Object.fromEntries(Object.keys(LABELS).map(k=>[k,0]))});
      hours.get(hour)[role]++;
      states.push({minute:m,role,runBands:role==='RUN'?runBands.sort():[]});
    }
    const periods=[], active=new Map();
    const lowerBound = ts => {
      let lo=0,hi=valid.length;
      while(lo<hi){const mid=(lo+hi)>>1;if(valid[mid].ts<ts)lo=mid+1;else hi=mid;}
      return lo;
    };
    const category=String(meta.categoryOperator || meta.category || '').toUpperCase();
    const operatorKind=category.includes('MULTI') || /^M[\/ ]?[12MS]/.test(category)?'multi':category.includes('SINGLE') || /^SO\b/.test(category)?'single':'unknown';
    const finish=(key,segment)=>{
      if(segment.end-segment.start+1<3) return;
      const supporting=valid.slice(lowerBound(segment.start*MINUTE),lowerBound((segment.end+1)*MINUTE)).filter(q=>!q.isQtc && q.operatingStyleRole==='RUN' && segment.bands.includes(q.band));
      const counts=segment.bands.map(band=>supporting.filter(q=>q.band===band));
      if(counts.some(list=>list.length<4 || list[list.length-1].ts-list[0].ts<2*MINUTE)) return;
      // Require a stable frequency for at least 80% of evidence on each band.
      if(counts.some(list=>{
        const frequencies=list.map(q=>q.freq).sort((a,b)=>a-b);
        let j=0,max=0;
        for(let i=0;i<frequencies.length;i++) {
          while(frequencies[i]-frequencies[j]>.004+1e-9) j++;
          max=Math.max(max,i-j+1);
        }
        return max/list.length<.8;
      })) return;
      let switches=0;
      for(let i=1;i<supporting.length;i++) if(supporting[i].band!==supporting[i-1].band) switches++;
      if(switches<4) return;
      const radios=Array.from(new Set(supporting.map(q=>radioOf(q,meta)).filter(v=>v!==null))).sort();
      periods.push({start:segment.start*MINUTE,end:(segment.end+1)*MINUTE,minutes:segment.end-segment.start+1,bands:segment.bands,qsos:supporting.length,counts:counts.map(list=>list.length),rate:supporting.length*60/(segment.end-segment.start+1),switches,radios,label:operatorKind==='single'?'Possible 2BSIQ':'Dual RUN',operatorKind});
    };
    for(const state of states) {
      const keys=new Set();
      for(let i=0;i<state.runBands.length;i++) for(let j=i+1;j<state.runBands.length;j++) {
        const bands=[state.runBands[i],state.runBands[j]], key=bands.join('|');
        keys.add(key);
        if(active.has(key)) active.get(key).end=state.minute;
        else active.set(key,{start:state.minute,end:state.minute,bands});
      }
      for(const [key,segment] of active) if(!keys.has(key)){finish(key,segment);active.delete(key);}
    }
    for(const [key,segment] of active) finish(key,segment);
    periods.sort((a,b)=>a.start-b.start || a.end-b.end);
    const dual=new Set(), dualBands=new Map();
    periods.forEach(p=>{for(let m=p.start/MINUTE;m<p.end/MINUTE;m++) {
      dual.add(m);
      if(!dualBands.has(m)) dualBands.set(m,new Set());
      p.bands.forEach(band=>dualBands.get(m).add(band));
    }});
    const dualLabel=operatorKind==='single'?'Possible 2BSIQ (subset of RUN only)':'Dual RUN (subset of RUN only)';
    const dualRow=(n,qsos,total)=>({role:'DUAL',label:dualLabel,subset:true,minutes:n,pct:total?n*100/total:0,qsos,rate:n?qsos*60/n:null});
    hours.forEach(h=>{h.DUAL=0;});
    dual.forEach(m=>{hours.get(Math.floor(m/60)*60).DUAL++;});
    // Preserve chronological placement: composition totals cannot locate activity in time.
    hours.forEach(h=>{h.timeline=[];});
    states.forEach(s=>{
      const h=hours.get(Math.floor(s.minute/60)*60), offset=s.minute-h.minute;
      const role=s.role==='RUN' && dual.has(s.minute)?'DUAL':s.role;
      const previous=h.timeline[h.timeline.length-1];
      if(previous && previous.role===role && previous.offset+previous.minutes===offset) previous.minutes++;
      else h.timeline.push({role,offset,minutes:1});
    });
    // Session grouping does not manufacture dual-RUN minutes across transitions.
    const sessions=[];
    for(const period of periods) {
      const previous=sessions[sessions.length-1];
      const distance=previous?(period.start-previous.end)/MINUTE:Infinity;
      const continued=previous && (distance<=0 || (distance<=gap
        && previous.segments.some(p=>p.end===previous.end && p.bands.some(b=>period.bands.includes(b)))
        && states.slice(previous.end/MINUTE-first,period.start/MINUTE-first).every(s=>s.role==='RUN')));
      if(continued) {previous.segments.push(period);previous.end=Math.max(previous.end,period.end);}
      else sessions.push({start:period.start,end:period.end,segments:[period],label:period.label});
    }
    sessions.forEach(session=>{
      const evidenceMinutes=new Set();
      session.segments.forEach(p=>{for(let m=p.start/MINUTE;m<p.end/MINUTE;m++) evidenceMinutes.add(m);});
      session.minutes=evidenceMinutes.size;
      session.spanMinutes=(session.end-session.start)/MINUTE;
      session.transitionMinutes=session.spanMinutes-session.minutes;
      session.bands=Array.from(new Set(session.segments.flatMap(p=>p.bands))).sort();
      session.radios=Array.from(new Set(session.segments.flatMap(p=>p.radios))).sort();
      session.qsos=valid.slice(lowerBound(session.start),lowerBound(session.end)).filter(q=>!q.isQtc && evidenceMinutes.has(Math.floor(q.ts/MINUTE)) && dualBands.get(Math.floor(q.ts/MINUTE))?.has(q.band)).length;
      session.rate=session.qsos*60/session.minutes;
    });
    const makeRows=(values,counts,total)=>Object.entries(LABELS).map(([role,label])=>({role,label,minutes:values[role] || 0,pct:total?(values[role] || 0)*100/total:0,qsos:counts[role] || 0,rate:values[role]>0 && !['UNKNOWN','BREAK'].includes(role)?(counts[role] || 0)*60/values[role]:null}));
    const counts=Object.fromEntries(Object.keys(LABELS).map(k=>[k,0]));
    // Rate numerators must match the exclusive elapsed-time denominator.
    const stateByMinute=new Map(states.map(s=>[s.minute,s.role]));
    valid.filter(q=>!q.isQtc).forEach(q=>{const role=stateByMinute.get(Math.floor(q.ts/MINUTE));counts[role]=(counts[role] || 0)+1;});
    const dualQsos=valid.filter(q=>!q.isQtc && dual.has(Math.floor(q.ts/MINUTE))).length;
    return {available:true,gap,threshold,start:first*MINUTE,end:(last+1)*MINUTE,elapsedMinutes:last-first+1,rows:makeRows(totals,counts,last-first+1),dualRow:dualRow(dual.size,dualQsos,last-first+1),bands:Array.from(bandTotals,([band,values])=>{
      const count=Object.fromEntries(Object.keys(LABELS).map(k=>[k,0]));
      valid.filter(q=>!q.isQtc && (q.band || 'Unknown')===band).forEach(q=>{const set=minutes.get(Math.floor(q.ts/MINUTE))?.get(band);const role=set?stateRole(set):'UNKNOWN';count[role]=(count[role] || 0)+1;});
      const total=Object.values(values).reduce((a,b)=>a+b,0);
      let overlap=0;dualBands.forEach(bands=>{if(bands.has(band))overlap++;});
      const dualCount=valid.filter(q=>!q.isQtc && (q.band || 'Unknown')===band && dualBands.get(Math.floor(q.ts/MINUTE))?.has(band)).length;
      return {band,minutes:total,rows:makeRows(values,count,total),dualRow:dualRow(overlap,dualCount,total)};
    }),hours:Array.from(hours.values()),states,periods,sessions,dualMinutes:dual.size,operatorKind,missingTime:empty.missingTime};
  }
  const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const num=v=>Number(v).toFixed(1).replace(/\.0$/,'');
  const utc=ts=>new Date(ts).toISOString().slice(0,16).replace('T',' ')+'Z';
  const table=(heads,rows)=>`<div class="table-wrap"><table class="mtc operating-time-table"><thead><tr class="thc">${heads.map(h=>`<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${rows.map((r,i)=>`<tr class="${i%2?'td0':'td1'}">${r.map(c=>`<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
  function controls(gap=5) { return `<div class="operating-time-controls no-print"><label>Maximum activity gap: <input type="range" class="operating-time-gap" min="1" max="15" step="1" value="${normalizeGap(gap)}"> <output class="operating-time-gap-value">${normalizeGap(gap)}</output> minutes</label></div><p data-report-note data-note-title="Activity gap">The gap limit bridges nearby same-style QSOs. Style changes and unsupported gaps remain unclassified. The separate break threshold identifies breaks.</p>`; }
  function notes(model,{compact=false}={}) {
    if(!model.available) return '';
    const sp=model.rows.filter(r=>['SP','RUN_INBAND','RUN_SEARCH','RUN_BOTH'].includes(r.role)).reduce((n,r)=>n+r.minutes,0);
    return `<p>Estimated elapsed time: ${num(model.elapsedMinutes)} min (${utc(model.start)} to ${utc(model.end)}, end exclusive). Minutes with S&amp;P activity: ${num(sp)} min. Activity gap: ${model.gap} min; break threshold: ${model.threshold} min. Completed contacts provide minute-resolution activity estimates, including the first and last occupied minutes. RUN only already includes its dual-RUN subset.</p>${compact?'':`
      <p>Each station minute belongs to one category. “+” means styles assigned within the same minute, not necessarily simultaneous transmission. S&amp;P only includes INBAND, off-band or both without RUN assigned in that minute. Unknown evidence makes a minute uncertain. Rates count all contacts in the corresponding category’s minutes, including duplicates; these are not total per-style QSO counts. QTCs are unclassified and interrupt station inactivity. Records without time excluded: ${model.missingTime}.</p>
      ${model.operatorKind==='single'?'<p>2BSIQ: one operator synchronizes exchanges on two RUN bands, transmitting one signal at a time. <a href="https://www.qsl.net/ct1boh/2bsiq/" target="_blank" rel="noopener">CT1BOH explanation</a>.</p>':'<p>Dual RUN indicates concurrent RUN activity on different bands, not a single-operator technique.</p>'}`}`;
  }
  function render(model,{compact=false,slot='A',showNotes=true,hourSeries=[]}={}) {
    if(!model.available) return `<p>${esc(model.reason || 'No timed activity available for time analysis.')}</p>`;
    const withSubset=(rows,subset)=>rows.flatMap(r=>r.role==='RUN'?[r,subset]:[r]);
    const summary=table(['Estimated elapsed-time category','Minutes','Time %',...(compact?[]:['QSOs in these minutes','QSOs/hour'])],withSubset(model.rows,model.dualRow).map(r=>[esc(r.subset?'↳ '+r.label:r.label),num(r.minutes),num(r.pct)+'%',...(compact?[]:[num(r.qsos),r.rate==null?'—':num(r.rate)])]));
    const missingNotice=model.missingTime?`<p class="state-warning">${model.missingTime} records without time excluded from this estimate.</p>`:'';
    const note=showNotes?`<details class="operating-analysis-details"><summary>Analysis details</summary>${notes(model,{compact})}</details>`:'';
    if(compact) return `<section class="operating-time-summary"><h3>Operating-style time</h3><p>Each station minute is counted once; “+” means styles assigned within that minute.</p>${summary}${missingNotice}${note}</section>`;
    const chartLabels={RUN:'RUN only (other)',DUAL:model.dualRow.label,...Object.fromEntries(Object.entries(LABELS).filter(([k])=>k!=='RUN'))};
    const blockLabels={RUN:'RUN only',DUAL:model.operatorKind==='single'?'2BSIQ':'Dual RUN',RUN_INBAND:'RUN + INBAND',RUN_SEARCH:'RUN + off-band',RUN_BOTH:'RUN + both S&P',SP:'S&P only',UNKNOWN:'Uncertain',BREAK:'Inactive'};
    const hourlyQsos=new Map(hourSeries.map(h=>[h.hour,h.qsos]));
    const bars=model.hours.map(h=>{
      const qsoCount=hourlyQsos.get(h.minute/60) || 0;
      const ranges=h.timeline.map(r=>{
        const from=utc((h.minute+r.offset)*MINUTE),to=utc((h.minute+r.offset+r.minutes)*MINUTE);
        const label=`${chartLabels[r.role]}: ${from} to ${to} (exclusive), ${r.minutes} min`;
        return `<span class="operating-time-block operating-time-${r.role.toLowerCase()}" style="left:${r.offset/60*100}%;width:${r.minutes/60*100}%" title="${esc(label)}"><span class="operating-time-block-label">${esc(blockLabels[r.role])}</span></span>`;
      }).join('');
      return `<div class="operating-time-hour"><span>${esc(utc(h.minute*MINUTE))}</span><div class="operating-time-stack" role="img" aria-label="${esc(utc(h.minute*MINUTE)+': '+h.timeline.map(r=>`${chartLabels[r.role]} minute ${r.offset}–${r.offset+r.minutes}`).join(', '))}">${ranges}<span class="operating-time-minute-grid" aria-hidden="true"></span></div><button type="button" class="operating-time-drill no-print" data-slot="${esc(slot)}" data-start="${h.minute*MINUTE}" data-end="${(h.minute+60)*MINUTE}" aria-label="Show ${qsoCount} QSOs for ${esc(utc(h.minute*MINUTE))}">${qsoCount} QSO</button></div>`;
    }).join('');
    const bandRows=model.bands.flatMap(b=>withSubset(b.rows,b.dualRow).filter(r=>r.minutes).map(r=>[esc(b.band),esc(r.subset?'↳ '+r.label:r.label),num(r.minutes),num(r.pct)+'%',num(r.qsos),r.rate==null?'—':num(r.rate)]));
    return `<section class="operating-time-summary"><h3>Operating-style time</h3><p>Each station minute is counted once. “+” means activity within the same minute, not necessarily simultaneous transmission. QSO columns count contacts in these minutes, not total contacts by style.</p>${summary}${missingNotice}
      <h3>Hourly operating-style timeline</h3><p class="no-print"><button type="button" class="operating-time-image" data-slot="${esc(slot)}" data-format="jpg">Download JPG</button> <button type="button" class="operating-time-image" data-slot="${esc(slot)}" data-format="png">Download PNG</button> <span class="operating-time-image-status" role="status"></span></p><div class="operating-time-legend">${Object.keys(chartLabels).map(k=>`<span><i class="operating-time-${k.toLowerCase()}"></i>${esc(chartLabels[k])}</span>`).join('')}</div><p data-report-note data-note-title="Timeline key">Thin lines mark minutes; stronger lines mark five minutes. Hover blocks for UTC intervals. Blank areas are outside the observed log span.</p><div class="operating-time-hour operating-time-ruler" aria-hidden="true"><span>Minute within hour</span><div class="operating-time-axis"><span>00</span><span>15</span><span>30</span><span>45</span><span>60</span></div><span class="operating-time-ruler-spacer no-print"></span></div>${bars}
      <details><summary>Per-band activity minutes</summary><p>Band minutes overlap and may exceed elapsed station time. Each band minute is counted once using the styles assigned on that band. Subset rows are included in RUN only.</p>${table(['Band','Activity category','Activity min','Band time %','QSOs in these minutes','QSOs/hour'],bandRows)}</details>
      ${note}</section>`;
  }
  // Draw from the complete model so exports never depend on viewport or compare-panel width.
  function timelineCanvas(model, { station = '', contest = '' } = {}) {
    if (!model.available || !model.hours.length) throw new Error('No timeline available to export.');
    const colors = { RUN:'#2563eb', DUAL:'#0891b2', RUN_INBAND:'#15803d', RUN_SEARCH:'#b45309', RUN_BOTH:'#9333ea', SP:'#be185d', UNKNOWN:'#94a3b8', BREAK:'#334155' };
    const labels = { RUN:'RUN only (other)', DUAL:model.dualRow.label, ...Object.fromEntries(Object.entries(LABELS).filter(([key])=>key!=='RUN')) };
    const short = { RUN:'RUN only', DUAL:model.operatorKind==='single'?'2BSIQ':'Dual RUN', RUN_INBAND:'RUN + INBAND', RUN_SEARCH:'RUN + off-band', RUN_BOTH:'RUN + both S&P', SP:'S&P only', UNKNOWN:'Uncertain', BREAK:'Inactive' };
    const width = 1440, left = 220, right = 40, rowHeight = 36, top = 260;
    const height = top + model.hours.length * rowHeight + 110;
    const canvas = document.createElement('canvas');
    // Bound unusually long logs to a portable canvas size while retaining all hours.
    const scale = Math.min(2, 16000 / height);
    canvas.width = Math.round(width * scale);
    canvas.height = Math.round(height * scale);
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Image export is unavailable in this browser.');
    ctx.scale(scale, scale);
    ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, width, height);
    const text = (value, x, y, size=16, color='#0f172a') => {
      ctx.font = `${size}px Arial, sans-serif`; ctx.fillStyle = color; ctx.fillText(String(value), x, y, width-x-right);
    };
    text('Hourly operating-style timeline', 40, 48, 28);
    text([station, contest].filter(Boolean).join(' · '), 40, 80, 20);
    text(`${utc(model.start)} – ${utc(model.end)} UTC (end exclusive)`, 40, 110);
    Object.entries(labels).forEach(([role,label], i) => {
      const x=40+(i%3)*460, y=142+Math.floor(i/3)*28;
      ctx.fillStyle=colors[role]; ctx.fillRect(x,y-13,16,16);
      text(label,x+24,y,15);
    });
    text('Hour starting (UTC)',40,top-16,15);
    const plotWidth=width-left-right;
    for (const minute of [0,15,30,45,60]) text(String(minute).padStart(2,'0'),left+minute/60*plotWidth-8,top-16,14);
    model.hours.forEach((hour,index)=>{
      const y=top+index*rowHeight;
      text(utc(hour.minute*MINUTE),40,y+21,15);
      ctx.fillStyle='#f1f5f9'; ctx.fillRect(left,y,plotWidth,28);
      hour.timeline.forEach(range=>{
        const x=left+range.offset/60*plotWidth, w=range.minutes/60*plotWidth;
        ctx.fillStyle=colors[range.role]; ctx.fillRect(x,y,w,28);
        ctx.font='13px Arial, sans-serif';
        if(ctx.measureText(short[range.role]).width+10<w) text(short[range.role],x+5,y+19,13,'#ffffff');
      });
      for(let minute=0;minute<=60;minute++) {
        const x=left+minute/60*plotWidth;
        ctx.strokeStyle=minute%5===0?'rgba(15,23,42,.4)':'rgba(15,23,42,.18)';
        ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x,y+28);ctx.stroke();
      }
      ctx.strokeStyle='#64748b';ctx.strokeRect(left,y,plotWidth,28);
    });
    const footer=top+model.hours.length*rowHeight;
    text(`Estimated operating styles · Maximum activity gap: ${model.gap} min · Station inactivity threshold: ${model.threshold} min`,40,footer+26,15);
    text('Thin lines: minutes; stronger lines: five minutes. Blank areas are outside the observed log span.',40,footer+52,15);
    text('“+” means activity within the same minute, not necessarily simultaneous transmission. · SH6',40,footer+78,15);
    return canvas;
  }
  function csv(model) {
    const rows=[['Section','Band/style','From UTC','To UTC exclusive','Minutes','Time percent','QSOs','QSOs/hour','Evidence'],['settings','Maximum activity gap','','',model.gap],['settings','Break threshold','','',model.threshold]];
    model.rows.forEach(r=>rows.push(['elapsed',r.label,model.start?utc(model.start):'',model.end?utc(model.end):'',r.minutes,r.pct,r.qsos,r.rate]));
    if(model.dualRow) {const r=model.dualRow;rows.push(['elapsed subset',r.label,utc(model.start),utc(model.end),r.minutes,r.pct,r.qsos,r.rate,'Already included in RUN only']);}
    model.bands.forEach(b=>b.rows.forEach(r=>rows.push(['band',`${b.band} ${r.label}`,'','',r.minutes,r.pct,r.qsos,r.rate])));
    model.bands.forEach(b=>{const r=b.dualRow;rows.push(['band subset',`${b.band} ${r.label}`,'','',r.minutes,r.pct,r.qsos,r.rate,'Already included in band RUN only']);});
    model.hours.forEach(h=>Object.keys(LABELS).forEach(k=>rows.push(['hourly',LABELS[k],utc(h.minute*MINUTE),utc((h.minute+60)*MINUTE),h[k]])));
    model.hours.forEach(h=>rows.push(['hourly subset',model.dualRow.label,utc(h.minute*MINUTE),utc((h.minute+60)*MINUTE),h.DUAL,'','','','Already included in hourly RUN only']));
    model.sessions.forEach(s=>rows.push(['dual RUN session',s.bands.join(' + '),utc(s.start),utc(s.end),s.minutes,'',s.qsos,s.rate,`${s.label}; ${s.spanMinutes} span minutes; ${s.transitionMinutes} transition minutes; ${s.segments.length} band-pair segments; radio IDs: ${s.radios.join(', ') || 'unavailable'}`]));
    model.periods.forEach(p=>rows.push(['dual RUN',p.bands.join(' + '),utc(p.start),utc(p.end),p.minutes,'',p.qsos,p.rate,`${p.label}; ${p.switches} alternations; radio IDs: ${p.radios.join(', ') || 'unavailable'}`]));
    // This standalone classic script follows modules/export/csv.js for text cells.
    const cell = value => {
      const text = String(value ?? '');
      const prefix = typeof value === 'string' && /^(?:[\t\r\n]|\s*[=+@-])/.test(text) ? "'" : '';
      return '"' + prefix + text.replace(/"/g, '""') + '"';
    };
    return rows.map(row => row.map(cell).join(',')).join('\r\n');
  }
  globalThis.SH6OperatingTime={build,render,notes,controls,csv,normalizeGap,timelineCanvas};
})();
