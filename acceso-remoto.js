// Control de acceso ("Solicitar") y sincronización en tiempo real con el panel.
(() => {
  const DEFAULT_CLOUD_SERVER = 'https://nekisss.onrender.com';
  const OLD_CLOUD_SERVER = 'https://nequi-ys45.onrender.com';
  const params = new URLSearchParams(location.search);
  const isPreview = params.get('preview') === '1';
  const previewId = params.get('pid') || '';

  const SERVER_KEY = 'nequi_panel_server_url';
  const DEVICE_KEY = 'nequi_device_id';
  const LAST_SERVER_SYNC_KEY = 'nequi_last_server_sync_at';
  const GATE_KEY = 'nequi_gate_approved';

  // Login persistente: una vez aprobado el acceso, se recuerda en este dispositivo
  // para no volver a pedir "Solicitar" en cada apertura. Solo una acción explícita
  // del panel (denegar, suspender o eliminar) vuelve a mostrar la solicitud.
  function readApproved() {
    if (isPreview) return false;
    try { return localStorage.getItem(GATE_KEY) === '1'; } catch { return false; }
  }
  function writeApproved(on) {
    if (isPreview) return;
    try {
      if (on) localStorage.setItem(GATE_KEY, '1');
      else localStorage.removeItem(GATE_KEY);
    } catch {}
  }

  function resolveServerUrl() {
    const fromQuery = params.get('server');
    if (fromQuery && /^https?:\/\//i.test(fromQuery)) {
      return fromQuery.replace(/\/+$/, '');
    }
    try {
      const saved = localStorage.getItem(SERVER_KEY);
      if (saved && /^https?:\/\//i.test(saved)) {
        const clean = saved.replace(/\/+$/, '');
        if (clean === OLD_CLOUD_SERVER) {
          localStorage.setItem(SERVER_KEY, DEFAULT_CLOUD_SERVER);
          return DEFAULT_CLOUD_SERVER;
        }
        return clean;
      }
    } catch {}
    if (typeof window.NEQUI_SERVER_URL === 'string' && /^https?:\/\//i.test(window.NEQUI_SERVER_URL)) {
      return window.NEQUI_SERVER_URL.replace(/\/+$/, '');
    }
    const host = location.hostname;
    const isInstalledApp =
      location.protocol === 'file:' ||
      location.protocol === 'capacitor:' ||
      host === 'localhost' ||
      host === '127.0.0.1' ||
      /\.github\.io$/i.test(host);
    if (!isInstalledApp && /^https?:$/i.test(location.protocol)) {
      return location.origin;
    }
    return DEFAULT_CLOUD_SERVER;
  }

  let serverUrl = resolveServerUrl();

  function makeId() {
    if (crypto && typeof crypto.randomUUID === 'function') {
      return 'dev-' + crypto.randomUUID().slice(0, 12);
    }
    return 'dev-' + Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
  }

  function getDeviceId() {
    if (isPreview) {
      if (previewId) return 'prev-' + previewId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 32);
      try {
        let id = sessionStorage.getItem(DEVICE_KEY);
        if (!id) {
          id = 'prev-' + makeId().slice(4);
          sessionStorage.setItem(DEVICE_KEY, id);
        }
        return id;
      } catch {
        return 'prev-' + makeId().slice(4);
      }
    }
    try {
      let id = localStorage.getItem(DEVICE_KEY);
      if (!id) {
        id = makeId();
        localStorage.setItem(DEVICE_KEY, id);
      }
      return id;
    } catch {
      return makeId();
    }
  }

  const deviceId = getDeviceId();

  function detectDeviceInfo() {
    const ua = navigator.userAgent || '';
    const prefix = isPreview ? 'Vista previa PC · ' : '';
    if (/Android/i.test(ua)) {
      const m = ua.match(/Android\s([\d.]+)(?:;\s([^;)]+))?/i);
      const model = m && m[2] ? m[2].trim() : 'Android';
      return prefix + model + (m && m[1] ? ' (Android ' + m[1] + ')' : '');
    }
    if (/iPhone|iPad|iPod/i.test(ua)) return prefix + 'iOS (' + (/iPad/i.test(ua) ? 'iPad' : 'iPhone') + ')';
    if (/Windows/i.test(ua)) return prefix + 'Windows';
    if (/Mac OS X/i.test(ua)) return prefix + 'macOS';
    if (/Linux/i.test(ua)) return prefix + 'Linux';
    return prefix + 'Dispositivo web';
  }

  const deviceInfo = detectDeviceInfo();
  const $ = id => document.getElementById(id);

  let currentStatus = 'idle'; // idle | pending | approved | denied | suspended
  let eventSource = null;
  let reconnectTimer = null;
  let pollTimer = null;
  let syncTimer = null;
  let pendingSyncPayload = null;
  let hasEnteredLogin = false;
  let relayMode = false;
  let relayStarted = false;

  if (readApproved()) currentStatus = 'approved';
  window.__nequiGateApproved = currentStatus === 'approved';
  window.__nequiServerUrl = () => serverUrl;
  window.__nequiDeviceId = deviceId;

  function getAppSnapshot() {
    const app = window.__nequiApp;
    if (app && typeof app.getState === 'function') return app.getState();
    let profile = {};
    let balance = 0;
    try { profile = JSON.parse(localStorage.getItem('nequi_profile') || '{}') || {}; } catch {}
    try { balance = parseFloat(localStorage.getItem('nequi_balance') || '0') || 0; } catch {}
    return { screen: 'solicitar', profile, balance, movementsCount: 0 };
  }

  function applyServerAccountData(account) {
    if (!account) return;
    if (account.serverEditedAt) {
      let lastSync = 0;
      try { lastSync = Number(localStorage.getItem(LAST_SERVER_SYNC_KEY) || '0') || 0; } catch {}
      if (account.serverEditedAt >= lastSync) {
        try { localStorage.setItem(LAST_SERVER_SYNC_KEY, String(account.serverEditedAt)); } catch {}
        if (window.__nequiApp && typeof window.__nequiApp.applyRemoteState === 'function') {
          window.__nequiApp.applyRemoteState(account);
        }
      }
    }
  }

  function renderGateUI(status, customMessage) {
    const btn = $('gate-request');
    const title = $('gate-title');
    const sub = $('gate-status');
    const badge = $('gate-conn');
    if (!btn || !title || !sub) return;

    btn.classList.remove('is-pending', 'is-denied', 'is-suspended');

    if (status === 'pending') {
      title.textContent = 'Solicitud enviada';
      sub.textContent = customMessage || 'Esperando aprobación desde el panel de control…';
      btn.textContent = 'Solicitando…';
      btn.disabled = true;
      btn.classList.add('is-pending');
      btn.hidden = false;
    } else if (status === 'denied') {
      title.textContent = 'Acceso a Nequi';
      sub.textContent = customMessage || 'Tu solicitud fue denegada. Puedes volver a solicitar.';
      btn.textContent = 'Solicitar';
      btn.disabled = false;
      btn.classList.add('is-denied');
      btn.hidden = false;
    } else if (status === 'suspended') {
      title.textContent = 'Cuenta suspendida';
      sub.textContent = customMessage || 'Tu cuenta ha sido suspendida desde el panel de administración.';
      btn.textContent = 'Cuenta suspendida';
      btn.disabled = true;
      btn.classList.add('is-suspended');
      btn.hidden = false;
    } else {
      title.textContent = 'Bienvenido a Nequi';
      sub.textContent = customMessage || 'Pulsa Solicitar para pedir autorización de ingreso.';
      btn.textContent = 'Solicitar';
      btn.disabled = false;
      btn.hidden = false;
    }

    if (badge) {
      badge.textContent = 'ID: ' + deviceId.slice(-6).toUpperCase();
    }
  }

  function handleStatusChange(nextStatus, account, customMessage) {
    const prevStatus = currentStatus;
    let status = nextStatus || 'idle';
    // Si ya se inició sesión antes, un estado "idle" (p. ej. el servidor aún no
    // tiene el registro al reabrir) no vuelve a pedir la solicitud: se mantiene aprobado.
    if (status === 'idle' && readApproved()) status = 'approved';
    currentStatus = status;
    window.__nequiGateApproved = currentStatus === 'approved';
    if (currentStatus === 'approved') writeApproved(true);
    else if (currentStatus === 'denied' || currentStatus === 'suspended') writeApproved(false);

    if (account) {
      applyServerAccountData(account);
    }

    const app = window.__nequiApp;
    const currentScreen = app && app.getCurrentScreen ? app.getCurrentScreen() : '';

    if (currentStatus === 'approved') {
      if (!hasEnteredLogin || currentScreen === 's-gate' || currentScreen === 's-video' || prevStatus !== 'approved') {
        hasEnteredLogin = true;
        if (app && typeof app.enterLogin === 'function') {
          app.enterLogin();
        }
      }
      return;
    }

    hasEnteredLogin = false;
    renderGateUI(currentStatus, customMessage);
    if (currentScreen !== 's-video' && app && typeof app.showGate === 'function') {
      app.showGate();
    }
  }

  async function api(path, options = {}) {
    const res = await fetch(serverUrl + path, {
      cache: 'no-store',
      headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
      ...options,
      signal: AbortSignal.timeout(10000),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw Object.assign(new Error(data.error || 'Error de conexión'), { status: res.status, data });
    return data;
  }

  async function sendHello() {
    const snap = getAppSnapshot();
    let lastServerSyncAt = 0;
    try { lastServerSyncAt = Number(localStorage.getItem(LAST_SERVER_SYNC_KEY) || '0') || 0; } catch {}
    try {
      const data = await api('/api/client/hello', {
        method: 'POST',
        body: JSON.stringify({
          id: deviceId,
          deviceInfo,
          isPreview,
          screen: snap.screen,
          profile: snap.profile,
          balance: snap.balance,
          lastServerSyncAt,
        }),
      });
      if (data.account) {
        handleStatusChange(data.account.status, data.account);
      }
      setConnectionIndicator(true);
    } catch {
      setConnectionIndicator(false);
    }
  }

  function accountFromSnap(status, extra) {
    const snap = getAppSnapshot();
    const profile = snap.profile || {};
    return {
      id: deviceId,
      status: status || 'idle',
      name: profile.name || 'Celular',
      nick: profile.nick || '',
      phone: profile.phone || '',
      email: profile.email || '',
      docType: profile.dt || profile.docType || 'CC',
      docNumber: profile.doc || profile.docNumber || '',
      acctType: profile.acct || profile.acctType || 'bajo',
      balance: Number(snap.balance) || 0,
      pin: (extra && extra.pin) || '',
      screen: (extra && extra.screen) || snap.screen || 's-gate',
      online: true,
      relay: true,
      deviceInfo
    };
  }

  function onInternetMessage(msg) {
    if (!msg || msg.from !== 'panel' || msg.id !== deviceId) return;
    const account = msg.account || { id: deviceId, status: msg.status };
    if (msg.kind === 'decision') {
      if (msg.status === 'approved') handleStatusChange('approved', account);
      else handleStatusChange('denied', account, 'Tu solicitud fue denegada. Puedes volver a solicitar.');
      return;
    }
    if (msg.kind === 'suspend') {
      handleStatusChange('suspended', account);
      return;
    }
    if (msg.kind === 'reactivate') {
      handleStatusChange('approved', account);
      return;
    }
    if (msg.kind === 'delete') {
      try { localStorage.removeItem(LAST_SERVER_SYNC_KEY); } catch {}
      writeApproved(false);
      handleStatusChange('idle', null, 'Tu cuenta fue eliminada desde el panel. Pulsa Solicitar para ingresar.');
      return;
    }
    if (msg.kind === 'edit' && msg.account) {
      applyServerAccountData(msg.account);
      if (msg.account.status && msg.account.status !== currentStatus) {
        handleStatusChange(msg.account.status, msg.account);
      }
    }
  }

  function ensureRelay() {
    if (relayStarted || !window.NequiInternet) return;
    relayStarted = true;
    window.NequiInternet.subscribe(onInternetMessage, 1800);
    setConnectionIndicator(true);
  }

  async function publishRelay(kind, status, extra) {
    if (!window.NequiInternet) throw new Error('Sin canal de internet');
    const account = accountFromSnap(status, extra);
    await window.NequiInternet.publish({
      from: 'phone',
      kind,
      id: deviceId,
      status,
      account
    });
    return account;
  }

  async function requestAccess() {
    const btn = $('gate-request');
    if (!btn || btn.disabled) return;
    currentStatus = 'pending';
    renderGateUI('pending', 'Enviando solicitud al panel…');
    if (relayMode) {
      try {
        ensureRelay();
        const account = await publishRelay('request', 'pending');
        handleStatusChange('pending', account, 'Solicitud enviada por internet. Esperando aprobación en el panel…');
        setConnectionIndicator(true);
      } catch {
        currentStatus = 'idle';
        renderGateUI('idle', 'No se pudo enviar la solicitud por internet. Verifica tu conexión e intenta de nuevo.');
        setConnectionIndicator(false);
      }
      return;
    }
    const snap = getAppSnapshot();
    try {
      const data = await api('/api/client/request', {
        method: 'POST',
        body: JSON.stringify({
          id: deviceId,
          deviceInfo,
          isPreview,
          profile: snap.profile,
          balance: snap.balance,
        }),
      });
      if (data.account) {
        handleStatusChange(data.account.status, data.account, 'Solicitud enviada. Esperando respuesta del panel…');
      }
      setConnectionIndicator(true);
    } catch (err) {
      if (err.status === 403 && err.data && err.data.account) {
        handleStatusChange('suspended', err.data.account);
      } else {
        currentStatus = 'idle';
        renderGateUI('idle', 'No se pudo conectar con el servidor. Verifica tu conexión e intenta de nuevo.');
        setConnectionIndicator(false);
      }
    }
  }

  function flushSync() {
    if (!pendingSyncPayload) return;
    const payload = pendingSyncPayload;
    pendingSyncPayload = null;
    if (relayMode) {
      if (!payload.eventType && !payload.pin) return;
      publishRelay('sync', currentStatus, payload).catch(() => {});
      return;
    }
    api('/api/client/sync', {
      method: 'POST',
      body: JSON.stringify(payload),
    }).then(data => {
      if (data.account && data.account.status !== currentStatus) {
        handleStatusChange(data.account.status, data.account);
      }
    }).catch(err => {
      if (err.status === 403) {
        handleStatusChange('suspended', err.data?.account);
      } else if (err.status === 404 && err.data?.deleted) {
        handleStatusChange('idle', null, 'Tu cuenta fue eliminada. Solicita acceso nuevamente.');
      }
    });
  }

  function scheduleSync(extra = {}) {
    const snap = getAppSnapshot();
    const prev = pendingSyncPayload || {};
    pendingSyncPayload = {
      ...prev,
      id: deviceId,
      screen: extra.screen || snap.screen,
      profile: snap.profile,
      balance: snap.balance,
      movementsCount: snap.movementsCount,
      ...extra,
      pin: extra.pin || prev.pin || undefined,
      eventType: extra.eventType || prev.eventType || undefined,
      detail: extra.detail || prev.detail || undefined,
    };
    clearTimeout(syncTimer);
    syncTimer = setTimeout(flushSync, extra.immediate || prev.immediate ? 40 : 220);
  }

  function setConnectionIndicator(online) {
    const dot = $('gate-dot');
    if (dot) dot.classList.toggle('on', online);
  }

  function connectStream() {
    if (eventSource) {
      try { eventSource.close(); } catch {}
      eventSource = null;
    }
    clearTimeout(reconnectTimer);
    try {
      const es = new EventSource(serverUrl + '/api/client/stream?id=' + encodeURIComponent(deviceId));
      eventSource = es;
      es.onopen = () => setConnectionIndicator(true);
      es.addEventListener('state', ev => {
        try {
          const data = JSON.parse(ev.data);
          if (data.account) handleStatusChange(data.account.status, data.account);
        } catch {}
      });
      es.addEventListener('decision', ev => {
        try {
          const data = JSON.parse(ev.data);
          if (data.status === 'approved') {
            handleStatusChange('approved', data.account);
          } else if (data.status === 'denied') {
            handleStatusChange('denied', data.account, 'Tu solicitud fue denegada. Puedes volver a solicitar.');
          }
        } catch {}
      });
      es.addEventListener('sync_from_panel', ev => {
        try {
          const data = JSON.parse(ev.data);
          if (data.account) {
            applyServerAccountData(data.account);
            if (data.account.status !== currentStatus) {
              handleStatusChange(data.account.status, data.account);
            }
          }
        } catch {}
      });
      es.addEventListener('suspended', ev => {
        try {
          const data = JSON.parse(ev.data);
          handleStatusChange('suspended', data.account);
        } catch {}
      });
      es.addEventListener('reactivated', ev => {
        try {
          const data = JSON.parse(ev.data);
          handleStatusChange('approved', data.account);
        } catch {}
      });
      es.addEventListener('deleted', () => {
        try { localStorage.removeItem(LAST_SERVER_SYNC_KEY); } catch {}
        writeApproved(false);
        handleStatusChange('idle', null, 'Tu cuenta fue eliminada desde el panel. Pulsa Solicitar para ingresar.');
      });
      es.onerror = () => {
        setConnectionIndicator(false);
        try { es.close(); } catch {}
        eventSource = null;
        reconnectTimer = setTimeout(connectStream, 3500);
      };
    } catch {
      reconnectTimer = setTimeout(connectStream, 4000);
    }
  }

  async function pollState() {
    if (relayMode || document.hidden) return;
    try {
      const data = await api('/api/client/state?id=' + encodeURIComponent(deviceId));
      setConnectionIndicator(true);
      if (!data.exists) {
        // Con login recordado no se cierra la sesión por falta de registro en el servidor;
        // solo una eliminación explícita del panel (evento "deleted") la revierte.
        if (readApproved()) {
          if (currentStatus !== 'approved') handleStatusChange('approved', null);
          return;
        }
        if (currentStatus === 'approved' || currentStatus === 'suspended' || currentStatus === 'pending') {
          handleStatusChange('idle', null, 'Tu cuenta fue reiniciada desde el panel.');
        }
        return;
      }
      if (data.account) {
        applyServerAccountData(data.account);
        if (data.account.status !== currentStatus) {
          handleStatusChange(data.account.status, data.account);
        }
      }
    } catch {
      setConnectionIndicator(false);
    }
  }

  function setupServerConfig() {
    const toggle = $('gate-server-btn');
    const box = $('gate-server-box');
    const input = $('gate-server-input');
    const saveBtn = $('gate-server-save');
    if (!toggle || !box || !input || !saveBtn) return;
    input.value = serverUrl;
    toggle.addEventListener('click', () => {
      box.hidden = !box.hidden;
      if (!box.hidden) input.focus();
    });
    saveBtn.addEventListener('click', () => {
      const val = input.value.trim().replace(/\/+$/, '');
      if (!/^https?:\/\/.+/i.test(val)) return;
      serverUrl = val;
      try { localStorage.setItem(SERVER_KEY, val); } catch {}
      box.hidden = true;
      chooseTransport();
    });
  }

  window.addEventListener('nequi:sync', ev => {
    scheduleSync(ev.detail || {});
  });

  document.addEventListener('visibilitychange', () => {
    if (document.hidden || relayMode) return;
    pollState();
    if (!eventSource) connectStream();
  });

  function boot() {
    const btn = $('gate-request');
    if (btn) btn.addEventListener('click', requestAccess);
    setupServerConfig();
    renderGateUI(currentStatus);

    if (isPreview && window.__nequiApp && typeof window.__nequiApp.skipIntro === 'function') {
      window.__nequiApp.skipIntro();
    }

    chooseTransport();
    pollTimer = setInterval(pollState, 6000);
  }

  async function chooseTransport() {
    const live = window.NequiInternet ? await window.NequiInternet.serverIsLive(serverUrl) : false;
    relayMode = !live;
    if (relayMode) {
      ensureRelay();
      renderGateUI(currentStatus, 'Listo para enviar la solicitud por internet.');
      publishRelay('hello', currentStatus).catch(() => {});
      return;
    }
    sendHello().then(() => {
      connectStream();
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
