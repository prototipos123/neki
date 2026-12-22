// Actualizaciones desde commits de GitHub (version-ryan-castro) y GitHub Releases.
(() => {
  const REPO = 'prototipos123/neki';
  const BRANCH = 'version-ryan-castro';
  const AVISO_COMMIT = 'nequi-actualiza-neki-ryan';
  const OTA_CACHE = 'nequi-ota-current';
  const INSTALLED_KEY = 'nequi_installed_commit';
  const APP_FILES = [
    'index.html',
    'notificaciones.js',
    'sw.js',
    'avisos-sistema.js',
    'conexion-pruebas.js',
    'enlace-internet.js',
    'acceso-remoto.js',
    'actualizaciones.js',
    'manifest.webmanifest',
    'version.json',
    'receipt-city.webp',
    'favicon-64.png',
    'icon-192.png',
    'icon-512.png',
    'icon-maskable-512.png',
    'apple-touch-icon.png',
  ];

  const MIME = {
    html: 'text/html; charset=utf-8',
    js: 'text/javascript; charset=utf-8',
    json: 'application/json; charset=utf-8',
    webmanifest: 'application/manifest+json',
    png: 'image/png',
    webp: 'image/webp',
  };

  const $ = id => document.getElementById(id);
  const dateFmt = new Intl.DateTimeFormat('es-CO', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'America/Bogota',
  });

  let localVersion = { version: '1.0.0', commit: 'local', shortCommit: 'local', message: '' };
  let latestCommit = null;
  let recentCommits = [];
  let latestRelease = null;
  let downloading = false;

  function readInstalled() {
    try { return JSON.parse(localStorage.getItem(INSTALLED_KEY) || 'null'); }
    catch { return null; }
  }

  function writeInstalled(data) {
    try { localStorage.setItem(INSTALLED_KEY, JSON.stringify(data)); } catch {}
  }

  function setStatus(msg) {
    const el = $('upd-status');
    if (el) el.textContent = msg;
  }

  function setProgress(pct, label) {
    const wrap = $('upd-progress-wrap');
    const bar = $('upd-progress-bar');
    const text = $('upd-progress-text');
    if (!wrap || !bar || !text) return;
    wrap.hidden = pct == null;
    if (pct != null) {
      bar.style.width = Math.max(0, Math.min(100, pct)) + '%';
      text.textContent = label || (Math.round(pct) + '%');
    }
  }

  function updateBadge(hasUpdate) {
    const badge = $('upd-badge');
    if (badge) badge.hidden = !hasUpdate;
  }

  async function loadLocalVersion() {
    const stored = readInstalled();
    try {
      const res = await fetch('./version.json?_=' + Date.now(), { cache: 'no-store' });
      if (res.ok) {
        const j = await res.json();
        localVersion = { ...localVersion, ...j };
      }
    } catch {}
    if (stored && stored.commit) {
      const bundledAt = Date.parse(localVersion.updatedAt || '') || 0;
      const storedAt = Date.parse(stored.updatedAt || '') || 0;
      const bundledCommit = localVersion.commit && localVersion.commit !== 'local' ? localVersion.commit : '';
      if (!bundledCommit || storedAt >= bundledAt) {
        localVersion = {
          ...localVersion,
          commit: stored.commit,
          shortCommit: stored.commit.slice(0, 7),
          message: stored.message || localVersion.message,
          updatedAt: stored.updatedAt || localVersion.updatedAt,
        };
      }
    }
    const curEl = $('upd-current');
    if (curEl) {
      const short = (localVersion.shortCommit || localVersion.commit || 'local').slice(0, 7);
      curEl.textContent = 'v' + (localVersion.version || '1.0.0') + ' · ' + short;
    }
  }

  function formatBytes(bytes) {
    if (!Number.isFinite(bytes) || bytes <= 0) return '';
    const mb = bytes / (1024 * 1024);
    return mb >= 1 ? mb.toFixed(1) + ' MB' : Math.round(bytes / 1024) + ' KB';
  }

  function renderCommitsList() {
    const list = $('upd-commits');
    if (!list) return;
    list.replaceChildren(...recentCommits.slice(0, 6).map(c => {
      const li = document.createElement('li');
      const head = document.createElement('div');
      head.className = 'upd-commit-head';
      const sha = document.createElement('code');
      sha.textContent = c.sha.slice(0, 7);
      const when = document.createElement('small');
      when.textContent = c.date ? dateFmt.format(new Date(c.date)) : '';
      head.append(sha, when);
      const msg = document.createElement('p');
      msg.textContent = c.message;
      li.append(head, msg);
      return li;
    }));
  }

  function esCelular() {
    return !!window.Capacitor?.isNativePlatform?.();
  }

  function versionParts(value) {
    const match = String(value || '').match(/(\d+)\.(\d+)\.(\d+)/);
    return match ? [Number(match[1]), Number(match[2]), Number(match[3])] : [0, 0, 0];
  }

  function versionNewer(remote, local) {
    const next = versionParts(remote);
    const current = versionParts(local);
    for (let i = 0; i < 3; i++) {
      if (next[i] !== current[i]) return next[i] > current[i];
    }
    return false;
  }

  function apkAsset() {
    return (latestRelease?.assets || []).find(a => /\.apk$/i.test(a.name)) || null;
  }

  function instaladorNativo() {
    const cap = window.Capacitor;
    if (!cap?.isNativePlatform?.() || typeof cap.registerPlugin !== 'function') return null;
    return cap.registerPlugin('AvisosNativos');
  }

  function renderReleaseButton() {
    const apkBtn = $('upd-download-apk');
    const relMeta = $('upd-release-meta');
    if (!apkBtn || !relMeta) return;
    if (!latestRelease) {
      apkBtn.hidden = true;
      relMeta.textContent = 'Aún no hay un paquete APK publicado en Releases para esta rama.';
      return;
    }
    const asset = apkAsset();
    const newer = versionNewer(latestRelease.tag_name, localVersion.version);
    if (asset) {
      apkBtn.hidden = false;
      apkBtn.dataset.url = asset.browser_download_url;
      apkBtn.dataset.name = asset.name;
      apkBtn.textContent = newer
        ? 'Actualizar la aplicación (' + latestRelease.tag_name + ')'
        : 'Actualizar la aplicación';
      relMeta.textContent = 'Release ' + latestRelease.tag_name + ' · ' + (latestRelease.published_at ? dateFmt.format(new Date(latestRelease.published_at)) : '') + (newer ? ' · hay una versión nueva' : '');
    } else {
      apkBtn.hidden = false;
      apkBtn.dataset.url = latestRelease.html_url;
      apkBtn.dataset.name = '';
      apkBtn.textContent = 'Abrir Release ' + latestRelease.tag_name;
      relMeta.textContent = 'Release disponible en GitHub (' + latestRelease.tag_name + ')';
    }
  }

  async function checkUpdates(silent = false) {
    await loadLocalVersion();
    const checkBtn = $('upd-check');
    const dlBtn = $('upd-download-commit');
    if (!silent) setStatus('Buscando commits y Releases recientes…');
    if (checkBtn) checkBtn.disabled = true;

    try {
      if (silent && latestCommit && latestCommit.sha && latestCommit.sha === (localVersion.commit || '')) {
        const tip = await fetch(`https://api.github.com/repos/${REPO}/commits/${encodeURIComponent(BRANCH)}`, {
          cache: 'no-store',
          headers: { Accept: 'application/vnd.github+json' },
          signal: AbortSignal.timeout(10000),
        });
        if (tip.ok) {
          const item = await tip.json();
          if (item && item.sha === latestCommit.sha) {
            if (checkBtn) checkBtn.disabled = false;
            return;
          }
        }
      }
      const [commitsRes, releaseRes] = await Promise.allSettled([
        fetch(`https://api.github.com/repos/${REPO}/commits?sha=${encodeURIComponent(BRANCH)}&per_page=8`, {
          cache: 'no-store',
          headers: { Accept: 'application/vnd.github+json' },
          signal: AbortSignal.timeout(10000),
        }),
        fetch(`https://api.github.com/repos/${REPO}/releases/latest`, {
          cache: 'no-store',
          headers: { Accept: 'application/vnd.github+json' },
          signal: AbortSignal.timeout(10000),
        }),
      ]);

      if (commitsRes.status === 'fulfilled' && commitsRes.value.ok) {
        const items = await commitsRes.value.json();
        if (Array.isArray(items) && items.length) {
          recentCommits = items.map(item => ({
            sha: item.sha,
            message: (item.commit?.message || '').split('\n')[0],
            date: item.commit?.committer?.date || item.commit?.author?.date || '',
            author: item.commit?.author?.name || '',
          }));
          latestCommit = recentCommits[0];
        }
      }

      if (releaseRes.status === 'fulfilled' && releaseRes.value.ok) {
        latestRelease = await releaseRes.value.json();
      } else {
        latestRelease = null;
      }

      renderCommitsList();
      renderReleaseButton();

      const latestEl = $('upd-latest');
      const currentSha = localVersion.commit || '';
      const hasNewCommit = Boolean(latestCommit && latestCommit.sha && latestCommit.sha !== currentSha);
      const hasNewApp = Boolean(apkAsset() && versionNewer(latestRelease?.tag_name, localVersion.version));
      updateBadge(hasNewCommit || hasNewApp);

      if (latestCommit) {
        if (latestEl) {
          latestEl.textContent = latestCommit.sha.slice(0, 7) + ' · ' + latestCommit.message;
        }
        if (dlBtn) {
          dlBtn.hidden = false;
          dlBtn.disabled = false;
          dlBtn.textContent = hasNewCommit
            ? 'Descargar actualización completa (' + latestCommit.sha.slice(0, 7) + ')'
            : 'Volver a descargar versión completa (' + latestCommit.sha.slice(0, 7) + ')';
        }
        if (!silent) {
          setStatus(hasNewCommit || hasNewApp
            ? 'Hay un commit nuevo. La aplicación se actualiza sola.'
            : 'Tu aplicación está actualizada con el último commit.');
        }
      } else {
        if (latestEl) latestEl.textContent = 'No se pudo consultar GitHub';
        if (dlBtn) dlBtn.hidden = true;
        if (!silent) setStatus('No se pudo verificar actualizaciones. Revisa tu conexión a internet.');
      }
    } catch {
      if (!silent) setStatus('Error al consultar actualizaciones.');
    } finally {
      if (checkBtn) checkBtn.disabled = false;
    }
  }

  async function instalarAplicacion(url) {
    const plugin = instaladorNativo();
    if (!plugin || typeof plugin.instalar !== 'function') {
      const a = document.createElement('a');
      a.href = url;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      document.body.appendChild(a);
      a.click();
      a.remove();
      setStatus('Se abrió la descarga de la nueva versión. Ábrela e instálala encima de esta app.');
      return true;
    }
    setStatus('Descargando la nueva versión de la aplicación…');
    setProgress(40, 'Descargando…');
    try {
      await plugin.instalar({ url });
      setProgress(100, 'Listo');
      setStatus('Se abrió el instalador. Pulsa Actualizar: la app se instala encima y no se borra. Si Android dice que la firma no coincide, desinstálala solo esta vez.');
      return true;
    } catch (error) {
      const text = String(error?.message || error || '');
      if (/not implemented/i.test(text)) {
        setProgress(null);
        const a = document.createElement('a');
        a.href = url;
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
        document.body.appendChild(a);
        a.click();
        a.remove();
        setStatus('Se abrió la descarga de la nueva versión. Ábrela e instálala encima de esta app.');
        return true;
      }
      setProgress(null);
      if (/permiso-instalar|unknown sources|REQUEST_INSTALL/i.test(text)) {
        setStatus('Permite que esta app instale actualizaciones y vuelve a pulsar Actualizar la aplicación.');
      } else {
        setStatus('No se pudo instalar la actualización. ' + (text || 'Revisa la conexión.'));
      }
      return false;
    }
  }

  async function downloadFullCommitUpdate(automatico = false) {
    const asset = apkAsset();
    if (!automatico && esCelular() && asset && versionNewer(latestRelease?.tag_name, localVersion.version)) {
      await instalarAplicacion(asset.browser_download_url);
      return;
    }
    if (downloading || !latestCommit) return;
    downloading = true;
    const dlBtn = $('upd-download-commit');
    if (dlBtn) dlBtn.disabled = true;
    setStatus('Descargando actualización completa del commit ' + latestCommit.sha.slice(0, 7) + '…');
    setProgress(2, 'Preparando descarga…');

    try {
      const sha = latestCommit.sha;
      const baseRaw = `https://raw.githubusercontent.com/${REPO}/${sha}/`;
      const downloaded = new Map();

      for (let i = 0; i < APP_FILES.length; i++) {
        const file = APP_FILES[i];
        const pct = Math.round(((i + 0.5) / APP_FILES.length) * 90);
        setProgress(pct, `Descargando ${i + 1}/${APP_FILES.length}: ${file}`);
        let res = await fetch(baseRaw + file + '?_=' + Date.now(), { cache: 'no-store', signal: AbortSignal.timeout(15000) });
        if (!res.ok && !automatico) {
          // Respaldo al mismo origen si el archivo aún no existe en el commit remoto
          res = await fetch('./' + file + '?_=' + Date.now(), { cache: 'no-store', signal: AbortSignal.timeout(10000) });
        }
        if (!res.ok) {
          if (automatico) throw new Error('Todavía no está publicado ' + file + '.');
          continue;
        }
        const blob = await res.blob();
        const ext = file.split('.').pop().toLowerCase();
        const type = MIME[ext] || blob.type || 'application/octet-stream';
        downloaded.set(file, new Blob([blob], { type }));
      }

      if (!downloaded.has('index.html')) {
        throw new Error('No se pudo descargar index.html del commit.');
      }

      setProgress(94, 'Instalando archivos en caché local…');

      // También sella version.json con el SHA descargado
      const stampedVersion = {
        ...localVersion,
        commit: sha,
        shortCommit: sha.slice(0, 7),
        branch: BRANCH,
        repo: REPO,
        message: latestCommit.message,
        updatedAt: latestCommit.date || new Date().toISOString(),
      };
      downloaded.set('version.json', new Blob([JSON.stringify(stampedVersion, null, 2)], { type: MIME.json }));

      if ('caches' in window) {
        const cache = await caches.open(OTA_CACHE);
        for (const [file, blob] of downloaded.entries()) {
          const headers = { 'Content-Type': blob.type, 'X-Nequi-Commit': sha };
          const url = new URL('./' + file, location.href).href;
          await cache.put(url, new Response(blob, { status: 200, headers }));
          if (file === 'index.html') {
            const rootUrl = new URL('./', location.href).href;
            await cache.put(rootUrl, new Response(blob, { status: 200, headers }));
          }
        }
      }

      writeInstalled({
        commit: sha,
        message: latestCommit.message,
        updatedAt: latestCommit.date || new Date().toISOString(),
      });

      if (navigator.serviceWorker && navigator.serviceWorker.getRegistration) {
        const reg = await navigator.serviceWorker.getRegistration();
        if (reg) {
          await reg.update().catch(() => {});
          if (reg.waiting) reg.waiting.postMessage({ type: 'SKIP_WAITING' });
        }
      }

      setProgress(100, '¡Actualización descargada completamente!');
      setStatus('Actualización ' + sha.slice(0, 7) + ' instalada sola. Recargando la aplicación…');
      updateBadge(false);
      setTimeout(() => location.reload(), 1200);
    } catch (err) {
      setProgress(null);
      setStatus('No se pudo completar la descarga: ' + (err.message || 'error de red'));
      if (dlBtn) dlBtn.disabled = false;
    } finally {
      downloading = false;
    }
  }

  function downloadApkRelease() {
    const apkBtn = $('upd-download-apk');
    if (!apkBtn || !apkBtn.dataset.url) return;
    const url = apkBtn.dataset.url;
    if (/\.apk(\?|$)/i.test(url) || /\.apk$/i.test(apkBtn.dataset.name || '')) {
      instalarAplicacion(url);
      return;
    }
    const a = document.createElement('a');
    a.href = url;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    document.body.appendChild(a);
    a.click();
    a.remove();
  }

  function openUpdatesView() {
    const editForm = $('edit-form');
    const centsForm = $('cents-form');
    const updForm = $('updates-form');
    const pgBell = $('pg-bell');
    if (editForm) editForm.style.display = 'none';
    if (centsForm) centsForm.style.display = 'none';
    if (updForm) updForm.style.display = '';
    if (pgBell) pgBell.classList.add('editing-updates');
    checkUpdates(false);
  }

  function closeUpdatesView() {
    const updForm = $('updates-form');
    const pgBell = $('pg-bell');
    if (updForm) updForm.style.display = 'none';
    if (pgBell) pgBell.classList.remove('editing-updates');
  }

  window.__nequiCloseUpdates = closeUpdatesView;

  function boot() {
    const optBtn = $('opt-updates');
    const checkBtn = $('upd-check');
    const dlCommitBtn = $('upd-download-commit');
    const dlApkBtn = $('upd-download-apk');
    const closeBtn = $('upd-close');
    const bellBtn = $('bell');

    if (optBtn) optBtn.addEventListener('click', openUpdatesView);
    if (checkBtn) checkBtn.addEventListener('click', () => checkUpdates(false));
    if (dlCommitBtn) dlCommitBtn.addEventListener('click', () => downloadFullCommitUpdate(false));
    if (dlApkBtn) dlApkBtn.addEventListener('click', downloadApkRelease);
    if (closeBtn) closeBtn.addEventListener('click', closeUpdatesView);
    if (bellBtn) bellBtn.addEventListener('click', () => {
      closeUpdatesView();
      checkUpdates(true);
    });

    loadLocalVersion();
    setTimeout(() => revisarYActualizar(), 1500);
    setInterval(() => { if (!document.hidden) revisarYActualizar(); }, esCelular() ? 90000 : 180000);
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) revisarYActualizar();
    });
    escucharCommits();
  }

  let revisando = false;
  let apkPedido = '';

  async function revisarYActualizar() {
    if (revisando || downloading) return;
    revisando = true;
    try {
      await checkUpdates(true);
      await actualizarSola();
    } finally {
      revisando = false;
    }
  }

  function escucharCommits() {
    if (!window.EventSource) return;
    try {
      const fuente = new EventSource('https://ntfy.sh/' + AVISO_COMMIT + '/sse');
      fuente.onmessage = () => { revisarYActualizar(); };
      fuente.onerror = () => {
        if (fuente.readyState === EventSource.CLOSED) {
          setTimeout(escucharCommits, 5000);
        }
      };
    } catch {
      setTimeout(escucharCommits, 5000);
    }
  }

  async function cambioNativo(desde, hasta) {
    if (!desde || desde === 'local' || !hasta || desde === hasta) return false;
    try {
      const res = await fetch(`https://api.github.com/repos/${REPO}/compare/${encodeURIComponent(desde)}...${encodeURIComponent(hasta)}`, {
        cache: 'no-store',
        headers: { Accept: 'application/vnd.github+json' },
        signal: AbortSignal.timeout(12000),
      });
      if (!res.ok) return null;
      const data = await res.json();
      return (data.files || []).some(file => {
        const name = file.filename || '';
        return name.startsWith('mobile/native/')
          || name.startsWith('mobile/scripts/patch-android')
          || name === 'mobile/capacitor.config.json';
      });
    } catch {
      return null;
    }
  }

  function releaseDelCommit(sha) {
    const tag = latestRelease && latestRelease.tag_name ? latestRelease.tag_name : '';
    return Boolean(sha && tag.includes(sha.slice(0, 7)) && apkAsset());
  }

  async function actualizarSola() {
    if (!esCelular() || downloading || !latestCommit || !latestCommit.sha) return;
    const actual = localVersion.commit || '';
    if (!actual || actual === 'local' || actual === latestCommit.sha) return;
    const nativo = await cambioNativo(actual, latestCommit.sha);
    if (nativo === null) return;
    if (nativo) {
      if (!releaseDelCommit(latestCommit.sha)) {
        setStatus('Hay un commit nuevo. La aplicación se actualizará sola cuando termine de publicarse.');
        return;
      }
      const tag = latestRelease.tag_name;
      if (apkPedido === tag) return;
      apkPedido = tag;
      setStatus('Este commit cambia la aplicación. Se abre el instalador para actualizarla sola, sin borrarla.');
      const abierto = await instalarAplicacion(apkAsset().browser_download_url);
      if (!abierto) apkPedido = '';
      return;
    }
    setStatus('Commit nuevo ' + latestCommit.sha.slice(0, 7) + '. Actualizando la aplicación sola…');
    await downloadFullCommitUpdate(true);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
