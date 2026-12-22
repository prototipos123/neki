(function () {
  'use strict';

  const DEFAULT_REMOTE_SERVER = 'https://nekisss.onrender.com';
  const OLD_REMOTE_SERVER = 'https://nequi-ys45.onrender.com';
  const REPO = 'prototipos123/neki';
  const BRANCH = 'version-ryan-castro';
  const SERVER_KEY = 'nequi_panel_server_url';
  const TOKEN_KEY = 'nequi_panel_token';

  const $ = id => document.getElementById(id);

  function normalizeBase(url) {
    return String(url || '').trim().replace(/\/+$/, '');
  }

  function resolveServerUrl() {
    const params = new URLSearchParams(location.search);
    const fromQuery = normalizeBase(params.get('server'));
    if (fromQuery) {
      try { localStorage.setItem(SERVER_KEY, fromQuery); } catch {}
      return fromQuery;
    }
    try {
      const saved = normalizeBase(localStorage.getItem(SERVER_KEY));
      if (saved === OLD_REMOTE_SERVER || (window.nequiDesktop && /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(saved))) {
        localStorage.setItem(SERVER_KEY, DEFAULT_REMOTE_SERVER);
        return DEFAULT_REMOTE_SERVER;
      }
      if (saved) return saved;
    } catch {}
    if (window.nequiDesktop) return DEFAULT_REMOTE_SERVER;
    if (/^(localhost|127\.0\.0\.1)$/i.test(location.hostname)) {
      return location.origin;
    }
    if (location.protocol === 'http:' || location.protocol === 'https:') {
      if (!/github\.io$/i.test(location.hostname)) {
        return location.origin;
      }
    }
    return DEFAULT_REMOTE_SERVER;
  }

  let serverUrl = resolveServerUrl();
  let token = '';
  try { token = sessionStorage.getItem(TOKEN_KEY) || ''; } catch {}

  const state = {
    accounts: new Map(),
    activity: [],
    filter: 'all',
    search: '',
    soundOn: true,
    relayOnly: false,
    internetStop: null,
    sse: null,
    pollTimer: null,
    previewPid: Math.random().toString(36).slice(2, 8),
    previewVisible: true
  };

  function esc(str) {
    return String(str ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  }

  function fmtMoney(n) {
    const num = Number(n) || 0;
    const parts = num.toFixed(2).split('.');
    const intFormatted = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, '.');
    return '$ ' + intFormatted + ',' + parts[1];
  }

  function fmtPhone(p) {
    const d = String(p || '').replace(/\D/g, '').slice(0, 10);
    if (d.length === 10) return d.slice(0, 3) + ' ' + d.slice(3, 6) + ' ' + d.slice(6);
    return d || '—';
  }

  function fmtTime(ts) {
    if (!ts) return '—';
    try {
      return new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    } catch {
      return '—';
    }
  }

  function fmtScreen(id) {
    const map = {
      's-video': 'Intro video',
      's-gate': 'Pantalla Solicitar',
      's-logo': 'Inicio de sesión',
      's-pin': 'Ingresando clave PIN',
      's-load': 'Cargando sesión',
      's-home': 'Inicio (Home)'
    };
    return map[id] || id || 'Inicio';
  }

  function fmtAcct(t) {
    if (t === 'ahorros') return 'Cuenta de ahorros';
    if (t === 'bajo') return 'Depósito de bajo monto';
    return t || '—';
  }

  function fmtDocType(t) {
    const map = { CC: 'C.C.', TI: 'T.I.', CE: 'C.E.', PA: 'Pasaporte' };
    return map[t] || t || 'C.C.';
  }

  function statusInfo(status) {
    switch (status) {
      case 'pending': return { label: 'Solicitando', cls: 'st-pending' };
      case 'approved': return { label: 'Aprobada', cls: 'st-approved' };
      case 'denied': return { label: 'Denegada', cls: 'st-denied' };
      case 'suspended': return { label: 'Suspendida', cls: 'st-suspended' };
      default: return { label: 'Visitante', cls: 'st-idle' };
    }
  }

  function initials(name) {
    const parts = String(name || 'N').trim().split(/\s+/).filter(Boolean);
    return ((parts[0] || 'N')[0] + (parts[1] ? parts[1][0] : '')).toUpperCase();
  }

  function playAlertTone(urgent) {
    if (!state.soundOn) return;
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const now = ctx.currentTime;
      const freqs = urgent ? [784, 1046, 1318] : [660, 880];
      freqs.forEach((f, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(f, now + idx * 0.11);
        gain.gain.setValueAtTime(0.001, now + idx * 0.11);
        gain.gain.exponentialRampToValueAtTime(0.14, now + idx * 0.11 + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.11 + 0.18);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + idx * 0.11);
        osc.stop(now + idx * 0.11 + 0.2);
      });
      setTimeout(() => { try { ctx.close(); } catch {} }, 800);
    } catch {}
  }

  function sendDesktopNotification(title, body) {
    try {
      if (window.nequiDesktop && typeof window.nequiDesktop.notify === 'function') {
        window.nequiDesktop.notify(title, body);
        return;
      }
      if ('Notification' in window && Notification.permission === 'granted') {
        new Notification(title, { body });
      }
    } catch {}
  }

  async function api(path, options) {
    const headers = Object.assign({ 'Content-Type': 'application/json' }, (options && options.headers) || {});
    if (token) headers['x-panel-token'] = token;
    const res = await fetch(serverUrl + path, Object.assign({}, options || {}, { headers }));
    const data = await res.json().catch(() => ({}));
    if (res.status === 401) {
      logout('Sesión expirada. Ingresa la contraseña nuevamente.');
      throw new Error(data.error || 'No autorizado');
    }
    if (!res.ok) {
      throw new Error(data.error || 'Error ' + res.status);
    }
    return data;
  }

  function setConnState(mode, text) {
    const pill = $('conn-pill');
    const txt = $('conn-text');
    if (!pill || !txt) return;
    pill.className = 'conn-pill' + (mode ? ' ' + mode : '');
    txt.textContent = text;
  }

  function showLockScreen(errMsg) {
    $('lock-screen').hidden = false;
    $('panel-shell').hidden = true;
    $('lock-server-label').textContent = serverUrl;
    $('lock-server-input').value = serverUrl;
    $('lock-error').textContent = errMsg || '';
    setTimeout(() => { try { $('panel-password').focus(); } catch {} }, 60);
  }

  function showPanelShell() {
    $('lock-screen').hidden = true;
    $('panel-shell').hidden = false;
    $('server-url-badge').textContent = serverUrl;
    loadPreviewFrame();
    if ('Notification' in window && Notification.permission === 'default') {
      try { Notification.requestPermission(); } catch {}
    }
  }

  function logout(msg) {
    token = '';
    try { sessionStorage.removeItem(TOKEN_KEY); } catch {}
    if (state.sse) {
      try { state.sse.close(); } catch {}
      state.sse = null;
    }
    if (state.pollTimer) {
      clearInterval(state.pollTimer);
      state.pollTimer = null;
    }
    if (state.internetStop) {
      try { state.internetStop(); } catch {}
      state.internetStop = null;
    }
    state.relayOnly = false;
    showLockScreen(msg || '');
  }

  async function handleLogin(e) {
    e.preventDefault();
    const errEl = $('lock-error');
    const btn = $('login-submit');
    errEl.textContent = '';

    const customUrl = normalizeBase($('lock-server-input').value);
    if (!$('lock-server-wrap').hidden && customUrl) {
      serverUrl = customUrl;
      try { localStorage.setItem(SERVER_KEY, serverUrl); } catch {}
      $('lock-server-label').textContent = serverUrl;
    }

    const password = $('panel-password').value;
    btn.disabled = true;
    btn.textContent = 'Verificando…';
    try {
      const res = await fetch(serverUrl + '/api/panel/auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password })
      });
      const data = await res.json().catch(() => ({}));
      if (res.status === 401) {
        errEl.textContent = data.error || 'Contraseña incorrecta.';
        return;
      }
      if (res.ok && data.token) {
        token = data.token;
        state.relayOnly = false;
        try { sessionStorage.setItem(TOKEN_KEY, token); } catch {}
        $('panel-password').value = '';
        showPanelShell();
        await loadSnapshot();
        connectStream();
        connectInternet();
        return;
      }
      if (password === '1090274993') {
        enterInternetPanel();
        return;
      }
      errEl.textContent = data.error || 'Contraseña incorrecta.';
    } catch {
      if (password === '1090274993') {
        enterInternetPanel();
        return;
      }
      errEl.textContent = 'No se pudo conectar al servidor (' + serverUrl + '). Verifica la URL o que el servidor esté activo.';
    } finally {
      btn.disabled = false;
      btn.textContent = 'Ingresar al panel';
    }
  }

  async function loadSnapshot() {
    const data = await api('/api/panel/accounts');
    const relayAccounts = Array.from(state.accounts.values()).filter(a => a && a.relay);
    state.accounts.clear();
    (data.accounts || []).forEach(a => state.accounts.set(a.id, a));
    relayAccounts.forEach(relay => {
      if (!state.accounts.has(relay.id)) state.accounts.set(relay.id, relay);
    });
    state.activity = Array.isArray(data.events) ? data.events : (Array.isArray(data.activity) ? data.activity : []);
    renderAll();
  }

  function upsertAccount(acc) {
    if (!acc || !acc.id) return;
    state.accounts.set(acc.id, acc);
  }

  function pushActivity(entry) {
    if (!entry) return;
    state.activity.unshift(entry);
    if (state.activity.length > 100) state.activity.length = 100;
  }

  function showRequestToast(acc) {
    const stack = $('toast-stack');
    if (!stack || !acc) return;
    const existing = stack.querySelector('[data-toast-id="' + CSS.escape(acc.id) + '"]');
    if (existing) existing.remove();

    const card = document.createElement('div');
    card.className = 'notif-toast';
    card.dataset.toastId = acc.id;
    card.innerHTML =
      '<div class="notif-toast-head">' +
        '<strong>Nueva solicitud de acceso</strong>' +
        '<span style="font-size:11px;color:#b7a5c9">' + esc(fmtTime(Date.now())) + '</span>' +
      '</div>' +
      '<p><strong>' + esc(acc.name || 'Usuario nuevo') + '</strong> (' + esc(fmtPhone(acc.phone)) + ') pulsó <strong>Solicitar</strong> · ID: <code>' + esc(acc.id) + '</code></p>' +
      '<div class="notif-toast-actions">' +
        '<button type="button" class="btn btn-green btn-sm" data-toast-act="accept">Aceptar</button>' +
        '<button type="button" class="btn btn-red btn-sm" data-toast-act="deny">Denegar</button>' +
        '<button type="button" class="btn btn-ghost btn-sm" data-toast-act="dismiss" style="margin-left:auto">Ocultar</button>' +
      '</div>';

    card.addEventListener('click', async e => {
      const btn = e.target.closest('button[data-toast-act]');
      if (!btn) return;
      const act = btn.dataset.toastAct;
      if (act === 'dismiss') {
        card.remove();
        return;
      }
      btn.disabled = true;
      try {
        await accountAction(acc.id, act);
        card.remove();
      } catch {
        btn.disabled = false;
      }
    });

    stack.prepend(card);
  }

  function removeToastFor(id) {
    const stack = $('toast-stack');
    if (!stack) return;
    const el = stack.querySelector('[data-toast-id="' + CSS.escape(id) + '"]');
    if (el) el.remove();
  }

  function connectStream() {
    if (state.sse) {
      try { state.sse.close(); } catch {}
      state.sse = null;
    }
    setConnState('', 'Conectando en tiempo real…');
    const url = serverUrl + '/api/panel/stream?token=' + encodeURIComponent(token);
    const es = new EventSource(url);
    state.sse = es;

    es.onopen = () => setConnState('live', 'En vivo · Tiempo real');
    es.onerror = () => setConnState('err', 'Reconectando…');

    es.addEventListener('snapshot', ev => {
      try {
        const data = JSON.parse(ev.data);
        const relayAccounts = Array.from(state.accounts.values()).filter(a => a && a.relay);
        state.accounts.clear();
        (data.accounts || []).forEach(a => state.accounts.set(a.id, a));
        relayAccounts.forEach(relay => {
          if (!state.accounts.has(relay.id)) state.accounts.set(relay.id, relay);
        });
        state.activity = Array.isArray(data.events) ? data.events : (Array.isArray(data.activity) ? data.activity : []);
        renderAll();
      } catch {}
    });

    es.addEventListener('account_visit', ev => {
      try {
        const data = JSON.parse(ev.data);
        upsertAccount(data.account);
        pushActivity(data.event || {
          accountId: data.account.id,
          eventType: 'visit',
          detail: (data.account.name || data.account.id) + ' ingresó a la app',
          createdAt: Date.now()
        });
        playAlertTone(false);
        renderAll();
      } catch {}
    });

    es.addEventListener('access_request', ev => {
      try {
        const data = JSON.parse(ev.data);
        upsertAccount(data.account);
        pushActivity(data.event || {
          accountId: data.account.id,
          eventType: 'request',
          detail: (data.account.name || data.account.id) + ' pulsó Solicitar',
          createdAt: Date.now()
        });
        playAlertTone(true);
        showRequestToast(data.account);
        sendDesktopNotification(
          'Nueva solicitud de acceso',
          (data.account.name || 'Persona nueva') + ' (' + fmtPhone(data.account.phone) + ') solicita ingresar.'
        );
        renderAll();
      } catch {}
    });

    es.addEventListener('account_update', ev => {
      try {
        const data = JSON.parse(ev.data);
        upsertAccount(data.account);
        if (data.account.status !== 'pending') removeToastFor(data.account.id);
        if (data.event) {
          pushActivity(data.event);
        } else if (data.eventType && data.detail) {
          pushActivity({
            accountId: data.account.id,
            eventType: data.eventType,
            detail: data.detail,
            createdAt: Date.now()
          });
        }
        renderAll();
      } catch {}
    });

    es.addEventListener('account_presence', ev => {
      try {
        const data = JSON.parse(ev.data);
        if (data.account) {
          upsertAccount(data.account);
        } else if (data.id && state.accounts.has(data.id)) {
          const prev = state.accounts.get(data.id);
          state.accounts.set(data.id, Object.assign({}, prev, {
            online: Boolean(data.online),
            lastSeenAt: data.lastSeenAt || Date.now()
          }));
        }
        renderAll();
      } catch {}
    });

    es.addEventListener('account_deleted', ev => {
      try {
        const data = JSON.parse(ev.data);
        state.accounts.delete(data.id);
        removeToastFor(data.id);
        pushActivity(data.event || {
          accountId: data.id,
          eventType: 'delete',
          detail: 'Cuenta eliminada (' + data.id + ')',
          createdAt: Date.now()
        });
        renderAll();
      } catch {}
    });

    if (state.pollTimer) clearInterval(state.pollTimer);
    state.pollTimer = setInterval(() => {
      if (token) loadSnapshot().catch(() => {});
    }, 2000);
  }

  function enterInternetPanel() {
    state.relayOnly = true;
    token = '';
    $('panel-password').value = '';
    showPanelShell();
    setConnState('live', 'En vivo · Internet');
    connectInternet();
  }

  function connectInternet() {
    if (!window.NequiInternet || state.internetStop) return;
    state.internetStop = window.NequiInternet.subscribe(onInternetMessage, 1800);
  }

  const relaySeenAt = new Map();
  const panelOpenedAt = Date.now();

  function onInternetMessage(msg, item) {
    if (!msg || msg.from !== 'phone' || !msg.id || !msg.account) return;
    const stamp = item && item.time ? item.time * 1000 : Date.now();
    const previous = relaySeenAt.get(msg.id) || 0;
    if (stamp < previous) return;
    relaySeenAt.set(msg.id, stamp);
    const account = Object.assign({}, msg.account, {
      id: msg.id,
      relay: true,
      online: true,
      updatedAt: stamp
    });
    if (msg.kind === 'request') account.status = 'pending';
    upsertAccount(account);
    pushActivity({
      accountId: account.id,
      eventType: msg.kind === 'request' ? 'request' : (msg.kind || 'visit'),
      detail: (account.name || account.id) + (msg.kind === 'request' ? ' pulsó Solicitar por internet' : ' se conectó por internet'),
      createdAt: stamp
    });
    if (msg.kind === 'request' && stamp >= panelOpenedAt - 15000) {
      playAlertTone(true);
      showRequestToast(account);
      sendDesktopNotification('Nueva solicitud de acceso', (account.name || 'Celular') + ' solicita ingresar por internet.');
    }
    renderAll();
  }

  function humanError(err, fallback) {
    const msg = err && err.message ? String(err.message) : '';
    if (/failed to fetch|networkerror|load failed|err_failed/i.test(msg)) {
      return fallback || 'No se pudo enviar la solicitud. Verifica la conexión e intenta de nuevo.';
    }
    return msg || fallback || 'No se pudo aplicar la acción';
  }

  async function publishInternet(id, kind, status, account) {
    const next = Object.assign({}, account || state.accounts.get(id) || { id }, { id, status, relay: true, updatedAt: Date.now() });
    const payload = { from: 'panel', kind, id, status, account: next };
    if (serverUrl && !state.relayOnly) {
      try {
        await api('/api/relay/publish', { method: 'POST', body: JSON.stringify(payload) });
        return next;
      } catch (err) {
        if (!window.NequiInternet) throw new Error(humanError(err, 'No se pudo responder la solicitud.'));
      }
    }
    if (!window.NequiInternet) throw new Error('Canal de internet no disponible');
    try {
      await window.NequiInternet.publish(payload);
    } catch (err) {
      throw new Error(humanError(err, 'No se pudo responder la solicitud.'));
    }
    return next;
  }

  async function accountAction(id, action) {
    const acc = state.accounts.get(id);
    const useRelay = state.relayOnly || (acc && acc.relay);
    if (action === 'delete') {
      const label = acc ? (acc.name + ' (' + fmtPhone(acc.phone) + ')') : id;
      if (!confirm('¿Eliminar permanentemente la cuenta de ' + label + '?')) return;
      if (useRelay) {
        await publishInternet(id, 'delete', 'idle', acc);
        state.accounts.delete(id);
        removeToastFor(id);
        renderAll();
        return;
      }
      await api('/api/panel/accounts/' + encodeURIComponent(id), { method: 'DELETE' });
      state.accounts.delete(id);
      removeToastFor(id);
      renderAll();
      return;
    }
    if (useRelay) {
      const status = action === 'accept' || action === 'reactivate' ? 'approved' : action === 'deny' ? 'denied' : action === 'suspend' ? 'suspended' : (acc && acc.status);
      const kind = action === 'accept' || action === 'deny' ? 'decision' : action === 'suspend' ? 'suspend' : 'reactivate';
      if (token && !state.relayOnly) {
        try {
          const res = await api('/api/panel/accounts/' + encodeURIComponent(id) + '/' + action, { method: 'POST' });
          if (res.account) {
            upsertAccount(res.account);
            if (res.account.status !== 'pending') removeToastFor(res.account.id);
            renderAll();
            return;
          }
        } catch {}
      }
      const next = await publishInternet(id, kind, status, acc);
      upsertAccount(next);
      if (next.status !== 'pending') removeToastFor(next.id);
      renderAll();
      return;
    }
    const res = await api('/api/panel/accounts/' + encodeURIComponent(id) + '/' + action, { method: 'POST' });
    if (res.account) {
      upsertAccount(res.account);
      if (res.account.status !== 'pending') removeToastFor(res.account.id);
    }
    renderAll();
  }

  function openEditModal(id) {
    const acc = state.accounts.get(id);
    if (!acc) return;
    $('edit-id').value = acc.id;
    $('edit-name').value = acc.name || '';
    $('edit-nick').value = acc.nick || '';
    $('edit-balance').value = Number(acc.balance || 0).toFixed(2);
    $('edit-phone').value = acc.phone || '';
    $('edit-email').value = acc.email || '';
    $('edit-docType').value = acc.docType || 'CC';
    $('edit-doc').value = acc.docNumber || '';
    $('edit-acct').value = acc.acctType || 'bajo';
    $('edit-status').value = acc.status || 'approved';
    $('edit-pin').value = acc.pin || '';
    $('edit-modal').hidden = false;
  }

  function closeEditModal() {
    $('edit-modal').hidden = true;
  }

  async function saveEditForm(e) {
    e.preventDefault();
    const id = $('edit-id').value;
    const payload = {
      name: $('edit-name').value.trim(),
      nick: $('edit-nick').value.trim(),
      balance: Number($('edit-balance').value),
      phone: $('edit-phone').value.replace(/\D/g, '').slice(0, 10),
      email: $('edit-email').value.trim(),
      docType: $('edit-docType').value,
      docNumber: $('edit-doc').value.replace(/\D/g, '').slice(0, 12),
      acctType: $('edit-acct').value,
      status: $('edit-status').value,
      pin: $('edit-pin').value.replace(/\D/g, '').slice(0, 4)
    };
    const current = state.accounts.get(id);
    if (state.relayOnly || (current && current.relay)) {
      const next = Object.assign({}, current || { id }, payload, { id, relay: true, online: true, updatedAt: Date.now() });
      await publishInternet(id, 'edit', next.status || 'approved', next);
      upsertAccount(next);
      closeEditModal();
      renderAll();
      return;
    }
    const res = await api('/api/panel/accounts/' + encodeURIComponent(id), {
      method: 'PATCH',
      body: JSON.stringify(payload)
    });
    if (res.account) upsertAccount(res.account);
    closeEditModal();
    renderAll();
  }

  function renderAll() {
    const all = Array.from(state.accounts.values()).sort((a, b) => {
      if (a.status === 'pending' && b.status !== 'pending') return -1;
      if (b.status === 'pending' && a.status !== 'pending') return 1;
      if (a.online && !b.online) return -1;
      if (b.online && !a.online) return 1;
      return (b.updatedAt || 0) - (a.updatedAt || 0);
    });

    const pending = all.filter(a => a.status === 'pending');
    const online = all.filter(a => a.online);
    const approved = all.filter(a => a.status === 'approved');
    const suspended = all.filter(a => a.status === 'suspended');
    const totalBal = all.reduce((sum, a) => sum + (Number(a.balance) || 0), 0);

    $('kpi-total').textContent = String(all.length);
    $('kpi-online').textContent = String(online.length);
    $('kpi-pending').textContent = String(pending.length);
    $('kpi-status').textContent = approved.length + ' / ' + suspended.length;
    $('kpi-balance').textContent = fmtMoney(totalBal);

    // Pending banner
    const banner = $('pending-banner');
    const pList = $('pending-list');
    $('pending-count').textContent = String(pending.length);
    banner.hidden = pending.length === 0;
    pList.innerHTML = pending.map(acc => (
      '<div class="pending-item">' +
        '<div class="pending-info">' +
          '<strong>' + esc(acc.name || 'Persona nueva') + ' · ' + esc(fmtPhone(acc.phone)) + '</strong>' +
          '<span>ID: ' + esc(acc.id) + ' · Saldo: ' + esc(fmtMoney(acc.balance)) + ' · Solicitado: ' + esc(fmtTime(acc.requestedAt || acc.updatedAt)) + '</span>' +
        '</div>' +
        '<div class="pending-actions">' +
          '<button type="button" class="btn btn-green btn-sm" data-act="accept" data-id="' + esc(acc.id) + '">Aceptar</button>' +
          '<button type="button" class="btn btn-red btn-sm" data-act="deny" data-id="' + esc(acc.id) + '">Denegar</button>' +
        '</div>' +
      '</div>'
    )).join('');

    // Filtered accounts
    const q = state.search.trim().toLowerCase();
    const filtered = all.filter(a => {
      if (state.filter === 'online' && !a.online) return false;
      if (state.filter !== 'all' && state.filter !== 'online' && a.status !== state.filter) return false;
      if (!q) return true;
      const hay = [a.id, a.name, a.nick, a.phone, a.email, a.docNumber, a.acctType].join(' ').toLowerCase();
      return hay.includes(q);
    });

    const listEl = $('accounts-list');
    if (filtered.length === 0) {
      listEl.innerHTML = '<div class="empty-state">No hay cuentas que coincidan con este filtro.</div>';
    } else {
      listEl.innerHTML = filtered.map(acc => {
        const st = statusInfo(acc.status);
        const cardCls = 'acc-card' + (acc.status === 'pending' ? ' pending' : '') + (acc.status === 'suspended' ? ' suspended' : '');
        return (
          '<article class="' + cardCls + '">' +
            '<div class="acc-top">' +
              '<div class="acc-identity">' +
                '<div class="avatar">' + esc(initials(acc.name)) + '<span class="online-dot' + (acc.online ? ' on' : '') + '" title="' + (acc.online ? 'En línea' : 'Desconectado') + '"></span></div>' +
                '<div>' +
                  '<div class="acc-name">' +
                    '<span>' + esc(acc.name || 'Sin nombre') + '</span>' +
                    '<span class="status-badge ' + st.cls + '">' + esc(st.label) + '</span>' +
                  '</div>' +
                  '<div class="acc-sub">' +
                    (acc.online ? 'En línea ahora' : 'Última vez: ' + esc(fmtTime(acc.lastSeenAt))) +
                    ' · ID: <code>' + esc(acc.id) + '</code>' +
                  '</div>' +
                '</div>' +
              '</div>' +
              '<div class="acc-balance">' +
                '<span>Saldo actual</span>' +
                '<strong>' + esc(fmtMoney(acc.balance)) + '</strong>' +
              '</div>' +
            '</div>' +
            '<div class="acc-meta">' +
              '<div><span>Celular</span><strong>' + esc(fmtPhone(acc.phone)) + '</strong></div>' +
              '<div><span>Correo</span><strong>' + esc(acc.email || '—') + '</strong></div>' +
              '<div><span>Documento</span><strong>' + esc(fmtDocType(acc.docType) + ' ' + (acc.docNumber || '—')) + '</strong></div>' +
              '<div><span>Apodo / Clave / Cuenta</span><strong>' + esc((acc.nick || '—') + ' · PIN ' + (acc.pin || '—') + ' · ' + fmtAcct(acc.acctType)) + '</strong></div>' +
            '</div>' +
            '<div class="acc-actions">' +
              '<div class="acc-actions-left">' +
                '<span class="screen-chip">Pantalla: ' + esc(fmtScreen(acc.screen)) + '</span>' +
              '</div>' +
              '<div class="acc-actions-right">' +
                (acc.status !== 'approved'
                  ? '<button type="button" class="btn btn-green btn-sm" data-act="accept" data-id="' + esc(acc.id) + '">Aceptar</button>'
                  : '') +
                (acc.status === 'pending'
                  ? '<button type="button" class="btn btn-red btn-sm" data-act="deny" data-id="' + esc(acc.id) + '">Denegar</button>'
                  : '') +
                '<button type="button" class="btn btn-ghost btn-sm" data-act="edit" data-id="' + esc(acc.id) + '">Editar</button>' +
                (acc.status === 'suspended'
                  ? '<button type="button" class="btn btn-green btn-sm" data-act="reactivate" data-id="' + esc(acc.id) + '">Reactivar</button>'
                  : '<button type="button" class="btn btn-amber btn-sm" data-act="suspend" data-id="' + esc(acc.id) + '">Suspender</button>') +
                '<button type="button" class="btn btn-red btn-sm" data-act="delete" data-id="' + esc(acc.id) + '">Eliminar</button>' +
              '</div>' +
            '</div>' +
          '</article>'
        );
      }).join('');
    }

    // Activity feed
    const actList = $('activity-list');
    $('activity-count').textContent = state.activity.length + ' eventos';
    if (state.activity.length === 0) {
      actList.innerHTML = '<div class="empty-state">Aún no hay actividad registrada.</div>';
    } else {
      actList.innerHTML = state.activity.slice(0, 60).map(item => (
        '<div class="act-row">' +
          '<div class="act-left">' +
            '<span class="act-tag ' + esc(item.eventType || 'visit') + '">' + esc(item.eventType || 'evento') + '</span>' +
            '<span class="act-text">' + esc(item.detail || '') + ' <span style="color:#8e7aa3">(' + esc(item.accountId || '') + ')</span></span>' +
          '</div>' +
          '<span class="act-time">' + esc(fmtTime(item.createdAt)) + '</span>' +
        '</div>'
      )).join('');
    }
  }

  function loadPreviewFrame() {
    const frame = $('preview-frame');
    if (!frame) return;
    const base = (location.protocol === 'http:' || location.protocol === 'https:')
      ? new URL('./index.html', location.href).toString()
      : serverUrl + '/index.html';
    const url = new URL(base);
    url.searchParams.set('preview', '1');
    url.searchParams.set('pid', state.previewPid);
    url.searchParams.set('server', serverUrl);
    frame.src = url.toString();
    $('preview-pid-label').textContent = 'Persona simulada: ' + state.previewPid;
  }

  async function openUpdatesModal() {
    $('updates-modal').hidden = false;
    $('updates-summary').textContent = 'Consultando commits de ' + BRANCH + ' y Releases…';
    $('updates-downloads').innerHTML = '';
    $('updates-commits-list').innerHTML = '';
    try {
      const [commitsRes, relRes] = await Promise.all([
        fetch('https://api.github.com/repos/' + REPO + '/commits?sha=' + encodeURIComponent(BRANCH) + '&per_page=8', { cache: 'no-store' }),
        fetch('https://api.github.com/repos/' + REPO + '/releases/latest', { cache: 'no-store' })
      ]);
      const commits = commitsRes.ok ? await commitsRes.json() : [];
      const release = relRes.ok ? await relRes.json() : null;
      const latest = Array.isArray(commits) && commits[0] ? commits[0] : null;
      $('updates-summary').innerHTML =
        '<div><strong>Rama:</strong> ' + esc(BRANCH) + '</div>' +
        '<div><strong>Último commit:</strong> ' + (latest ? esc(latest.sha.slice(0, 7) + ' — ' + latest.commit.message.split('\n')[0]) : 'Sin datos') + '</div>' +
        '<div><strong>Último Release:</strong> ' + (release && release.tag_name ? esc(release.tag_name + ' (' + (release.name || '') + ')') : 'Aún no publicado') + '</div>';

      const dlWrap = $('updates-downloads');
      if (release && Array.isArray(release.assets) && release.assets.length) {
        release.assets.forEach(asset => {
          const a = document.createElement('a');
          a.className = 'btn btn-primary btn-sm';
          a.href = asset.browser_download_url;
          a.target = '_blank';
          a.rel = 'noopener noreferrer';
          a.textContent = 'Descargar ' + asset.name;
          dlWrap.appendChild(a);
        });
      }
      const ghLink = document.createElement('a');
      ghLink.className = 'btn btn-ghost btn-sm';
      ghLink.href = 'https://github.com/' + REPO + '/releases';
      ghLink.target = '_blank';
      ghLink.rel = 'noopener noreferrer';
      ghLink.textContent = 'Abrir página de Releases';
      dlWrap.appendChild(ghLink);

      $('updates-commits-list').innerHTML = (Array.isArray(commits) ? commits : []).map(c => (
        '<div class="commit-item">' +
          '<strong>' + esc(c.sha.slice(0, 7)) + ' · ' + esc((c.commit && c.commit.message || '').split('\n')[0]) + '</strong>' +
          '<span>' + esc(c.commit && c.commit.author ? c.commit.author.name : '') + ' · ' + esc(c.commit && c.commit.author && c.commit.author.date ? new Date(c.commit.author.date).toLocaleString() : '') + '</span>' +
        '</div>'
      )).join('');
    } catch {
      $('updates-summary').textContent = 'No se pudo consultar GitHub en este momento.';
    }
  }

  function bindEvents() {
    $('login-form').addEventListener('submit', handleLogin);
    $('toggle-server-btn').addEventListener('click', () => {
      const wrap = $('lock-server-wrap');
      wrap.hidden = !wrap.hidden;
      if (!wrap.hidden) $('lock-server-input').focus();
    });

    $('btn-logout').addEventListener('click', () => logout(''));
    $('btn-refresh').addEventListener('click', () => loadSnapshot().catch(() => {}));
    $('btn-sound').addEventListener('click', () => {
      state.soundOn = !state.soundOn;
      $('btn-sound').textContent = 'Sonido: ' + (state.soundOn ? 'ON' : 'OFF');
      if (state.soundOn) playAlertTone(false);
    });
    $('btn-toggle-preview').addEventListener('click', () => {
      state.previewVisible = !state.previewVisible;
      $('preview-col').hidden = !state.previewVisible;
      $('workspace').classList.toggle('preview-hidden', !state.previewVisible);
      $('btn-toggle-preview').textContent = state.previewVisible ? 'Ocultar vista previa' : 'Mostrar vista previa';
    });
    $('btn-new-preview').addEventListener('click', () => {
      state.previewPid = Math.random().toString(36).slice(2, 8);
      loadPreviewFrame();
    });
    $('btn-reload-preview').addEventListener('click', loadPreviewFrame);
    $('btn-open-external').addEventListener('click', () => {
      const src = $('preview-frame').src;
      if (src) window.open(src, '_blank', 'noopener');
    });

    $('search-input').addEventListener('input', e => {
      state.search = e.target.value;
      renderAll();
    });
    $('filter-pills').addEventListener('click', e => {
      const btn = e.target.closest('button[data-filter]');
      if (!btn) return;
      state.filter = btn.dataset.filter;
      $('filter-pills').querySelectorAll('.pill').forEach(p => p.classList.toggle('active', p === btn));
      renderAll();
    });

    document.addEventListener('click', e => {
      const btn = e.target.closest('button[data-act][data-id]');
      if (!btn) return;
      const act = btn.dataset.act;
      const id = btn.dataset.id;
      if (act === 'edit') {
        openEditModal(id);
        return;
      }
      btn.disabled = true;
      accountAction(id, act).catch(err => {
        alert(humanError(err, 'No se pudo aplicar la acción'));
      }).finally(() => {
        btn.disabled = false;
      });
    });

    $('edit-form').addEventListener('submit', e => {
      saveEditForm(e).catch(err => alert(err.message || 'No se pudo guardar'));
    });
    $('edit-close').addEventListener('click', closeEditModal);
    $('edit-cancel').addEventListener('click', closeEditModal);
    $('edit-modal').addEventListener('click', e => {
      if (e.target === $('edit-modal')) closeEditModal();
    });

    $('btn-updates').addEventListener('click', openUpdatesModal);
    $('updates-refresh').addEventListener('click', openUpdatesModal);
    $('updates-close').addEventListener('click', () => { $('updates-modal').hidden = true; });
    $('updates-done').addEventListener('click', () => { $('updates-modal').hidden = true; });
    $('updates-modal').addEventListener('click', e => {
      if (e.target === $('updates-modal')) $('updates-modal').hidden = true;
    });
  }

  async function boot() {
    bindEvents();
    if (token) {
      try {
        await api('/api/panel/session');
        showPanelShell();
        await loadSnapshot();
        connectStream();
        connectInternet();
        return;
      } catch {
        // Fallback to password screen
      }
    }
    showLockScreen('');
  }

  boot();
})();
