/* =========================================================================
   Arranque, sesión, pantalla de ingreso, instalación como app
   ========================================================================= */
'use strict';

const S = {
  user: null,
  branchId: null, // local donde trabaja (solo trabajador)
  branches: [],
  loginBranch: localStorage.getItem('le_login_branch') || 'local2',
  installPrompt: null,
  ocrConfigured: true,
};

/** Guarda lo que el usuario estaba escribiendo para no perderlo al redibujar. */
function snapshotForms(root) {
  const snap = {};
  root.querySelectorAll('form[data-form] [name]').forEach((el) => {
    if (el.type === 'file' || el.type === 'checkbox') return;
    const formKey = el.form.dataset.form + ':' + (el.form.dataset.id || '');
    if (formKey === window.__submittedForm) return;
    const key = formKey + ':' + el.name;
    if (el.value !== el.defaultValue) snap[key] = el.value;
  });
  root.querySelectorAll('details[data-keep]').forEach((d) => { snap['details:' + d.dataset.keep] = d.open; });
  const active = document.activeElement;
  if (active && active.form && active.name && root.contains(active)) snap.__focus = active.form.dataset.form + ':' + active.name;
  return snap;
}
function restoreForms(root, snap) {
  root.querySelectorAll('form[data-form] [name]').forEach((el) => {
    const key = el.form.dataset.form + ':' + (el.form.dataset.id || '') + ':' + el.name;
    if (key in snap) el.value = snap[key];
    if (snap.__focus === el.form.dataset.form + ':' + el.name) el.focus({ preventScroll: true });
  });
  root.querySelectorAll('details[data-keep]').forEach((d) => {
    if (('details:' + d.dataset.keep) in snap) d.open = snap['details:' + d.dataset.keep];
  });
}

function render() {
  const app = document.getElementById('app');
  const snap = snapshotForms(app);
  if (!S.user) {
    app.innerHTML = renderLogin();
  } else if (S.user.role === 'admin') {
    app.innerHTML = renderAdmin();
  } else {
    app.innerHTML = renderWorker();
  }
  restoreForms(app, snap);
  hydratePhotos(app);
  if (typeof afterRender === 'function') afterRender();
}
let afterRender = null;

const branchName = (id) => (S.branches.find((b) => b.id === id) || {}).name || id;
const branchShort = (id) => (id === 'local1' ? 'L1' : id === 'local2' ? 'L2' : id.toUpperCase().slice(0, 3));

// -------------------------------------------------------------------------
// Ingreso
// -------------------------------------------------------------------------
function isIos() {
  return /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}
function isStandalone() {
  return window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
}

function installBanner() {
  if (isStandalone()) return '';
  if (S.installPrompt) {
    return `
      <button data-act="installApp" class="w-full p-3.5 rounded-2xl border border-amber-500/50 bg-amber-500/10 text-amber-200 text-sm font-bold flex items-center justify-center gap-2">
        <i class="fa-solid fa-mobile-screen-button"></i> Instalar La Elegante en este teléfono
      </button>`;
  }
  if (isIos()) {
    return `
      <div class="p-3.5 rounded-2xl border border-zinc-800 bg-brand-900 text-xs text-zinc-300 flex items-start gap-3">
        <i class="fa-solid fa-mobile-screen-button text-amber-400 text-lg mt-0.5"></i>
        <div><strong class="text-white">Instálala en tu iPhone:</strong> toca <i class="fa-solid fa-arrow-up-from-bracket text-sky-400"></i> <em>Compartir</em> en Safari y luego <em>“Agregar a pantalla de inicio”</em>.</div>
      </div>`;
  }
  return '';
}

function renderNotConfigured() {
  return `
    <div class="flex-1 flex items-center justify-center p-6 login-bg">
      <div class="card p-6 max-w-md space-y-3 text-center">
        <img src="icons/icon-192.png" alt="" class="w-14 h-14 rounded-2xl mx-auto" />
        <h1 class="text-lg font-extrabold text-white">Falta conectar la app</h1>
        <p class="text-sm text-zinc-400">Abre el archivo <b class="text-amber-300">config.js</b> y pega la dirección de tu programa de Google (la que termina en <code>/exec</code>).</p>
      </div>
    </div>`;
}

