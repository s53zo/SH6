import { slotOf, series as slotColor } from './tools.js?v=6.13.1';
import { animate, Ola } from '../vendor/report-motion.js?v=6.13.1';

const hour = 3600000;
const motion = matchMedia('(prefers-reduced-motion: no-preference)');
const format = new Intl.NumberFormat('en-US');
const activityCache = new WeakMap();

function activity(rows) {
  if (activityCache.has(rows)) return activityCache.get(rows);
  const counts = new Map();
  for (const qso of rows) {
    if (!Number.isFinite(qso.ts)) continue;
    const index = Math.floor(qso.ts / hour);
    counts.set(index, (counts.get(index) || 0) + 1);
  }
  activityCache.set(rows, counts);
  return counts;
}

// Retain the same UTC scale when a radio or band is selected.
function timeline(entries) {
  const ranges = entries.map((entry) => entry.range);
  const starts = ranges.map((range) => range?.minTs).filter(Number.isFinite);
  const ends = ranges.map((range) => range?.maxTs).filter(Number.isFinite);
  if (!starts.length || !ends.length) return;
  const start = Math.floor(Math.min(...starts) / hour);
  const hours = Math.floor(Math.max(...ends) / hour) - start + 1;
  const step = Math.max(1, Math.ceil(hours / 64));
  const series = entries.map(({ rows }) => {
    const values = Array(Math.ceil(hours / step)).fill(0);
    for (const [index, count] of activity(rows)) {
      if (index >= start && index < start + hours) values[Math.floor((index - start) / step)] += count;
    }
    return values;
  });
  return { start, step, hours, series };
}

function drawActivity(canvas, series, previous, entries) {
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    canvas.closest('.activity-plot').hidden = true;
    return null;
  }
  const top = Math.max(1, ...series.flat());
  const values = series.flat().map((n) => n / top);
  const width = canvas.width / series[0].length;
  const bar = Math.min(20, (width * 0.82) / series.length);
  const style = getComputedStyle(canvas);
  const colors = entries.map((entry, i) => style.getPropertyValue('--log-' + slotOf(entry.id, i)).trim());
  function draw(heights) {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    series.forEach((row, j) => {
      ctx.fillStyle = colors[j];
      row.forEach((_, i) => {
        const height = heights[j * row.length + i] * canvas.height;
        ctx.fillRect(
          i * width + (width - series.length * bar) / 2 + j * bar,
          canvas.height - height,
          bar,
          height
        );
      });
    });
  }
  if (!motion.matches) draw(values);
  else {
    const from = previous?.length === values.length ? previous : values.map(() => 0);
    const tween = Ola([...from], 320);
    tween.set(values);
    const end = performance.now() + 340;
    function frame(now) {
      if (!canvas.isConnected) return;
      if (now >= end || !motion.matches) return draw(values);
      draw(tween);
      requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
  }
  return values;
}

