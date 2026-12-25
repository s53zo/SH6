import { land } from '../geography/land.js?v=6.14.0';
import { minute, windowRows, group } from './model.js?v=6.14.0';
import { escape, utc, number } from './display.js?v=6.14.0';

const rad = Math.PI / 180;
function project(point) {
  return [(180 + point.lon) * 2, (85 - point.lat) * 2];
}

// Rough subsolar longitude and declination are sufficient for a twilight overlay.
export function daylight(ts) {
  const date = new Date(ts);
  const days = (ts - Date.UTC(date.getUTCFullYear(), 0, 1)) / 86400000;
  const declination = 23.44 * rad * Math.sin((2 * Math.PI * (days - 79)) / 365.24);
  const sun = 180 - (ts % 86400000) / 240000;
  const points = [];
  for (let lon = -180; lon <= 180; lon += 2) {
    const lat = Math.atan(-Math.cos((lon - sun) * rad) / Math.tan(declination)) / rad;
    points.push(project({ lat, lon }).join(','));
  }
  const pole = declination >= 0 ? -10 : 350;
  return `<polygon points="0,${pole} ${points.join(' ')} 720,${pole}" fill="#f3b348" opacity=".22"/>`;
}

// Sample the great circle in three dimensions. Unwrap longitudes so a path
// crossing 180 degrees can be drawn twice at the two edges of the map.
export function arc(a, b, longPath) {
  function vector({ lat, lon }) {
    return [
      Math.cos(lat * rad) * Math.cos(lon * rad),
      Math.cos(lat * rad) * Math.sin(lon * rad),
      Math.sin(lat * rad)
    ];
  }
  const from = vector(a),
    to = vector(b);
  const angle = Math.acos(
    Math.max(
      -1,
      Math.min(
        1,
        from.reduce((s, n, i) => s + n * to[i], 0)
      )
    )
  );
  if (Math.abs(Math.sin(angle)) < 1e-8) return '';
  const travel = longPath ? angle - 2 * Math.PI : angle;
  const path = [];
  let previous = a.lon;
  for (let i = 0; i <= 40; i++) {
    const t = (travel * i) / 40;
    const [x, y, z] = from.map((n, j) => (n * Math.sin(angle - t) + to[j] * Math.sin(t)) / Math.sin(angle));
    let lon = Math.atan2(y, x) / rad;
    lon += 360 * Math.round((previous - lon) / 360);
    previous = lon;
    path.push(
      project({ lat: Math.atan2(z, Math.hypot(x, y)) / rad, lon })
        .map((n) => n.toFixed(1))
        .join(',')
    );
  }
  return 'M' + path.join('L');
}

function validPoint(point) {
  return (
    Number.isFinite(point?.lat) &&
    Math.abs(point.lat) <= 90 &&
    Number.isFinite(point.lon) &&
    Math.abs(point.lon) <= 180
  );
}

const colors = ['#155baf', '#c43821', '#137854', '#7731bf'];
export function mountReplay(root, logs, settings, geo) {
  const canvas = root.querySelector('[data-replay]');
  const slider = root.querySelector('[data-replay-time]');
  const play = root.querySelector('[data-replay-play]');
  const step = 5 * minute;
  const start = Math.min(...logs.map((l) => l.start));
  const end = Math.max(...logs.map((l) => l.end));
  slider.max = String(Math.ceil((end - start) / step));
  slider.value = String(settings.position ?? 0);
  let timer;
  function paint() {
    settings.position = Number(slider.value);
    const ts = Math.min(end, start + settings.position * step);
    const until = ts + settings.minutes * minute;
    slider.setAttribute('aria-valuetext', utc(ts) + ' UTC');
    const legend = [];
    const layers = logs.map((log, index) => {
      const color = colors[index];
      const events = windowRows(log.rows, ts, until);
      const positions = events
        .map((e) => ({ e, point: geo.remote(e.qso) }))
        .filter((item) => validPoint(item.point));
      const station = geo.origin(log);
      const origin = validPoint(station) ? station : null;
      const lines = [];
      for (const list of group(positions, (item) => project(item.point).map(Math.round).join(',')).values()) {
        const { point, e } = list[0];
        const [x, y] = project(point);
        const path = origin ? arc(origin, point, settings.path === 'long') : '';
        if (path)
          for (const shift of [-720, 0, 720])
            lines.push(
              `<path transform="translate(${shift})" d="${path}" fill="none" stroke="${color}" stroke-width=".65" opacity=".42"/>`
            );
        lines.push(
          `<circle cx="${x}" cy="${y}" r="${Math.min(6, 2 + Math.log2(list.length))}" fill="${color}"><title>${escape(e.qso.country || e.call)} · ${list.length} QSOs</title></circle>`
        );
      }
      if (origin) {
        const [x, y] = project(origin);
        lines.push(`<rect x="${x - 3}" y="${y - 3}" width="6" height="6" fill="${color}" stroke="white"/>`);
      }
      const spots = windowRows(log.spots, ts, until);
      let plotted = 0;
      for (const call of new Set(spots.map((s) => s.spotter))) {
        const loc = geo.receiver(call);
        if (!validPoint(loc)) continue;
        const [x, y] = project(loc);
        lines.push(
          `<circle cx="${x}" cy="${y}" r="3" fill="none" stroke="${color}"><title>${escape(call)}</title></circle>`
        );
        plotted++;
      }
      legend.push(
        `<span><i aria-hidden="true" style="background:${color}"></i>${escape(log.call)} · ${number(positions.length)}/${number(events.length)} QSOs mapped · ${plotted} spotters${origin ? '' : ' · unknown origin'}</span>`
      );
      return lines.join('');
    });
    canvas.innerHTML = `<strong>${utc(ts)} – ${utc(until)} UTC</strong><div class="adv-legend">${legend.join('')}</div>
      <svg viewBox="0 -10 720 360" role="img" aria-label="Contacts by station, illuminated hemisphere and reception reports">
      <rect y="-10" width="720" height="360" fill="#e1edf6"/><path d="${land}" fill="#94acbc"/>${daylight(ts)}${layers.join('')}</svg>`;
  }
  function stop() {
    clearInterval(timer);
    timer = null;
    play.textContent = 'Play';
  }
  slider.oninput = paint;
  play.onclick = () => {
    if (timer) {
      stop();
      return;
    }
    if (slider.value === slider.max) slider.value = '0';
    paint();
    play.textContent = 'Pause';
    timer = setInterval(() => {
      if (!root.isConnected || slider.value === slider.max) {
        stop();
        return;
      }
      slider.stepUp();
      paint();
    }, Number(settings.speed));
  };
  paint();
  return stop;
}
