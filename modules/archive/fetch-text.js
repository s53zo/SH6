export async function fetchArchiveText(candidateUrls, accept = () => true) {
  const urls = Array.isArray(candidateUrls) ? candidateUrls.filter(Boolean) : [];
  let lastError = null;
  for (const url of urls) {
    try {
      const response = await fetch(url, { cache: 'no-store' });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const text = await response.text();
      if (accept(text)) return { url, text };
    } catch (err) {
      lastError = err;
    }
  }
  throw lastError || new Error('Archive fetch failed.');
}
