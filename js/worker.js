/* =========================================================================
   Perfil TRABAJADOR: apertura, hoja del cuaderno (IA), gastos, precios, cierre
   ========================================================================= */
'use strict';

const W = {
  shift: null,
  branchStatus: null,
  tab: 'hoja',
  stockCat: '',
  products: [],
  draft: { items: [], mergedSheets: [], confirmed: false },
  queue: [], // fotos pendientes en el teléfono
  previews: new Map(), // ref -> objectURL
  uploading: null, // ref que se está subiendo
  processing: false,
  queueErrors: {}, // ref -> último error de la IA
  pauseUntil: 0,
  closed: null, // resultado del último cierre
  offline: !navigator.onLine,
};

const Worker = {
  async load() {
    try {
      const { shift } = await api('/shifts/current');
      setShift(shift);
      if (shift) S.branchId = shift.branchId;
      W.products = await api('/products');
      W.branchStatus = shift ? null : await api(`/branches/${encodeURIComponent(S.branchId)}/status`);
      localStorage.setItem('le_cache_shift', JSON.stringify(shift));
      localStorage.setItem('le_cache_products', JSON.stringify(W.products));
    } catch (e) {
      if (e.status !== 0) throw e;
      // Sin internet: trabajar con lo último guardado en el teléfono
      W.shift = JSON.parse(localStorage.getItem('le_cache_shift') || 'null');
      W.products = JSON.parse(localStorage.getItem('le_cache_products') || '[]');
      W.offline = true;
    }
    if (W.shift) loadDraft();
    await refreshQueue();
    processQueue();
  },
  reset() {
    W.shift = null;
    W.branchStatus = null;
    W.tab = 'hoja';
    W.closed = null;
    W.draft = { items: [], mergedSheets: [], confirmed: false };
  },
  hasPendingWork() {
    return !!W.shift;
  },
};

// -------------------------------------------------------------------------
// Borrador de ventas (se guarda en el teléfono hasta confirmarlo)
// -------------------------------------------------------------------------
function setShift(shift) {
  W.shift = shift;
  try { localStorage.setItem('le_cache_shift', JSON.stringify(shift)); } catch {}
}
const draftKey = () => 'le_draft_' + W.shift.id;
const newKey = () => Math.random().toString(36).slice(2, 10);

/** Normaliza el método de pago y los montos: efectivo, transferencia o mixto (parte y parte). */
function applySplit(it) {
  const sub = round2(Number(it.subtotal) || 0);
  if (it.paymentMethod === 'transferencia') { it.cashAmount = 0; it.transferAmount = sub; }
  else if (it.paymentMethod === 'mixto') {
    it.transferAmount = Math.min(sub, Math.max(0, round2(Number(it.transferAmount) || 0)));
    it.cashAmount = round2(sub - it.transferAmount);
  } else { it.paymentMethod = 'efectivo'; it.cashAmount = sub; it.transferAmount = 0; }
  return it;
}

/** Presentaciones de un producto (de menor a mayor). */
function presOfProduct(p) {
  return (p && p.presentations && p.presentations.length ? p.presentations : [{ name: 'Unidad', units: 1, price: p ? p.price : 0 }])
    .slice().sort((a, b) => a.units - b.units);
}
/** Cantidades por presentación de una venta: [{name, units, price, n}]. */
function buildParts(product, given, fallbackQty, fallbackPrice) {
  if (!product) {
    const n = Math.max(1, (given || []).reduce((a, g) => a + (Number(g.n) || 0) * (Number(g.units) || 1), 0) || Number(fallbackQty) || 1);
    return [{ name: 'Unidad', units: 1, price: Number(fallbackPrice) || 0, n }];
  }
  const parts = presOfProduct(product).map((x) => ({ name: x.name, units: Number(x.units), price: Number(x.price) || 0, n: 0 }));
  (given || []).forEach((g) => {
    const m = parts.find((x) => x.name.toLowerCase() === String(g.name || '').toLowerCase()) || parts.find((x) => x.units === Number(g.units)) || parts[0];
    m.n += Math.max(0, Number(g.n) || 0);
  });
  if (!parts.some((x) => x.n > 0)) parts[0].n = Math.max(1, Number(fallbackQty) || 1);
  return parts;
}
/** Recalcula unidades, precio de lista y montos. */
function recalcItem(it, resetSubtotal) {
  it.qty = it.parts.reduce((a, x) => a + x.n * x.units, 0);
  const list = round2(it.parts.reduce((a, x) => a + x.n * x.price, 0));
  if (resetSubtotal) it.subtotal = list;
  it.listPrice = list;
  it.priceMismatch = it.productId ? Math.abs(list - it.subtotal) > 0.009 : false;
  return applySplit(it);
}

function itemFromParsed(it, sheetId) {
  const product = it.productId ? productById(it.productId) : null;
  const parts = buildParts(product, it.parts, it.qty, it.qty ? Number(it.subtotal) / it.qty : 0);
  return recalcItem({
    key: newKey(),
    productId: it.productId || null,
    description: it.description,
    rawText: it.rawText || '',
    qty: it.qty,
    unitPrice: it.unitPrice,
    subtotal: it.subtotal,
    paymentMethod: it.paymentMethod,
    transferAmount: it.transferAmount,
    excluded: !!it.excluded,
    other: !!it.other && !it.productId,
    confidence: it.confidence || 'alta',
    priceMismatch: !!it.priceMismatch,
    source: it.source || 'ocr',
    sheetId: sheetId || it.sheetId || null,
    parts,
  }, false);
}

function loadDraft() {
  let d = null;
  try { d = JSON.parse(localStorage.getItem(draftKey()) || 'null'); } catch {}
  if (!d) {
    if (W.shift.itemsConfirmedAt) {
      d = { items: W.shift.items.map((i) => itemFromParsed({ ...i, other: !i.productId }, i.sheetId)), mergedSheets: W.shift.sheets.map((s) => s.id), confirmed: true };
    } else {
      d = { items: [], mergedSheets: [], confirmed: false };
    }
  }
  W.draft = d;
  W.draft.items.forEach((i) => { // borradores de versiones anteriores
    if (!i.parts) { i.parts = buildParts(i.productId ? productById(i.productId) : null, null, i.qty, i.unitPrice); recalcItem(i, false); }
    if (i.cashAmount === undefined) applySplit(i);
  });
  // Fotos que llegaron repetidas (se enviaron dos veces): quitar sus ventas del borrador
  const repeated = (W.shift.sheets || []).filter((sh) => sh.status === 'duplicate').map((sh) => sh.id);
  const before = W.draft.items.length;
  W.draft.items = W.draft.items.filter((i) => !repeated.includes(i.sheetId));
  if (W.draft.items.length !== before) {
    W.draft.confirmed = false;
    setTimeout(() => toast(`Se quitaron ${before - W.draft.items.length} ventas repetidas: la misma foto se había enviado más de una vez.`, 'warning', 8000), 400);
  }
  repeated.forEach((id) => { if (!W.draft.mergedSheets.includes(id)) W.draft.mergedSheets.push(id); });
  // Hojas leídas en otro momento que aún no están en el borrador
  for (const sh of W.shift.sheets || []) {
    if (sh.status === 'done' && sh.parsed && !W.draft.mergedSheets.includes(sh.id)) mergeSheet(sh.id, sh.parsed, false);
  }
  saveDraft();
}
function saveDraft() {
  if (W.shift) localStorage.setItem(draftKey(), JSON.stringify(W.draft));
}
const lineKey = (t) => String(t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]/g, '');
/** ¿Esta lectura es la misma hoja que otra ya sumada? (por ejemplo, se le volvió a tomar foto) */
function similarSheet(parsed) {
  const mine = (parsed.items || []).map((i) => lineKey(i.rawText || i.description)).filter(Boolean);
  if (mine.length < 3) return null;
  const bySheet = {};
  W.draft.items.forEach((i) => { if (i.sheetId) (bySheet[i.sheetId] = bySheet[i.sheetId] || []).push(lineKey(i.rawText || i.description)); });
  let best = null;
  Object.keys(bySheet).forEach((id) => {
    const pool = bySheet[id].slice();
    let same = 0;
    mine.forEach((k) => { const at = pool.indexOf(k); if (at >= 0) { same++; pool.splice(at, 1); } });
    const ratio = same / mine.length;
    if (ratio >= 0.6 && (!best || ratio > best.ratio)) best = { id: Number(id), same, total: mine.length, ratio };
  });
  return best;
}
async function mergeSheet(sheetId, parsed, notify = true) {
  if (W.draft.mergedSheets.includes(sheetId)) return;
  W.draft.mergedSheets.push(sheetId);
  saveDraft();
  if (notify) {
    const sim = similarSheet(parsed);
    if (sim) {
      const n = (W.shift.sheets || []).filter((s) => s.status !== 'duplicate').findIndex((s) => s.id === sim.id) + 1;
      const replace = await confirmDialog({
        title: 'Parece la misma hoja',
        body: `${sim.same} de ${sim.total} líneas son iguales a las de la hoja ${n || 'anterior'}. Si le volviste a tomar foto a la misma hoja, reemplaza la lectura anterior para no sumar las ventas dos veces.`,
        ok: 'Reemplazar la anterior',
        cancel: 'Son hojas distintas',
      });
      if (replace) {
        const keepManual = W.draft.items.filter((i) => i.sheetId !== sim.id);
        W.draft.items = keepManual;
        toast('Se reemplazó la lectura anterior por la nueva.', 'success', 5000);
      }
    }
  }
  (parsed.items || []).forEach((it) => W.draft.items.push(itemFromParsed(it, sheetId)));
  W.draft.confirmed = false;
  saveDraft();
  if (notify) {
    const all = parsed.items || [];
    const n = all.filter((i) => !i.excluded).length;
    const crossed = all.length - n;
    toast(n ? `La IA leyó ${n} ventas${crossed ? ` y ${crossed} tachada(s)` : ''}. Revisa y confirma.` : 'La IA no encontró ventas en la foto. Intenta con otra más clara.', n ? 'success' : 'warning', 5000);
    if (parsed.amountWarning) setTimeout(() => toast(parsed.amountWarning, 'warning', 9000), 600);
    else if (parsed.backup) setTimeout(() => toast('Gemini estaba saturado y la leyó el modelo de respaldo: revisa los montos con cuidado.', 'warning', 8000), 600);
    rerenderWorker();
  }
}
function draftTotals() {
  const items = W.draft.items.filter((i) => !i.excluded);
  const cash = round2(items.reduce((a, i) => a + Number(i.cashAmount || 0), 0));
  const transfer = round2(items.reduce((a, i) => a + Number(i.transferAmount || 0), 0));
  const expenses = round2((W.shift?.expenses || []).reduce((a, e) => a + Number(e.amount), 0));
  return {
    cash, transfer, total: round2(cash + transfer), expenses,
    nCash: items.filter((i) => i.cashAmount > 0).length,
    nTransfer: items.filter((i) => i.transferAmount > 0).length,
  };
}
const findItem = (key) => W.draft.items.find((i) => i.key === key);
const productById = (id) => W.products.find((p) => p.id === Number(id));

