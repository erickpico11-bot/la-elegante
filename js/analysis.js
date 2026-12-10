/* =========================================================================
   Pestaña ANÁLISIS del administrador (tipo Power BI)
   ========================================================================= */
'use strict';

const AN_RANGES = [
  ['7d', '7 días'],
  ['30d', '30 días'],
  ['month', 'Este mes'],
  ['90d', '3 meses'],
];
const WEEKDAYS = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];
const WEEKDAYS_FULL = ['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo'];

function anDates() {
  const to = localYmd(0);
  switch (A.anRange) {
    case '7d': return { from: localYmd(-6), to };
    case 'month': return { from: to.slice(0, 8) + '01', to };
    case '90d': return { from: localYmd(-89), to };
    default: return { from: localYmd(-29), to };
  }
}
async function loadAnalysis() {
  const p = new URLSearchParams({ ...anDates(), branch: A.branch });
  A.an = await api('/reports/analytics?' + p.toString());
}
Actions.anRange = async (el) => {
  A.anRange = el.dataset.range;
  await loadAnalysis();
  render();
};
Actions.anMetric = (el) => {
  A.anMetric = el.dataset.metric;
  render();
};

const pct = (v) => `${(Math.round(v * 10) / 10).toLocaleString('es-EC')}%`;
function deltaHtml(cur, prev, { unit = 'pct' } = {}) {
  if (unit === 'pts') {
    if (prev === null || prev === undefined) return '<span class="text-zinc-500">sin datos del período anterior</span>';
    const d = Math.round((cur - prev) * 10) / 10;
    if (Math.abs(d) < 0.05) return '<span class="text-zinc-400">igual que el período anterior</span>';
    return `<span class="${d > 0 ? 'text-emerald-400' : 'text-rose-400'}"><i class="fa-solid ${d > 0 ? 'fa-arrow-trend-up' : 'fa-arrow-trend-down'}"></i> ${d > 0 ? '+' : ''}${d.toLocaleString('es-EC')} puntos</span> <span class="text-zinc-500">vs anterior</span>`;
  }
  if (!(prev > 0)) return '<span class="text-zinc-500">sin datos del período anterior</span>';
  const d = ((cur - prev) / prev) * 100;
  if (Math.abs(d) < 0.5) return '<span class="text-zinc-400">igual que el período anterior</span>';
  return `<span class="${d > 0 ? 'text-emerald-400' : 'text-rose-400'}"><i class="fa-solid ${d > 0 ? 'fa-arrow-trend-up' : 'fa-arrow-trend-down'}"></i> ${d > 0 ? '+' : ''}${Math.round(d)}%</span> <span class="text-zinc-500">vs anterior</span>`;
}
function anCard(title, subtitle, body, extra = '') {
  return `
    <section class="card p-4 sm:p-5 space-y-3">
      <div>
        <h3 class="text-sm sm:text-base font-bold text-white">${title}</h3>
        ${subtitle ? `<p class="text-xs text-zinc-400 mt-0.5">${subtitle}</p>` : ''}
      </div>
      ${body}
      ${extra}
    </section>`;
}
function dataTable(head, rows) {
  return `
    <details class="text-xs">
      <summary class="cursor-pointer text-zinc-400 hover:text-zinc-200"><i class="fa-solid fa-table"></i> Ver datos en tabla</summary>
      <div class="overflow-x-auto mt-2">
        <table class="w-full text-xs">
          <thead><tr class="text-zinc-500 text-left">${head.map((h, i) => `<th class="py-1.5 pr-2 ${i ? 'text-right' : ''}">${esc(h)}</th>`).join('')}</tr></thead>
          <tbody class="divide-y divide-zinc-800">${rows.map((r) => `<tr>${r.map((c, i) => `<td class="py-1.5 pr-2 ${i ? 'text-right tabular-nums' : 'text-zinc-300'}">${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody>
        </table>
      </div>
    </details>`;
}
const empty = (t) => `<p class="text-xs text-zinc-500 py-4 text-center">${t}</p>`;

function renderAnalysis() {
  const d = A.an;
  if (!d) return '';
  const t = d.totals;
  const days = `${fmtDay(t.from)} – ${fmtDay(t.to)}`;
  const margin = t.linkedSales > 0 ? (t.profit / t.linkedSales) * 100 : 0;
  const prevMargin = t.prevLinkedSales > 0 ? (t.prevProfit / t.prevLinkedSales) * 100 : null;
  const avgShift = t.shifts ? t.sales / t.shifts : 0;
  const prevAvgShift = t.prevShifts ? t.prevSales / t.prevShifts : 0;

  const chips = `
    <div class="flex flex-wrap items-center justify-between gap-2">
      <div class="flex gap-1.5 overflow-x-auto no-scrollbar">
        ${AN_RANGES.map(([id, label]) => `<button data-act="anRange" data-range="${id}" class="px-3 py-1.5 rounded-full text-xs font-bold whitespace-nowrap border ${A.anRange === id ? 'bg-white text-zinc-950 border-white' : 'border-zinc-700 text-zinc-400'}">${label}</button>`).join('')}
      </div>
      <span class="text-[11px] text-zinc-500">${esc(days)} · comparado con los ${t.days} días anteriores</span>
    </div>`;

  if (!t.shifts) {
    return chips + anCard('Aún no hay turnos cerrados en este período', '', empty('Cuando los trabajadores cierren caja, aquí verás el análisis de tus ventas.'));
  }

  const tile = (label, value, sub) => `
    <div class="card p-4">
      <div class="text-xs text-zinc-400">${label}</div>
      <div class="text-xl sm:text-2xl font-extrabold text-white mt-1.5">${value}</div>
      <div class="text-[11px] mt-1">${sub}</div>
    </div>`;
  const tiles = `
    <div class="grid grid-cols-2 lg:grid-cols-4 gap-3">
      ${tile('Ventas', money(t.sales), deltaHtml(t.sales, t.prevSales))}
      ${tile('Ganancia bruta', money(t.profit), deltaHtml(t.profit, t.prevProfit))}
      ${tile('Margen', pct(margin), deltaHtml(margin, prevMargin, { unit: 'pts' }))}
      ${tile('Venta promedio por turno', money(avgShift), deltaHtml(avgShift, prevAvgShift))}
    </div>
    ${t.unlinkedSales > 0 ? `<p class="text-[11px] text-amber-300"><i class="fa-solid fa-triangle-exclamation"></i> ${money(t.unlinkedSales)} en ventas sin producto no entran en la ganancia ni en el margen. Puedes asignarles producto desde <b>Turnos y fotos</b>.</p>` : ''}`;

  // ---- Días de la semana ----
  const wd = d.weekdays;
  const withData = wd.filter((w) => w.days > 0);
  const best = withData.length ? withData.reduce((a, b) => (b.avgSales > a.avgSales ? b : a)) : null;
  const worst = withData.length > 1 ? withData.reduce((a, b) => (b.avgSales < a.avgSales ? b : a)) : null;
  const weekdayCard = anCard(
    'Ventas promedio por día de la semana',
    best ? `Tu mejor día es el <b class="text-white">${WEEKDAYS_FULL[best.dow]}</b> con ${money(best.avgSales)} en promedio${worst && worst !== best ? `; el más flojo, el ${WEEKDAYS_FULL[worst.dow]} (${money(worst.avgSales)})` : ''}.` : '',
    columnChart('wd', wd.map((w) => ({
      label: WEEKDAYS[w.dow],
      value: w.avgSales,
      tip: w.days ? `<b class="text-white">${WEEKDAYS_FULL[w.dow]}</b>: ${money(w.avgSales)} de venta y ${money(w.avgProfit)} de ganancia en promedio · ${w.days} día(s) trabajados` : `${WEEKDAYS_FULL[w.dow]}: sin turnos en este período`,
    })), { highlight: best ? best.dow : -1 }) + readout('wd', 'Toca una columna para ver el detalle.'),
    dataTable(['Día', 'Promedio ventas', 'Promedio ganancia', 'Días'], wd.map((w) => [WEEKDAYS_FULL[w.dow], money(w.avgSales), money(w.avgProfit), String(w.days)]))
  );

  // ---- Tendencia ----
  const labels = d.daily.map((x) => fmtDay(x.day));
  const trendCard = anCard(
    'Ventas y ganancia día a día',
    'Los días sin turnos cerrados aparecen en cero.',
    legend([{ name: 'Ventas', color: VIZ.s1, line: true }, { name: 'Ganancia bruta', color: VIZ.s2, line: true }]) +
      lineChart('trend', labels, [
        { name: 'Ventas', color: VIZ.s1, values: d.daily.map((x) => x.sales), area: true },
        { name: 'Ganancia', color: VIZ.s2, values: d.daily.map((x) => x.profit) },
      ], d.daily.map((x) => `<b class="text-white capitalize">${esc(fmtDay(x.day))}</b>: ventas ${money(x.sales)} · ganancia ${money(x.profit)}${x.shifts ? ` · ${x.shifts} turno(s)` : ' · sin turnos'}`)) +
      readout('trend', 'Toca el gráfico para ver cada día.'),
    dataTable(['Día', 'Ventas', 'Ganancia', 'Efectivo', 'Transferencias'], d.daily.filter((x) => x.shifts).map((x) => [fmtDay(x.day), money(x.sales), money(x.profit), money(x.cash), money(x.transfers)]))
  );

  // ---- Ranking de productos ----
  const metric = A.anMetric || 'sales';
  const METRICS = [['units', 'Más vendidos (cantidad)'], ['sales', 'Más vendidos ($)'], ['profit', 'Más ganancia'], ['margin', 'Mejor margen']];
  let prodRows = d.products.slice();
  if (metric === 'margin') prodRows = prodRows.filter((p) => p.lines >= 3 && p.sales > 0);
  prodRows.sort((a, b) => b[metric] - a[metric]);
  prodRows = prodRows.slice(0, 10);
  const fmtMetric = (p) => (metric === 'units' ? fmtStock(p.units, p.presentations) : metric === 'margin' ? pct(p.margin) : money(p[metric]));
  const rankCard = anCard(
    'Ranking de productos',
    'Elige qué quieres ver. Toca una fila para el detalle.',
    `<div class="flex gap-1.5 overflow-x-auto no-scrollbar">${METRICS.map(([id, label]) => `<button data-act="anMetric" data-metric="${id}" class="px-3 py-1.5 rounded-full text-[11px] font-bold whitespace-nowrap border ${metric === id ? 'bg-amber-500 text-zinc-950 border-amber-500' : 'border-zinc-700 text-zinc-400'}">${label}</button>`).join('')}</div>` +
      (prodRows.length
        ? rankBars('rank', prodRows.map((p) => ({
            label: p.name,
            value: p[metric],
            display: fmtMetric(p),
            sub: metric === 'margin' ? `vendió ${money(p.sales)} · ganó ${money(p.profit)}` : '',
            tip: `<b class="text-white">${esc(p.name)}</b>: ${esc(fmtStock(p.units, p.presentations))} vendidas · ventas ${money(p.sales)} · ganancia ${money(p.profit)} · margen ${pct(p.margin)}`,
          }))) + readout('rank', '')
        : empty(metric === 'margin' ? 'Se necesitan productos con al menos 3 ventas para comparar márgenes.' : 'Sin ventas con producto en este período.')),
    dataTable(['Producto', 'Cantidad', 'Ventas', 'Ganancia', 'Margen'], d.products.slice().sort((a, b) => b.sales - a.sales).map((p) => [p.name, fmtStock(p.units, p.presentations), money(p.sales), money(p.profit), pct(p.margin)]))
  );

  // ---- Mapa de rentabilidad ----
  const sp = d.products.filter((p) => p.sales > 0).sort((a, b) => b.sales - a.sales).slice(0, 30);
  let mapCard = '';
  if (sp.length >= 3) {
    const median = (arr) => { const s = arr.slice().sort((a, b) => a - b); const m = Math.floor(s.length / 2); return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
    const xMid = median(sp.map((p) => p.sales));
    const yMid = median(sp.map((p) => p.margin));
    const quad = (p) => (p.sales >= xMid ? (p.margin >= yMid ? 'star' : 'volume') : (p.margin >= yMid ? 'margin' : 'low'));
    const groups = { star: [], volume: [], margin: [], low: [] };
    sp.forEach((p) => groups[quad(p)].push(p.name));
    const short = (n) => (n.length > 16 ? n.slice(0, 15) + '…' : n);
    const line = (icon, title, list, tip) => (list.length ? `<div class="text-xs"><b class="text-white">${icon} ${title}:</b> <span class="text-zinc-300">${esc(list.slice(0, 5).join(', '))}${list.length > 5 ? ` y ${list.length - 5} más` : ''}</span><div class="text-[11px] text-zinc-500">${tip}</div></div>` : '');
    mapCard = anCard(
      'Mapa de rentabilidad',
      'Cada punto es un producto: hacia la derecha vende más, hacia arriba deja más margen. Las líneas marcan el punto medio de tus productos.',
      scatterChart('map', sp.map((p, i) => ({
        x: p.sales, y: p.margin, label: short(p.name), showLabel: i < 6,
        tip: `<b class="text-white">${esc(p.name)}</b>: ventas ${money(p.sales)} · margen ${pct(p.margin)} · ganancia ${money(p.profit)}`,
      })), { xMid, yMid }) + readout('map', 'Toca un punto para ver el producto.') +
        `<div class="space-y-2 pt-1">
          ${line('★', 'Estrellas', groups.star, 'Venden mucho y dejan buen margen: que nunca falten.')}
          ${line('↘', 'Venden mucho, dejan poco', groups.volume, 'Revisa su precio o busca mejor costo con el proveedor.')}
          ${line('↖', 'Buen margen, poca venta', groups.margin, 'Ponlos más a la vista o recomiéndalos.')}
          ${line('·', 'Poco movimiento', groups.low, 'Compra menos de estos.')}
        </div>`
    );
  }

  // ---- Categorías ----
  const catCard = anCard(
    'Ventas y ganancia por categoría',
    'Cuánto aporta cada tipo de producto.',
    legend([{ name: 'Ventas', color: VIZ.s1 }, { name: 'Ganancia bruta', color: VIZ.s2 }]) +
      pairedBars('cats', d.categories.map((c) => ({
        label: c.name,
        a: c.sales,
        b: c.linked ? c.profit : null,
        tip: `<b class="text-white">${esc(c.name)}</b>: ventas ${money(c.sales)} (${pct((c.sales / (t.sales || 1)) * 100)} del total)${c.linked ? ` · ganancia ${money(c.profit)} · margen ${pct(c.margin)}` : ' · sin costo (ventas sin producto)'}`,
      })), { color: VIZ.s1 }, { color: VIZ.s2 }) + readout('cats', ''),
    dataTable(['Categoría', 'Ventas', 'Ganancia', 'Margen'], d.categories.map((c) => [c.name, money(c.sales), c.linked ? money(c.profit) : '—', c.linked ? pct(c.margin) : '—']))
  );

  // ---- Presentaciones ----
  const SEG = [VIZ.s1, VIZ.s2, VIZ.s3];
  const mixCard = d.presentationMix.length ? anCard(
    'Cómo se vende cada categoría',
    'Porcentaje de las unidades que salieron por unidad, six pack, caja, etc.',
    d.presentationMix.map((m, k) => {
      const parts = m.parts.slice(0, 3);
      const rest = m.parts.slice(3);
      if (rest.length) parts.push({ name: 'Otras', per: 0, n: 0, units: rest.reduce((a, x) => a + x.units, 0) });
      const colors = parts.map((x, i) => (i < 3 ? SEG[i] : '#6b6b76'));
      return `
        <div class="space-y-1.5">
          <div class="text-xs font-bold text-zinc-200">${esc(m.category)} <span class="font-normal text-zinc-500">· ${m.units.toLocaleString('es-EC')} unidades</span></div>
          ${segmentedBar('mix' + k, parts.map((x, i) => ({
            name: x.name, value: x.units, color: colors[i],
            tip: `<b class="text-white">${esc(m.category)} · ${esc(x.name)}</b>: ${x.n ? `${x.n} vendidas (${x.units} unidades)` : `${x.units} unidades`} · ${pct((x.units / (m.units || 1)) * 100)}`,
          })))}
          ${legend(parts.map((x, i) => ({ name: x.name, color: colors[i] })))}
          ${readout('mix' + k, '')}
        </div>`;
    }).join('<div class="border-t border-zinc-800"></div>')
  ) : '';

  // ---- Locales ----
  const br = d.branches;
  const branchCard = br.length > 1 ? anCard(
    `${esc(br.map((b) => b.name.split(' - ')[0]).join(' vs '))}`,
    '',
    `<div class="overflow-x-auto"><table class="w-full text-xs">
      <thead><tr class="text-zinc-500 text-left"><th class="py-1.5"></th>${br.map((b) => `<th class="py-1.5 text-right">${esc(b.name)}</th>`).join('')}</tr></thead>
      <tbody class="divide-y divide-zinc-800">
        ${[
          ['Ventas', (b) => money(b.sales)],
          ['Ganancia bruta', (b) => money(b.profit)],
          ['Margen', (b) => (b.margin === null ? '—' : pct(b.margin))],
          ['Turnos', (b) => String(b.shifts)],
          ['Venta promedio por turno', (b) => money(b.avgPerShift)],
          ['Efectivo', (b) => money(b.cash)],
          ['Transferencias', (b) => money(b.transfers)],
          ['Gastos / vales', (b) => money(b.expenses)],
          ['Faltantes / sobrantes', (b) => signedMoney(b.difference)],
        ].map(([label, f]) => `<tr><td class="py-2 text-zinc-400">${label}</td>${br.map((b) => `<td class="py-2 text-right font-semibold text-white tabular-nums">${f(b)}</td>`).join('')}</tr>`).join('')}
      </tbody></table></div>`
  ) : '';

  // ---- Efectivo vs transferencias ----
  const payCard = anCard(
    'Efectivo vs transferencias',
    `${pct((t.transfers / (t.sales || 1)) * 100)} de lo vendido entró por banco.`,
    segmentedBar('pay', [
      { name: 'Efectivo', value: t.cash, color: VIZ.s1, tip: `<b class="text-white">Efectivo</b>: ${money(t.cash)}` },
      { name: 'Transferencias', value: t.transfers, color: VIZ.s2, tip: `<b class="text-white">Transferencias</b>: ${money(t.transfers)}` },
    ]) + `<div class="flex flex-wrap gap-x-5 gap-y-1 text-[11px] text-zinc-300">
        <span class="inline-flex items-center gap-1.5"><span class="inline-block w-3 h-2.5 rounded-sm" style="background:${VIZ.s1}"></span>Efectivo <b class="text-white">${money(t.cash)}</b></span>
        <span class="inline-flex items-center gap-1.5"><span class="inline-block w-3 h-2.5 rounded-sm" style="background:${VIZ.s2}"></span>Transferencias <b class="text-white">${money(t.transfers)}</b></span>
      </div>` + readout('pay', '')
  );

  // ---- Inventario inteligente ----
  const inv = d.inventory;
  const fewData = inv.historyDays < 14;
  const runoutCard = anCard(
    '<i class="fa-solid fa-hourglass-half text-amber-400"></i> Se acaba pronto',
    `Productos que, al ritmo de venta de los últimos ${Math.min(inv.windowDays, inv.historyDays)} días, alcanzan para 7 días o menos.${fewData ? ' Con pocos días de datos el cálculo es aproximado.' : ''}`,
    inv.runout.length ? `<div class="overflow-x-auto"><table class="w-full text-xs">
      <thead><tr class="text-zinc-500 text-left"><th class="py-1.5 pr-2">Producto</th><th class="py-1.5 pr-2 text-right">Queda</th><th class="py-1.5 pr-2 text-right">Alcanza</th><th class="py-1.5 text-right">Comprar*</th></tr></thead>
      <tbody class="divide-y divide-zinc-800">${inv.runout.slice(0, 15).map((r) => `
        <tr>
          <td class="py-2 pr-2 text-zinc-200">${esc(r.name)}<div class="text-[10px] text-zinc-500">${esc(r.branchName)}</div></td>
          <td class="py-2 pr-2 text-right ${r.stock <= 0 ? 'text-rose-300 font-bold' : 'text-white'}">${r.stock <= 0 ? 'Agotado' : esc(fmtStock(r.stock, r.presentations))}</td>
          <td class="py-2 pr-2 text-right whitespace-nowrap">${r.stock <= 0 ? '—' : `<span class="${r.daysLeft < 3 ? 'text-rose-300' : 'text-amber-200'} font-bold"><i class="fa-solid ${r.daysLeft < 3 ? 'fa-circle-exclamation' : 'fa-triangle-exclamation'}"></i> ${r.daysLeft.toLocaleString('es-EC')} días</span>`}</td>
          <td class="py-2 text-right text-white">${r.suggest > 0 ? esc(fmtStock(r.suggest, r.presentations)) : '—'}</td>
        </tr>`).join('')}</tbody></table></div>
      <p class="text-[11px] text-zinc-500">* Comprar = lo que necesitarías comprar o trasladar para cubrir 7 días al ritmo actual.</p>`
      : empty('Nada se acaba en los próximos 7 días al ritmo actual.')
  );
  const staleCard = anCard(
    '<i class="fa-solid fa-box-archive text-zinc-400"></i> Sin movimiento en 30 días',
    'Productos con stock que no se vendieron en el último mes: dinero parado.',
    inv.historyDays < 30
      ? empty(`Este análisis necesita al menos 30 días de ventas registradas; llevas ${inv.historyDays}.`)
      : inv.stale.length ? `<div class="overflow-x-auto"><table class="w-full text-xs">
          <thead><tr class="text-zinc-500 text-left"><th class="py-1.5 pr-2">Producto</th><th class="py-1.5 pr-2 text-right">Stock</th><th class="py-1.5 pr-2 text-right">Dinero parado</th><th class="py-1.5 text-right">Última venta</th></tr></thead>
          <tbody class="divide-y divide-zinc-800">${inv.stale.slice(0, 15).map((r) => `
            <tr><td class="py-2 pr-2 text-zinc-200">${esc(r.name)}<div class="text-[10px] text-zinc-500">${esc(r.branchName)}</div></td>
            <td class="py-2 pr-2 text-right whitespace-nowrap">${esc(fmtStock(r.stock, r.presentations))}</td>
            <td class="py-2 pr-2 text-right font-bold text-white">${money(r.value)}</td>
            <td class="py-2 text-right text-zinc-400 whitespace-nowrap">${r.lastSold ? esc(fmtDay(r.lastSold)) : 'nunca'}</td></tr>`).join('')}</tbody></table></div>`
        : empty('Todo tu inventario se movió en los últimos 30 días.')
  );
  const totalCost = inv.value.reduce((a, v) => a + v.atCost, 0);
  const totalPrice = inv.value.reduce((a, v) => a + v.atPrice, 0);
  const valueCard = anCard(
    '<i class="fa-solid fa-warehouse text-sky-400"></i> Dinero en inventario hoy',
    'Lo que tienes en mercadería, a precio de costo y lo que valdría vendida por unidad.',
    `<div class="grid grid-cols-2 sm:grid-cols-3 gap-2">
      ${inv.value.map((v) => `<div class="rounded-xl bg-brand-800 p-3"><div class="text-[11px] text-zinc-400">${esc(v.branchName)}</div><div class="text-lg font-extrabold text-white">${money(v.atCost)}</div><div class="text-[11px] text-zinc-500">${money(v.atPrice)} a precio de venta</div></div>`).join('')}
      ${inv.value.length > 1 ? `<div class="rounded-xl bg-brand-800 p-3 border border-zinc-700 col-span-2 sm:col-span-1"><div class="text-[11px] text-zinc-400">Total</div><div class="text-lg font-extrabold text-white">${money(totalCost)}</div><div class="text-[11px] text-zinc-500">${money(totalPrice)} a precio de venta</div></div>` : ''}
    </div>
    <p class="text-[11px] text-zinc-500">Si los costos o el stock no están completos, este valor sale menor al real.</p>`
  );

  // ---- Trabajadores ----
  const workCard = d.workers.length ? anCard(
    'Por trabajador',
    'Turnos cerrados en el período y cómo cuadraron.',
    `<div class="overflow-x-auto"><table class="w-full text-xs">
      <thead><tr class="text-zinc-500 text-left"><th class="py-1.5 pr-2">Trabajador</th><th class="py-1.5 pr-2 text-right">Turnos</th><th class="py-1.5 pr-2 text-right">Venta prom.</th><th class="py-1.5 pr-2 text-right">Faltantes</th><th class="py-1.5 text-right">Sobrantes</th></tr></thead>
      <tbody class="divide-y divide-zinc-800">${d.workers.map((w) => `
        <tr><td class="py-2 pr-2 text-zinc-200">${esc(w.name)}<div class="text-[10px] text-zinc-500">${w.balanced} cuadrados</div></td>
        <td class="py-2 pr-2 text-right tabular-nums">${w.shifts}</td>
        <td class="py-2 pr-2 text-right tabular-nums text-white font-semibold">${money(w.avgPerShift)}</td>
        <td class="py-2 pr-2 text-right tabular-nums whitespace-nowrap">${w.shortCount ? `<span class="text-rose-300"><i class="fa-solid fa-circle-exclamation"></i> ${w.shortCount} · ${money(w.shortTotal)}</span>` : '<span class="text-zinc-500">0</span>'}</td>
        <td class="py-2 text-right tabular-nums">${w.overTotal > 0 ? signedMoney(w.overTotal) : '<span class="text-zinc-500">$0.00</span>'}</td></tr>`).join('')}</tbody></table></div>`
  ) : '';

  return `
    ${chips}
    ${tiles}
    <div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
      ${weekdayCard}
      ${trendCard}
      ${rankCard}
      ${mapCard}
      ${catCard}
      ${mixCard}
      ${payCard}
      ${branchCard}
    </div>
    <h2 class="text-sm font-bold uppercase tracking-wider text-zinc-400 pt-2">Inventario inteligente</h2>
    <div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
      ${runoutCard}
      ${valueCard}
      ${staleCard}
      ${workCard}
    </div>`;
}
