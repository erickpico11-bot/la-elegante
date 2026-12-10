/* =========================================================================
   Gráficos livianos en SVG/HTML (sin librerías) para la pestaña Análisis.
   Paleta validada para fondo oscuro (#121216): azul, naranja, aqua.
   Al tocar o pasar el dedo/mouse sobre una marca se muestra su detalle
   en la línea de lectura debajo del gráfico.
   ========================================================================= */
'use strict';

const VIZ = {
  s1: '#338ced', // serie 1: ventas
  s2: '#e76624', // serie 2: ganancia
  s3: '#00a888', // serie 3
  grid: '#2a2a31',
  axis: '#9c9c9c',
  text: '#efefef',
  surface: '#121216',
};

function niceMax(v) {
  if (!(v > 0)) return 1;
  const p = Math.pow(10, Math.floor(Math.log10(v)));
  const n = v / p;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * p;
}
function moneyCompact(v) {
  const a = Math.abs(v);
  if (a >= 10000) return (v < 0 ? '-$' : '$') + Math.round(a / 1000) + 'K';
  if (a >= 1000) return (v < 0 ? '-$' : '$') + (a / 1000).toFixed(1).replace('.0', '') + 'K';
  return (v < 0 ? '-$' : '$') + Math.round(a).toLocaleString('es-EC');
}
const svgText = (t) => esc(t);

/** Línea de lectura (muestra el detalle de la marca tocada). */
function readout(id, hint) {
  return `<div class="viz-readout text-xs text-zinc-300 min-h-[1.25rem] mt-1" data-readout="${id}">${esc(hint)}</div>`;
}

// Delegación: al pasar o tocar una marca con data-tip, se escribe en su lectura.
function vizActivate(el) {
  const chart = el.closest('[data-chart]');
  if (!chart) return;
  const out = document.querySelector(`[data-readout="${chart.dataset.chart}"]`);
  if (out) out.innerHTML = el.getAttribute('data-tip');
  chart.querySelectorAll('.viz-on').forEach((x) => x.classList.remove('viz-on'));
  el.classList.add('viz-on');
}
document.addEventListener('pointerover', (e) => { const el = e.target.closest('[data-tip]'); if (el && el.closest('[data-chart]')) vizActivate(el); });
document.addEventListener('click', (e) => { const el = e.target.closest('[data-tip]'); if (el && el.closest('[data-chart]')) vizActivate(el); });
document.addEventListener('focusin', (e) => { const el = e.target.closest('[data-tip]'); if (el && el.closest('[data-chart]')) vizActivate(el); });

/** Columnas de una sola serie. items: [{label, value, tip}] */
function columnChart(id, items, { highlight = -1, color = VIZ.s1, height = 190, labelFmt = moneyCompact } = {}) {
  const W = 360;
  const H = height;
  const m = { l: 40, r: 8, t: 18, b: 24 };
  const iw = W - m.l - m.r;
  const ih = H - m.t - m.b;
  const max = niceMax(Math.max(...items.map((x) => x.value), 0));
  const band = iw / items.length;
  const bw = Math.min(24, band * 0.6);
  const y = (v) => m.t + ih - (v / max) * ih;
  const ticks = [0, max / 2, max];
  let g = ticks.map((t) => `<line x1="${m.l}" x2="${W - m.r}" y1="${y(t)}" y2="${y(t)}" stroke="${VIZ.grid}" stroke-width="1"/>
    <text x="${m.l - 6}" y="${y(t) + 3.5}" text-anchor="end" font-size="10" fill="${VIZ.axis}" style="font-variant-numeric:tabular-nums">${svgText(labelFmt(t))}</text>`).join('');
  items.forEach((x, i) => {
    const cx = m.l + band * i + band / 2;
    const h = Math.max(0, (x.value / max) * ih);
    const top = m.t + ih - h;
    const r = Math.min(4, h);
    const path = h > 0
      ? `M${cx - bw / 2},${m.t + ih} V${top + r} Q${cx - bw / 2},${top} ${cx - bw / 2 + r},${top} H${cx + bw / 2 - r} Q${cx + bw / 2},${top} ${cx + bw / 2},${top + r} V${m.t + ih} Z`
      : '';
    g += `<g data-tip="${esc(x.tip)}" tabindex="0" class="viz-col" style="cursor:pointer;outline:none">
      <rect x="${m.l + band * i}" y="${m.t}" width="${band}" height="${ih}" fill="transparent"/>
      <rect class="viz-hl" x="${m.l + band * i + 2}" y="${m.t}" width="${band - 4}" height="${ih}" rx="4" fill="#ffffff" opacity="0"/>
      ${path ? `<path d="${path}" fill="${color}" opacity="${highlight === -1 || highlight === i ? 1 : 0.45}"/>` : ''}
      ${i === highlight && h > 0 ? `<text x="${cx}" y="${top - 5}" text-anchor="middle" font-size="10" font-weight="700" fill="${VIZ.text}">${svgText(labelFmt(x.value))}</text>` : ''}
      <text x="${cx}" y="${H - 8}" text-anchor="middle" font-size="10" fill="${VIZ.axis}">${svgText(x.label)}</text>
    </g>`;
  });
  return `<svg data-chart="${id}" viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="Gráfico de columnas" style="display:block;max-width:640px">${g}</svg>`;
}

