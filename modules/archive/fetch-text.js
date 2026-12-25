export function looksLikeLog(path, text) {
  if (typeof text !== 'string' || !text.trim() || /^\s*<(?:!doctype\s+html|html\b)/i.test(text)) return false;
  return (
    /^(?:[ \t]*(?:X-)?QSO\s*:|[ \t]*\[QSORecords[ \t]*[;\]])/im.test(text) ||
    /<eor>/i.test(text) ||
    /\.cbf$/i.test(path)
  );
}

export async function fetchArchiveText(candidateUrls, accept = () => true, responseTimeout = 6000) {
  const urls = Array.isArray(candidateUrls) ? candidateUrls.filter(Boolean) : [];
  let lastError = null;
  for (const url of urls) {
    const controller = new AbortController();
    let timer = setTimeout(() => controller.abort(), responseTimeout);
    try {
      const response = await fetch(url, { cache: 'no-store', signal: controller.signal });
      // Give a responding host longer to transfer a large log.
      clearTimeout(timer);
      timer = setTimeout(() => controller.abort(), 30000);
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const text = await response.text();
      if (accept(text)) return { url, text };
    } catch (err) {
      lastError = err;
    } finally {
      clearTimeout(timer);
    }
  }
  throw lastError || new Error('Archive fetch failed.');
}