export function createReportDesign(api) {
  const title = document.querySelector('#viewTitle');
  const view = document.querySelector('#viewContainer');
  const header = document.createElement('div');
  header.className = 'activity-header';
  let collapsed = false;
  let previous;
  let lastReport;

  function reset() {
    if (header.isConnected) header.replaceWith(title);
    previous = null;
  }

  function render(reportId, enabled) {
    const changed = lastReport !== reportId;
    lastReport = reportId;
    if (!enabled) return reset();
    if (motion.matches && changed && typeof view.animate === 'function') {
      const targets =
        reportId === 'main'
          ? view.querySelectorAll('.metrics,.pane')
          : Array.from(view.children)
              .slice(0, 4)
              .filter((node) => node.getClientRects().length);
      targets.forEach((target, i) =>
        animate(target, { opacity: [0.55, 1] }, { duration: 0.24, delay: i * 0.035 })
      );
    }
    if (['main', 'load_logs', 'sh6_info', 'session', 'ubn', 'map_view'].includes(reportId)) return reset();
    const entries = api.activityLogs(reportId);
    if (!entries.length) return reset();
    const data = timeline(entries);
    if (!data) return reset();
    if (!header.isConnected) title.before(header);
    const label = data.step === 1 ? 'QSOs per hour' : 'QSOs per ' + data.step + ' hours';
    const names = entries.map((entry) => api.escapeHtml(entry.name));
    header.innerHTML = `<div class="activity-heading"></div>
      <button class="activity-toggle no-print" type="button" aria-controls="activity-detail" aria-expanded="${!collapsed}">Activity</button>
      <div id="activity-detail" class="no-print"><div class="activity-inner">
        <div class="activity-stations">${entries
          .map(
            ({ rows }, i) =>
              `<span style="--series:${slotColor(slotOf(entries[i].id, i))}"><b>${slotOf(entries[i].id, i)} · ${names[i]}</b>${api.reconstructionBadge?.(entries[i].logFile) || ''} ${format.format(rows.length)} ${rows.length === 1 ? 'QSO' : 'QSOs'}</span>`
          )
          .join('')}</div>
        <div class="activity-plot"><canvas width="640" height="90"></canvas>
        <output>${label} · UTC</output></div>
      </div></div>`;
    header.firstElementChild.append(title);
    const toggle = header.querySelector('button');
    const detail = header.querySelector('#activity-detail');
    const plot = header.querySelector('.activity-plot');
    const output = plot.querySelector('output');
    const canvas = plot.querySelector('canvas');
    const defaultLabel = output.textContent;
    const count = data.series[0].length;
    canvas.tabIndex = 0;
    canvas.setAttribute('role', 'slider');
    canvas.setAttribute('aria-label', label + ' UTC · ' + entries.map((entry) => entry.name).join(' / '));
    canvas.setAttribute('aria-valuemin', '0');
    canvas.setAttribute('aria-valuemax', String(count - 1));
    let index = 0;
    function inspect(i) {
      index = Math.max(0, Math.min(count - 1, i));
      canvas.setAttribute('aria-valuenow', String(index));
      const date = new Date((data.start + index * data.step) * hour)
        .toISOString()
        .slice(0, 13)
        .replace('T', ' ');
      const duration = Math.min(data.step, data.hours - index * data.step);
      const interval = data.step > 1 ? ' · ' + duration + ' h' : '';
      output.textContent =
        date +
        ':00 UTC' +
        interval +
        ' · ' +
        data.series.map((row, i) => slotOf(entries[i].id, i) + ' ' + format.format(row[index])).join(' / ') +
        ' QSOs';
      canvas.setAttribute('aria-valuetext', output.textContent);
      plot.style.setProperty('--cursor', ((index + 0.5) * 100) / count + '%');
    }
    inspect(0);
    output.textContent = defaultLabel;
    function seek(event) {
      if (canvas.clientWidth) inspect(Math.floor((count * event.offsetX) / canvas.clientWidth));
    }
    canvas.onpointermove = seek;
    canvas.onpointerdown = (event) => {
      canvas.focus({ preventScroll: true });
      seek(event);
    };
    canvas.onfocus = () => inspect(index);
    canvas.onkeydown = (event) => {
      const keys = {
        ArrowLeft: index - 1,
        ArrowRight: index + 1,
        ArrowUp: index + 1,
        ArrowDown: index - 1,
        Home: 0,
        End: count - 1
      };
      if (!Object.hasOwn(keys, event.key)) return;
      event.preventDefault();
      inspect(keys[event.key]);
    };
    canvas.onblur = canvas.onpointerleave = () => {
      if (document.activeElement !== canvas) output.textContent = defaultLabel;
    };
    detail.inert = collapsed;
    toggle.onclick = () => {
      collapsed = !collapsed;
      detail.inert = collapsed;
      toggle.setAttribute('aria-expanded', String(!collapsed));
    };
    previous = drawActivity(canvas, data.series, changed ? null : previous, entries);
  }
  return { render, reset };
}
