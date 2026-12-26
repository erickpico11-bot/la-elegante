/* =========================================================================
   Perfil ADMINISTRADOR: resumen, auditoría, inventario, personal
   ========================================================================= */
'use strict';

const A = {
  tab: 'resumen',
  anRange: '30d',
  anMetric: 'sales',
  branch: 'all',
  range: 'today',
  summary: null,
  shifts: [],
  products: [],
  users: [],
  loading: false,
};

const RANGES = [
  ['today', 'Hoy'],
  ['yesterday', 'Ayer'],
  ['7d', '7 días'],
  ['month', 'Este mes'],
  ['30d', '30 días'],
];
function rangeDates() {
  const today = localYmd(0);
  switch (A.range) {
    case 'yesterday': return { from: localYmd(-1), to: localYmd(-1) };
    case '7d': return { from: localYmd(-6), to: today };
    case '30d': return { from: localYmd(-29), to: today };
    case 'month': return { from: today.slice(0, 8) + '01', to: today };
    default: return { from: today, to: today };
  }
}
function qs(extra = {}) {
  const p = new URLSearchParams({ ...rangeDates(), branch: A.branch, ...extra });
  return '?' + p.toString();
}

const Admin = {
  async load() {
    await loadAdminTab();
  },
  reset() {
    A.tab = 'resumen';
    A.summary = null;
    A.shifts = [];
  },
};

async function loadAdminTab() {
  if (A.tab === 'resumen') A.summary = await api('/reports/summary' + qs());
  if (A.tab === 'turnos') A.shifts = await api('/shifts' + qs());
  if (A.tab === 'analisis') await loadAnalysis();
  if (A.tab === 'inventario') {
    if (!A.categories) A.categories = await api('/categories');
    A.products = await api('/products?all=1');
  }
  if (A.tab === 'personal') A.users = await api('/users');
  if (A.tab === 'config') {
    A.config = await api('/config');
    A.categories = await api('/categories');
  }
}
async function refreshAdmin() {
  await loadAdminTab();
  const y = window.scrollY;
  render();
  window.scrollTo(0, y);
}

Actions.adminTab = async (el) => {
  A.tab = el.dataset.tab;
  await loadAdminTab();
  render();
  window.scrollTo(0, 0);
};
Actions.adminRange = async (el) => {
  A.range = el.dataset.range;
  await refreshAdmin();
};
Changes.adminBranch = async (el) => {
  A.branch = el.value;
  await refreshAdmin();
};
Actions.adminRefresh = () => refreshAdmin().then(() => toast('Datos actualizados', 'info', 1500));

// -------------------------------------------------------------------------
// Encabezado
// -------------------------------------------------------------------------
function renderAdmin() {
  const tabs = [
    ['resumen', 'fa-chart-pie', 'Resumen'],
    ['analisis', 'fa-chart-line', 'Análisis'],
    ['turnos', 'fa-file-invoice-dollar', 'Turnos y fotos'],
    ['inventario', 'fa-boxes-stacked', 'Inventario'],
    ['personal', 'fa-users-gear', 'Personal'],
    ['config', 'fa-gear', 'Configuración'],
  ];
  const body = { resumen: renderSummary, analisis: renderAnalysis, turnos: renderShifts, inventario: renderInventory, personal: renderPeople, config: () => renderConfig() + renderCategoriesCard() }[A.tab]();
  return `
    <header class="bg-brand-900/95 backdrop-blur border-b border-zinc-800 sticky top-0 z-20 safe-top">
      <div class="max-w-6xl mx-auto px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div class="flex items-center gap-3">
          <img src="icons/icon-192.png" class="w-10 h-10 rounded-xl" alt="" />
          <div>
            <div class="flex items-center gap-2">
              <span class="font-extrabold text-sm sm:text-base text-white">La Elegante</span>
              <span class="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 border border-amber-500/40">Admin</span>
            </div>
            <div class="text-xs text-zinc-400">${esc(S.user.name)}</div>
          </div>
        </div>
        <div class="flex items-center gap-1.5">
          <select data-change="adminBranch" class="bg-brand-800 border border-zinc-700 text-xs font-semibold text-white rounded-xl px-2.5 h-10 outline-none focus:border-amber-500">
            <option value="all" ${A.branch === 'all' ? 'selected' : ''}>Todos los locales</option>
            ${S.branches.map((b) => `<option value="${esc(b.id)}" ${A.branch === b.id ? 'selected' : ''}>${esc(b.name)}</option>`).join('')}
          </select>
          <button data-act="adminRefresh" class="w-10 h-10 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-300" aria-label="Actualizar"><i class="fa-solid fa-rotate"></i></button>
          <button data-act="logout" class="w-10 h-10 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-300" aria-label="Salir"><i class="fa-solid fa-right-from-bracket"></i></button>
        </div>
      </div>
      <nav class="max-w-6xl mx-auto px-4 pb-2.5 flex gap-1.5 overflow-x-auto no-scrollbar">
        ${tabs.map(([id, icon, label]) => `
          <button data-act="adminTab" data-tab="${id}" class="px-3.5 py-2 rounded-xl text-xs font-bold whitespace-nowrap flex items-center gap-2 transition ${A.tab === id ? 'bg-amber-500 text-zinc-950' : 'text-zinc-400 hover:bg-zinc-800 hover:text-white'}">
            <i class="fa-solid ${icon}"></i> ${label}
          </button>`).join('')}
      </nav>
    </header>
    <main class="flex-1 max-w-6xl w-full mx-auto p-4 sm:p-6 space-y-5 pb-16 safe-bottom">${body}</main>`;
}

function rangeChips() {
  return `
    <div class="flex gap-1.5 overflow-x-auto no-scrollbar">
      ${RANGES.map(([id, label]) => `
        <button data-act="adminRange" data-range="${id}" class="px-3 py-1.5 rounded-full text-xs font-bold whitespace-nowrap border ${A.range === id ? 'bg-white text-zinc-950 border-white' : 'border-zinc-700 text-zinc-400'}">${label}</button>`).join('')}
    </div>`;
}

const kpi = (label, value, icon, color, sub = '') => `
  <div class="card p-4">
    <div class="text-xs text-zinc-400 flex items-center justify-between gap-2"><span>${label}</span><i class="fa-solid ${icon} ${color}"></i></div>
    <div class="text-xl sm:text-2xl font-extrabold text-white mt-2">${value}</div>
    ${sub ? `<div class="text-[11px] mt-1">${sub}</div>` : ''}
  </div>`;

const branchBadge = (id) =>
  `<div class="w-10 h-10 rounded-xl ${id === 'local1' ? 'bg-amber-500/15 text-amber-400' : 'bg-sky-500/15 text-sky-400'} flex items-center justify-center font-bold text-xs shrink-0">${esc(branchShort(id))}</div>`;

function diffLabel(d) {
  if (d === null || d === undefined) return '<span class="text-zinc-500">—</span>';
  if (Math.abs(d) < 0.01) return '<span class="text-emerald-400">Cuadrado ✓</span>';
  return d < 0 ? `<span class="text-rose-400">Faltante ${money(d)}</span>` : `<span class="text-amber-400">Sobrante ${signedMoney(d)}</span>`;
}