// -------------------------------------------------------------------------
// Cola de fotos: subir -> leer con IA
// -------------------------------------------------------------------------
async function refreshQueue() {
  W.queue = (await PhotoQueue.all().catch(() => [])).sort((a, b) => a.createdAt - b.createdAt);
  for (const q of W.queue) {
    if (!W.previews.has(q.ref)) W.previews.set(q.ref, URL.createObjectURL(new Blob([q.buffer], { type: q.mime })));
  }
}

async function processQueue(manual) {
  if (W.processing || !Auth.token || !S.user || S.user.role !== 'worker') return;
  if (!manual && W.pauseUntil && Date.now() < W.pauseUntil) return;
  W.processing = true;
  let changed = false;
  try {
    await refreshQueue();
    for (const q of W.queue) {
      W.uploading = q.ref;
      rerenderWorker();
      try {
        const r = await api(`/shifts/${q.shiftId}/sheets`, {
          method: 'POST',
          body: { image: arrayBufferToBase64(q.buffer), mime: q.mime, takenAt: q.takenAt, clientRef: q.ref },
        });
        if (r.pending) {
          // El servidor ya está leyendo esta foto (se envió antes y se cortó la señal): esperar, no repetir
          W.queueErrors[q.ref] = 'La IA todavía está leyendo esta hoja…';
          W.pauseUntil = Date.now() + 25 * 1000;
          setTimeout(() => processQueue(), 26 * 1000);
          break;
        }
        if (W.shift && W.shift.id === q.shiftId && r.parsed) mergeSheet(r.sheetId, r.parsed);
        await PhotoQueue.remove(q.ref);
        delete W.queueErrors[q.ref];
        changed = true;
      } catch (e) {
        if (e.status === 0) {
          W.offline = true;
          break; // sin internet: se reintenta cuando vuelva la señal
        }
        const keep = !(e.data && e.data.sheetId) && ((e.data && e.data.retryLocal) || e.status === 503 || e.status === 429 || e.status >= 500);
        if (keep) {
          // La IA no pudo leerla y la foto no quedó guardada en Drive: se conserva en el teléfono
          W.queueErrors[q.ref] = e.message;
          W.pauseUntil = Date.now() + 2 * 60 * 1000;
          toast(e.message, 'warning', 6000);
          break;
        }
        await PhotoQueue.remove(q.ref);
        changed = true;
        if (e.data && e.data.sheetId) {
          toast(e.message + ' Puedes reintentar la lectura.', 'warning', 6000);
        } else {
          toast('No se pudo subir una foto: ' + e.message, 'error', 6000);
        }
      }
    }
  } finally {
    W.uploading = null;
    W.processing = false;
    await refreshQueue();
    if (changed) await reloadShift();
    rerenderWorker();
  }
}

async function reloadShift() {
  try {
    const { shift } = await api('/shifts/current');
    setShift(shift);
    W.offline = false;
    localStorage.setItem('le_cache_shift', JSON.stringify(shift));
    if (shift) loadDraft();
  } catch (e) {
    if (e.status !== 0) throw e;
  }
}

function rerenderWorker() {
  if (S.user && S.user.role === 'worker' && !document.getElementById('modal-backdrop').classList.contains('flex')) {
    const y = window.scrollY;
    render();
    window.scrollTo(0, y);
  }
}

window.addEventListener('online', () => { W.offline = false; processQueue(); rerenderWorker(); });
window.addEventListener('offline', () => { W.offline = true; rerenderWorker(); });
setInterval(() => { if (W.queue.length && navigator.onLine) processQueue(); }, 30000);

Changes.sheetPhoto = async (input) => {
  const files = Array.from(input.files || []);
  input.value = '';
  if (!files.length || !W.shift) return;
  for (const file of files) {
    const blob = await compressImage(file);
    const ref = 'h' + Date.now().toString(36) + newKey();
    await PhotoQueue.add({
      ref,
      shiftId: W.shift.id,
      buffer: await blob.arrayBuffer(),
      mime: blob.type || 'image/jpeg',
      takenAt: new Date(file.lastModified || Date.now()).toISOString(),
      createdAt: Date.now(),
    });
  }
  await refreshQueue();
  if (!navigator.onLine) toast('Sin internet: la foto quedó guardada y se enviará sola al volver la señal.', 'warning', 6000);
  rerenderWorker();
  processQueue();
};

Actions.retrySheet = async (el) => {
  el.disabled = true;
  el.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Leyendo…';
  try {
    const r = await api(`/sheets/${el.dataset.id}/retry`, { method: 'POST' });
    mergeSheet(r.sheetId, r.parsed);
  } finally {
    await reloadShift();
    rerenderWorker();
  }
};
Actions.retryQueue = () => processQueue(true);
Actions.dropQueued = async (el) => {
  const ok = await confirmDialog({ title: '¿Descartar esta foto?', body: 'Se borrará del teléfono. Podrás tomarla de nuevo o ingresar las ventas a mano.', ok: 'Descartar', danger: true });
  if (!ok) return;
  await PhotoQueue.remove(el.dataset.ref);
  delete W.queueErrors[el.dataset.ref];
  await refreshQueue();
  rerenderWorker();
};

