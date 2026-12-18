// Optional loopback service. Expose only GET /cors/ubn via the HTTPS reverse proxy.
import { createServer } from 'node:http';
import { publicReportQuery } from '../modules/ubn/model.js';
let active = 0;
createServer(async (req, res) => {
  const origin = req.headers.origin || '';
  if (/^https:\/\/(s53zo\.github\.io|s53m\.com)$|^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin))
    res.setHeader('Access-Control-Allow-Origin', origin);
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Content-Type', 'text/plain; charset=utf-8');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  if (req.method !== 'GET' || !req.url.startsWith('/cors/ubn?')) return res.writeHead(404).end();
  if (active >= 3) return res.writeHead(503).end();
  const base = 'https://ua9qcq.com/ubnlog.php?';
  let query;
  try {
    query = publicReportQuery(base + req.url.slice(10));
  } catch {
    return res.writeHead(400).end();
  }
  active++;
  try {
    const upstream = await fetch(base + 'lang=en&' + query, {
      redirect: 'error',
      signal: AbortSignal.timeout(20000)
    });
    if (!upstream.ok) throw Error();
    let bytes = 0;
    const chunks = [];
    for await (const chunk of upstream.body) {
      bytes += chunk.length;
      if (bytes > 32 * 1024 * 1024) throw Error();
      chunks.push(chunk);
    }
    const html = Buffer.concat(chunks);
    if (!html.includes('Decoding the color scheme')) throw Error();
    res.end(html);
  } catch {
    res.writeHead(502).end();
  } finally {
    active--;
  }
}).listen(8766, '127.0.0.1');
