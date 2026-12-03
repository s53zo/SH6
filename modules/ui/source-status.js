(function initSourceStatus(globalScope) {
  'use strict';

  // Presentation only: these labels never authorize a fetch or a redirect.
  function classifySource(source) {
    const unknown = { mark: '', className: '' };
    if (typeof source !== 'string' || !/^https:\/\/[^/?#\\\s@]+(?:[/?#]|$)/i.test(source)) return unknown;
    try {
      // No base URL: relative resources must not inherit a trusted hostname.
      const url = new URL(source);
      if (url.protocol !== 'https:' || url.username || url.password || url.port) return unknown;
      if (url.hostname === 'azure.s53m.com') return { mark: '✓', className: 'source-local' };
      if (url.hostname === 'corsproxy.io' || url.hostname === 'api.allorigins.win') {
        return { mark: '✓', className: 'source-proxy' };
      }
    } catch (error) {
      return unknown;
    }
    return unknown;
  }

  function isProxy(source) {
    return classifySource(source).className === 'source-proxy';
  }

  function integritySourceStatus(data, slot, source) {
    if (!data) return 'pending';
    if (data.phase === 'station') {
      const station = source === 'RBN' ? slot.rbnState : slot.spotsState;
      if (station?.status === 'ready') return station.errors?.length || station.truncatedOfUs ? 'partial' : 'ok';
      if (station?.status === 'qrx') return 'qrx';
      return data.loading ? 'loading' : 'unavailable';
    }
    if (data.currentCheckValid) return 'ok';
    if (data.loading && (source === 'RBN' || data.phase !== 'rbn')) return 'loading';
    const coverage = (data.progressCoverage || []).filter(entry => entry.source === source);
    if (!coverage.length) return 'unavailable';
    if (coverage.every(entry => entry.status === 'loaded')) return 'ok';
    return coverage.some(entry => entry.status !== 'unavailable') ? 'partial' : 'unavailable';
  }

  globalScope.SH6SourceStatus = { classifySource, isProxy, integritySourceStatus };
})(globalThis);