// -------------------------------------------------------------------------
// Edición del detalle leído por la IA
// -------------------------------------------------------------------------
function touchDraft() {
  W.draft.confirmed = false;
  saveDraft();
  rerenderWorker();
}
Actions.qty = (el) => {
  const it = findItem(el.dataset.key);
  if (!it) return;
  const part = it.parts[0];
  part.n = Math.max(1, part.n + Number(el.dataset.delta));
  recalcItem(it, true);
  touchDraft();
};
Actions.part = (el) => {
  const it = findItem(el.dataset.key);
  if (!it) return;
  const part = it.parts[Number(el.dataset.idx)];
  const before = part.n;
  part.n = Math.max(0, part.n + Number(el.dataset.delta));
  if (!it.parts.some((x) => x.n > 0)) { part.n = before; return; } // al menos una unidad
  recalcItem(it, true);
  touchDraft();
};
Actions.toggleMethod = (el) => {
  const it = findItem(el.dataset.key);
  if (!it) return;
  // Efectivo → Transferencia → Mixto (parte y parte) → Efectivo
  const next = { efectivo: 'transferencia', transferencia: 'mixto', mixto: 'efectivo' }[it.paymentMethod] || 'efectivo';
  it.paymentMethod = next;
  if (next === 'mixto') it.transferAmount = 0; // el trabajador escribe cuánto fue por transferencia
  applySplit(it);
  touchDraft();
  if (next === 'mixto') {
    setTimeout(() => {
      const input = document.querySelector(`input[data-change="itemTransfer"][data-key="${it.key}"]`);
      if (input) input.focus();
    }, 50);
  }
};
Changes.itemTransfer = (el) => {
  const it = findItem(el.dataset.key);
  const v = Number(el.value);
  if (!it || !Number.isFinite(v) || v < 0) return rerenderWorker();
  if (v >= it.subtotal) toast('La parte por transferencia debe ser menor que el total. Si fue todo por banco, elige "Transf."', 'warning', 5000);
  it.transferAmount = Math.min(round2(v), it.subtotal);
  applySplit(it);
  touchDraft();
};
Actions.unOther = (el) => {
  const it = findItem(el.dataset.key);
  if (!it) return;
  it.other = false;
  touchDraft();
};
Actions.includeItem = (el) => {
  const it = findItem(el.dataset.key);
  if (!it) return;
  it.excluded = !it.excluded;
  touchDraft();
};
Actions.removeItem = (el) => {
  W.draft.items = W.draft.items.filter((i) => i.key !== el.dataset.key);
  touchDraft();
};
Changes.itemSubtotal = (el) => {
  const it = findItem(el.dataset.key);
  const v = Number(el.value);
  if (!it || !Number.isFinite(v) || v < 0) return rerenderWorker();
  it.subtotal = round2(v);
  it.priceMismatch = it.productId ? Math.abs((it.listPrice || 0) - it.subtotal) > 0.009 : false;
  applySplit(it);
  touchDraft();
};
Changes.itemProduct = (el) => {
  const it = findItem(el.dataset.key);
  if (it && el.value === '__other') {
    it.other = true;
    it.confidence = 'alta';
    touchDraft();
    return;
  }
  const p = productById(el.value);
  if (!it || !p) return;
  it.productId = p.id;
  it.other = false;
  it.description = p.name;
  it.parts = buildParts(p, null, it.qty);
  it.confidence = 'alta';
  recalcItem(it, !(it.subtotal > 0));
  touchDraft();
};
Forms.addManualItem = (form, d) => {
  const qty = Math.max(1, parseInt(d.qty, 10) || 1);
  const p = productById(d.productId);
  const amount = d.amount !== '' && d.amount !== undefined ? round2(d.amount) : null;
  if (!p && !(amount > 0)) throw new Error('Para una venta sin producto escribe el monto.');
  if (!p && !String(d.description || '').trim()) throw new Error('Describe la venta (ej: "Cigarrillos").');
  const parts = buildParts(p, p ? [{ name: d.presName, n: qty }] : null, qty, amount ? amount / qty : 0);
  const item = {
    key: newKey(),
    productId: p ? p.id : null,
    description: p ? p.name : String(d.description).trim(),
    rawText: '',
    parts,
    subtotal: amount !== null && amount >= 0 ? amount : 0,
    paymentMethod: ['transferencia', 'mixto'].includes(d.method) ? d.method : 'efectivo',
    transferAmount: d.method === 'mixto' ? round2(d.transferPart || 0) : 0,
    excluded: false,
    other: !p,
    confidence: 'alta',
    priceMismatch: false,
    source: 'manual',
    sheetId: null,
  };
  recalcItem(item, amount === null);
  if (d.method === 'mixto' && !(item.transferAmount > 0 && item.transferAmount < item.subtotal)) {
    throw new Error('En pago mixto escribe cuánto fue por transferencia (menos que el total).');
  }
  W.draft.items.push(applySplit(item));
  touchDraft();
  toast('Venta agregada', 'success', 1800);
};
Changes.manualMethod = (el) => {
  const w = document.getElementById('manual-transfer-wrap');
  if (w) w.classList.toggle('hidden', el.value !== 'mixto');
};
Changes.manualProduct = (el) => {
  const desc = document.getElementById('manual-desc-wrap');
  if (desc) desc.classList.toggle('hidden', !!el.value);
  const sel = document.getElementById('manual-pres');
  if (sel) sel.innerHTML = presOptions(productById(el.value));
};
function presOptions(p) {
  return presOfProduct(p).map((x) => `<option value="${esc(x.name)}">${esc(x.name)}${x.units > 1 ? ` (${x.units})` : ''}</option>`).join('');
}

async function confirmItems() {
  const body = {
    items: W.draft.items.filter((i) => !i.excluded).map((i) => ({
      productId: i.productId,
      description: i.description,
      rawText: i.rawText,
      qty: i.qty,
      parts: (i.parts || []).map((x) => ({ name: x.name, n: x.n })),
      subtotal: i.subtotal,
      paymentMethod: i.paymentMethod,
      transferAmount: i.transferAmount,
      source: i.source,
      sheetId: i.sheetId,
    })),
  };
  const { shift } = await api(`/shifts/${W.shift.id}/items`, { method: 'PUT', body });
  setShift(shift);
  W.draft.confirmed = true;
  saveDraft();
}
function checkMixed() {
  const bad = W.draft.items.find((i) => !i.excluded && i.paymentMethod === 'mixto' && !(i.transferAmount > 0 && i.transferAmount < i.subtotal));
  if (bad) throw new Error(`En "${bad.description}" (pago mixto) escribe cuánto fue por transferencia.`);
}
/** Toda venta debe tener producto, o estar marcada a propósito como "Otro". */
function checkProducts() {
  const missing = W.draft.items.filter((i) => !i.excluded && !i.productId && !i.other).length;
  if (missing) throw new Error(`Falta elegir el producto en ${missing} venta(s) (marcadas en amarillo). Si no está en el catálogo, elige "Otro".`);
}
async function confirmOthers() {
  const others = W.draft.items.filter((i) => !i.excluded && !i.productId).length;
  if (!others) return true;
  return confirmDialog({
    title: 'Hay ventas marcadas como "Otro"',
    body: `${others} venta(s) no están en el catálogo. Se suma el dinero, pero <strong>no se descuenta stock</strong> ni cuentan para la ganancia. ¿Continuar?`,
    ok: 'Sí, continuar',
  });
}
Actions.confirmItems = async (el) => {
  checkMixed();
  checkProducts();
  if (!(await confirmOthers())) return;
  el.disabled = true;
  await confirmItems();
  toast('Ventas confirmadas. Ahora cuenta el efectivo del cajón.', 'success');
  W.tab = 'cierre';
  rerenderWorker();
  window.scrollTo(0, 0);
};

// -------------------------------------------------------------------------
// Apertura, gastos y cierre
// -------------------------------------------------------------------------
async function uploadPhoto(file, kind, shiftId) {
  if (!file || !file.size) return null;
  const blob = await compressImage(file);
  const { id } = await api('/photos', {
    method: 'POST',
    body: { kind, shiftId: shiftId || null, branchId: S.branchId, image: await blobToBase64(blob), mime: blob.type || 'image/jpeg', takenAt: new Date(file.lastModified || Date.now()).toISOString() },
  });
  return id;
}

Forms.openShift = async (form, d) => {
  const base = Number(d.openingBase);
  if (!Number.isFinite(base) || base < 0) throw new Error('Ingresa la base en dólares.');
  const photoId = await uploadPhoto(d.photo, 'opening');
  const { shift } = await api('/shifts/open', { method: 'POST', body: { branchId: S.branchId, openingBase: base, openingPhotoId: photoId } });
  setShift(shift);
  W.tab = 'hoja';
  W.closed = null;
  loadDraft();
  toast(`Turno iniciado en ${shift.branchName} con base de ${money(base)}`, 'success');
  rerenderWorker();
};
Changes.previewFile = (input) => {
  const label = document.getElementById(input.dataset.label);
  if (label) label.textContent = input.files && input.files[0] ? 'Foto lista ✓ ' + input.files[0].name.slice(0, 24) : label.dataset.empty;
  const box = input.closest('label');
  if (box) box.classList.toggle('border-emerald-500', !!(input.files && input.files[0]));
};
Actions.refreshBranch = async () => {
  await Worker.load();
  rerenderWorker();
};

