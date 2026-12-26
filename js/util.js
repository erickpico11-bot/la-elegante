/* =========================================================================
   Utilidades compartidas: API, formato, toasts, modales, fotos, eventos
   ========================================================================= */
'use strict';

const TZ = 'America/Guayaquil';

/** Escapa texto para insertarlo en HTML (evita inyección de código). */
function esc(v) {
  return String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
function money(v) {
  const n = Number(v) || 0;
  return (n < 0 ? '-$' : '$') + Math.abs(n).toFixed(2);
}
function signedMoney(v) {
  const n = Number(v) || 0;
  return (n > 0 ? '+' : '') + money(n);
}
const round2 = (n) => Math.round(Number(n) * 100) / 100;

function fmtDateTime(iso) {
  if (!iso) return '—';
  return new Date(iso).toLocaleString('es-EC', { timeZone: TZ, day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
}
function fmtTime(iso) {
  if (!iso) return '—';
  return new Date(iso).toLocaleTimeString('es-EC', { timeZone: TZ, hour: '2-digit', minute: '2-digit' });
}
function fmtDay(ymd) {
  const [y, m, d] = ymd.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d, 12)).toLocaleDateString('es-EC', { timeZone: 'UTC', weekday: 'short', day: '2-digit', month: 'short' });
}
/** Fecha local (Ecuador) en formato YYYY-MM-DD, desplazada n días. */
function localYmd(offsetDays = 0) {
  const d = new Date(Date.now() + offsetDays * 86400000);
  return new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
}
function localWeekday() {
  return new Intl.DateTimeFormat('en-US', { timeZone: TZ, weekday: 'short' }).format(new Date());
}

// -------------------------------------------------------------------------
// API
// -------------------------------------------------------------------------
const Auth = {
  get token() { try { return localStorage.getItem('le_token'); } catch { return null; } },
  set token(v) { try { v ? localStorage.setItem('le_token', v) : localStorage.removeItem('le_token'); } catch {} },
};

class ApiError extends Error {
  constructor(message, status, data) {
    super(message);
    this.status = status;
    this.data = data;
  }
}

function apiUrl() {
  const u = (window.APP_CONFIG && window.APP_CONFIG.API_URL) || '';
  return /^https?:\/\//.test(u) ? u : '';
}

/**
 * Llama al programa de Google (Apps Script).
 * Todo viaja como POST con texto plano: así Google no exige permisos extra (CORS).
 */
async function api(path, { method = 'GET', body } = {}) {
  const url = apiUrl();
  if (!url) throw new ApiError('La app aún no está conectada: falta pegar la URL del programa de Google en config.js.', 0);
  let resp;
  try {
    resp = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ method, path, body: body || null, token: Auth.token }),
      redirect: 'follow',
    });
  } catch (e) {
    throw new ApiError('Sin conexión a internet. Revisa el Wi-Fi o los datos.', 0);
  }
  let data;
  try {
    data = await resp.json();
  } catch (e) {
    throw new ApiError('Google no respondió bien (' + resp.status + '). Revisa que el programa esté implementado como "Cualquier usuario".', 502);
  }
  if (!data.ok) {
    if (data.status === 401 && path !== '/auth/login') {
      window.dispatchEvent(new CustomEvent('session-expired', { detail: data.error }));
    }
    throw new ApiError(data.error || 'Ocurrió un error.', data.status || 500, data);
  }
  return data.data;
}

