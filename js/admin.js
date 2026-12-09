/* =========================================================================
   Perfil ADMINISTRADOR: resumen, auditoría, inventario, personal
   ========================================================================= */
'use strict';

const A = {
  tab: 'resumen',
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
  if (A.tab === 'inventario') A.products = await api('/products?all=1');
  if (A.tab === 'personal') A.users = await api('/users');
  if (A.tab === 'config') A.config = await api('/config');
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
    ['turnos', 'fa-file-invoice-dollar', 'Turnos y fotos'],
    ['inventario', 'fa-boxes-stacked', 'Inventario'],
    ['personal', 'fa-users-gear', 'Personal'],
    ['config', 'fa-gear', 'Configuración'],
  ];
  const body = { resumen: renderSummary, turnos: renderShifts, inventario: renderInventory, personal: renderPeople, config: renderConfig }[A.tab]();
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
      ${kpi('Ganancia bruta', money(t.profit), 'fa-chart-line', 'text-amber-400', '<span class="text-zinc-400">Ventas − costo de lo vendido</span>')}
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
            <span class="font-bold ${l.qty <= 0 ? 'text-rose-400' : 'text-amber-300'}">${l.qty}</span><span class="text-[11px] text-zinc-500">/ mín ${l.minStock}</span>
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
      <td class="py-2 pr-2 text-zinc-300 font-bold">${i.qty}</td>
      <td class="py-2 pr-2"><div class="text-zinc-100">${esc(i.description)}${!i.productId ? ' <span class="text-[10px] text-amber-300">(sin producto)</span>' : ''}${i.source === 'manual' ? ' <span class="text-[10px] text-zinc-500">(a mano)</span>' : ''}</div>
        ${i.rawText ? `<div class="text-[10px] text-zinc-500 italic">“${esc(i.rawText)}”</div>` : ''}</td>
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
  const card = (p) => `
    <div class="inv-row card p-3.5 space-y-2.5 ${p.active ? '' : 'opacity-50'}" data-search="${esc(p.name + ' ' + p.category + ' ' + p.aliases)}">
      <div class="flex items-start justify-between gap-2">
        <div class="min-w-0">
          <div class="text-sm font-bold text-white leading-snug">${esc(p.name)} ${p.active ? '' : '<span class="text-[10px] text-rose-300">(inactivo)</span>'}</div>
          <div class="text-[11px] text-zinc-500">${esc(p.category)} · mín. ${p.minStock}u</div>
        </div>
        <div class="text-right shrink-0">
          <div class="text-sm font-extrabold text-amber-300">${money(p.price)}</div>
          <div class="text-[10px] text-zinc-500">costo ${money(p.cost)}</div>
        </div>
      </div>
      <div class="flex flex-wrap items-center gap-1.5">
        ${visibleBranches.map((b) => {
          const q = p.stock[b.id] ?? 0;
          const cls = q < 0 ? 'bg-rose-600 text-white' : q <= p.minStock ? 'bg-rose-500/20 text-rose-300' : 'bg-zinc-800 text-zinc-200';
          return `<span class="text-xs font-bold px-2.5 py-1 rounded-lg ${cls}">${esc(branchShort(b.id))}: ${q}</span>`;
        }).join('')}
        <div class="ml-auto flex gap-1">
          <button data-act="productModal" data-id="${p.id}" class="w-8 h-8 rounded-lg bg-zinc-800 text-zinc-300 hover:text-white" aria-label="Editar"><i class="fa-solid fa-pen"></i></button>
          <button data-act="kardex" data-id="${p.id}" class="w-8 h-8 rounded-lg bg-zinc-800 text-zinc-300 hover:text-white" aria-label="Movimientos"><i class="fa-solid fa-clock-rotate-left"></i></button>
        </div>
      </div>
    </div>`;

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
    <div class="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">${list.map(card).join('') || '<p class="text-sm text-zinc-500">Aún no hay productos. Crea el primero.</p>'}</div>`;
}

const productSelect = (name = 'productId', selected) =>
  `<select name="${name}" required class="inp text-sm">${A.products.filter((p) => p.active).map((p) => `<option value="${p.id}" ${p.id === selected ? 'selected' : ''}>${esc(p.name)} (${S.branches.map((b) => `${branchShort(b.id)}: ${p.stock[b.id] ?? 0}`).join(' | ')})</option>`).join('')}</select>`;
const branchSelect = (name, selected) =>
  `<select name="${name}" required class="inp text-sm">${S.branches.map((b) => `<option value="${esc(b.id)}" ${b.id === selected ? 'selected' : ''}>${esc(b.name)}</option>`).join('')}</select>`;

Actions.productModal = (el) => {
  const p = el.dataset.id ? A.products.find((x) => x.id === Number(el.dataset.id)) : null;
  const cats = [...new Set(A.products.map((x) => x.category))];
  openModal(`
    ${modalHeader(p ? 'Editar producto' : 'Nuevo producto')}
    <form data-form="saveProduct" data-id="${p ? p.id : ''}" class="p-5 space-y-3">
      <div><label class="lbl">Nombre</label><input name="name" required maxlength="120" value="${esc(p?.name || '')}" placeholder="Ej: Whisky Buchanan's 12 Años 750ml" class="inp text-sm" /></div>
      <div class="grid grid-cols-2 gap-2.5">
        <div><label class="lbl">Categoría</label><input name="category" list="cat-list" maxlength="60" value="${esc(p?.category || '')}" placeholder="Licores" class="inp text-sm" />
          <datalist id="cat-list">${cats.map((c) => `<option value="${esc(c)}">`).join('')}</datalist></div>
        <div><label class="lbl">Stock mínimo</label><input name="minStock" type="number" min="0" inputmode="numeric" value="${p?.minStock ?? 3}" class="inp text-sm" /></div>
        <div><label class="lbl">Precio venta ($)</label><input name="price" type="number" step="0.01" min="0" inputmode="decimal" required value="${p ? p.price.toFixed(2) : ''}" class="inp text-sm font-bold" /></div>
        <div><label class="lbl">Costo ($)</label><input name="cost" type="number" step="0.01" min="0" inputmode="decimal" value="${p ? p.cost.toFixed(2) : ''}" class="inp text-sm" /></div>
      </div>
      <div>
        <label class="lbl">Cómo lo escriben en el cuaderno</label>
        <input name="aliases" maxlength="300" value="${esc(p?.aliases || '')}" placeholder="buchanans, buchanan, buchanas" class="inp text-sm" />
        <p class="text-[11px] text-zinc-500 mt-1">Separados por comas. Ayuda a la IA a reconocer abreviaturas y errores de escritura.</p>
      </div>
      ${p ? `
        <label class="flex items-center gap-2.5 text-sm text-zinc-300"><input type="checkbox" name="active" ${p.active ? 'checked' : ''} class="w-5 h-5 accent-amber-500" /> Producto activo (visible para trabajadores y la IA)</label>
      ` : `
        <div class="grid grid-cols-2 gap-2.5">
          ${S.branches.map((b) => `<div><label class="lbl">Stock inicial ${esc(branchShort(b.id))}</label><input name="stock_${esc(b.id)}" type="number" min="0" inputmode="numeric" value="0" class="inp text-sm" /></div>`).join('')}
        </div>`}
      <button type="submit" class="btn-primary w-full py-3">${p ? 'Guardar cambios' : 'Crear producto'}</button>
    </form>`);
};
Forms.saveProduct = async (form, d) => {
  const id = form.dataset.id;
  const body = { name: d.name, category: d.category, price: d.price, cost: d.cost || 0, minStock: d.minStock || 0, aliases: d.aliases };
  if (id) {
    body.active = d.active === 'on';
    await api('/products/' + id, { method: 'PUT', body });
  } else {
    body.initialStock = Object.fromEntries(S.branches.map((b) => [b.id, Number(d['stock_' + b.id] || 0)]));
    await api('/products', { method: 'POST', body });
  }
  closeModal();
  toast(id ? 'Producto actualizado' : 'Producto creado', 'success');
  await refreshAdmin();
};

Actions.purchaseModal = () => {
  openModal(`
    ${modalHeader('Ingreso de mercadería', 'Compra a proveedor: suma stock al local elegido')}
    <form data-form="purchase" class="p-5 space-y-3">
      <div><label class="lbl">Producto</label>${productSelect()}</div>
      <div class="grid grid-cols-2 gap-2.5">
        <div><label class="lbl">Local</label>${branchSelect('branchId', A.branch !== 'all' ? A.branch : 'local1')}</div>
        <div><label class="lbl">Cantidad (unidades)</label><input name="qty" type="number" min="1" inputmode="numeric" required class="inp text-sm font-bold" /></div>
      </div>
      <div><label class="lbl">Nuevo costo unitario ($) <span class="normal-case font-normal text-zinc-500">— opcional</span></label><input name="unitCost" type="number" step="0.01" min="0" inputmode="decimal" class="inp text-sm" /></div>
      <div><label class="lbl">Nota / proveedor</label><input name="note" maxlength="200" placeholder="Ej: Factura 001-234 Distribuidora X" class="inp text-sm" /></div>
      <button type="submit" class="w-full py-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-zinc-950 font-extrabold text-sm">Registrar ingreso</button>
    </form>`);
};
Forms.purchase = async (form, d) => {
  await api('/inventory/purchase', { method: 'POST', body: { productId: Number(d.productId), branchId: d.branchId, qty: Number(d.qty), unitCost: d.unitCost, note: d.note } });
  closeModal();
  toast('Ingreso registrado', 'success');
  await refreshAdmin();
};

Actions.transferModal = () => {
  openModal(`
    ${modalHeader('Traslado entre locales', 'Resta del origen y suma al destino automáticamente')}
    <form data-form="transfer" class="p-5 space-y-3">
      <div><label class="lbl">Producto</label>${productSelect()}</div>
      <div class="grid grid-cols-2 gap-2.5">
        <div><label class="lbl">Desde</label>${branchSelect('from', 'local1')}</div>
        <div><label class="lbl">Hacia</label>${branchSelect('to', 'local2')}</div>
      </div>
      <div><label class="lbl">Cantidad</label><input name="qty" type="number" min="1" inputmode="numeric" required class="inp text-sm font-bold" /></div>
      <button type="submit" class="w-full py-3 rounded-xl bg-sky-500 hover:bg-sky-400 text-zinc-950 font-extrabold text-sm">Confirmar traslado</button>
    </form>`);
};
Forms.transfer = async (form, d) => {
  await api('/inventory/transfer', { method: 'POST', body: { productId: Number(d.productId), from: d.from, to: d.to, qty: Number(d.qty) } });
  closeModal();
  toast('Traslado realizado', 'success');
  await refreshAdmin();
};

Actions.adjustModal = () => {
  openModal(`
    ${modalHeader('Ajuste por conteo físico', 'Escribe cuántas unidades contaste realmente en el local')}
    <form data-form="adjust" class="p-5 space-y-3">
      <div><label class="lbl">Producto</label>${productSelect()}</div>
      <div class="grid grid-cols-2 gap-2.5">
        <div><label class="lbl">Local</label>${branchSelect('branchId', A.branch !== 'all' ? A.branch : 'local1')}</div>
        <div><label class="lbl">Unidades contadas</label><input name="newQty" type="number" min="0" inputmode="numeric" required class="inp text-sm font-bold" /></div>
      </div>
      <div><label class="lbl">Motivo</label><input name="note" maxlength="200" placeholder="Ej: conteo mensual, botella rota" class="inp text-sm" /></div>
      <button type="submit" class="btn-primary w-full py-3">Guardar ajuste</button>
    </form>`);
};
Forms.adjust = async (form, d) => {
  await api('/inventory/adjust', { method: 'POST', body: { productId: Number(d.productId), branchId: d.branchId, newQty: Number(d.newQty), note: d.note } });
  closeModal();
  toast('Stock ajustado', 'success');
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