Forms.addExpense = async (form, d) => {
  const amount = Number(d.amount);
  if (!String(d.description || '').trim() || !(amount > 0)) throw new Error('Completa el motivo y un monto válido.');
  const photoId = await uploadPhoto(d.photo, 'expense', W.shift.id);
  const { shift } = await api(`/shifts/${W.shift.id}/expenses`, { method: 'POST', body: { description: d.description, amount, photoId } });
  setShift(shift);
  toast(`Gasto registrado: -${money(amount)}`, 'info');
  rerenderWorker();
};
Actions.removeExpense = async (el) => {
  const ok = await confirmDialog({ title: '¿Eliminar este gasto?', body: 'Se quitará de la lista de salidas del turno.', ok: 'Eliminar', danger: true });
  if (!ok) return;
  const { shift } = await api(`/shifts/${W.shift.id}/expenses/${el.dataset.id}`, { method: 'DELETE' });
  setShift(shift);
  rerenderWorker();
};

Forms.closeShift = async (form, d) => {
  if (W.queue.length) throw new Error('Aún hay fotos sin subir. Espera a tener internet para cerrar.');
  checkProducts();
  const cash = Number(d.physicalCash);
  if (d.physicalCash === '' || !Number.isFinite(cash) || cash < 0) throw new Error('Escribe cuánto efectivo contaste en el cajón.');
  checkMixed();
  const t = draftTotals();
  const noSales = W.draft.items.filter((i) => !i.excluded).length === 0;

  const ok = await confirmDialog({
    title: '¿Cerrar turno y entregar caja?',
    ok: 'Sí, cerrar turno',
    body: `
      <div class="space-y-1.5 text-xs bg-brand-800 rounded-xl p-3">
        <div class="flex justify-between"><span class="text-zinc-400">Ventas en efectivo</span><b>${money(t.cash)}</b></div>
        <div class="flex justify-between"><span class="text-zinc-400">Ventas por transferencia</span><b class="text-sky-300">${money(t.transfer)}</b></div>
        <div class="flex justify-between"><span class="text-zinc-400">Gastos / vales</span><b class="text-rose-300">-${money(t.expenses)}</b></div>
        <div class="flex justify-between border-t border-zinc-700 pt-1.5"><span class="text-zinc-300">Efectivo que contaste</span><b class="text-emerald-300">${money(cash)}</b></div>
      </div>
      ${noSales ? '<p class="text-amber-300 text-xs mt-3"><i class="fa-solid fa-triangle-exclamation"></i> No registraste ventas en este turno.</p>' : ''}
      <p class="text-xs text-zinc-400 mt-3">Se descontará el inventario de <b class="text-white">${esc(W.shift.branchName)}</b> y el reporte llegará al Administrador. No se puede deshacer.</p>`,
  });
  if (!ok) return;

  if (!noSales && !W.draft.confirmed) await confirmItems();
  const res = await api(`/shifts/${W.shift.id}/close`, { method: 'POST', body: { physicalCash: cash, note: d.note || '', noSales } });
  localStorage.removeItem(draftKey());
  localStorage.removeItem('le_cache_shift');
  W.closed = { ...res.shift, showDifference: res.showDifference, totals: t };
  W.shift = null;
  W.tab = 'hoja';
  rerenderWorker();
  window.scrollTo(0, 0);
};
Actions.newShift = async () => {
  W.closed = null;
  await Worker.load();
  rerenderWorker();
};
Actions.workerTab = (el) => {
  W.tab = el.dataset.tab;
  rerenderWorker();
  window.scrollTo(0, 0);
};

// -------------------------------------------------------------------------
// Vistas
// -------------------------------------------------------------------------
function workerHeader() {
  return `
    <header class="bg-brand-900/95 backdrop-blur border-b border-zinc-800 sticky top-0 z-20 safe-top">
      <div class="max-w-3xl mx-auto px-4 py-3 flex items-center justify-between gap-2">
        <div class="flex items-center gap-3 min-w-0">
          <div class="w-10 h-10 rounded-xl bg-amber-500/15 border border-amber-500/40 text-amber-400 flex items-center justify-center shrink-0">
            <i class="fa-solid fa-user-check"></i>
          </div>
          <div class="min-w-0">
            <div class="font-bold text-sm text-white truncate">${esc(S.user.name)}</div>
            <div class="text-xs text-amber-400 font-medium flex items-center gap-1.5 truncate">
              <i class="fa-solid fa-location-dot text-[10px]"></i> ${esc(branchName(S.branchId))}
              ${W.offline ? '<span class="ml-1 px-1.5 py-0.5 rounded bg-rose-500/20 text-rose-300 text-[10px] font-bold">SIN INTERNET</span>' : ''}
            </div>
          </div>
        </div>
        <div class="flex items-center gap-1.5 shrink-0">
          <button data-act="changeMyPin" class="w-10 h-10 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-300" aria-label="Cambiar PIN"><i class="fa-solid fa-key"></i></button>
          <button data-act="logout" class="h-10 px-3 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-300 text-xs font-semibold flex items-center gap-1.5">
            <i class="fa-solid fa-right-from-bracket"></i><span>Salir</span>
          </button>
        </div>
      </div>
    </header>`;
}

function renderWorker() {
  let body;
  if (W.closed) body = renderClosed();
  else if (!W.shift) body = W.branchStatus && W.branchStatus.open && !W.branchStatus.open.mine ? renderBusy() : renderOpening();
  else body = renderActiveShift();
  return workerHeader() + body;
}

function renderBusy() {
  const o = W.branchStatus.open;
  return `
    <main class="flex-1 max-w-md w-full mx-auto p-4 flex items-center">
      <div class="card p-6 text-center space-y-4 w-full border-amber-500/40">
        <div class="w-14 h-14 rounded-2xl bg-amber-500/15 text-amber-400 mx-auto flex items-center justify-center text-2xl"><i class="fa-solid fa-user-clock"></i></div>
        <h2 class="text-lg font-bold text-white">Caja ocupada</h2>
        <p class="text-sm text-zinc-400"><strong class="text-amber-300">${esc(o.workerName)}</strong> tiene la caja abierta en <strong>${esc(branchName(S.branchId))}</strong> desde ${esc(fmtDateTime(o.openedAt))}.</p>
        <p class="text-xs text-zinc-500">Para abrir tu turno, primero debe cerrarse la caja anterior.</p>
        <div class="grid grid-cols-2 gap-2">
          <button data-act="refreshBranch" class="py-3 rounded-xl bg-zinc-800 text-zinc-200 font-bold text-sm"><i class="fa-solid fa-rotate"></i> Actualizar</button>
          <button data-act="logout" class="py-3 rounded-xl bg-amber-500 text-zinc-950 font-bold text-sm">Salir</button>
        </div>
      </div>
    </main>`;
}

function renderOpening() {
  return `
    <main class="flex-1 max-w-xl w-full mx-auto p-4 sm:p-6 flex flex-col justify-center">
      <form data-form="openShift" class="card p-5 sm:p-6 space-y-5">
        <div class="flex items-center gap-3 border-b border-zinc-800 pb-4">
          <div class="w-12 h-12 rounded-2xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 flex items-center justify-center text-xl"><i class="fa-solid fa-cash-register"></i></div>
          <div>
            <h2 class="text-lg font-bold text-white">Apertura de caja</h2>
            <p class="text-xs text-zinc-400">Registra el dinero base con el que recibes el cajón</p>
          </div>
        </div>
        <div>
          <label class="lbl">Dinero base en caja ($)</label>
          <div class="relative">
            <span class="absolute left-4 top-1/2 -translate-y-1/2 text-amber-400 font-bold text-lg">$</span>
            <input name="openingBase" type="number" step="0.01" min="0" inputmode="decimal" required placeholder="0.00" class="inp pl-9 py-4 text-2xl font-extrabold" />
          </div>
          <p class="text-[11px] text-zinc-500 mt-1">Cuenta los billetes y monedas para dar vuelto.</p>
        </div>
        <div>
          <label class="lbl">Foto de respaldo (opcional)</label>
          <label class="photo-pick">
            <i class="fa-solid fa-camera text-amber-400"></i>
            <span id="opening-photo-label" data-empty="Tomar foto del efectivo inicial">Tomar foto del efectivo inicial</span>
            <input type="file" name="photo" accept="image/*" capture="environment" class="hidden" data-change="previewFile" data-label="opening-photo-label" />
          </label>
        </div>
        <button type="submit" class="btn-success w-full py-4">
          <i class="fa-solid fa-play"></i><span>Iniciar turno en ${esc(branchName(S.branchId))}</span>
        </button>
      </form>
    </main>`;
}