/** Convierte un Blob (foto) a texto base64 para enviarlo a Google. */
function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(',')[1] || '');
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });
}
function arrayBufferToBase64(buf) {
  const bytes = new Uint8Array(buf);
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

// -------------------------------------------------------------------------
// Toasts y modales
// -------------------------------------------------------------------------
function toast(message, type = 'success', ms = 3600) {
  const box = document.getElementById('toast-container');
  const colors = {
    success: 'bg-emerald-950/95 border-emerald-500/50 text-emerald-100',
    error: 'bg-rose-950/95 border-rose-500/50 text-rose-100',
    warning: 'bg-amber-950/95 border-amber-500/50 text-amber-100',
    info: 'bg-zinc-900/95 border-amber-500/40 text-zinc-100',
  };
  const icons = {
    success: 'fa-circle-check text-emerald-400',
    error: 'fa-circle-exclamation text-rose-400',
    warning: 'fa-triangle-exclamation text-amber-400',
    info: 'fa-circle-info text-amber-400',
  };
  while (box.children.length >= 2) box.firstElementChild.remove();
  const el = document.createElement('div');
  el.className = `pointer-events-auto border ${colors[type]} px-4 py-3 rounded-xl shadow-2xl flex items-center gap-3 text-sm font-medium backdrop-blur-md transition-all duration-300`;
  el.innerHTML = `<i class="fa-solid ${icons[type]}"></i><span class="flex-1">${esc(message)}</span>`;
  box.appendChild(el);
  setTimeout(() => {
    el.style.opacity = '0';
    el.style.transform = 'translateY(-8px)';
    setTimeout(() => el.remove(), 300);
  }, ms);
}

function openModal(html) {
  const bd = document.getElementById('modal-backdrop');
  document.getElementById('modal-content').innerHTML = html;
  bd.classList.remove('hidden');
  bd.classList.add('flex');
  document.body.style.overflow = 'hidden';
  hydratePhotos(document.getElementById('modal-content'));
}
function closeModal() {
  const bd = document.getElementById('modal-backdrop');
  bd.classList.add('hidden');
  bd.classList.remove('flex');
  document.getElementById('modal-content').innerHTML = '';
  document.body.style.overflow = '';
}
function modalHeader(title, subtitle = '') {
  return `
    <div class="flex items-start justify-between gap-3 px-5 pt-5 pb-3 border-b border-zinc-800 sticky top-0 bg-brand-900 z-10">
      <div class="min-w-0">
        <h3 class="text-base font-bold text-white">${title}</h3>
        ${subtitle ? `<p class="text-xs text-zinc-400 mt-0.5">${subtitle}</p>` : ''}
      </div>
      <button data-act="closeModal" class="w-9 h-9 shrink-0 rounded-xl bg-zinc-800 text-zinc-400 hover:text-white flex items-center justify-center" aria-label="Cerrar">
        <i class="fa-solid fa-xmark"></i>
      </button>
    </div>`;
}

/** Diálogo de confirmación que devuelve una promesa. */
function confirmDialog({ title, body, ok = 'Confirmar', cancel = 'Cancelar', danger = false }) {
  return new Promise((resolve) => {
    confirmDialog._resolve = resolve;
    openModal(`
      ${modalHeader(title)}
      <div class="p-5 space-y-4">
        <div class="text-sm text-zinc-300">${body}</div>
        <div class="grid grid-cols-2 gap-2">
          <button data-act="confirmNo" class="py-3 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-200 font-bold text-sm">${cancel}</button>
          <button data-act="confirmYes" class="py-3 rounded-xl ${danger ? 'bg-rose-500 hover:bg-rose-400 text-white' : 'bg-amber-500 hover:bg-amber-400 text-zinc-950'} font-extrabold text-sm">${ok}</button>
        </div>
      </div>`);
  });
}

// -------------------------------------------------------------------------
// Fotos: compresión en el celular y carga protegida desde el servidor
// -------------------------------------------------------------------------
/** Reduce la foto a máx. 1600 px y JPEG ~70% para gastar pocos datos (~200–400 KB). */
async function compressImage(file, maxSide = 1600, quality = 0.72) {
  try {
    let bitmap;
    if ('createImageBitmap' in window) {
      bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' }).catch(() => createImageBitmap(file));
    } else {
      bitmap = await new Promise((res, rej) => {
        const img = new Image();
        img.onload = () => res(img);
        img.onerror = rej;
        img.src = URL.createObjectURL(file);
      });
    }
    const w = bitmap.width;
    const h = bitmap.height;
    const scale = Math.min(1, maxSide / Math.max(w, h));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(w * scale);
    canvas.height = Math.round(h * scale);
    canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise((res) => canvas.toBlob(res, 'image/jpeg', quality));
    if (!blob) throw new Error('toBlob');
    return blob;
  } catch (e) {
    return file; // si el navegador no puede comprimir, se envía el original
  }
}

const photoCache = new Map();
async function photoUrl(id) {
  if (photoCache.has(id)) return photoCache.get(id);
  const p = api('/photos/' + encodeURIComponent(id)).then((r) => 'data:' + r.mime + ';base64,' + r.data);
  photoCache.set(id, p);
  p.catch(() => photoCache.delete(id));
  return p;
}
/** Rellena todos los <img data-photo="id"> dentro de root. */
function hydratePhotos(root = document) {
  root.querySelectorAll('img[data-photo]').forEach(async (img) => {
    const id = img.getAttribute('data-photo');
    if (!id || img.dataset.loaded) return;
    img.dataset.loaded = '1';
    try {
      img.src = await photoUrl(id);
    } catch {
      img.alt = 'No se pudo cargar la foto';
    }
  });
}
function openPhotoViewer(id) {
  openModal(`
    ${modalHeader('Foto de respaldo')}
    <div class="p-3"><img data-photo="${esc(id)}" class="w-full rounded-xl bg-zinc-800 min-h-[200px]" alt="Foto" /></div>`);
}

// -------------------------------------------------------------------------
// Delegación de eventos (sin JavaScript en línea: compatible con CSP estricta)
//   <button data-act="nombre" data-id="5">   -> Actions.nombre(el, ev)
//   <form data-form="nombre">                -> Forms.nombre(form, datos, ev)
//   <input data-change="nombre">             -> Changes.nombre(el, ev)
// -------------------------------------------------------------------------
const Actions = {};
const Forms = {};
const Changes = {};
const Inputs = {};

document.addEventListener('click', (ev) => {
  const bd = document.getElementById('modal-backdrop');
  if (ev.target === bd) {
    if (confirmDialog._resolve) { confirmDialog._resolve(false); confirmDialog._resolve = null; }
    return closeModal();
  }
  const el = ev.target.closest('[data-act]');
  if (!el || el.disabled) return;
  const fn = Actions[el.dataset.act];
  if (fn) {
    ev.preventDefault();
    Promise.resolve(fn(el, ev)).catch(showError);
  }
});
document.addEventListener('submit', (ev) => {
  const form = ev.target.closest('form[data-form]');
  if (!form) return;
  ev.preventDefault();
  const fn = Forms[form.dataset.form];
  if (!fn) return;
  const data = Object.fromEntries(new FormData(form).entries());
  const btn = form.querySelector('[type=submit]');
  if (btn) btn.disabled = true;
  // Mientras se procesa este formulario, al redibujar NO se conserva lo escrito en él (queda limpio)
  window.__submittedForm = form.dataset.form + ':' + (form.dataset.id || '');
  Promise.resolve(fn(form, data, ev))
    .catch(showError)
    .finally(() => {
      window.__submittedForm = null;
      if (btn && btn.isConnected) btn.disabled = false;
    });
});
document.addEventListener('change', (ev) => {
  const el = ev.target.closest('[data-change]');
  if (el && Changes[el.dataset.change]) Promise.resolve(Changes[el.dataset.change](el, ev)).catch(showError);
});
document.addEventListener('input', (ev) => {
  const el = ev.target.closest('[data-input]');
  if (el && Inputs[el.dataset.input]) Inputs[el.dataset.input](el, ev);
});

Actions.closeModal = () => {
  if (confirmDialog._resolve) { confirmDialog._resolve(false); confirmDialog._resolve = null; }
  closeModal();
};
Actions.confirmYes = () => { const r = confirmDialog._resolve; confirmDialog._resolve = null; closeModal(); r && r(true); };
Actions.confirmNo = () => { const r = confirmDialog._resolve; confirmDialog._resolve = null; closeModal(); r && r(false); };
Actions.viewPhoto = (el) => openPhotoViewer(el.dataset.id);

function showError(e) {
  console.error(e);
  toast(e && e.message ? e.message : 'Ocurrió un error.', 'error', 5000);
}

/** Filtra filas por texto sin volver a dibujar la pantalla (el teclado no se cierra). */
Inputs.filterRows = (el) => {
  const q = el.value.trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  document.querySelectorAll(el.dataset.target).forEach((row) => {
    const t = (row.dataset.search || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
    row.style.display = !q || t.includes(q) ? '' : 'none';
  });
};

// -------------------------------------------------------------------------
// Presentaciones (unidad, six pack, caja…) y stock en unidades
// -------------------------------------------------------------------------
const plural = (name, n) => (n === 1 || /s$/i.test(name) ? name : name + (/([aeiou]|pack)$/i.test(name) ? 's' : 'es'));

/** Unidades → texto fácil de leer: "3 Cajas + 8 u". */
function fmtStock(units, pres) {
  const u = Number(units) || 0;
  const big = (pres || []).filter((x) => x.units > 1).sort((a, b) => b.units - a.units)[0];
  const nb = '\u00a0'; // espacio que no se corta en dos líneas
  if (!big || Math.abs(u) < big.units) return `${u}${nb}u`;
  const n = Math.trunc(u / big.units);
  const rest = u - n * big.units;
  return `${n}${nb}${plural(big.name, Math.abs(n)).replace(/ /g, nb)}${rest ? ` +${nb}${rest}${nb}u` : ''}`;
}
/** [{name:'Six pack', n:3}, {name:'Unidad', n:2}] → "3 Six pack + 2 Unidad" */
function partsText(parts) {
  return (parts || []).filter((x) => x.n > 0).map((x) => `${x.n} ${x.name}`).join(' + ') || '0';
}
/** Selector de cantidad: [n] × [presentación] + [sueltas]. Devuelve HTML. */
function qtyPickerHtml(prefix, pres, { loose = true, value = '', label = 'Cantidad' } = {}) {
  const list = (pres && pres.length ? pres : [{ name: 'Unidad', units: 1 }]).slice().sort((a, b) => b.units - a.units);
  const hasBig = list.some((x) => x.units > 1);
  return `
    <div data-picker="${prefix}">
      <label class="lbl">${label}</label>
      <div class="flex gap-2">
        <input name="${prefix}_n" type="number" min="0" inputmode="numeric" value="${esc(value)}" placeholder="0" class="inp text-sm font-bold w-24" />
        <select name="${prefix}_u" class="inp text-sm flex-1">${list.map((x) => `<option value="${x.units}">${esc(x.name)}${x.units > 1 ? ` (${x.units} u)` : ''}</option>`).join('')}</select>
      </div>
      ${loose && hasBig ? `<input name="${prefix}_l" type="number" min="0" inputmode="numeric" placeholder="+ unidades sueltas (opcional)" class="inp text-sm mt-2" />` : ''}
    </div>`;
}
/** Unidades totales y texto ("2 Caja + 3 u") a partir de los campos del selector. */
function pickerValue(data, prefix, pres) {
  const n = Math.max(0, parseInt(data[prefix + '_n'], 10) || 0);
  const per = Math.max(1, parseInt(data[prefix + '_u'], 10) || 1);
  const loose = Math.max(0, parseInt(data[prefix + '_l'], 10) || 0);
  const p = (pres || []).find((x) => x.units === per);
  const name = p ? p.name : 'u';
  const text = [n ? `${n} ${per === 1 && !p ? 'u' : name}` : '', loose ? `${loose} u` : ''].filter(Boolean).join(' + ');
  return { units: n * per + loose, text: text || '0', per };
}
/** Cambia las opciones del selector cuando se elige otro producto. */
function refreshPicker(prefix, pres) {
  const box = document.querySelector(`[data-picker="${prefix}"]`);
  if (!box) return;
  const lbl = box.querySelector('label');
  const tmp = document.createElement('div');
  tmp.innerHTML = qtyPickerHtml(prefix, pres, { loose: true, label: lbl ? lbl.innerHTML : 'Cantidad' });
  box.replaceWith(tmp.firstElementChild);
}
