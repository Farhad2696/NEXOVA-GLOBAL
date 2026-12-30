'use strict';
const { h, raw, esc } = require('./html');

const PALETTE = {
  new: '#f59e0b',
  'in-progress': '#0ea5e9',
  quoted: '#8b5cf6',
  won: '#10b981',
  closed: '#64748b',
  spam: '#ef4444',
};

/** 30-day enquiry trend SVG area + line chart */
function areaChart(points) {
  if (!points || !points.length) return h`<p class="empty-chart">No trend data yet.</p>`;
  const W = 680; const H = 220; const padL = 36; const padR = 16; const padT = 18; const padB = 34;
  const cw = W - padL - padR; const ch = H - padT - padB;
  const maxVal = Math.max(4, ...points.map((p) => p.value));
  const stepX = points.length > 1 ? cw / (points.length - 1) : cw;

  const coords = points.map((p, i) => ({
    x: +(padL + i * stepX).toFixed(1),
    y: +(padT + ch - (p.value / maxVal) * ch).toFixed(1),
    label: p.label,
    value: p.value,
  }));

  const lineD = coords.map((c, i) => `${i === 0 ? 'M' : 'L'}${c.x},${c.y}`).join(' ');
  const areaD = `${lineD} L${coords[coords.length - 1].x},${padT + ch} L${coords[0].x},${padT + ch} Z`;

  const gridLines = [0, 0.25, 0.5, 0.75, 1].map((t) => {
    const y = +(padT + ch - t * ch).toFixed(1);
    const v = Math.round(maxVal * t);
    return `<line class="chart-grid" x1="${padL}" y1="${y}" x2="${W - padR}" y2="${y}" stroke="#e2e8f0" stroke-dasharray="3 3"/><text class="chart-axis" x="${padL - 8}" y="${y + 4}" text-anchor="end" font-size="11" fill="#64748b">${v}</text>`;
  }).join('');

  const labelStep = Math.max(1, Math.ceil(coords.length / 6));
  const xLabels = coords.filter((_, i) => i % labelStep === 0 || i === coords.length - 1)
    .map((c) => `<text class="chart-axis" x="${c.x}" y="${H - 10}" text-anchor="middle" font-size="11" fill="#64748b">${esc(c.label)}</text>`).join('');

  const dots = coords.filter((c) => c.value > 0)
    .map((c) => `<circle cx="${c.x}" cy="${c.y}" r="3.5" fill="#14B8C4" stroke="#fff" stroke-width="1.5"><title>${esc(c.label)}: ${c.value}</title></circle>`).join('');

  return raw(`<svg class="chart-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="Enquiries over the last 30 days">
    <defs><linearGradient id="ngArea" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#14B8C4" stop-opacity="0.32"/><stop offset="100%" stop-color="#14B8C4" stop-opacity="0.02"/></linearGradient></defs>
    ${gridLines}
    <path d="${areaD}" fill="url(#ngArea)"/>
    <path class="chart-line" d="${lineD}" fill="none" stroke="#0B1F3A" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"/>
    ${dots}
    ${xLabels}
  </svg>`);
}

/** Pipeline status donut chart */
function donutChart(segments, total) {
  const size = 180; const cx = 90; const cy = 90; const r = 64; const C = 2 * Math.PI * r;
  let offset = 0;
  const arcs = total > 0
    ? segments.filter((s) => s.value > 0).map((s) => {
      const len = (s.value / total) * C;
      const color = PALETTE[s.key] || '#94a3b8';
      const el = `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${color}" stroke-width="22" stroke-dasharray="${len.toFixed(2)} ${C.toFixed(2)}" stroke-dashoffset="${(-offset).toFixed(2)}" transform="rotate(-90 ${cx} ${cy})"><title>${esc(s.label)}: ${s.value}</title></circle>`;
      offset += len;
      return el;
    }).join('')
    : `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="#e2e8f0" stroke-width="22"/>`;

  const legend = segments.map((s) => {
    const pct = total > 0 ? Math.round((s.value / total) * 100) : 0;
    return h`<li><span class="dot dot-${s.key}"></span><span class="leg-name">${s.label}</span><b>${s.value}</b><small>${pct}%</small></li>`;
  });

  return h`<div class="donut-wrap">
    <svg class="donut-svg" viewBox="0 0 ${size} ${size}" width="180" height="180" role="img" aria-label="Enquiries by status">
      ${raw(arcs)}
      <text class="donut-total" x="${cx}" y="${cy - 4}" text-anchor="middle" font-size="26" font-weight="800" fill="#0B1F3A">${total}</text>
      <text class="donut-sub" x="${cx}" y="${cy + 16}" text-anchor="middle" font-size="11" fill="#64748b">TOTAL</text>
    </svg>
    <ul class="donut-legend">${legend}</ul>
  </div>`;
}

/** Horizontal SVG bar chart (no inline styles needed -> 100% CSP safe) */
function hbarChart(items, barColor = '#14B8C4') {
  if (!items || !items.length) return h`<p class="empty-chart">No data recorded yet.</p>`;
  const max = Math.max(1, ...items.map((x) => x.value));
  const rowH = 34;
  const W = 440; const H = items.length * rowH + 6;
  const barX = 148; const barMaxW = 246;
  const rows = items.map((item, idx) => {
    const y = idx * rowH + 6;
    const w = Math.max(4, Math.round((item.value / max) * barMaxW));
    const label = item.label.length > 20 ? item.label.slice(0, 19) + '\u2026' : item.label;
    return `<g>
      <text class="chart-label" x="0" y="${y + 15}" font-size="12" fill="#334155" font-weight="600">${esc(label)}</text>
      <rect class="chart-track" x="${barX}" y="${y + 4}" width="${barMaxW}" height="14" rx="7" fill="#eef2f6"/>
      <rect x="${barX}" y="${y + 4}" width="${w}" height="14" rx="7" fill="${esc(barColor)}"><title>${esc(item.label)}: ${item.value}</title></rect>
      <text class="chart-val" x="${W - 4}" y="${y + 15}" text-anchor="end" font-size="12" font-weight="700" fill="#0B1F3A">${item.value}</text>
    </g>`;
  }).join('');
  return raw(`<svg class="chart-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="Breakdown chart">${rows}</svg>`);
}

module.exports = { areaChart, donutChart, hbarChart };