function renderActiveShift() {
  const t = draftTotals();
  const tabs = [
    ['hoja', 'fa-camera', 'Hoja'],
    ['gastos', 'fa-receipt', `Gastos${W.shift.expenses.length ? ` (${W.shift.expenses.length})` : ''}`],
    ['precios', 'fa-boxes-stacked', 'Stock'],
    ['cierre', 'fa-lock', 'Cerrar'],
  ];
  const content = { hoja: renderSheetTab, gastos: renderExpensesTab, precios: renderPricesTab, cierre: renderCloseTab }[W.tab]();
  return `
    <main class="flex-1 max-w-3xl w-full mx-auto p-4 space-y-4 pb-28">
      <div class="card p-4 bg-gradient-to-br from-brand-900 to-brand-800">
        <div class="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-zinc-800">
          <div class="flex items-center gap-2">
            <span class="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse"></span>
            <span class="text-xs font-bold uppercase tracking-wider text-emerald-400">Turno activo</span>
            <span class="text-xs text-zinc-400">· ${esc(fmtTime(W.shift.openedAt))}</span>
          </div>
          <span class="text-xs bg-zinc-950/60 px-2.5 py-1 rounded-lg text-zinc-300 border border-zinc-800">Base: <strong class="text-white">${money(W.shift.openingBase)}</strong></span>
        </div>
        <div class="grid grid-cols-3 gap-2 pt-3 text-center">
          <div class="bg-zinc-950/40 rounded-xl p-2.5"><div class="text-[11px] text-zinc-400">Efectivo</div><div class="text-sm sm:text-base font-bold text-emerald-300">${money(t.cash)}</div></div>
          <div class="bg-zinc-950/40 rounded-xl p-2.5"><div class="text-[11px] text-zinc-400">Transferencias</div><div class="text-sm sm:text-base font-bold text-sky-300">${money(t.transfer)}</div></div>
          <div class="bg-zinc-950/40 rounded-xl p-2.5"><div class="text-[11px] text-zinc-400">Gastos</div><div class="text-sm sm:text-base font-bold text-rose-300">-${money(t.expenses)}</div></div>
        </div>
      </div>
      ${content}
    </main>
    <nav class="fixed bottom-0 inset-x-0 z-20 bg-brand-900/95 backdrop-blur border-t border-zinc-800 safe-bottom">
      <div class="max-w-3xl mx-auto grid grid-cols-4 gap-1 p-1.5">
        ${tabs.map(([id, icon, label]) => `
          <button data-act="workerTab" data-tab="${id}" class="py-2 rounded-xl text-[11px] font-bold flex flex-col items-center gap-1 transition ${W.tab === id ? (id === 'cierre' ? 'bg-emerald-500 text-zinc-950' : 'bg-amber-500 text-zinc-950') : 'text-zinc-400'}">
            <i class="fa-solid ${icon} text-base"></i><span>${label}</span>
          </button>`).join('')}
      </div>
    </nav>`;
}