function renderLogin() {
  if (!apiUrl()) return renderNotConfigured();
  const branchBtn = (b) => `
    <button type="button" data-act="setLoginBranch" data-id="${esc(b.id)}"
      class="p-3 rounded-xl border text-left transition flex items-center gap-2.5 ${S.loginBranch === b.id ? 'bg-amber-500/15 border-amber-500 text-amber-300' : 'bg-brand-800 border-zinc-700/80 text-zinc-400'}">
      <i class="fa-solid ${b.id === 'local1' ? 'fa-store' : 'fa-wine-bottle'}"></i>
      <div class="min-w-0"><div class="text-xs font-bold truncate">${esc(b.name.split(' - ')[0])}</div><div class="text-[11px] opacity-75 truncate">${esc(b.name.split(' - ')[1] || b.address || '')}</div></div>
    </button>`;

  return `
    <div class="flex-1 flex items-center justify-center p-4 sm:p-6 login-bg safe-top safe-bottom">
      <div class="w-full max-w-md space-y-5">
        <div class="text-center space-y-2">
          <img src="icons/icon-192.png" alt="" class="w-16 h-16 rounded-2xl mx-auto shadow-lg shadow-amber-500/20" />
          <h1 class="text-2xl sm:text-3xl font-extrabold tracking-tight text-white">Licorería <span class="text-amber-400">La Elegante</span></h1>
          <p class="text-xs sm:text-sm text-zinc-400">Control de caja con lectura IA del cuaderno · Santa Ana</p>
        </div>

        <form data-form="login" class="bg-brand-900 border border-zinc-800 rounded-2xl p-5 sm:p-6 shadow-2xl space-y-4" autocomplete="on">
          <div>
            <label class="lbl" for="login-username">Usuario</label>
            <div class="relative">
              <i class="fa-solid fa-user absolute left-3.5 top-1/2 -translate-y-1/2 text-zinc-500 text-sm"></i>
              <input id="login-username" name="username" type="text" required autocapitalize="none" autocorrect="off" spellcheck="false"
                placeholder="Ej: trabajador1" value="${esc(localStorage.getItem('le_last_user') || '')}" class="inp pl-10" />
            </div>
          </div>
          <div>
            <label class="lbl" for="login-pin">PIN</label>
            <div class="relative">
              <i class="fa-solid fa-lock absolute left-3.5 top-1/2 -translate-y-1/2 text-zinc-500 text-sm"></i>
              <input id="login-pin" name="pin" type="password" inputmode="numeric" pattern="[0-9]*" maxlength="8" required placeholder="••••"
                autocomplete="current-password" class="inp pl-10 tracking-[0.4em] text-lg" />
            </div>
          </div>
          <div>
            <label class="lbl">Local donde trabajas hoy <span class="normal-case font-normal text-zinc-500">(trabajadores)</span></label>
            <div class="grid grid-cols-2 gap-2.5">${S.branches.map(branchBtn).join('')}</div>
          </div>
          <button type="submit" class="btn-primary w-full py-3.5">
            <span>Ingresar</span><i class="fa-solid fa-arrow-right"></i>
          </button>
        </form>

        ${installBanner()}
      </div>
    </div>`;
}

Actions.setLoginBranch = (el) => {
  S.loginBranch = el.dataset.id;
  localStorage.setItem('le_login_branch', S.loginBranch);
  const u = document.getElementById('login-username').value;
  const p = document.getElementById('login-pin').value;
  render();
  document.getElementById('login-username').value = u;
  document.getElementById('login-pin').value = p;
};

Forms.login = async (form, data) => {
  const res = await api('/auth/login', {
    method: 'POST',
    body: { username: data.username, pin: data.pin, branchId: S.loginBranch },
  });
  Auth.token = res.token;
  localStorage.setItem('le_last_user', res.user.username);
  localStorage.setItem('le_user', JSON.stringify(res.user));
  if (res.branchId) localStorage.setItem('le_branch', res.branchId);
  S.user = res.user;
  S.branchId = res.branchId;
  toast(`Bienvenido, ${res.user.name}`, 'success');
  await afterLogin();
};

async function afterLogin() {
  const me = await api('/me');
  S.ocrConfigured = me.ocrConfigured;
  if (S.user.role === 'admin') await Admin.load();
  else await Worker.load();
  render();
}

function logout(msg) {
  Auth.token = null;
  localStorage.removeItem('le_branch');
  localStorage.removeItem('le_user');
  S.user = null;
  S.branchId = null;
  Worker.reset();
  Admin.reset();
  closeModal();
  render();
  if (msg) toast(msg, 'warning');
}
Actions.logout = async () => {
  if (S.user && S.user.role === 'worker' && Worker.hasPendingWork()) {
    const ok = await confirmDialog({
      title: '¿Salir de la app?',
      body: 'Tu turno sigue abierto. Puedes volver a entrar y continuar donde te quedaste.',
      ok: 'Salir',
    });
    if (!ok) return;
  }
  logout();
};
window.addEventListener('session-expired', (e) => {
  if (S.user) logout(e.detail || 'Tu sesión terminó. Vuelve a ingresar.');
});

