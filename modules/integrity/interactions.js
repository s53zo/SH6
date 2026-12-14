(function (api) {
  'use strict';

  api.bindIntegrity = function bindIntegrity(reportId, deps) {
    const { state, getActiveCompareSlots, integrityModels, integrityScoreKey, loadIntegrityEvidence, renderActiveReport, loadIntegrityMultiplierSpots, dom, getSlotById, integrityOffRunTargets, integritySpotTargetsKey, calculateIntegrityImpacts, integrityProvenance } = deps;
    if(reportId==='log_integrity_review' && deps.reports[state.activeIndex]?.id===reportId) {
      for(const {slot,id} of getActiveCompareSlots()) {
        const model=integrityModels.get(id);if(!model || !slot)continue;
        const data=model.multiplierSpots ||= {windowMinutes:10};
        const key=integrityScoreKey(slot);
        const evidenceKey=JSON.stringify([key,model.generation || 0]);
        if(data.currentCheckValid && !model.loading && model.evidenceAutoAttempt!==evidenceKey && model.evidenceAutoScheduled!==evidenceKey){
          model.evidenceAutoScheduled=evidenceKey;
          queueMicrotask(()=>{
            if(model.evidenceAutoScheduled===evidenceKey)delete model.evidenceAutoScheduled;
            if(deps.reports[state.activeIndex]?.id===reportId && integrityModels.get(id)===model && integrityScoreKey(slot)===key && model.multiplierSpots?.currentCheckValid && !model.loading){model.evidenceAutoAttempt=evidenceKey;loadIntegrityEvidence(id);}
          });
        }
        if (data.awaitingStationRetry && !data.loading) {
          const stationSources = [slot.spotsState, slot.rbnState];
          if (stationSources.every(source => source?.status === 'ready')) {
            data.awaitingStationRetry = false;
            delete data.autoAttempt;
          } else if (stationSources.every(source => !['qrx', 'loading'].includes(source?.status))) {
            data.awaitingStationRetry = false;
            data.status = 'Station spots are unavailable. Retry loading Spots/RBN to calculate the review.';
            queueMicrotask(() => { if (deps.reports[state.activeIndex]?.id === reportId) renderActiveReport(); });
          }
        }
        if(data.autoAttempt===key || data.autoScheduled===key || data.loading)continue;
        data.autoScheduled=key;
        queueMicrotask(()=>{
          if(data.autoScheduled===key)delete data.autoScheduled;
          if(deps.reports[state.activeIndex]?.id===reportId && integrityModels.get(id)===model && integrityScoreKey(slot)===key && !data.loading) {data.autoAttempt=key;loadIntegrityMultiplierSpots(id);}
        });
      }
    }
    dom.viewContainer.querySelectorAll('[data-integrity-spots]').forEach(button=>button.addEventListener('click',()=>loadIntegrityMultiplierSpots(button.dataset.integritySpots, true)));
    dom.viewContainer.querySelectorAll('[data-integrity-spots-cancel]').forEach(button=>button.addEventListener('click',()=>{const data=integrityModels.get(button.dataset.integritySpotsCancel)?.multiplierSpots;if(data){data.controller?.abort();data.status='Cancelling spot loading… Results remain withheld.';renderActiveReport();}}));
    dom.viewContainer.querySelectorAll('[data-integrity-spot-window]').forEach(input=>input.addEventListener('change',()=>{
      const model=integrityModels.get(input.dataset.integritySpotWindow),slot=getSlotById(input.dataset.integritySpotWindow);if(!model || !slot)return;
      const data=model.multiplierSpots ||= {};data.windowMinutes=Math.max(1,Math.min(60,Number(input.value) || 10));
      const selection=integrityOffRunTargets(slot),targets=selection.targets;data.operatingSelection=selection;
      if(!data.loading && data.history?.status==='loaded' && data.key===integritySpotTargetsKey(targets)){data.rows=deps.integrityModules.correlateMultiplierSpots(targets,data.history.spots,data.windowMinutes);data.currentCheckValid=true;}
      else {data.rows=[];data.status='Load cluster/RBN history for the current multiplier contacts before calculating spot timing.';}
      renderActiveReport();
    }));
    dom.viewContainer.querySelectorAll('[data-integrity-all]').forEach(button=>button.addEventListener('click',()=>{const model=integrityModels.get(button.dataset.integrityAll);if(model){model.showAllTimelines=true;renderActiveReport();}}));
    dom.viewContainer.querySelectorAll('[data-integrity-impact]').forEach(button=>button.addEventListener('click',()=>calculateIntegrityImpacts(button.dataset.integrityImpact)));
    dom.viewContainer.querySelectorAll('[data-integrity-load]').forEach(button=>button.addEventListener('click',()=>loadIntegrityEvidence(button.dataset.integrityLoad)));
    dom.viewContainer.querySelectorAll('[data-integrity-setting], [data-integrity-filter]').forEach(input=>input.addEventListener('change',()=>{
      const model=integrityModels.get(input.dataset.slot),slot=getSlotById(input.dataset.slot);
      if(!model || !slot) return;
      if(input.hasAttribute('data-integrity-filter')) model.filter=input.value;
      else {
        const key=input.dataset.integritySetting;
        model[key]=Math.max(key==='minBands'?2:1,Math.min(key==='minBands'?6:60,Number(input.value) || (key==='minBands'?3:5)));
        model.cases=deps.integrityModules.detectSequences((slot.fullQsoData || slot.qsoData)?.qsos || [],model);
        model.impacts={};model.generation=(model.generation || 0)+1;model.status='Thresholds changed; review refreshed candidates.';
        for(const call of new Set(model.cases.map(c=>c.call))) {const e=model.evidence[call];if(e?.records) deps.integrityModules.compareCases(model.cases.filter(c=>c.call===call),(slot.fullQsoData || slot.qsoData)?.qsos || [],e.records,(slot.fullDerived || slot.derived)?.contestMeta?.stationCallsign,e.sourceKind,{contest:(slot.fullDerived || slot.derived)?.contestMeta?.contestId,entrantReconstructed:integrityProvenance(slot)});}

      }
      renderActiveReport();
    }));
  };
})(globalThis.SH6ReportFeatures ??= {});