function renderSheetTab() {
  const sheets = (W.shift.sheets || []).filter((s) => s.status !== 'duplicate');
  const items = W.draft.items;
  const t = draftTotals();
  const written = round2(sheets.reduce((a, s) => a + ((s.parsed && s.parsed.writtenTotal) || 0), 0));
  const queueHtml = W.queue
    .filter((q) => q.shiftId === W.shift.id)
    .map((q) => {
      const isUp = W.uploading === q.ref;
      return `
        <div class="relative rounded-xl overflow-hidden border ${isUp ? 'border-amber-500/60' : 'border-zinc-700'} bg-zinc-900">
          <img src="${W.previews.get(q.ref) || ''}" class="w-full h-44 object-cover opacity-80" alt="Hoja" />
          ${isUp ? '<div class="scanner-bar"></div>' : ''}
          <div class="absolute bottom-2 left-2 right-2 bg-zinc-950/90 text-xs font-bold px-3 py-2 rounded-lg flex items-center gap-2 ${isUp ? 'text-amber-300' : 'text-zinc-300'}">
            ${isUp ? '<i class="fa-solid fa-spinner fa-spin"></i> Leyendo escritura a mano y separando efectivo / transferencias…'
                   : W.queueErrors[q.ref]
                     ? `<i class="fa-solid fa-triangle-exclamation text-amber-400"></i> <span class="flex-1">${esc(W.queueErrors[q.ref])}</span>
                        <button data-act="retryQueue" class="px-2 py-1 rounded bg-zinc-800 text-amber-300">Reintentar</button>
                        <button data-act="dropQueued" data-ref="${esc(q.ref)}" class="px-2 py-1 rounded bg-zinc-800 text-rose-300" aria-label="Descartar"><i class="fa-solid fa-trash"></i></button>`
                     : `<i class="fa-solid fa-cloud-arrow-up"></i> Guardada en el teléfono (${esc(fmtTime(q.takenAt))}) · se enviará al tener internet
                      <button data-act="retryQueue" class="ml-auto px-2 py-1 rounded bg-zinc-800 text-amber-300">Reintentar</button>`}
          </div>
        </div>`;
    })
    .join('');

  const sheetsHtml = sheets.length ? `
    <div class="flex gap-2 overflow-x-auto pb-1">
      ${sheets.map((s, i) => `
        <div class="shrink-0 w-28">
          ${s.photoId ? `
          <button data-act="viewPhoto" data-id="${esc(s.photoId)}" class="block w-28 h-28 rounded-xl overflow-hidden border ${s.status === 'done' ? 'border-emerald-500/40' : 'border-rose-500/60'} bg-zinc-800">
            <img data-photo="${esc(s.photoId)}" class="w-full h-full object-cover" alt="Hoja ${i + 1}" />
          </button>` : `
          <div class="w-28 h-28 rounded-xl border border-emerald-500/40 bg-zinc-800 flex flex-col items-center justify-center gap-1 text-zinc-400 text-[10px] text-center px-2">
            <i class="fa-solid fa-file-lines text-2xl text-emerald-400"></i>Foto no guardada (solo texto)
          </div>`}
          ${s.status === 'done'
            ? `<div class="text-[10px] text-emerald-400 mt-1"><i class="fa-solid fa-check"></i> Hoja ${i + 1} leída</div>`
            : s.status === 'processing'
            ? `<div class="text-[10px] text-amber-300 mt-1"><i class="fa-solid fa-spinner fa-spin"></i> Leyendo…</div>`
            : `<button data-act="retrySheet" data-id="${s.id}" class="mt-1 w-full text-[10px] font-bold px-2 py-1 rounded-lg bg-rose-500/20 text-rose-300"><i class="fa-solid fa-rotate"></i> Reintentar IA</button>`}
        </div>`).join('')}
    </div>` : '';

  const productOptions = (selected) =>
    W.products.map((p) => `<option value="${p.id}" ${p.id === selected ? 'selected' : ''}>${esc(p.name)} (${money(p.price)})</option>`).join('');

  const METHOD_STYLE = {
    efectivo: ['bg-emerald-500/15 border-emerald-500/50 text-emerald-300', 'fa-money-bill-wave', 'Efectivo'],
    transferencia: ['bg-sky-500/15 border-sky-500/60 text-sky-300', 'fa-building-columns', 'Transf.'],
    mixto: ['bg-violet-500/15 border-violet-500/60 text-violet-300', 'fa-code-merge', 'Mixto'],
  };
  const itemsHtml = items.map((it) => {
    if (it.excluded) {
      return `
      <div class="rounded-xl p-3 border border-dashed border-zinc-700 bg-zinc-900/60 flex items-center gap-3">
        <div class="min-w-0 flex-1">
          <div class="text-[11px] font-bold text-zinc-400"><i class="fa-solid fa-strikethrough"></i> La IA la vio TACHADA · no se suma</div>
          <div class="text-sm text-zinc-500 line-through truncate">${esc(partsText(it.parts))} · ${esc(it.description)} · ${money(it.subtotal)}</div>
          ${it.rawText ? `<div class="text-[11px] text-zinc-600 italic truncate">Escrito: “${esc(it.rawText)}”</div>` : ''}
        </div>
        <button data-act="includeItem" data-key="${it.key}" class="shrink-0 px-3 py-2 rounded-lg bg-amber-500/15 border border-amber-500/50 text-amber-300 text-[11px] font-bold">Sí se vendió<br/>· Incluir</button>
      </div>`;
    }
    const [mCls, mIcon, mLabel] = METHOD_STYLE[it.paymentMethod] || METHOD_STYLE.efectivo;
    const multi = it.parts.length > 1;
    const warn = (!it.productId && !it.other) || it.confidence === 'baja';
    const mixedMissing = it.paymentMethod === 'mixto' && !(it.transferAmount > 0 && it.transferAmount < it.subtotal);
    return `
      <div class="rounded-xl p-3 space-y-2.5 border ${warn || mixedMissing ? 'border-amber-500/60 bg-amber-500/5' : 'border-zinc-700/80 bg-brand-800'}">
        <div class="flex items-start justify-between gap-2">
          <div class="min-w-0 flex-1">
            ${it.productId
              ? `<div class="text-sm font-semibold text-white leading-snug">${esc(it.description)}</div>`
              : it.other
                ? `<div class="text-sm font-semibold text-white leading-snug">${esc(it.description)}</div>
                   <div class="text-[11px] text-zinc-400 mt-0.5">Otro · no está en el catálogo (no descuenta stock) <button data-act="unOther" data-key="${it.key}" class="ml-1 underline text-amber-300">Elegir producto</button></div>`
                : `<div class="text-[11px] text-amber-300 font-bold mb-1"><i class="fa-solid fa-circle-question"></i> Elige el producto: “${esc(it.description)}”</div>
                   <select data-change="itemProduct" data-key="${it.key}" class="inp py-2 text-xs">
                     <option value="">— Elige el producto —</option>${productOptions(null)}<option value="__other">Otro: no está en el catálogo</option>
                   </select>`}
            ${it.rawText ? `<div class="text-[11px] text-zinc-500 italic mt-1 truncate">Escrito: “${esc(it.rawText)}”</div>` : ''}
            ${it.confidence === 'baja' && it.productId ? '<div class="text-[11px] text-amber-300 mt-0.5"><i class="fa-solid fa-eye"></i> Letra dudosa: verifica</div>' : ''}
            ${it.priceMismatch && it.productId ? `<div class="text-[11px] text-sky-300 mt-0.5"><i class="fa-solid fa-tag"></i> Precio de lista: ${money(it.listPrice)}</div>` : ''}
          </div>
          <button data-act="removeItem" data-key="${it.key}" class="w-8 h-8 shrink-0 rounded-lg text-zinc-500 hover:text-rose-400 hover:bg-rose-500/10" aria-label="Quitar"><i class="fa-solid fa-trash"></i></button>
        </div>
        ${multi ? `
        <div class="flex flex-wrap items-center gap-1.5">
          ${it.parts.map((x, idx) => `
            <div class="flex items-center rounded-lg border ${x.n ? 'border-amber-500/60 bg-amber-500/10' : 'border-zinc-700 bg-zinc-900'}">
              <span class="pl-2.5 pr-0.5 text-[11px] font-bold whitespace-nowrap ${x.n ? 'text-amber-200' : 'text-zinc-500'}">${esc(x.name)}</span>
              <button data-act="part" data-key="${it.key}" data-idx="${idx}" data-delta="-1" class="w-8 h-8 text-zinc-300 font-bold" aria-label="Menos ${esc(x.name)}">−</button>
              <span class="w-5 text-center text-sm font-bold ${x.n ? 'text-white' : 'text-zinc-500'}">${x.n}</span>
              <button data-act="part" data-key="${it.key}" data-idx="${idx}" data-delta="1" class="w-8 h-8 text-zinc-300 font-bold" aria-label="Más ${esc(x.name)}">+</button>
            </div>`).join('')}
          <span class="text-[11px] text-zinc-500">= ${it.qty} u</span>
        </div>` : ''}
        <div class="flex items-center gap-2">
          ${multi ? '' : `
          <div class="flex items-center bg-zinc-900 rounded-lg border border-zinc-700 shrink-0">
            <button data-act="qty" data-key="${it.key}" data-delta="-1" class="w-9 h-9 text-zinc-300 font-bold text-lg">−</button>
            <span class="w-8 text-center text-sm font-bold text-white">${it.parts[0].n}</span>
            <button data-act="qty" data-key="${it.key}" data-delta="1" class="w-9 h-9 text-zinc-300 font-bold text-lg">+</button>
          </div>`}
          <button data-act="toggleMethod" data-key="${it.key}" class="flex-1 h-9 rounded-lg text-[11px] font-extrabold uppercase tracking-wide border ${mCls}">
            <span class="whitespace-nowrap"><i class="fa-solid ${mIcon}"></i> ${mLabel}</span>
          </button>
          <div class="relative w-24 shrink-0">
            <span class="absolute left-2.5 top-1/2 -translate-y-1/2 text-amber-400 text-xs font-bold">$</span>
            <input type="number" step="0.01" min="0" inputmode="decimal" value="${Number(it.subtotal).toFixed(2)}" data-change="itemSubtotal" data-key="${it.key}"
              class="w-full h-9 bg-zinc-900 border border-zinc-700 rounded-lg pl-5 pr-2 text-right text-sm font-bold text-amber-300 outline-none focus:border-amber-500" />
          </div>
        </div>
        ${it.paymentMethod === 'mixto' ? `
        <div class="flex items-center gap-2 rounded-lg bg-violet-500/10 border border-violet-500/30 px-2.5 py-2">
          <span class="text-[11px] text-sky-300 font-bold whitespace-nowrap"><i class="fa-solid fa-building-columns"></i> Transf.</span>
          <div class="relative w-24">
            <span class="absolute left-2.5 top-1/2 -translate-y-1/2 text-sky-300 text-xs font-bold">$</span>
            <input type="number" step="0.01" min="0" inputmode="decimal" value="${it.transferAmount ? Number(it.transferAmount).toFixed(2) : ''}" placeholder="0.00" data-change="itemTransfer" data-key="${it.key}"
              class="w-full h-8 bg-zinc-900 border ${mixedMissing ? 'border-amber-500' : 'border-zinc-700'} rounded-lg pl-5 pr-2 text-right text-sm font-bold text-sky-300 outline-none focus:border-sky-500" />
          </div>
          <span class="ml-auto text-[11px] text-emerald-300 font-bold whitespace-nowrap"><i class="fa-solid fa-money-bill-wave"></i> Efectivo ${money(it.cashAmount)}</span>
        </div>
        ${mixedMissing ? '<div class="text-[11px] text-amber-300"><i class="fa-solid fa-triangle-exclamation"></i> Escribe cuánto se pagó por transferencia; el resto se cuenta como efectivo.</div>' : ''}` : ''}
      </div>`;
  }).join('');

  return `
    <section class="card p-4 sm:p-5 space-y-4">
      <div>
        <h3 class="text-base font-bold text-white flex items-center gap-2"><i class="fa-solid fa-wand-magic-sparkles text-amber-400"></i> Foto de la hoja de ventas</h3>
        <p class="text-xs text-zinc-400 mt-0.5">Toma foto al cuaderno. La IA lee cada venta y separa <b class="text-emerald-300">efectivo</b> de <b class="text-sky-300">transferencia</b> (cuando dice “transf.” al lado). Toca el botón de pago para cambiar entre <b class="text-emerald-300">Efectivo</b>, <b class="text-sky-300">Transf.</b> y <b class="text-violet-300">Mixto</b> (parte y parte).</p>
        ${!S.ocrConfigured ? '<p class="text-xs text-rose-300 mt-2"><i class="fa-solid fa-triangle-exclamation"></i> La lectura IA no está configurada en el servidor. Puedes ingresar las ventas a mano abajo.</p>' : ''}
      </div>
      <div class="grid grid-cols-2 gap-3">
        <label class="p-4 rounded-xl bg-gradient-to-br from-amber-500/25 to-amber-600/10 border border-amber-500/50 cursor-pointer flex flex-col items-center gap-2 text-center active:scale-[0.98] transition">
          <div class="w-12 h-12 rounded-xl bg-amber-500 text-zinc-950 flex items-center justify-center text-xl"><i class="fa-solid fa-camera"></i></div>
          <div class="text-xs font-extrabold text-amber-200">Tomar foto</div>
          <input type="file" accept="image/*" capture="environment" class="hidden" data-change="sheetPhoto" />
        </label>
        <label class="p-4 rounded-xl bg-brand-800 border border-zinc-700 cursor-pointer flex flex-col items-center gap-2 text-center active:scale-[0.98] transition">
          <div class="w-12 h-12 rounded-xl bg-zinc-700 text-zinc-200 flex items-center justify-center text-xl"><i class="fa-solid fa-images"></i></div>
          <div class="text-xs font-bold text-white">Elegir de galería</div>
          <input type="file" accept="image/*" multiple class="hidden" data-change="sheetPhoto" />
        </label>
      </div>
      ${queueHtml}
      ${sheetsHtml}
      <p class="text-[11px] text-zinc-500"><i class="fa-solid fa-lightbulb text-amber-400/70"></i> Si la hoja es larga, toma varias fotos: cada una se suma a la lista.</p>
    </section>

    <section class="card p-4 sm:p-5 space-y-3">
      <div class="flex items-center justify-between">
        <span class="text-xs font-bold uppercase tracking-wider text-zinc-400">Ventas detectadas · verifica</span>
        <span class="text-xs text-amber-400 font-semibold">${items.filter((i) => !i.excluded).length} líneas${items.some((i) => i.excluded) ? ` · ${items.filter((i) => i.excluded).length} tachada(s)` : ''}</span>
      </div>
      ${items.length ? itemsHtml : '<div class="text-center py-6 text-xs text-zinc-500 bg-brand-800/30 rounded-xl border border-dashed border-zinc-800">Aún no hay ventas. Toma la foto de la hoja o agrégalas a mano.</div>'}

      <details data-keep="manual" class="rounded-xl border border-zinc-800 bg-brand-800/40">
        <summary class="px-3 py-2.5 text-xs font-bold text-zinc-300 cursor-pointer"><i class="fa-solid fa-plus text-amber-400"></i> Agregar venta a mano</summary>
        <form data-form="addManualItem" class="p-3 pt-0 space-y-2">
          <select name="productId" data-change="manualProduct" class="inp py-2.5 text-xs">${productOptions(null)}<option value="">Otro (sin producto del catálogo)</option></select>
          <div id="manual-desc-wrap" class="hidden"><input name="description" placeholder="Descripción (ej: Cigarrillos)" class="inp py-2.5 text-xs" /></div>
          <div class="grid grid-cols-2 gap-2">
            <input name="qty" type="number" min="1" value="1" inputmode="numeric" class="inp py-2.5 text-xs text-center" aria-label="Cantidad" />
            <select name="presName" id="manual-pres" class="inp py-2.5 text-xs" aria-label="Presentación">${presOptions(W.products[0])}</select>
            <input name="amount" type="number" step="0.01" min="0" inputmode="decimal" placeholder="Monto $ (auto)" class="inp py-2.5 text-xs" />
            <select name="method" data-change="manualMethod" class="inp py-2.5 text-xs"><option value="efectivo">Efectivo</option><option value="transferencia">Transferencia</option><option value="mixto">Mixto (parte y parte)</option></select>
          </div>
          <div id="manual-transfer-wrap" class="hidden"><input name="transferPart" type="number" step="0.01" min="0" inputmode="decimal" placeholder="¿Cuánto fue por transferencia? $" class="inp py-2.5 text-xs" /></div>
          <button type="submit" class="w-full py-2.5 rounded-xl bg-zinc-700 hover:bg-zinc-600 text-white text-xs font-bold">+ Añadir a la lista</button>
        </form>
      </details>

      <div class="rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 space-y-3">
        <div class="grid grid-cols-3 gap-2 text-center">
          <div><div class="text-[11px] text-emerald-300/80">Efectivo</div><div class="text-lg font-extrabold text-emerald-300">${money(t.cash)}</div></div>
          <div><div class="text-[11px] text-sky-300/80">Transferencias</div><div class="text-lg font-extrabold text-sky-300">${money(t.transfer)}</div></div>
          <div><div class="text-[11px] text-amber-300/80">Total</div><div class="text-lg font-extrabold text-amber-300">${money(t.total)}</div></div>
        </div>
        ${written > 0 ? `<div class="text-[11px] text-center ${Math.abs(written - t.total) < 0.01 ? 'text-emerald-300' : 'text-amber-200'}">
          Total escrito en la hoja: <b>${money(written)}</b> ${Math.abs(written - t.total) < 0.01 ? '✓ coincide' : `· diferencia ${signedMoney(t.total - written)}`}</div>` : ''}
        <button data-act="confirmItems" ${items.length ? '' : 'disabled'} class="w-full py-3.5 rounded-xl font-extrabold text-sm flex items-center justify-center gap-2 ${W.draft.confirmed ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40' : 'bg-amber-500 hover:bg-amber-400 text-zinc-950'} disabled:opacity-40">
          <i class="fa-solid ${W.draft.confirmed ? 'fa-circle-check' : 'fa-check-double'}"></i>
          ${W.draft.confirmed ? 'Ventas confirmadas · volver a guardar' : 'Confirmar ventas'}
        </button>
      </div>
    </section>`;
}

