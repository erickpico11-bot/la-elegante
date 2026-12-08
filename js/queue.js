/* =========================================================================
   Cola offline de fotos del cuaderno (IndexedDB)
   Si no hay internet al tomar la foto, se guarda en el celular con la hora
   exacta y se sube sola apenas vuelve la señal.
   ========================================================================= */
'use strict';

const PhotoQueue = (() => {
  const DB = 'la-elegante';
  const STORE = 'sheet-queue';
  let dbp = null;

  function open() {
    if (dbp) return dbp;
    dbp = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB, 1);
      req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: 'ref' });
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    return dbp;
  }
  async function run(mode, fn) {
    const db = await open();
    return new Promise((resolve, reject) => {
      const t = db.transaction(STORE, mode);
      const store = t.objectStore(STORE);
      const r = fn(store);
      t.oncomplete = () => resolve(r && 'result' in r ? r.result : undefined);
      t.onerror = () => reject(t.error);
    });
  }

  const listeners = new Set();
  const notify = () => listeners.forEach((fn) => fn());

  return {
    onChange(fn) { listeners.add(fn); },
    async add(item) { await run('readwrite', (s) => s.put(item)); notify(); },
    async remove(ref) { await run('readwrite', (s) => s.delete(ref)); notify(); },
    async all() { return (await run('readonly', (s) => s.getAll())) || []; },
  };
})();