// Cambiar mi PIN (admin y trabajadores)
Actions.changeMyPin = () => {
  openModal(`
    ${modalHeader('Cambiar mi PIN', 'Usa 4 a 8 números. Se cerrará la sesión en tus otros dispositivos.')}
    <form data-form="changeMyPin" class="p-5 space-y-3">
      <div><label class="lbl">PIN actual</label><input name="currentPin" type="password" inputmode="numeric" maxlength="8" required class="inp" /></div>
      <div><label class="lbl">PIN nuevo</label><input name="newPin" type="password" inputmode="numeric" pattern="[0-9]{4,8}" maxlength="8" required class="inp" /></div>
      <div><label class="lbl">Repite el PIN nuevo</label><input name="newPin2" type="password" inputmode="numeric" maxlength="8" required class="inp" /></div>
      <button type="submit" class="btn-primary w-full py-3">Guardar PIN</button>
    </form>`);
};
Forms.changeMyPin = async (form, d) => {
  if (d.newPin !== d.newPin2) throw new Error('Los PIN nuevos no coinciden.');
  await api('/me/pin', { method: 'POST', body: { currentPin: d.currentPin, newPin: d.newPin } });
  closeModal();
  logout();
  toast('PIN actualizado. Ingresa con tu nuevo PIN.', 'success');
};

// -------------------------------------------------------------------------
// Instalación como app (Android / Chrome / Edge)
// -------------------------------------------------------------------------
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  S.installPrompt = e;
  if (!S.user) render();
});
Actions.installApp = async () => {
  if (!S.installPrompt) return;
  S.installPrompt.prompt();
  await S.installPrompt.userChoice.catch(() => null);
  S.installPrompt = null;
  render();
};
window.addEventListener('appinstalled', () => toast('¡App instalada! Ábrela desde tu pantalla de inicio.', 'success'));

// -------------------------------------------------------------------------
// Service worker (funciona sin internet y se actualiza solo)
// -------------------------------------------------------------------------
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('sw.js').then((reg) => {
      reg.addEventListener('updatefound', () => {
        const nw = reg.installing;
        nw && nw.addEventListener('statechange', () => {
          if (nw.state === 'installed' && navigator.serviceWorker.controller) {
            showUpdateBar();
          }
        });
      });
      setInterval(() => reg.update().catch(() => {}), 30 * 60 * 1000);
    }).catch(() => {});
  });
}
function showUpdateBar() {
  if (document.getElementById('update-bar')) return;
  const bar = document.createElement('div');
  bar.id = 'update-bar';
  bar.className = 'fixed bottom-3 inset-x-3 sm:left-auto sm:right-4 sm:w-96 z-[55] bg-zinc-900 border border-amber-500/50 rounded-2xl p-3 flex items-center gap-3 shadow-2xl safe-bottom';
  bar.innerHTML = `<i class="fa-solid fa-arrows-rotate text-amber-400"></i><span class="flex-1 text-xs text-zinc-200">Hay una nueva versión de la app.</span>
    <button data-act="reloadApp" class="px-3 py-2 rounded-xl bg-amber-500 text-zinc-950 text-xs font-bold">Actualizar</button>`;
  document.body.appendChild(bar);
}
Actions.reloadApp = () => location.reload();

// -------------------------------------------------------------------------
// Arranque
// -------------------------------------------------------------------------
(async function boot() {
  try {
    S.branches = await api('/branches');
    localStorage.setItem('le_branches', JSON.stringify(S.branches));
  } catch {
    try { S.branches = JSON.parse(localStorage.getItem('le_branches') || '[]'); } catch { S.branches = []; }
  }
  if (!S.branches.find((b) => b.id === S.loginBranch) && S.branches[0]) S.loginBranch = S.branches[S.branches.length - 1].id;

  if (Auth.token) {
    try {
      const me = await api('/me');
      S.user = me.user;
      localStorage.setItem('le_user', JSON.stringify(me.user));
      S.branchId = me.user.role === 'worker' ? localStorage.getItem('le_branch') || me.user.defaultBranch : null;
      S.ocrConfigured = me.ocrConfigured;
      if (S.user.role === 'admin') await Admin.load();
      else await Worker.load();
    } catch (e) {
      if (e.status === 401) Auth.token = null;
      if (e.status === 0) {
        // Sin internet: el trabajador puede seguir tomando fotos (quedan en cola en el teléfono)
        const cached = JSON.parse(localStorage.getItem('le_user') || 'null');
        if (cached && cached.role === 'worker') {
          S.user = cached;
          S.branchId = localStorage.getItem('le_branch') || cached.defaultBranch;
          await Worker.load().catch(() => {});
        } else {
          S.user = null;
        }
        toast('Sin conexión a internet. Se sincronizará al volver la señal.', 'warning', 6000);
      }
    }
  }
  render();
})();