function renderExpensesTab() {
  const list = W.shift.expenses;
  return `
    <section class="card p-4 sm:p-5 space-y-4">
      <div>
        <h3 class="text-base font-bold text-white flex items-center gap-2"><i class="fa-solid fa-receipt text-rose-400"></i> Salidas de efectivo (vales)</h3>
        <p class="text-xs text-zinc-400 mt-0.5">Si sacaste dinero del cajón para hielo, fundas o un proveedor, anótalo aquí para que no salga como faltante.</p>
      </div>
      <form data-form="addExpense" class="rounded-xl border border-zinc-700/80 bg-brand-800/70 p-3.5 space-y-3">
        <div><label class="lbl">Motivo</label><input name="description" required maxlength="200" placeholder="Ej: 4 fundas de hielo" class="inp py-2.5 text-sm" /></div>
        <div class="grid grid-cols-2 gap-2.5">
          <div><label class="lbl">Monto ($)</label><input name="amount" type="number" step="0.01" min="0.01" inputmode="decimal" required placeholder="0.00" class="inp py-2.5 text-sm font-bold" /></div>
          <div><label class="lbl">Comprobante</label>
            <label class="photo-pick py-2.5 text-xs">
              <i class="fa-solid fa-camera text-amber-400"></i><span id="expense-photo-label" data-empty="Foto">Foto</span>
              <input type="file" name="photo" accept="image/*" capture="environment" class="hidden" data-change="previewFile" data-label="expense-photo-label" />
            </label>
          </div>
        </div>
        <button type="submit" class="w-full py-3 rounded-xl bg-rose-500 hover:bg-rose-400 text-white font-bold text-sm">+ Registrar salida</button>
      </form>
      <div class="space-y-2">
        ${list.length === 0 ? '<div class="text-center py-6 text-xs text-zinc-500 bg-brand-800/30 rounded-xl border border-dashed border-zinc-800">No hay salidas registradas en este turno.</div>'
          : list.map((ex) => `
            <div class="bg-brand-800 border border-zinc-700/70 rounded-xl p-3 flex items-center gap-3">
              ${ex.photoId
                ? `<button data-act="viewPhoto" data-id="${esc(ex.photoId)}" class="w-11 h-11 rounded-lg overflow-hidden bg-zinc-700 shrink-0"><img data-photo="${esc(ex.photoId)}" class="w-full h-full object-cover" alt="" /></button>`
                : '<div class="w-11 h-11 rounded-lg bg-rose-500/15 text-rose-400 flex items-center justify-center shrink-0"><i class="fa-solid fa-money-bill-transfer"></i></div>'}
              <div class="min-w-0 flex-1">
                <div class="text-sm font-semibold text-white truncate">${esc(ex.description)}</div>
                <div class="text-[11px] text-zinc-400">${esc(fmtTime(ex.createdAt))} · ${ex.photoId ? '<span class="text-emerald-400">con foto</span>' : 'sin foto'}</div>
              </div>
              <span class="text-sm font-bold text-rose-400">-${money(ex.amount)}</span>
              <button data-act="removeExpense" data-id="${ex.id}" class="w-8 h-8 rounded-lg text-zinc-500 hover:text-rose-400" aria-label="Eliminar"><i class="fa-solid fa-trash"></i></button>
            </div>`).join('')}
      </div>
    </section>`;
}

Actions.stockCat = (el) => {
  W.stockCat = el.dataset.cat === W.stockCat ? '' : el.dataset.cat;
  rerenderWorker();
};
Actions.refreshStock = async () => {
  W.products = await api('/products');
  localStorage.setItem('le_cache_products', JSON.stringify(W.products));
  toast('Stock actualizado', 'info', 1500);
  rerenderWorker();
};