// -------------------------------------------------------------------------
// Resumen
// -------------------------------------------------------------------------
function renderSummary() {
  const s = A.summary;
  if (!s) return '';
  const t = s.totals;
  const day = localWeekday();
  const weekendSoon = ['Thu', 'Fri', 'Sat'].includes(day);

  const openHtml = s.openShifts.map((o) => `
    <div class="rounded-2xl border border-emerald-500/40 bg-emerald-950/40 p-4 flex flex-wrap items-center justify-between gap-3">
      <div class="flex items-center gap-3">
        <span class="w-3 h-3 rounded-full bg-emerald-400 animate-pulse"></span>
        <div>
          <div class="text-[11px] font-bold text-emerald-300 tracking-wider">TURNO EN CURSO</div>
          <div class="text-sm text-white"><strong>${esc(o.worker_name)}</strong> en <strong>${esc(o.branch_name)}</strong> · base ${money(o.opening_base)}</div>
        </div>
      </div>
      <div class="text-xs text-emerald-200/80">Desde ${esc(fmtDateTime(o.opened_at))} · ${o.sheets} hoja(s) · gastos ${money(o.expenses)}</div>
    </div>`).join('');

  const perBranch = S.branches
    .filter((b) => A.branch === 'all' || A.branch === b.id)
    .map((b) => {
      const r = s.perBranch.find((x) => x.branch_id === b.id) || { cash: 0, transfers: 0, expenses: 0, difference: 0, shifts: 0 };
      return `
        <div class="card p-4 sm:p-5 space-y-3">
          <div class="flex items-center gap-3">
            ${branchBadge(b.id)}
            <div class="min-w-0 flex-1"><h3 class="text-sm font-bold text-white">${esc(b.name)}</h3><p class="text-[11px] text-zinc-400">${r.shifts} turno(s) cerrados</p></div>
            <span class="text-lg font-extrabold text-white">${money(r.cash + r.transfers)}</span>
          </div>
          <div class="grid grid-cols-3 gap-2 text-center text-xs">
            <div class="bg-brand-800 rounded-xl p-2"><div class="text-zinc-400 text-[11px]">Efectivo</div><b class="text-emerald-300">${money(r.cash)}</b></div>
            <div class="bg-brand-800 rounded-xl p-2"><div class="text-zinc-400 text-[11px]">Transferencias</div><b class="text-sky-300">${money(r.transfers)}</b></div>
            <div class="bg-brand-800 rounded-xl p-2"><div class="text-zinc-400 text-[11px]">Cuadre</div><b>${diffLabel(r.difference)}</b></div>
          </div>
        </div>`;
    }).join('');

  return `
    ${!S.ocrConfigured ? `
      <div class="rounded-2xl border border-amber-500/50 bg-amber-500/10 p-4 flex items-center gap-3">
        <i class="fa-solid fa-robot text-amber-400 text-xl"></i>
        <div class="text-sm text-amber-100 flex-1"><b>Falta conectar Gemini.</b> Sin la clave, los trabajadores tendrán que ingresar las ventas a mano.</div>
        <button data-act="adminTab" data-tab="config" class="px-3 py-2 rounded-xl bg-amber-500 text-zinc-950 text-xs font-bold">Conectar</button>
      </div>` : ''}
    ${rangeChips()}
    ${openHtml}
    ${weekendSoon && s.lowStock.length ? `
      <div class="rounded-2xl border border-rose-500/40 bg-rose-950/30 p-4 flex items-center gap-3">
        <i class="fa-solid fa-calendar-week text-rose-400 text-xl"></i>
        <div class="text-sm text-rose-100 flex-1"><b>Se acerca el fin de semana:</b> ${s.lowStock.length} producto(s) están en o bajo el mínimo. Revisa la reposición.</div>
        <button data-act="adminTab" data-tab="inventario" class="px-3 py-2 rounded-xl bg-rose-500 text-white text-xs font-bold">Ver</button>
      </div>` : ''}

    <div class="grid grid-cols-2 lg:grid-cols-4 gap-3">
      ${kpi('Total vendido', money(t.sales), 'fa-sack-dollar', 'text-amber-400', `<span class="text-zinc-400">${t.shifts} turno(s) cerrados</span>`)}
      ${kpi('Efectivo (cajón)', money(t.cash), 'fa-money-bill-wave', 'text-emerald-400', '<span class="text-zinc-400">Ventas pagadas en efectivo</span>')}
      ${kpi('Transferencias (banco)', money(t.transfers), 'fa-building-columns', 'text-sky-400',
          t.unverifiedTransfers ? `<span class="text-amber-400">${t.unverifiedTransfers} turno(s) por verificar</span>` : '<span class="text-emerald-400">Todo verificado</span>')}
      ${kpi('Balance de cuadre', `<span class="${t.difference < -0.009 ? 'text-rose-400' : 'text-emerald-400'}">${signedMoney(t.difference)}</span>`, 'fa-scale-balanced', 'text-zinc-300',
          t.shortages < -0.009 ? `<span class="text-rose-400">Faltantes: ${money(t.shortages)}</span>` : '<span class="text-emerald-400">Sin faltantes</span>')}
      ${kpi('Gastos / vales', money(t.expenses), 'fa-receipt', 'text-rose-400')}
      ${kpi('Ganancia bruta', money(t.profit), 'fa-chart-line', 'text-amber-400', t.unlinkedSales > 0
          ? `<span class="text-amber-300"><i class="fa-solid fa-triangle-exclamation"></i> ${money(t.unlinkedSales)} en ventas sin producto no se calcularon</span>`
          : '<span class="text-zinc-400">Ventas − costo de lo vendido</span>')}
      ${kpi('Stock crítico', `${s.lowStock.length} prod.`, 'fa-triangle-exclamation', 'text-rose-400', '<button data-act="adminTab" data-tab="inventario" class="text-amber-400 hover:underline">Ver reposición →</button>')}
      ${kpi('Efectivo neto a recoger', money(t.cash - t.expenses + t.difference), 'fa-vault', 'text-emerald-400', '<span class="text-zinc-400">Ventas efectivo − gastos ± cuadre</span>')}
    </div>

    <div class="grid grid-cols-1 md:grid-cols-2 gap-4">${perBranch}</div>

    <div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
      ${s.perDay.length > 1 ? `
      <div class="card p-4 sm:p-5">
        <h3 class="text-sm font-bold text-white mb-3">Ventas por día</h3>
        <table class="w-full text-xs">
          <thead><tr class="text-zinc-500 text-left"><th class="py-1.5">Día</th><th class="text-right">Efectivo</th><th class="text-right">Transf.</th><th class="text-right">Total</th></tr></thead>
          <tbody class="divide-y divide-zinc-800">
            ${s.perDay.map((d) => `<tr><td class="py-2 text-zinc-300 capitalize">${esc(fmtDay(d.day))}</td><td class="text-right text-emerald-300">${money(d.cash)}</td><td class="text-right text-sky-300">${money(d.transfers)}</td><td class="text-right font-bold text-white">${money(d.cash + d.transfers)}</td></tr>`).join('')}
          </tbody>
        </table>
      </div>` : ''}
      <div class="card p-4 sm:p-5">
        <h3 class="text-sm font-bold text-white mb-3">Más vendidos</h3>
        ${s.topProducts.length ? `<div class="space-y-2">${s.topProducts.map((p, i) => `
          <div class="flex items-center gap-3 text-sm">
            <span class="w-6 text-zinc-500 font-bold">${i + 1}</span>
            <span class="flex-1 min-w-0 truncate text-zinc-200">${esc(p.name)}</span>
            <span class="text-zinc-400 text-xs">${p.qty} u</span>
            <span class="w-20 text-right font-bold text-amber-300">${money(p.total)}</span>
          </div>`).join('')}</div>` : '<p class="text-xs text-zinc-500">Sin ventas en este período.</p>'}
      </div>
      <div class="card p-4 sm:p-5">
        <h3 class="text-sm font-bold text-white mb-3">Stock bajo el mínimo</h3>
        ${s.lowStock.length ? `<div class="space-y-1.5">${s.lowStock.map((l) => `
          <div class="flex items-center gap-2 text-sm">
            <span class="text-[10px] font-bold px-1.5 py-0.5 rounded ${l.branchId === 'local1' ? 'bg-amber-500/15 text-amber-300' : 'bg-sky-500/15 text-sky-300'}">${esc(branchShort(l.branchId))}</span>
            <span class="flex-1 min-w-0 truncate text-zinc-200">${esc(l.name)}</span>
            <span class="font-bold ${l.qty <= 0 ? 'text-rose-400' : 'text-amber-300'}">${esc(fmtStock(l.qty, l.presentations))}</span><span class="text-[11px] text-zinc-500">/ mín ${esc(fmtStock(l.minStock, l.presentations))}</span>
          </div>`).join('')}</div>` : '<p class="text-xs text-emerald-400">Todo el stock está sobre el mínimo.</p>'}
      </div>
    </div>`;
}

// -------------------------------------------------------------------------
// Turnos y auditoría
// -------------------------------------------------------------------------
function renderShifts() {
  const rows = A.shifts.map((sh) => `
    <button data-act="openAudit" data-id="${sh.id}" class="w-full text-left bg-brand-800/70 border border-zinc-700/70 hover:border-amber-500/50 rounded-xl p-3.5 flex flex-wrap items-center gap-3 transition">
      ${branchBadge(sh.branchId)}
      <div class="min-w-0 flex-1">
        <div class="text-sm font-bold text-white truncate">${esc(sh.workerName)}
          ${sh.status === 'open' ? '<span class="ml-1 text-[10px] px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300">EN CURSO</span>' : ''}
        </div>
        <div class="text-[11px] text-zinc-400">${esc(fmtDateTime(sh.openedAt))} → ${sh.closedAt ? esc(fmtTime(sh.closedAt)) : '…'} · ${sh.sheetCount} foto(s)</div>
      </div>
      ${sh.status === 'closed' ? `
      <div class="text-right text-xs">
        <div class="font-bold text-white">${money(sh.cashSales + sh.transferSales)}</div>
        <div class="text-[11px]"><span class="text-emerald-300">${money(sh.cashSales)}</span> · <span class="text-sky-300">${money(sh.transferSales)}</span></div>
      </div>
      <div class="w-full sm:w-auto sm:text-right text-[11px] font-semibold flex sm:flex-col gap-2 sm:gap-0.5">
        ${diffLabel(sh.difference)}
        ${sh.transferSales > 0 ? (sh.transfersVerified ? '<span class="text-emerald-400"><i class="fa-solid fa-building-columns"></i> Transf. verificadas</span>' : '<span class="text-amber-400"><i class="fa-solid fa-building-columns"></i> Transf. por verificar</span>') : ''}
      </div>` : ''}
    </button>`).join('');

  return `
    <div class="flex flex-wrap items-center justify-between gap-3">
      ${rangeChips()}
      <button data-act="exportCsv" class="px-3.5 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-xs font-bold"><i class="fa-solid fa-file-csv text-emerald-400"></i> Exportar a Excel (CSV)</button>
    </div>
    <div class="card p-4 sm:p-5 space-y-3">
      <div>
        <h2 class="text-base sm:text-lg font-bold text-white">Historial de turnos</h2>
        <p class="text-xs text-zinc-400">Toca un turno para ver la foto del cuaderno, el detalle leído por la IA y el cuadre.</p>
      </div>
      <div class="space-y-2.5">${rows || '<p class="text-xs text-zinc-500 py-6 text-center">No hay turnos en este período.</p>'}</div>
    </div>`;
}