/** Líneas en un mismo eje ($). series: [{name, color, values[]}]; labels: fechas. */
function lineChart(id, labels, series, tips, { height = 200 } = {}) {
  const W = 360;
  const H = height;
  const m = { l: 40, r: 10, t: 14, b: 24 };
  const iw = W - m.l - m.r;
  const ih = H - m.t - m.b;
  const n = labels.length;
  const all = series.flatMap((s) => s.values);
  const max = niceMax(Math.max(...all, 0));
  const x = (i) => m.l + (n === 1 ? iw / 2 : (i / (n - 1)) * iw);
  const y = (v) => m.t + ih - (Math.max(0, v) / max) * ih;
  const ticks = [0, max / 2, max];
  let g = ticks.map((t) => `<line x1="${m.l}" x2="${W - m.r}" y1="${y(t)}" y2="${y(t)}" stroke="${VIZ.grid}" stroke-width="1"/>
    <text x="${m.l - 6}" y="${y(t) + 3.5}" text-anchor="end" font-size="10" fill="${VIZ.axis}" style="font-variant-numeric:tabular-nums">${svgText(moneyCompact(t))}</text>`).join('');
  const xt = n <= 1 ? [0] : [0, Math.floor((n - 1) / 2), n - 1];
  g += xt.map((i) => `<text x="${x(i)}" y="${H - 8}" text-anchor="${i === 0 ? 'start' : i === n - 1 ? 'end' : 'middle'}" font-size="10" fill="${VIZ.axis}">${svgText(labels[i])}</text>`).join('');
  series.forEach((s) => {
    if (s.area) {
      g += `<path d="M${x(0)},${y(0)} ${s.values.map((v, i) => `L${x(i)},${y(v)}`).join(' ')} L${x(n - 1)},${y(0)} Z" fill="${s.color}" opacity="0.1"/>`;
    }
    g += `<polyline points="${s.values.map((v, i) => `${x(i)},${y(v)}`).join(' ')}" fill="none" stroke="${s.color}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>`;
    const last = s.values[n - 1];
    g += `<circle cx="${x(n - 1)}" cy="${y(last)}" r="4" fill="${s.color}" stroke="${VIZ.surface}" stroke-width="2"/>`;
  });
  // columnas invisibles para el detalle de cada día
  const band = n > 1 ? iw / (n - 1) : iw;
  g += labels.map((_, i) => `<g data-tip="${esc(tips[i])}" class="viz-col" style="cursor:pointer">
      <rect x="${x(i) - band / 2}" y="${m.t}" width="${band}" height="${ih}" fill="transparent"/>
      <line class="viz-x" x1="${x(i)}" x2="${x(i)}" y1="${m.t}" y2="${m.t + ih}" stroke="${VIZ.axis}" stroke-width="1" opacity="0"/>
      ${series.map((s) => `<circle class="viz-x" cx="${x(i)}" cy="${y(s.values[i])}" r="4" fill="${s.color}" stroke="${VIZ.surface}" stroke-width="2" opacity="0"/>`).join('')}
    </g>`).join('');
  return `<svg data-chart="${id}" viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="Gráfico de líneas" style="display:block;max-width:720px">${g}</svg>`;
}

/** Leyenda: nombres con su muestra de color (el texto nunca va en color). */
function legend(items) {
  return `<div class="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-zinc-300">${items.map((x) =>
    `<span class="inline-flex items-center gap-1.5"><span class="inline-block w-3 ${x.line ? 'h-0.5' : 'h-2.5'} rounded-sm" style="background:${x.color}"></span>${esc(x.name)}</span>`).join('')}</div>`;
}