function renderPricesTab() {
  const here = S.branches.find((b) => b.id === S.branchId);
  const others = S.branches.filter((b) => b.id !== S.branchId);
  const cats = [...new Set(W.products.map((p) => p.category))];
  const list = W.products.filter((p) => !W.stockCat || p.category === W.stockCat);
  const pill = (label, qty, p, strong) => {
    const cls = qty <= 0 ? 'bg-rose-500/15 text-rose-300 border-rose-500/30' : qty <= p.minStock ? 'bg-amber-500/15 text-amber-200 border-amber-500/30' : 'bg-emerald-500/10 text-emerald-200 border-emerald-500/25';
    return `<div class="flex-1 min-w-0 rounded-lg border px-2.5 py-1.5 ${cls}">
      <div class="text-[10px] uppercase tracking-wider opacity-80 truncate">${esc(label)}</div>
      <div class="text-sm ${strong ? 'font-extrabold' : 'font-bold'} truncate">${qty <= 0 ? 'No hay' : esc(fmtStock(qty, p.presentations))}</div>
    </div>`;
  };
  return `
    <section class="card p-4 sm:p-5 space-y-3">
      <div class="flex items-start justify-between gap-2">
        <div>
          <h3 class="text-base font-bold text-white flex items-center gap-2"><i class="fa-solid fa-boxes-stacked text-amber-400"></i> Stock y precios</h3>
          <p class="text-xs text-zinc-400 mt-0.5">Lo que hay aquí y en el otro local. Si necesitas algo de allá, escríbele al administrador.</p>
        </div>
        <button data-act="refreshStock" class="w-9 h-9 shrink-0 rounded-lg bg-zinc-800 text-zinc-300" aria-label="Actualizar"><i class="fa-solid fa-rotate"></i></button>
      </div>
      <div class="relative">
        <i class="fa-solid fa-magnifying-glass absolute left-3.5 top-1/2 -translate-y-1/2 text-zinc-500 text-sm"></i>
        <input type="search" placeholder="Buscar producto…" data-input="filterRows" data-target=".price-row" class="inp pl-10" />
      </div>
      <div class="flex gap-1.5 overflow-x-auto no-scrollbar -mx-1 px-1">
        ${cats.map((c) => `<button data-act="stockCat" data-cat="${esc(c)}" class="px-3 py-1.5 rounded-full text-[11px] font-bold whitespace-nowrap border ${W.stockCat === c ? 'bg-amber-500 text-zinc-950 border-amber-500' : 'border-zinc-700 text-zinc-400'}">${esc(c)}</button>`).join('')}
      </div>
      <div class="space-y-2">
        ${list.map((p) => `
          <div class="price-row rounded-xl border border-zinc-800 bg-brand-800/40 p-3 space-y-2" data-search="${esc(p.name + ' ' + p.category)}">
            <div class="flex items-start justify-between gap-2">
              <div class="min-w-0">
                <div class="text-sm font-semibold text-white leading-snug">${esc(p.name)}</div>
                <div class="text-[11px] text-zinc-400">${presOfProduct(p).map((x) => `${esc(x.name)} <b class="text-amber-300">${money(x.price)}</b>`).join(' · ')}</div>
              </div>
            </div>
            <div class="flex gap-2">
              ${here ? pill('Aquí · ' + branchShort(here.id), p.stock[here.id] ?? 0, p, true) : ''}
              ${others.map((b) => pill(b.name, p.stock[b.id] ?? 0, p, false)).join('')}
            </div>
          </div>`).join('') || '<p class="text-xs text-zinc-500 text-center py-4">No hay productos en esta categoría.</p>'}
      </div>
    </section>`;
}

function renderCloseTab() {
  const t = draftTotals();
  const errSheets = (W.shift.sheets || []).filter((s) => s.status !== 'done').length;
  const pendingQ = W.queue.filter((q) => q.shiftId === W.shift.id).length;
  const warnings = [];
  if (pendingQ) warnings.push(`Hay ${pendingQ} foto(s) guardadas sin subir. Conéctate a internet antes de cerrar.`);
  if (errSheets) warnings.push(`${errSheets} hoja(s) no se pudieron leer. Ve a <em>Hoja</em> y toca “Reintentar IA”, o ingresa las ventas a mano.`);
  if (!W.draft.items.filter((i) => !i.excluded).length) warnings.push('Aún no hay ventas registradas. Ve a <em>Hoja</em> y sube la foto del cuaderno.');
  else if (!W.draft.confirmed) warnings.push('Las ventas aún no están confirmadas: se confirmarán automáticamente al cerrar.');

  return `
    <section class="card p-4 sm:p-5 space-y-4">
      <div class="border-b border-zinc-800 pb-3">
        <h3 class="text-base font-bold text-white flex items-center gap-2"><i class="fa-solid fa-vault text-emerald-400"></i> Cierre de caja</h3>
        <p class="text-xs text-zinc-400 mt-0.5">Cuenta los billetes y monedas del cajón. Las transferencias van al banco y <b>no</b> se cuentan aquí.</p>
      </div>
      ${warnings.map((w) => `<div class="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-amber-100 flex gap-2.5"><i class="fa-solid fa-triangle-exclamation text-amber-400 mt-0.5"></i><div>${w}</div></div>`).join('')}

      <div class="rounded-xl bg-brand-800/80 border border-zinc-700 p-3.5 space-y-2 text-sm">
        <div class="flex justify-between text-zinc-400"><span>Base inicial</span><span class="text-white font-semibold">${money(W.shift.openingBase)}</span></div>
        <div class="flex justify-between text-zinc-400"><span>Ventas en efectivo (${t.nCash})</span><span class="text-emerald-300 font-semibold">+${money(t.cash)}</span></div>
        <div class="flex justify-between text-zinc-400"><span>Gastos / vales</span><span class="text-rose-300 font-semibold">-${money(t.expenses)}</span></div>
        <div class="flex justify-between text-zinc-500 border-t border-zinc-700 pt-2"><span><i class="fa-solid fa-building-columns"></i> Transferencias al banco (${t.nTransfer})</span><span class="text-sky-300 font-semibold">${money(t.transfer)}</span></div>
      </div>

      <form data-form="closeShift" class="space-y-3">
        <div>
          <label class="lbl text-zinc-200">Efectivo físico contado en el cajón ($)</label>
          <div class="relative">
            <span class="absolute left-4 top-1/2 -translate-y-1/2 text-emerald-400 font-bold text-lg">$</span>
            <input name="physicalCash" type="number" step="0.01" min="0" inputmode="decimal" required placeholder="0.00" class="inp pl-9 py-4 text-2xl font-extrabold focus:border-emerald-500" />
          </div>
        </div>
        <div><label class="lbl">Nota para el administrador (opcional)</label><textarea name="note" rows="2" maxlength="500" class="inp text-sm" placeholder="Ej: un cliente quedó debiendo $3"></textarea></div>
        <button type="submit" ${pendingQ ? 'disabled' : ''} class="btn-success w-full py-4 disabled:opacity-40">
          <i class="fa-solid fa-check-circle"></i><span>Cerrar turno y descontar inventario</span>
        </button>
      </form>
    </section>`;
}

function renderClosed() {
  const c = W.closed;
  const t = c.totals;
  const diffBlock = c.showDifference ? `
    <div class="rounded-xl p-3 text-sm font-bold ${Math.abs(c.difference) < 0.01 ? 'bg-emerald-500/15 text-emerald-300' : c.difference < 0 ? 'bg-rose-500/15 text-rose-300' : 'bg-amber-500/15 text-amber-300'}">
      ${Math.abs(c.difference) < 0.01 ? 'Caja cuadrada ✓' : c.difference < 0 ? `Faltante: ${money(c.difference)}` : `Sobrante: ${signedMoney(c.difference)}`}
      <div class="text-[11px] font-normal opacity-80">Esperado ${money(c.expectedCash)} · contado ${money(c.physicalCash)}</div>
    </div>` : '';
  return `
    <main class="flex-1 max-w-md w-full mx-auto p-4 flex items-center">
      <div class="card p-6 text-center space-y-4 w-full">
        <div class="w-16 h-16 rounded-2xl bg-emerald-500/15 text-emerald-400 mx-auto flex items-center justify-center text-3xl"><i class="fa-solid fa-circle-check"></i></div>
        <h2 class="text-xl font-extrabold text-white">Turno cerrado</h2>
        <p class="text-sm text-zinc-400">${esc(c.branchName)} · ${esc(fmtDateTime(c.closedAt))}<br/>El reporte ya llegó al Administrador y se descontó el inventario.</p>
        <div class="grid grid-cols-3 gap-2 text-center">
          <div class="bg-brand-800 rounded-xl p-2"><div class="text-[10px] text-zinc-400">Efectivo</div><div class="font-bold text-emerald-300">${money(t.cash)}</div></div>
          <div class="bg-brand-800 rounded-xl p-2"><div class="text-[10px] text-zinc-400">Transf.</div><div class="font-bold text-sky-300">${money(t.transfer)}</div></div>
          <div class="bg-brand-800 rounded-xl p-2"><div class="text-[10px] text-zinc-400">Gastos</div><div class="font-bold text-rose-300">-${money(t.expenses)}</div></div>
        </div>
        ${diffBlock}
        <div class="grid grid-cols-2 gap-2">
          <button data-act="newShift" class="py-3 rounded-xl bg-zinc-800 text-zinc-200 font-bold text-sm">Nuevo turno</button>
          <button data-act="logout" class="py-3 rounded-xl bg-amber-500 text-zinc-950 font-bold text-sm">Salir</button>
        </div>
      </div>
    </main>`;
}