Actions.exportCsv = async () => {
  const { csv } = await api('/reports/shifts.csv' + qs());
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  const { from, to } = rangeDates();
  a.download = `turnos_${from}_a_${to}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
};

Actions.openAudit = async (el) => {
  const sh = await api('/shifts/' + el.dataset.id);
  openModal(renderAudit(sh));
};

function renderAudit(sh) {
  sh = { ...sh, sheets: (sh.sheets || []).filter((s) => s.status !== 'duplicate') }; // fotos enviadas dos veces
  const closed = sh.status === 'closed';
  const cash = sh.items.filter((i) => i.paymentMethod === 'efectivo');
  const tr = sh.items.filter((i) => i.paymentMethod === 'transferencia');
  const mixed = sh.items.filter((i) => i.paymentMethod === 'mixto');
  const sumOf = (l) => l.reduce((a, i) => a + i.subtotal, 0);
  const notes = sh.sheets.map((s) => s.parsed && s.parsed.notes).filter(Boolean);
  const written = sh.sheets.reduce((a, s) => a + ((s.parsed && s.parsed.writtenTotal) || 0), 0);
  const photos = [
    ...sh.sheets.filter((s) => s.photoId).map((s, i) => ({ id: s.photoId, label: `Hoja ${i + 1}${s.status !== 'done' ? ' (sin leer)' : ''}`, at: s.takenAt || s.createdAt })),
    ...(sh.openingPhotoId ? [{ id: sh.openingPhotoId, label: 'Base inicial', at: sh.openedAt }] : []),
    ...sh.expenses.filter((e) => e.photoId).map((e) => ({ id: e.photoId, label: 'Gasto: ' + e.description, at: e.createdAt })),
  ];
  const itemRow = (i) => `
    <tr class="align-top">
      <td class="py-2 pr-2 text-zinc-300 font-bold whitespace-nowrap">${esc(partsText(i.parts))}</td>
      <td class="py-2 pr-2"><div class="text-zinc-100">${esc(i.description)}${!i.productId ? ' <span class="text-[10px] text-amber-300">(sin producto)</span>' : ''}${i.source === 'manual' ? ' <span class="text-[10px] text-zinc-500">(a mano)</span>' : ''}</div>
        ${i.rawText ? `<div class="text-[10px] text-zinc-500 italic">“${esc(i.rawText)}”</div>` : ''}
        ${!i.productId && closed ? `<button data-act="assignItem" data-shift="${sh.id}" data-item="${i.id}" class="mt-1 px-2 py-1 rounded-md bg-amber-500/15 border border-amber-500/40 text-amber-300 text-[10px] font-bold"><i class="fa-solid fa-link"></i> Asignar producto</button>` : ''}</td>
      <td class="py-2 text-right font-bold ${i.paymentMethod === 'transferencia' ? 'text-sky-300' : i.paymentMethod === 'mixto' ? 'text-violet-300' : 'text-emerald-300'}">${money(i.subtotal)}
        ${i.paymentMethod === 'mixto' ? `<div class="text-[10px] font-normal"><span class="text-emerald-300">ef ${money(i.cashAmount)}</span> · <span class="text-sky-300">tr ${money(i.transferAmount)}</span></div>` : ''}</td>
    </tr>`;

  return `
    ${modalHeader(`${esc(sh.workerName)} · ${esc(sh.branchName)}`, `${esc(fmtDateTime(sh.openedAt))} → ${closed ? esc(fmtDateTime(sh.closedAt)) : 'en curso'}`)}
    <div class="p-5 space-y-4">
      ${photos.length ? `
        <div>
          <div class="text-xs font-bold uppercase tracking-wider text-zinc-400 mb-2"><i class="fa-solid fa-camera text-amber-400"></i> Evidencia fotográfica</div>
          <div class="grid grid-cols-3 gap-2">
            ${photos.map((p) => `
              <button data-act="viewPhoto" data-id="${esc(p.id)}" class="text-left">
                <img data-photo="${esc(p.id)}" class="w-full h-24 object-cover rounded-lg bg-zinc-800 border border-zinc-700" alt="" />
                <div class="text-[10px] text-zinc-400 mt-1 truncate">${esc(p.label)}</div>
                <div class="text-[10px] text-zinc-500">${esc(fmtTime(p.at))}</div>
              </button>`).join('')}
          </div>
        </div>` : `<p class="text-xs text-zinc-500">${sh.sheets.length ? 'Las fotos no se guardaron (opción “solo texto”). La lectura de cada hoja está en Drive como .txt.' : 'Este turno no tiene fotos.'}</p>`}

      ${cash.length ? `
        <div>
          <div class="text-xs font-bold uppercase tracking-wider text-emerald-400 mb-1"><i class="fa-solid fa-money-bill-wave"></i> Efectivo · ${money(sumOf(cash))}</div>
          <table class="w-full text-xs"><tbody class="divide-y divide-zinc-800">${cash.map(itemRow).join('')}</tbody></table>
        </div>` : ''}
      ${tr.length ? `
        <div>
          <div class="text-xs font-bold uppercase tracking-wider text-sky-400 mb-1"><i class="fa-solid fa-building-columns"></i> Transferencias · ${money(sumOf(tr))}</div>
          <table class="w-full text-xs"><tbody class="divide-y divide-zinc-800">${tr.map(itemRow).join('')}</tbody></table>
        </div>` : ''}
      ${mixed.length ? `
        <div>
          <div class="text-xs font-bold uppercase tracking-wider text-violet-400 mb-1"><i class="fa-solid fa-code-merge"></i> Mixtas (parte y parte) · ${money(sumOf(mixed))}</div>
          <table class="w-full text-xs"><tbody class="divide-y divide-zinc-800">${mixed.map(itemRow).join('')}</tbody></table>
        </div>` : ''}
      ${!sh.items.length ? '<p class="text-xs text-zinc-500">Sin ventas confirmadas.</p>' : ''}
      ${written > 0 ? `<p class="text-[11px] text-zinc-400">Total escrito a mano en la hoja: <b class="text-white">${money(written)}</b>${Math.abs(written - sumOf(sh.items)) > 0.009 ? ` <span class="text-amber-300">(difiere de lo confirmado: ${money(sumOf(sh.items))})</span>` : ' <span class="text-emerald-400">✓</span>'}</p>` : ''}
      ${notes.length ? `<p class="text-[11px] text-zinc-400"><i class="fa-solid fa-robot text-amber-400"></i> Notas de la IA: ${esc(notes.join(' · '))}</p>` : ''}

      ${sh.expenses.length ? `
        <div>
          <div class="text-xs font-bold uppercase tracking-wider text-rose-400 mb-1"><i class="fa-solid fa-receipt"></i> Gastos / vales</div>
          ${sh.expenses.map((e) => `<div class="flex justify-between text-xs py-1"><span class="text-zinc-300">${esc(e.description)} ${e.photoId ? '<i class="fa-solid fa-camera text-emerald-400"></i>' : ''}</span><span class="text-rose-300 font-bold">-${money(e.amount)}</span></div>`).join('')}
        </div>` : ''}

      ${closed ? `
        <div class="bg-brand-800 rounded-xl p-3.5 space-y-1.5 text-xs">
          <div class="flex justify-between"><span class="text-zinc-400">Base inicial</span><b>${money(sh.openingBase)}</b></div>
          <div class="flex justify-between"><span class="text-zinc-400">+ Ventas en efectivo</span><b class="text-emerald-300">${money(sh.cashSales)}</b></div>
          <div class="flex justify-between"><span class="text-zinc-400">− Gastos</span><b class="text-rose-300">-${money(sh.expensesTotal)}</b></div>
          <div class="flex justify-between border-t border-zinc-700 pt-1.5"><span class="text-zinc-300">Efectivo esperado</span><b>${money(sh.expectedCash)}</b></div>
          <div class="flex justify-between"><span class="text-zinc-300">Efectivo contado por el trabajador</span><b>${money(sh.physicalCash)}</b></div>
          <div class="flex justify-between border-t border-zinc-700 pt-1.5 text-sm"><span class="font-bold">Diferencia</span><b>${diffLabel(sh.difference)}</b></div>
          <div class="flex justify-between pt-1"><span class="text-zinc-400">Transferencias (al banco)</span><b class="text-sky-300">${money(sh.transferSales)}</b></div>
          <div class="flex justify-between"><span class="text-zinc-400">Ganancia bruta del turno</span><b class="text-amber-300">${money(sh.grossProfit)}</b></div>
          ${sh.unlinkedSales > 0 ? `<div class="text-[11px] text-amber-300"><i class="fa-solid fa-triangle-exclamation"></i> ${money(sh.unlinkedSales)} en ventas sin producto no entran en la ganancia. Usa “Asignar producto” en esas líneas.</div>` : ''}
        </div>
        ${sh.closeNote ? `<div class="text-xs rounded-xl border border-zinc-700 p-3 text-zinc-300"><b class="text-zinc-400">Nota del trabajador:</b> ${esc(sh.closeNote)}</div>` : ''}
        <form data-form="reviewShift" data-id="${sh.id}" class="rounded-xl border border-sky-500/30 bg-sky-500/5 p-3.5 space-y-2.5">
          <label class="flex items-center gap-2.5 text-sm text-zinc-200 cursor-pointer">
            <input type="checkbox" name="transfersVerified" ${sh.transfersVerified ? 'checked' : ''} class="w-5 h-5 accent-sky-500" />
            Transferencias (${money(sh.transferSales)}) verificadas en el banco
          </label>
          <textarea name="adminNote" rows="2" maxlength="500" placeholder="Nota interna (opcional)" class="inp text-xs">${esc(sh.adminNote || '')}</textarea>
          <button type="submit" class="w-full py-2.5 rounded-xl bg-sky-500 hover:bg-sky-400 text-zinc-950 font-bold text-xs">Guardar revisión</button>
        </form>` : `<div class="text-xs text-emerald-300 bg-emerald-500/10 rounded-xl p-3">Turno en curso: base ${money(sh.openingBase)}. El cuadre aparecerá cuando el trabajador cierre la caja.</div>`}
    </div>`;
}

// Asignar producto a una venta "sin producto" de un turno ya cerrado
Actions.assignItem = async (el) => {
  if (!A.products.length || !A.categories) {
    A.products = await api('/products?all=1');
  }
  const sh = await api('/shifts/' + el.dataset.shift);
  const it = sh.items.find((x) => x.id === Number(el.dataset.item));
  const p = firstActive();
  if (!p) return toast('Primero crea productos en Inventario.', 'warning');
  A.assignShift = sh;
  openModal(`
    ${modalHeader('Asignar producto', `Venta: “${esc(it.rawText || it.description)}” · ${money(it.subtotal)}`)}
    <form data-form="assignItem" data-shift="${sh.id}" data-item="${it.id}" class="p-5 space-y-3">
      <div><label class="lbl">Producto</label>${productSelect('productId', p.id, 'a')}</div>
      ${qtyPickerHtml('a', p.presentations, { label: 'Cantidad vendida', value: '1' })}
      <label class="flex items-start gap-2.5 text-sm text-zinc-300">
        <input type="checkbox" name="deductStock" class="w-5 h-5 mt-0.5 accent-amber-500" />
        <span>Descontar también del stock de ${esc(sh.branchName)}<br/><span class="text-[11px] text-zinc-500">Déjalo sin marcar si el turno es de antes de cargar tu inventario.</span></span>
      </label>
      <button type="submit" class="btn-primary w-full py-3">Asignar y recalcular ganancia</button>
      <button type="button" data-act="backToAudit" class="w-full py-2 text-xs text-zinc-400">Volver al turno</button>
    </form>`);
};
Actions.backToAudit = () => openModal(renderAudit(A.assignShift));
Forms.assignItem = async (form, d) => {
  const p = productById_(d.productId);
  const v = pickerValue(d, 'a', p.presentations);
  if (v.units < 1) throw new Error('Escribe la cantidad.');
  const pres = (p.presentations || []).slice().sort((a, b) => a.units - b.units);
  const big = pres.find((x) => x.units === v.per) || pres[0];
  const base = pres.find((x) => x.units === 1) || pres[0];
  const n = Math.max(0, parseInt(d.a_n, 10) || 0);
  const loose = Math.max(0, parseInt(d.a_l, 10) || 0);
  const parts = [];
  if (n) parts.push({ name: big.name, n });
  if (loose) parts.push({ name: base.name, n: loose });
  const detail = await api(`/shifts/${form.dataset.shift}/items/${form.dataset.item}/assign`, {
    method: 'POST',
    body: { productId: p.id, parts, deductStock: d.deductStock === 'on' },
  });
  A.assignShift = detail;
  openModal(renderAudit(detail));
  toast(`Asignado a ${p.name}. Ganancia del turno: ${money(detail.grossProfit)}`, 'success');
  if (A.tab === 'resumen' || A.tab === 'turnos') loadAdminTab().then(() => {}).catch(() => {});
};

Forms.reviewShift = async (form, d) => {
  await api(`/shifts/${form.dataset.id}/review`, {
    method: 'POST',
    body: { transfersVerified: d.transfersVerified === 'on', adminNote: d.adminNote || '' },
  });
  closeModal();
  toast('Revisión guardada', 'success');
  await refreshAdmin();
};

// -------------------------------------------------------------------------
// Inventario
// -------------------------------------------------------------------------
function renderInventory() {
  const list = A.products;
  const visibleBranches = S.branches.filter((b) => A.branch === 'all' || A.branch === b.id);
  const cats = [...new Set(list.map((p) => p.category))];
  const shown = list.filter((p) => !A.invCat || p.category === A.invCat);
  const card = (p) => {
    const pres = (p.presentations || []).slice().sort((a, b) => a.units - b.units);
    const big = pres[pres.length - 1] || { units: 1, name: 'Unidad' };
    return `
    <div class="inv-row card p-3.5 space-y-2.5 ${p.active ? '' : 'opacity-50'}" data-search="${esc(p.name + ' ' + p.category + ' ' + p.aliases)}">
      <div class="flex items-start justify-between gap-2">
        <div class="min-w-0">
          <div class="text-sm font-bold text-white leading-snug">${esc(p.name)} ${p.active ? '' : '<span class="text-[10px] text-rose-300">(inactivo)</span>'}</div>
          <div class="text-[11px] text-zinc-500">${esc(p.category)} · mín. ${esc(fmtStock(p.minStock, pres))}</div>
        </div>
        <div class="text-right shrink-0 text-[10px] text-zinc-500">costo ${money(p.cost)} c/u${big.units > 1 ? `<br/>${money(p.cost * big.units)} x ${esc(big.name.toLowerCase())}` : ''}</div>
      </div>
      <div class="flex flex-wrap gap-1">
        ${pres.map((x) => `<span class="text-[11px] px-2 py-0.5 rounded-md bg-amber-500/10 text-amber-200 border border-amber-500/20">${esc(x.name)}${x.units > 1 ? ` (${x.units})` : ''} <b>${money(x.price)}</b></span>`).join('')}
      </div>
      <div class="flex flex-wrap items-center gap-1.5">
        ${visibleBranches.map((b) => {
          const q = p.stock[b.id] ?? 0;
          const cls = q < 0 ? 'bg-rose-600 text-white' : q <= p.minStock ? 'bg-rose-500/20 text-rose-300' : 'bg-zinc-800 text-zinc-200';
          return `<span class="text-xs font-bold px-2.5 py-1 rounded-lg ${cls}" title="${q} unidades">${esc(branchShort(b.id))}: ${esc(fmtStock(q, pres))}</span>`;
        }).join('')}
        <div class="ml-auto flex gap-1">
          <button data-act="productModal" data-id="${p.id}" class="w-8 h-8 rounded-lg bg-zinc-800 text-zinc-300 hover:text-white" aria-label="Editar"><i class="fa-solid fa-pen"></i></button>
          <button data-act="kardex" data-id="${p.id}" class="w-8 h-8 rounded-lg bg-zinc-800 text-zinc-300 hover:text-white" aria-label="Movimientos"><i class="fa-solid fa-clock-rotate-left"></i></button>
        </div>
      </div>
    </div>`;
  };

  return `
    <div class="flex flex-wrap gap-2">
      <button data-act="productModal" class="btn-primary px-4 py-2.5 text-xs"><i class="fa-solid fa-plus"></i> Nuevo producto</button>
      <button data-act="purchaseModal" class="px-4 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-zinc-950 font-bold text-xs"><i class="fa-solid fa-truck-ramp-box"></i> Ingreso de mercadería</button>
      <button data-act="transferModal" class="px-4 py-2.5 rounded-xl bg-sky-500 hover:bg-sky-400 text-zinc-950 font-bold text-xs"><i class="fa-solid fa-right-left"></i> Traslado entre locales</button>
      <button data-act="adjustModal" class="px-4 py-2.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-200 font-bold text-xs"><i class="fa-solid fa-clipboard-check"></i> Ajuste por conteo</button>
      <button data-act="kardex" class="px-4 py-2.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-200 font-bold text-xs"><i class="fa-solid fa-clock-rotate-left"></i> Movimientos</button>
    </div>
    <div class="relative">
      <i class="fa-solid fa-magnifying-glass absolute left-3.5 top-1/2 -translate-y-1/2 text-zinc-500 text-sm"></i>
      <input type="search" placeholder="Buscar producto…" data-input="filterRows" data-target=".inv-row" class="inp pl-10" />
    </div>
    <div class="flex gap-1.5 overflow-x-auto no-scrollbar">
      ${cats.map((c) => `<button data-act="invCat" data-cat="${esc(c)}" class="px-3 py-1.5 rounded-full text-xs font-bold whitespace-nowrap border ${A.invCat === c ? 'bg-amber-500 text-zinc-950 border-amber-500' : 'border-zinc-700 text-zinc-400'}">${esc(c)}</button>`).join('')}
    </div>
    <div class="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">${shown.map(card).join('') || '<p class="text-sm text-zinc-500">Aún no hay productos. Crea el primero.</p>'}</div>`;
}
Actions.invCat = (el) => {
  A.invCat = A.invCat === el.dataset.cat ? '' : el.dataset.cat;
  render();
};

const productById_ = (id) => A.products.find((p) => p.id === Number(id));
const productSelect = (name = 'productId', selected, prefix = 'q') =>
  `<select name="${name}" required data-change="pickerProduct" data-prefix="${prefix}" class="inp text-sm">${A.products.filter((p) => p.active).map((p) => `<option value="${p.id}" ${p.id === selected ? 'selected' : ''}>${esc(p.name)} (${S.branches.map((b) => `${branchShort(b.id)}: ${fmtStock(p.stock[b.id] ?? 0, p.presentations)}`).join(' | ')})</option>`).join('')}</select>`;
const branchSelect = (name, selected) =>
  `<select name="${name}" required class="inp text-sm">${S.branches.map((b) => `<option value="${esc(b.id)}" ${b.id === selected ? 'selected' : ''}>${esc(b.name)}</option>`).join('')}</select>`;
const firstActive = () => A.products.find((p) => p.active);
Changes.pickerProduct = (el) => {
  const p = productById_(el.value);
  refreshPicker(el.dataset.prefix || 'q', p ? p.presentations : null);
};

// ---------------- Formulario de producto (con presentaciones) ----------------
function categoryByName(name) {
  return (A.categories || []).find((c) => c.name.toLowerCase() === String(name || '').toLowerCase());
}
function presFromCategory(catName, previous) {
  const cat = categoryByName(catName);
  const tpl = cat && cat.presentations.length ? cat.presentations : [{ name: 'Unidad', units: 1, alias: '' }];
  return tpl.map((t) => {
    const prev = (previous || []).find((x) => x.name.toLowerCase() === t.name.toLowerCase());
    return { name: t.name, units: t.units, price: prev ? prev.price : '', alias: prev ? prev.alias || t.alias : t.alias || '' };
  });
}
function biggest(pres) {
  return pres.filter((x) => Number(x.units) > 0).slice().sort((a, b) => b.units - a.units)[0] || { name: 'Unidad', units: 1 };
}

Actions.productModal = (el) => {
  const p = el && el.dataset && el.dataset.id ? productById_(el.dataset.id) : null;
  if (p) {
    const pres = p.presentations.map((x) => ({ name: x.name, units: x.units, price: x.price, alias: x.alias || '' }));
    const big = biggest(pres);
    A.pf = {
      id: p.id, name: p.brand || p.name, size: p.size || '', category: p.category, presentations: pres,
      costValue: p.cost ? round2(p.cost * big.units) : '', costUnits: big.units,
      minValue: p.minStock && p.minStock % big.units === 0 ? p.minStock / big.units : p.minStock || '', minUnits: p.minStock && p.minStock % big.units === 0 ? big.units : 1,
      aliases: p.aliases || '', active: p.active, stock: {},
    };
  } else {
    const cat = (A.categories && A.categories[0]) ? A.categories[0].name : 'General';
    const pres = presFromCategory(cat);
    const big = biggest(pres);
    A.pf = { id: null, name: '', size: '', category: cat, presentations: pres, costValue: '', costUnits: big.units, minValue: '', minUnits: big.units, aliases: '', active: true, stock: {} };
  }
  openModal(renderProductForm());
};

function renderProductForm() {
  const f = A.pf;
  const cats = (A.categories || []).map((c) => c.name);
  if (f.category && !cats.some((c) => c.toLowerCase() === f.category.toLowerCase())) cats.push(f.category);
  const cat = categoryByName(f.category);
  const sizes = cat ? cat.sizes : [];
  const presOpts = (selUnits) => f.presentations.filter((x) => Number(x.units) > 0).slice().sort((a, b) => b.units - a.units)
    .map((x) => `<option value="${x.units}" ${Number(selUnits) === Number(x.units) ? 'selected' : ''}>${esc(x.name || 'Unidad')}${x.units > 1 ? ` (${x.units} u)` : ''}</option>`).join('');
  const big = biggest(f.presentations);
  return `
    ${modalHeader(f.id ? 'Editar producto' : 'Nuevo producto')}
    <form data-form="saveProduct" class="p-5 space-y-4">
      <div class="grid grid-cols-2 gap-2.5">
        <div class="col-span-2"><label class="lbl">Categoría</label>
          <select data-change="pfCategory" class="inp text-sm">${cats.map((c) => `<option ${c.toLowerCase() === String(f.category).toLowerCase() ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select>
        </div>
        <div class="col-span-2"><label class="lbl">Nombre / marca</label>
          <input data-input="pf" data-field="name" value="${esc(f.name)}" required maxlength="120" placeholder="Ej: Club Verde, Coca-Cola, Ron Abuelo Añejo" class="inp text-sm" /></div>
        <div class="col-span-2"><label class="lbl">Tamaño</label>
          <input data-input="pf" data-field="size" id="pf-size" value="${esc(f.size)}" maxlength="30" placeholder="Ej: 355ml, 750ml, 1L" class="inp text-sm" />
          ${sizes.length ? `<div class="flex flex-wrap gap-1.5 mt-2">${sizes.map((z) => `<button type="button" data-act="pfSize" data-size="${esc(z)}" class="px-2.5 py-1 rounded-full text-[11px] font-bold border ${f.size === z ? 'bg-amber-500 text-zinc-950 border-amber-500' : 'border-zinc-700 text-zinc-300'}">${esc(z)}</button>`).join('')}</div>` : ''}
          <p class="text-[11px] text-zinc-500 mt-1">Cada tamaño es un producto aparte (Coca-Cola 300ml y Coca-Cola 1L).</p>
        </div>
      </div>

      <div class="rounded-xl border border-amber-500/30 bg-amber-500/5 p-3 space-y-2">
        <div class="flex items-center justify-between">
          <span class="text-xs font-bold uppercase tracking-wider text-amber-300">Presentaciones y precios</span>
          <button type="button" data-act="pfAddPres" class="text-[11px] font-bold text-amber-300"><i class="fa-solid fa-plus"></i> Agregar</button>
        </div>
        <div class="grid grid-cols-[1fr_64px_88px_28px] gap-1.5 text-[10px] uppercase tracking-wider text-zinc-500 px-0.5"><span>Nombre</span><span>Unid.</span><span>Precio $</span><span></span></div>
        ${f.presentations.map((x, i) => `
          <div class="grid grid-cols-[1fr_64px_88px_28px] gap-1.5 items-center">
            <input data-input="pfPres" data-idx="${i}" data-field="name" value="${esc(x.name)}" placeholder="Six pack" class="inp text-sm py-2 px-2.5" />
            <input data-change="pfPresUnits" data-idx="${i}" type="number" min="1" inputmode="numeric" value="${esc(x.units)}" class="inp text-sm py-2 px-2 text-center" ${Number(x.units) === 1 && f.presentations.filter((y) => Number(y.units) === 1).length === 1 ? 'readonly' : ''} />
            <input data-input="pfPres" data-idx="${i}" data-field="price" type="number" step="0.01" min="0" inputmode="decimal" value="${x.price === '' ? '' : esc(x.price)}" placeholder="0.00" class="inp text-sm py-2 px-2 font-bold text-amber-200" />
            <button type="button" data-act="pfDelPres" data-idx="${i}" class="w-7 h-7 rounded-lg text-zinc-500 hover:text-rose-400" aria-label="Quitar" ${Number(x.units) === 1 ? 'disabled' : ''}><i class="fa-solid fa-xmark"></i></button>
          </div>`).join('')}
        <p class="text-[11px] text-zinc-500">Deja vacío el precio de una presentación que no vendas: no se guardará. La de 1 unidad es obligatoria.</p>
      </div>

      <div class="grid grid-cols-2 gap-2.5">
        <div><label class="lbl">Costo de compra $</label><input data-input="pf" data-field="costValue" type="number" step="0.01" min="0" inputmode="decimal" value="${esc(f.costValue)}" placeholder="0.00" class="inp text-sm" /></div>
        <div><label class="lbl">por</label><select data-change="pfField" data-field="costUnits" class="inp text-sm">${presOpts(f.costUnits)}</select></div>
        <div><label class="lbl">Stock mínimo</label><input data-input="pf" data-field="minValue" type="number" min="0" inputmode="numeric" value="${esc(f.minValue)}" placeholder="0" class="inp text-sm" /></div>
        <div><label class="lbl">en</label><select data-change="pfField" data-field="minUnits" class="inp text-sm">${presOpts(f.minUnits)}</select></div>
      </div>

      <div>
        <label class="lbl">Cómo lo escriben en el cuaderno</label>
        <input data-input="pf" data-field="aliases" value="${esc(f.aliases)}" maxlength="300" placeholder="club, club verde" class="inp text-sm" />
        <p class="text-[11px] text-zinc-500 mt-1">Separado por comas. Ayuda a la IA a reconocer abreviaturas.</p>
      </div>

      ${f.id ? `
        <label class="flex items-center gap-2.5 text-sm text-zinc-300"><input type="checkbox" data-change="pfActive" ${f.active ? 'checked' : ''} class="w-5 h-5 accent-amber-500" /> Producto activo (visible para trabajadores y la IA)</label>
        <p class="text-[11px] text-zinc-500">Para cambiar el stock usa <b>Ingreso de mercadería</b> o <b>Ajuste por conteo</b>.</p>
      ` : `
        <div class="space-y-2">
          <span class="lbl">Stock inicial</span>
          ${S.branches.map((b) => {
            const st = f.stock[b.id] || {};
            return `
            <div class="grid grid-cols-[70px_1fr_1fr] gap-1.5 items-center">
              <span class="text-xs font-bold text-zinc-300">${esc(branchShort(b.id))}</span>
              <input data-input="pfStock" data-branch="${esc(b.id)}" data-field="n" type="number" min="0" inputmode="numeric" value="${esc(st.n || '')}" placeholder="${big.units > 1 ? esc(plural(big.name, 2)) : 'Unidades'}" class="inp text-sm py-2" />
              ${big.units > 1 ? `<input data-input="pfStock" data-branch="${esc(b.id)}" data-field="loose" type="number" min="0" inputmode="numeric" value="${esc(st.loose || '')}" placeholder="+ unidades" class="inp text-sm py-2" />` : '<span></span>'}
            </div>`;
          }).join('')}
        </div>`}
      <button type="submit" class="btn-primary w-full py-3">${f.id ? 'Guardar cambios' : 'Crear producto'}</button>
    </form>`;
}
function rerenderProductForm() {
  const box = document.getElementById('modal-content');
  const y = box.scrollTop;
  box.innerHTML = renderProductForm();
  box.scrollTop = y;
}
Inputs.pf = (el) => { A.pf[el.dataset.field] = el.value; };
Inputs.pfPres = (el) => { A.pf.presentations[Number(el.dataset.idx)][el.dataset.field] = el.value; };
Inputs.pfStock = (el) => {
  const b = el.dataset.branch;
  A.pf.stock[b] = A.pf.stock[b] || {};
  A.pf.stock[b][el.dataset.field] = el.value;
};
Changes.pfField = (el) => { A.pf[el.dataset.field] = Number(el.value); };
Changes.pfActive = (el) => { A.pf.active = el.checked; };
Changes.pfPresUnits = (el) => {
  A.pf.presentations[Number(el.dataset.idx)].units = Math.max(1, parseInt(el.value, 10) || 1);
  rerenderProductForm();
};
Changes.pfCategory = (el) => {
  A.pf.category = el.value;
  A.pf.presentations = presFromCategory(el.value, A.pf.presentations);
  const big = biggest(A.pf.presentations);
  A.pf.costUnits = big.units;
  A.pf.minUnits = big.units;
  rerenderProductForm();
};
Actions.pfSize = (el) => {
  A.pf.size = A.pf.size === el.dataset.size ? '' : el.dataset.size;
  rerenderProductForm();
};
Actions.pfAddPres = () => {
  if (A.pf.presentations.length >= 6) return toast('Máximo 6 presentaciones.', 'warning');
  A.pf.presentations.push({ name: '', units: 2, price: '', alias: '' });
  rerenderProductForm();
};
Actions.pfDelPres = (el) => {
  A.pf.presentations.splice(Number(el.dataset.idx), 1);
  rerenderProductForm();
};

Forms.saveProduct = async () => {
  const f = A.pf;
  const pres = f.presentations
    .filter((x) => String(x.name).trim() && x.price !== '' && Number(x.price) > 0)
    .map((x) => ({ name: String(x.name).trim(), units: Number(x.units), price: Number(x.price), alias: x.alias || '' }));
  if (!pres.some((x) => x.units === 1)) throw new Error('Escribe el precio de la presentación de 1 unidad.');
  if (!String(f.name).trim()) throw new Error('Escribe el nombre del producto.');
  const costUnits = pres.some((x) => x.units === Number(f.costUnits)) ? Number(f.costUnits) : 1;
  const minUnits = pres.some((x) => x.units === Number(f.minUnits)) ? Number(f.minUnits) : 1;
  const body = {
    name: f.name, size: f.size, category: f.category, presentations: pres,
    cost: f.costValue === '' ? 0 : round2(Number(f.costValue) / costUnits * 10000) / 10000,
    minStock: Math.round((Number(f.minValue) || 0) * minUnits),
    aliases: f.aliases,
  };
  if (f.id) {
    body.active = f.active;
    await api('/products/' + f.id, { method: 'PUT', body });
  } else {
    const big = biggest(pres);
    body.initialStock = Object.fromEntries(S.branches.map((b) => {
      const st = f.stock[b.id] || {};
      return [b.id, (parseInt(st.n, 10) || 0) * big.units + (parseInt(st.loose, 10) || 0)];
    }));
    await api('/products', { method: 'POST', body });
  }
  closeModal();
  toast(f.id ? 'Producto actualizado' : 'Producto creado', 'success');
  await refreshAdmin();
};

// ---------------- Ingreso, traslado y ajuste (en cajas, six, unidades…) ----------------
Actions.purchaseModal = () => {
  const p = firstActive();
  if (!p) return toast('Primero crea un producto.', 'warning');
  openModal(`
    ${modalHeader('Ingreso de mercadería', 'Compra a proveedor: suma stock al local elegido')}
    <form data-form="purchase" class="p-5 space-y-3">
      <div><label class="lbl">Producto</label>${productSelect('productId', p.id, 'q')}</div>
      <div><label class="lbl">Local</label>${branchSelect('branchId', A.branch !== 'all' ? A.branch : 'local1')}</div>
      ${qtyPickerHtml('q', p.presentations, { label: 'Cantidad que llegó' })}
      <div><label class="lbl">Costo de cada una de esas (opcional)</label><input name="unitCost" type="number" step="0.01" min="0" inputmode="decimal" placeholder="Ej: costo de 1 caja" class="inp text-sm" />
        <p class="text-[11px] text-zinc-500 mt-1">Si lo escribes, se actualiza el costo del producto.</p></div>
      <div><label class="lbl">Nota / proveedor</label><input name="note" maxlength="200" placeholder="Ej: Factura 001-234 Distribuidora X" class="inp text-sm" /></div>
      <button type="submit" class="w-full py-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-zinc-950 font-extrabold text-sm">Registrar ingreso</button>
    </form>`);
};
Forms.purchase = async (form, d) => {
  const p = productById_(d.productId);
  const v = pickerValue(d, 'q', p.presentations);
  if (v.units < 1) throw new Error('Escribe la cantidad.');
  const body = { productId: p.id, branchId: d.branchId, qty: v.units, note: [v.text, d.note].filter(Boolean).join(' · ') };
  if (d.unitCost !== '') body.unitCost = round2(Number(d.unitCost) / v.per * 10000) / 10000;
  await api('/inventory/purchase', { method: 'POST', body });
  closeModal();
  toast(`Ingreso registrado: ${v.text}`, 'success');
  await refreshAdmin();
};

Actions.transferModal = () => {
  const p = firstActive();
  if (!p) return toast('Primero crea un producto.', 'warning');
  openModal(`
    ${modalHeader('Traslado entre locales', 'Resta del origen y suma al destino automáticamente')}
    <form data-form="transfer" class="p-5 space-y-3">
      <div><label class="lbl">Producto</label>${productSelect('productId', p.id, 'q')}</div>
      <div class="grid grid-cols-2 gap-2.5">
        <div><label class="lbl">Desde</label>${branchSelect('from', 'local1')}</div>
        <div><label class="lbl">Hacia</label>${branchSelect('to', 'local2')}</div>
      </div>
      ${qtyPickerHtml('q', p.presentations, { label: 'Cantidad a trasladar' })}
      <button type="submit" class="w-full py-3 rounded-xl bg-sky-500 hover:bg-sky-400 text-zinc-950 font-extrabold text-sm">Confirmar traslado</button>
    </form>`);
};
Forms.transfer = async (form, d) => {
  const p = productById_(d.productId);
  const v = pickerValue(d, 'q', p.presentations);
  if (v.units < 1) throw new Error('Escribe la cantidad.');
  await api('/inventory/transfer', { method: 'POST', body: { productId: p.id, from: d.from, to: d.to, qty: v.units } });
  closeModal();
  toast(`Traslado realizado: ${v.text}`, 'success');
  await refreshAdmin();
};

Actions.adjustModal = () => {
  const p = firstActive();
  if (!p) return toast('Primero crea un producto.', 'warning');
  openModal(`
    ${modalHeader('Ajuste por conteo físico', 'Escribe cuánto contaste realmente en el local')}
    <form data-form="adjust" class="p-5 space-y-3">
      <div><label class="lbl">Producto</label>${productSelect('productId', p.id, 'q')}</div>
      <div><label class="lbl">Local</label>${branchSelect('branchId', A.branch !== 'all' ? A.branch : 'local1')}</div>
      ${qtyPickerHtml('q', p.presentations, { label: 'Cantidad contada' })}
      <div><label class="lbl">Motivo</label><input name="note" maxlength="200" placeholder="Ej: conteo mensual, botella rota" class="inp text-sm" /></div>
      <button type="submit" class="btn-primary w-full py-3">Guardar ajuste</button>
    </form>`);
};
Forms.adjust = async (form, d) => {
  const p = productById_(d.productId);
  const v = pickerValue(d, 'q', p.presentations);
  await api('/inventory/adjust', { method: 'POST', body: { productId: p.id, branchId: d.branchId, newQty: v.units, note: d.note } });
  closeModal();
  toast(`Stock ajustado a ${fmtStock(v.units, p.presentations)}`, 'success');
  await refreshAdmin();
};

const REASONS = {
  venta: ['Venta', 'text-rose-300'],
  compra: ['Compra', 'text-emerald-300'],
  traslado_salida: ['Traslado (sale)', 'text-sky-300'],
  traslado_entrada: ['Traslado (entra)', 'text-sky-300'],
  ajuste: ['Ajuste', 'text-amber-300'],
  inicial: ['Inicial', 'text-zinc-300'],
};
Actions.kardex = async (el) => {
  const id = el.dataset.id;
  const p = id ? A.products.find((x) => x.id === Number(id)) : null;
  const q = new URLSearchParams({ branch: A.branch });
  if (id) q.set('productId', id);
  const rows = await api('/inventory/movements?' + q.toString());
  openModal(`
    ${modalHeader(p ? 'Movimientos · ' + esc(p.name) : 'Últimos movimientos de inventario')}
    <div class="p-4">
      ${rows.length ? `<div class="divide-y divide-zinc-800">${rows.map((m) => {
        const [label, cls] = REASONS[m.reason] || [m.reason, ''];
        return `
          <div class="py-2.5 flex items-center gap-3 text-xs">
            <span class="text-[10px] font-bold px-1.5 py-0.5 rounded ${m.branch_id === 'local1' ? 'bg-amber-500/15 text-amber-300' : 'bg-sky-500/15 text-sky-300'}">${esc(branchShort(m.branch_id))}</span>
            <div class="min-w-0 flex-1">
              ${p ? '' : `<div class="text-zinc-200 truncate">${esc(m.product_name)}</div>`}
              <div class="${cls} font-semibold">${label}${m.note ? ` <span class="text-zinc-500 font-normal">· ${esc(m.note)}</span>` : ''}</div>
              <div class="text-[10px] text-zinc-500">${esc(fmtDateTime(m.created_at))}${m.user_name ? ' · ' + esc(m.user_name) : ''}</div>
            </div>
            <div class="text-right"><div class="font-bold ${m.delta < 0 ? 'text-rose-300' : 'text-emerald-300'}">${m.delta > 0 ? '+' : ''}${m.delta}</div><div class="text-[10px] text-zinc-500">quedan ${m.qty_after}</div></div>
          </div>`;
      }).join('')}</div>` : '<p class="text-xs text-zinc-500 py-6 text-center">Sin movimientos.</p>'}
    </div>`);
};

// -------------------------------------------------------------------------
// Personal y locales
// -------------------------------------------------------------------------
function renderPeople() {
  const workers = A.users.filter((u) => u.role === 'worker');
  return `
    <div class="grid grid-cols-1 lg:grid-cols-3 gap-4">
      <div class="space-y-4">
        <form data-form="createWorker" class="card p-4 sm:p-5 space-y-3">
          <div>
            <h3 class="text-base font-bold text-white">Crear credencial de trabajador</h3>
            <p class="text-xs text-zinc-400">Solo podrá abrir caja, subir la hoja, registrar gastos, ver precios y cerrar caja.</p>
          </div>
          <div><label class="lbl">Nombre completo</label><input name="name" required maxlength="80" placeholder="Ej: Pedro Moreira" class="inp text-sm" /></div>
          <div class="grid grid-cols-2 gap-2">
            <div><label class="lbl">Usuario</label><input name="username" required maxlength="40" autocapitalize="none" placeholder="trabajador4" class="inp text-sm" /></div>
            <div><label class="lbl">PIN (4–8 números)</label><input name="pin" required inputmode="numeric" pattern="[0-9]{4,8}" maxlength="8" placeholder="4444" class="inp text-sm tracking-widest" /></div>
          </div>
          <div><label class="lbl">Local habitual</label>${branchSelect('defaultBranch', 'local2')}</div>
          <button type="submit" class="btn-primary w-full py-3">+ Crear acceso</button>
        </form>

        <div class="card p-4 sm:p-5 space-y-3">
          <h3 class="text-sm font-bold text-white">Mi cuenta (${esc(S.user.username)})</h3>
          <button data-act="changeMyPin" class="w-full py-2.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-xs font-bold"><i class="fa-solid fa-key text-amber-400"></i> Cambiar mi PIN de administrador</button>
        </div>

        <div class="card p-4 sm:p-5 space-y-3">
          <h3 class="text-sm font-bold text-white">Locales</h3>
          ${S.branches.map((b) => `
            <form data-form="saveBranch" data-id="${esc(b.id)}" class="space-y-2 rounded-xl border border-zinc-800 p-3">
              <input name="name" required maxlength="80" value="${esc(b.name)}" class="inp text-sm py-2" />
              <input name="address" maxlength="160" value="${esc(b.address)}" placeholder="Dirección" class="inp text-xs py-2" />
              <button type="submit" class="w-full py-2 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-xs font-bold">Guardar</button>
            </form>`).join('')}
        </div>
      </div>

      <div class="lg:col-span-2 card p-4 sm:p-5 space-y-3">
        <h3 class="text-base font-bold text-white">Personal registrado (${workers.length})</h3>
        <div class="space-y-2.5">
          ${workers.map((w) => `
            <div class="bg-brand-800/70 border border-zinc-700/70 rounded-xl p-3.5 flex flex-wrap items-center justify-between gap-3 ${w.active ? '' : 'opacity-60'}">
              <div class="flex items-center gap-3 min-w-0">
                <div class="w-10 h-10 rounded-xl ${w.active ? 'bg-amber-500/15 text-amber-400' : 'bg-zinc-800 text-zinc-500'} flex items-center justify-center shrink-0"><i class="fa-solid fa-user"></i></div>
                <div class="min-w-0">
                  <div class="text-sm font-bold text-white flex items-center gap-2 flex-wrap">${esc(w.name)}
                    <span class="text-[10px] px-2 py-0.5 rounded-full ${w.active ? 'bg-emerald-500/15 text-emerald-400' : 'bg-rose-500/15 text-rose-400'}">${w.active ? 'Activo' : 'Bloqueado'}</span>
                  </div>
                  <div class="text-xs text-zinc-400">Usuario: <b class="text-zinc-200">${esc(w.username)}</b> · ${esc(branchName(w.defaultBranch))}</div>
                  <div class="text-[11px] text-zinc-500">Último turno: ${w.lastShift ? esc(fmtDateTime(w.lastShift)) : 'nunca'}</div>
                </div>
              </div>
              <div class="flex gap-1.5">
                <button data-act="editWorker" data-id="${w.id}" class="px-3 py-2 rounded-xl bg-zinc-700 hover:bg-zinc-600 text-white text-xs font-semibold"><i class="fa-solid fa-pen"></i> Editar / PIN</button>
                <button data-act="toggleWorker" data-id="${w.id}" class="px-3 py-2 rounded-xl border text-xs font-semibold ${w.active ? 'border-rose-500/40 text-rose-300' : 'border-emerald-500/40 text-emerald-300'}">${w.active ? 'Bloquear' : 'Reactivar'}</button>
              </div>
            </div>`).join('') || '<p class="text-sm text-zinc-500">Aún no hay trabajadores. Crea el primero a la izquierda.</p>'}
        </div>
        <p class="text-[11px] text-zinc-500"><i class="fa-solid fa-shield-halved"></i> Los PIN se guardan cifrados: ni el administrador puede verlos. Si alguien lo olvida, asígnale uno nuevo con “Editar / PIN”. Tras 5 intentos fallidos la cuenta se bloquea 15 minutos.</p>
      </div>
    </div>`;
}

Forms.createWorker = async (form, d) => {
  const u = await api('/users', { method: 'POST', body: d });
  toast(`Acceso creado: ${u.username} · PIN ${d.pin}`, 'success', 6000);
  form.reset();
  await refreshAdmin();
};
Actions.editWorker = (el) => {
  const w = A.users.find((u) => u.id === Number(el.dataset.id));
  openModal(`
    ${modalHeader('Editar trabajador', esc(w.username))}
    <form data-form="saveWorker" data-id="${w.id}" class="p-5 space-y-3">
      <div><label class="lbl">Nombre</label><input name="name" required maxlength="80" value="${esc(w.name)}" class="inp text-sm" /></div>
      <div><label class="lbl">Local habitual</label>${branchSelect('defaultBranch', w.defaultBranch)}</div>
      <div><label class="lbl">Nuevo PIN <span class="normal-case font-normal text-zinc-500">— déjalo vacío para no cambiarlo</span></label>
        <input name="pin" inputmode="numeric" pattern="[0-9]{4,8}" maxlength="8" placeholder="••••" class="inp text-sm tracking-widest" /></div>
      <p class="text-[11px] text-zinc-500">Al cambiar el PIN, el trabajador tendrá que volver a ingresar en su teléfono.</p>
      <button type="submit" class="btn-primary w-full py-3">Guardar</button>
    </form>`);
};
Forms.saveWorker = async (form, d) => {
  const body = { name: d.name, defaultBranch: d.defaultBranch };
  if (d.pin) body.pin = d.pin;
  await api('/users/' + form.dataset.id, { method: 'PUT', body });
  closeModal();
  toast(d.pin ? `Datos y PIN actualizados (nuevo PIN: ${d.pin})` : 'Datos actualizados', 'success', 5000);
  await refreshAdmin();
};
Actions.toggleWorker = async (el) => {
  const w = A.users.find((u) => u.id === Number(el.dataset.id));
  if (w.active) {
    const ok = await confirmDialog({ title: `¿Bloquear a ${esc(w.name)}?`, body: 'No podrá ingresar y su sesión se cerrará en su teléfono. Puedes reactivarlo cuando quieras.', ok: 'Bloquear', danger: true });
    if (!ok) return;
  }
  await api('/users/' + w.id, { method: 'PUT', body: { active: !w.active } });
  toast(w.active ? 'Trabajador bloqueado' : 'Trabajador reactivado', 'info');
  await refreshAdmin();
};
Forms.saveBranch = async (form, d) => {
  await api('/branches/' + form.dataset.id, { method: 'PUT', body: d });
  S.branches = await api('/branches');
  toast('Local actualizado', 'success');
  render();
};

// -------------------------------------------------------------------------
// Configuración: Gemini, fotos, enlaces a Sheets y Drive
// -------------------------------------------------------------------------
function renderConfig() {
  const c = A.config;
  if (!c) return '';
  return `
    <div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
      <form data-form="saveConfig" class="card p-4 sm:p-5 space-y-4">
        <div>
          <h3 class="text-base font-bold text-white flex items-center gap-2"><i class="fa-solid fa-robot text-amber-400"></i> Lectura con IA (Gemini)</h3>
          <p class="text-xs text-zinc-400 mt-1">Pega la clave que sacaste en Google AI Studio. Queda guardada solo en tu programa de Google, nunca en los celulares.</p>
        </div>
        <div class="rounded-xl p-3 text-sm font-semibold ${c.geminiConfigured ? 'bg-emerald-500/10 text-emerald-300 border border-emerald-500/30' : 'bg-rose-500/10 text-rose-300 border border-rose-500/30'}">
          ${c.geminiConfigured ? `<i class="fa-solid fa-circle-check"></i> Conectada (clave ${esc(c.geminiKeyHint)})` : '<i class="fa-solid fa-circle-xmark"></i> Sin conectar'}
        </div>
        <div><label class="lbl">${c.geminiConfigured ? 'Cambiar clave (opcional)' : 'Clave de Gemini'}</label>
          <input name="geminiKey" type="password" autocomplete="off" placeholder="AIza…" class="inp text-sm" /></div>
        <div><label class="lbl">Modelo</label><input name="model" value="${esc(c.model)}" class="inp text-sm" />
          <p class="text-[11px] text-zinc-500 mt-1">Déjalo así salvo que Google cambie el nombre del modelo.</p></div>

        <div class="border-t border-zinc-800 pt-4 space-y-3">
          <label class="flex items-start gap-3 cursor-pointer">
            <input type="checkbox" name="savePhotos" ${c.savePhotos ? 'checked' : ''} class="w-5 h-5 mt-0.5 accent-amber-500" />
            <span class="text-sm text-zinc-200"><b>Guardar las fotos en Drive</b><br/><span class="text-xs text-zinc-400">Activado: quedan como prueba para revisar cuadres. Desactivado: la foto solo se lee y se descarta; en Drive queda únicamente el texto (.txt).</span></span>
          </label>
          <label class="flex items-start gap-3 cursor-pointer">
            <input type="checkbox" name="showDifference" ${c.showDifference ? 'checked' : ''} class="w-5 h-5 mt-0.5 accent-amber-500" />
            <span class="text-sm text-zinc-200"><b>Mostrar sobrante/faltante al trabajador</b><br/><span class="text-xs text-zinc-400">Desactivado (recomendado): arqueo ciego, solo tú ves la diferencia.</span></span>
          </label>
        </div>
        <button type="submit" class="btn-primary w-full py-3">Guardar configuración</button>
      </form>

      <div class="space-y-4">
        <div class="card p-4 sm:p-5 space-y-3">
          <h3 class="text-base font-bold text-white flex items-center gap-2"><i class="fa-solid fa-database text-sky-400"></i> Tus datos en Google</h3>
          <p class="text-xs text-zinc-400">Todo se guarda en tu cuenta. Puedes abrirlo cuando quieras.</p>
          <a href="${esc(c.sheetUrl)}" target="_blank" rel="noopener" class="w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-sm flex items-center justify-center gap-2"><i class="fa-solid fa-table"></i> Abrir hoja de cálculo</a>
          <a href="${esc(c.folderUrl)}" target="_blank" rel="noopener" class="w-full py-3 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-100 font-bold text-sm flex items-center justify-center gap-2"><i class="fa-solid fa-folder-open text-amber-400"></i> Abrir carpeta APP LICORERIA</a>
          <p class="text-[11px] text-zinc-500">No borres ni renombres las pestañas ni la primera fila de la hoja de cálculo: la app las necesita.</p>
        </div>
        <div class="card p-4 sm:p-5 space-y-2">
          <h3 class="text-sm font-bold text-white">Instalar la app en los celulares</h3>
          <p class="text-xs text-zinc-400">Comparte esta dirección con tus trabajadores. En Android ábranla en Chrome y toquen “Instalar”; en iPhone, en Safari → Compartir → “Agregar a pantalla de inicio”.</p>
          <div class="flex gap-2">
            <input readonly value="${esc(location.href.split('#')[0].split('?')[0])}" class="inp text-xs py-2" />
            <button type="button" data-act="copyAppLink" class="px-3 rounded-xl bg-zinc-800 text-zinc-200 text-xs font-bold"><i class="fa-solid fa-copy"></i></button>
          </div>
        </div>
      </div>
    </div>`;
}
Forms.saveConfig = async (form, d) => {
  A.config = await api('/config', {
    method: 'PUT',
    body: { geminiKey: d.geminiKey || undefined, model: d.model, savePhotos: d.savePhotos === 'on', showDifference: d.showDifference === 'on' },
  });
  S.ocrConfigured = A.config.geminiConfigured;
  toast('Configuración guardada', 'success');
  render();
};
Actions.copyAppLink = async () => {
  const link = location.href.split('#')[0].split('?')[0];
  try { await navigator.clipboard.writeText(link); toast('Dirección copiada', 'success', 1800); }
  catch { toast(link, 'info', 6000); }
};

// -------------------------------------------------------------------------
// Categorías: presentaciones y tamaños sugeridos para cada una
// -------------------------------------------------------------------------
const presToText = (pres) => (pres || []).map((x) => `${x.name}=${x.units}`).join('; ');
function textToPres(text, previous) {
  return String(text || '').split(/[;\n]/).map((t) => t.trim()).filter(Boolean).map((t) => {
    const m = t.match(/^(.+?)\s*[=:(]\s*(\d+)\s*\)?\s*u?$/i);
    const name = (m ? m[1] : t).trim();
    const units = m ? Math.max(1, parseInt(m[2], 10)) : 1;
    const prev = (previous || []).find((x) => x.name.toLowerCase() === name.toLowerCase());
    return { name, units, alias: prev ? prev.alias : '' };
  });
}
function syncCats() {
  document.querySelectorAll('[data-cat-row]').forEach((row) => {
    const i = Number(row.dataset.catRow);
    const c = A.categories[i];
    if (!c) return;
    c.name = row.querySelector('[name=cname]').value;
    c.presentations = textToPres(row.querySelector('[name=cpres]').value, c.presentations);
    c.sizes = row.querySelector('[name=csizes]').value.split(',').map((x) => x.trim()).filter(Boolean);
  });
}
function renderCategoriesCard() {
  const cats = A.categories || [];
  return `
    <div class="card p-4 sm:p-5 space-y-3">
      <div class="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 class="text-base font-bold text-white flex items-center gap-2"><i class="fa-solid fa-tags text-amber-400"></i> Categorías</h3>
          <p class="text-xs text-zinc-400 mt-0.5">Al crear un producto, su categoría pone sola las presentaciones y los tamaños sugeridos. Escribe las presentaciones así: <b class="text-zinc-200">Unidad=1; Six pack=6; Caja=24</b>.</p>
        </div>
        <button type="button" data-act="catAdd" class="px-3 py-2 rounded-xl bg-zinc-800 text-zinc-200 text-xs font-bold"><i class="fa-solid fa-plus text-amber-400"></i> Agregar categoría</button>
      </div>
      <div class="hidden md:grid grid-cols-[160px_1fr_1fr_32px] gap-2 text-[10px] uppercase tracking-wider text-zinc-500 px-0.5"><span>Categoría</span><span>Presentaciones (nombre=unidades)</span><span>Tamaños sugeridos</span><span></span></div>
      <div class="space-y-2">
        ${cats.map((c, i) => `
          <div data-cat-row="${i}" class="grid grid-cols-[1fr_32px] md:grid-cols-[160px_1fr_1fr_32px] gap-2 items-center rounded-xl md:rounded-none border md:border-0 border-zinc-800 p-2 md:p-0">
            <input name="cname" value="${esc(c.name)}" maxlength="40" class="inp text-sm py-2 font-bold" aria-label="Categoría" />
            <button type="button" data-act="catDel" data-idx="${i}" class="md:hidden w-8 h-8 rounded-lg text-zinc-500 hover:text-rose-400" aria-label="Quitar"><i class="fa-solid fa-trash"></i></button>
            <input name="cpres" value="${esc(presToText(c.presentations))}" class="inp text-sm py-2 col-span-2 md:col-span-1" aria-label="Presentaciones" />
            <input name="csizes" value="${esc((c.sizes || []).join(', '))}" placeholder="Ej: 375ml, 750ml, 1L" class="inp text-sm py-2 col-span-2 md:col-span-1" aria-label="Tamaños" />
            <button type="button" data-act="catDel" data-idx="${i}" class="hidden md:block w-8 h-8 rounded-lg text-zinc-500 hover:text-rose-400" aria-label="Quitar"><i class="fa-solid fa-trash"></i></button>
          </div>`).join('')}
      </div>
      <button type="button" data-act="catSave" class="btn-primary w-full py-3">Guardar categorías</button>
      <p class="text-[11px] text-zinc-500">Cambiar una categoría no modifica los productos ya creados: solo se usa como plantilla para los nuevos.</p>
    </div>`;
}
Actions.catAdd = () => {
  syncCats();
  A.categories.push({ name: 'Nueva categoría', presentations: [{ name: 'Unidad', units: 1, alias: '' }], sizes: [] });
  render();
};
Actions.catDel = async (el) => {
  syncCats();
  const c = A.categories[Number(el.dataset.idx)];
  const ok = await confirmDialog({ title: `¿Quitar la categoría "${esc(c.name)}"?`, body: 'Los productos que ya la usan no cambian.', ok: 'Quitar', danger: true });
  if (!ok) return;
  A.categories.splice(Number(el.dataset.idx), 1);
  render();
};
Actions.catSave = async () => {
  syncCats();
  A.categories = await api('/categories', { method: 'PUT', body: { items: A.categories } });
  toast('Categorías guardadas', 'success');
  render();
};