/** Mapa de dispersión: x = ventas $, y = margen %. points: [{x, y, label, tip, showLabel}] */
function scatterChart(id, points, { xMid, yMid, height = 260 } = {}) {
  const W = 360;
  const H = height;
  const m = { l: 40, r: 12, t: 14, b: 30 };
  const iw = W - m.l - m.r;
  const ih = H - m.t - m.b;
  const xmax = niceMax(Math.max(...points.map((p) => p.x), 1));
  const ymaxRaw = Math.max(...points.map((p) => p.y), 10);
  const yminRaw = Math.min(...points.map((p) => p.y), 0);
  const ymax = Math.ceil((ymaxRaw + 6) / 10) * 10; // aire arriba para que ningún punto toque los rótulos
  const ymin = Math.floor(yminRaw / 10) * 10;
  const x = (v) => m.l + (v / xmax) * iw;
  const y = (v) => m.t + ih - ((v - ymin) / (ymax - ymin || 1)) * ih;
  let g = '';
  [ymin, (ymin + ymax) / 2, ymax].forEach((t) => {
    g += `<line x1="${m.l}" x2="${W - m.r}" y1="${y(t)}" y2="${y(t)}" stroke="${VIZ.grid}" stroke-width="1"/>
      <text x="${m.l - 6}" y="${y(t) + 3.5}" text-anchor="end" font-size="10" fill="${VIZ.axis}">${Math.round(t)}%</text>`;
  });
  [0, xmax / 2, xmax].forEach((t, i) => {
    g += `<text x="${x(t)}" y="${H - 14}" text-anchor="${i === 0 ? 'start' : i === 2 ? 'end' : 'middle'}" font-size="10" fill="${VIZ.axis}">${svgText(moneyCompact(t))}</text>`;
  });
  g += `<text x="${m.l + iw / 2}" y="${H - 2}" text-anchor="middle" font-size="9.5" fill="${VIZ.axis}">Ventas del período →</text>`;
  // cuadrantes (líneas en la mediana)
  if (xMid !== undefined) g += `<line x1="${x(xMid)}" x2="${x(xMid)}" y1="${m.t}" y2="${m.t + ih}" stroke="#3a3a44" stroke-width="1"/>`;
  if (yMid !== undefined) g += `<line x1="${m.l}" x2="${W - m.r}" y1="${y(yMid)}" y2="${y(yMid)}" stroke="#3a3a44" stroke-width="1"/>`;
  const q = (tx, ty, anchor, label) => `<text x="${tx}" y="${ty}" text-anchor="${anchor}" font-size="9.5" font-weight="700" fill="${VIZ.axis}">${svgText(label)}</text>`;
  g += q(W - m.r - 2, m.t + 10, 'end', '★ Estrellas');
  g += q(W - m.r - 2, m.t + ih - 4, 'end', 'Venden mucho, dejan poco');
  g += q(m.l + 4, m.t + 10, 'start', 'Buen margen, poca venta');
  g += q(m.l + 4, m.t + ih - 4, 'start', 'Poco movimiento');
  // Etiquetas sin choques: se ponen en orden de importancia y se omiten las que se pisan
  const boxes = [
    { x1: W - m.r - 70, x2: W - m.r, y1: m.t, y2: m.t + 13 }, { x1: m.l, x2: m.l + 130, y1: m.t, y2: m.t + 13 },
    { x1: W - m.r - 130, x2: W - m.r, y1: m.t + ih - 14, y2: m.t + ih }, { x1: m.l, x2: m.l + 80, y1: m.t + ih - 14, y2: m.t + ih },
  ];
  const hit = (b) => boxes.some((o) => b.x1 < o.x2 && b.x2 > o.x1 && b.y1 < o.y2 && b.y2 > o.y1);
  points.forEach((p) => {
    p.lx = null;
    if (!p.showLabel) return;
    const cx = x(p.x);
    const cy = y(p.y);
    const w = p.label.length * 5.3;
    const right = cx + 8 + w < W - m.r;
    const b = right ? { x1: cx + 6, x2: cx + 8 + w, y1: cy - 7, y2: cy + 6 } : { x1: cx - 8 - w, x2: cx - 6, y1: cy - 7, y2: cy + 6 };
    const dots = points.some((o) => o !== p && Math.abs(x(o.x) - (b.x1 + b.x2) / 2) < (b.x2 - b.x1) / 2 + 4 && Math.abs(y(o.y) - cy) < 8);
    if (!hit(b) && !dots) { boxes.push(b); p.lx = right ? cx + 8 : cx - 8; p.anchor = right ? 'start' : 'end'; }
  });
  points.forEach((p) => {
    const cx = x(p.x);
    const cy = y(p.y);
    g += `<g data-tip="${esc(p.tip)}" class="viz-col" tabindex="0" style="cursor:pointer;outline:none">
      <circle cx="${cx}" cy="${cy}" r="11" fill="transparent"/>
      <circle class="viz-ring" cx="${cx}" cy="${cy}" r="5" fill="${VIZ.s1}" stroke="${VIZ.surface}" stroke-width="2"/>
      ${p.lx !== null ? `<text x="${p.lx}" y="${cy + 3.5}" text-anchor="${p.anchor}" font-size="9.5" fill="${VIZ.text}" pointer-events="none" paint-order="stroke" stroke="${VIZ.surface}" stroke-width="3">${svgText(p.label)}</text>` : ''}
    </g>`;
  });
  return `<svg data-chart="${id}" viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="Mapa de rentabilidad" style="display:block;max-width:720px">${g}</svg>`;
}

/** Barra segmentada alta (partes de un todo). parts: [{name, value, color, tip}] */
function segmentedBar(id, parts) {
  const total = parts.reduce((a, p) => a + p.value, 0) || 1;
  const shown = parts.filter((p) => p.value > 0);
  return `<div data-chart="${id}" class="flex w-full h-7 gap-[2px]" role="img" aria-label="Distribución">
    ${shown.map((p) => {
      const pct = (p.value / total) * 100;
      const label = pct >= 14 ? `${Math.round(pct)}%` : '';
      return `<div data-tip="${esc(p.tip)}" tabindex="0" class="viz-seg h-7 rounded flex items-center pl-2 text-[11px] font-bold cursor-pointer" style="width:${pct}%;background:${p.color};color:#ffffff;min-width:3px">${label}</div>`;
    }).join('')}
  </div>`;
}

/** Barras horizontales (ranking). rows: [{label, sub, value, display, tip}] */
function rankBars(id, rows, { color = VIZ.s1 } = {}) {
  const max = Math.max(...rows.map((r) => Math.abs(r.value)), 0) || 1;
  return `<div data-chart="${id}" class="space-y-2">${rows.map((r, i) => `
    <div data-tip="${esc(r.tip)}" tabindex="0" class="viz-row cursor-pointer rounded-lg px-1 -mx-1 py-0.5">
      <div class="flex items-baseline justify-between gap-2 text-xs">
        <span class="text-zinc-200 truncate"><span class="text-zinc-500 tabular-nums mr-1">${i + 1}</span>${esc(r.label)}</span>
        <span class="font-bold text-white whitespace-nowrap tabular-nums">${esc(r.display)}</span>
      </div>
      <div class="h-2 mt-1 rounded-r" style="width:${Math.max(1.5, (Math.max(0, r.value) / max) * 100)}%;background:${color};border-top-left-radius:0;border-bottom-left-radius:0"></div>
      ${r.sub ? `<div class="text-[10px] text-zinc-500 mt-0.5">${esc(r.sub)}</div>` : ''}
    </div>`).join('')}</div>`;
}

/** Dos barras por fila (ventas y ganancia) en la misma escala. */
function pairedBars(id, rows, a, b) {
  const max = Math.max(...rows.flatMap((r) => [r.a, r.b]), 0) || 1;
  const bar = (v, color) => `<div class="h-2 rounded-r" style="width:${Math.max(1, (Math.max(0, v) / max) * 100)}%;background:${color}"></div>`;
  return `<div data-chart="${id}" class="space-y-2.5">${rows.map((r) => `
    <div data-tip="${esc(r.tip)}" tabindex="0" class="viz-row cursor-pointer rounded-lg px-1 -mx-1 py-0.5">
      <div class="flex items-baseline justify-between gap-2 text-xs">
        <span class="text-zinc-200 truncate">${esc(r.label)}</span>
        <span class="text-zinc-300 whitespace-nowrap tabular-nums"><b class="text-white">${esc(money(r.a))}</b>${r.b !== null ? ` · ${esc(money(r.b))}` : ''}</span>
      </div>
      <div class="space-y-[2px] mt-1">${bar(r.a, a.color)}${r.b !== null ? bar(r.b, b.color) : ''}</div>
    </div>`).join('')}</div>`;
}
