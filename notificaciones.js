// Avisos locales del simulador. Solo el flujo de retiros modifica el saldo.
const el = id => document.getElementById(id);
const derivKey = 'nequi-test-deriv-notices';
const scheduleKey = 'nequi-test-scheduled-notice';
const historyKey = 'nequi-test-notice-history';
const localTime = new Intl.DateTimeFormat('es-CO', { dateStyle: 'medium', timeStyle: 'short' });
const allow = el('allow-notifications');
const permissionStatus = el('permission-status');

function read(key, fallback = null) {
    try { return JSON.parse(localStorage.getItem(key)) ?? fallback; }
    catch { return fallback; }
}

function write(key, value) {
    try {
        if (value === null) localStorage.removeItem(key);
        else localStorage.setItem(key, JSON.stringify(value));
        return true;
    } catch { return false; }
}

function permission() {
    return window.isSecureContext && window.Notification ? Notification.permission : 'unsupported';
}

const NTFY = 'https://ntfy.sh';
const NTFY_KEY = 'BEMjM0sNxh41x0a6Lz3YaqkJ7AUhZefxsOQgw-at69i0fM1CybVBcj7-QQXf4N_tPCgFnOXdRbQ5jrSrr9Yg9Lc';

function avisosTopic() {
    const raw = window.__nequiDeviceId || localStorage.getItem('nequi_device_id') || 'celular';
    const id = String(raw).replace(/[^A-Za-z0-9_-]/g, '').slice(0, 40) || 'celular';
    return 'nequi-avisos-' + id;
}

function avisosActivos() {
    return !!read('nequi-avisos-on');
}

function urlBase64ToBytes(value) {
    const pad = '='.repeat((4 - (value.length % 4)) % 4);
    const raw = atob((value + pad).replaceAll('-', '+').replaceAll('_', '/'));
    return Uint8Array.from(raw, char => char.charCodeAt(0));
}

function showPermission() {
    const state = permission();
    const on = state === 'granted' && avisosActivos();
    el('system-options').hidden = state !== 'granted';
    allow.disabled = state === 'denied' || state === 'unsupported';
    allow.textContent = on
        ? 'Notificaciones activadas'
        : (state === 'denied' ? 'Notificaciones bloqueadas' : 'Activar notificaciones');
    permissionStatus.textContent = on
        ? 'Notificaciones activadas. Los avisos que envíes llegan a este celular, también con la app cerrada.'
        : {
            default: 'Pulsa Activar notificaciones para recibir los avisos que envíes.',
            granted: 'Pulsa Activar notificaciones para recibir los avisos que envíes, también con la app cerrada.',
            denied: 'Los avisos están bloqueados. Actívalos en los permisos del celular. También puedes verlos aquí.',
            unsupported: 'Avisos solo dentro de la app. Usa HTTPS y un navegador compatible. En iPhone, abre la app desde la pantalla de inicio.',
        }[state];
}

async function suscribirAvisos() {
    if (!('PushManager' in window) || !navigator.serviceWorker) {
        write('nequi-avisos-on', true);
        write('nequi-avisos-topic', avisosTopic());
        showPermission();
        if (avisosNativos()) {
            permissionStatus.textContent = 'Notificaciones activadas. Deriv y las falsas llegan aunque cierres la app.';
            await reenviarProgramadas();
        } else {
            permissionStatus.textContent = 'Notificaciones activadas dentro de la app. Este celular no admite avisos con la app cerrada.';
        }
        return;
    }
    registration = await navigator.serviceWorker.ready;
    const existing = await registration.pushManager.getSubscription();
    if (existing) {
        try { await existing.unsubscribe(); } catch { /* se crea una suscripción nueva */ }
    }
    subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToBytes(NTFY_KEY),
    });
    const json = subscription.toJSON();
    const res = await fetch(NTFY + '/v1/webpush', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            endpoint: json.endpoint,
            p256dh: json.keys?.p256dh,
            auth: json.keys?.auth,
            topics: [avisosTopic()],
        }),
    });
    if (!res.ok) throw new Error('webpush');
    write('nequi-avisos-on', true);
    write('nequi-avisos-topic', avisosTopic());
    showPermission();
    const plugin = avisosNativos();
    if (plugin && !read('nequi-avisos-exact-asked')) {
        write('nequi-avisos-exact-asked', true);
        try {
            const exact = await plugin.checkExactNotificationSetting();
            if (exact?.exact_alarm !== 'granted') await plugin.changeExactNotificationSetting();
        } catch { /* el aviso igual se programa */ }
    }
    await reenviarProgramadas();
}

const derivPushKey = 'nequi-avisos-deriv-ids';

function derivPushId(reference) {
    const clean = String(reference || '').replace(/[^A-Za-z0-9]/g, '').slice(-24);
    return 'deriv-' + (clean || 'aviso');
}

function avisoNumerico(key) {
    let hash = 0;
    const text = String(key || 'aviso');
    for (let i = 0; i < text.length; i++) hash = (Math.imul(hash, 31) + text.charCodeAt(i)) | 0;
    const id = Math.abs(hash) % 2000000000;
    return id || 1;
}

function enElCelular() {
    return !!window.Capacitor?.isNativePlatform?.();
}

function pluginPorNombre(nombre) {
    const cap = window.Capacitor;
    if (!cap?.isNativePlatform?.() || typeof cap.registerPlugin !== 'function') return null;
    if (!pluginPorNombre.cache) pluginPorNombre.cache = {};
    if (!pluginPorNombre.cache[nombre]) pluginPorNombre.cache[nombre] = cap.registerPlugin(nombre);
    return pluginPorNombre.cache[nombre];
}

function avisosNativos() {
    return pluginPorNombre('LocalNotifications');
}

function avisosPropios() {
    return pluginPorNombre('AvisosNativos');
}

function permisoDenegado() {
    const error = new Error('permiso');
    error.code = 'permiso';
    return error;
}

function mensajeFallo(error) {
    const text = String(error?.message || error || '');
    if (error?.code === 'permiso' || /not enabled|permission|permiso/i.test(text)) {
        return 'El celular tiene las notificaciones bloqueadas. En Ajustes de la app, permite las notificaciones y vuelve a probar.';
    }
    if (/date format|after\* current|Scheduled time/i.test(text)) {
        return 'No se pudo programar la hora. Prueba con más segundos.';
    }
    if (error?.code === 'plugin' || /not implemented|no channel|small icon|Invalid notification/i.test(text)) {
        return 'Esta versión no puede mostrar la barra de notificaciones. En Actualizaciones, pulsa Actualizar la aplicación.';
    }
    const detail = text.replace(/\s+/g, ' ').slice(0, 140);
    return detail
        ? 'No se pudo mostrar la notificación en el celular. ' + detail
        : 'No se pudo mostrar la notificación en el celular.';
}

async function programarAvisoNativo(title, body, at, id) {
    if (!id) {
        const error = new Error('plugin');
        error.code = 'plugin';
        throw error;
    }
    const numerico = avisoNumerico(id);
    const when = Number.isFinite(at) && at > Date.now() + 800 ? at : 0;
    const propio = avisosPropios();
    if (propio) {
        try {
            const perm = await propio.permiso();
            if (perm?.display && perm.display !== 'granted') throw permisoDenegado();
            await propio.mostrar({
                title: title || 'Nequi',
                body: body || title || 'Aviso',
                id: numerico,
                at: when,
            });
            return true;
        } catch (error) {
            const text = String(error?.message || error || '');
            if (error?.code === 'permiso' || !/not implemented/i.test(text)) throw error;
        }
    }
    const plugin = avisosNativos();
    if (!plugin) {
        const error = new Error('plugin');
        error.code = 'plugin';
        throw error;
    }
    const perm = await plugin.requestPermissions();
    if (perm?.display && perm.display !== 'granted') throw permisoDenegado();
    await plugin.createChannel({
        id: 'avisos',
        name: 'Avisos',
        description: 'Notificaciones de Deriv y avisos programados',
        importance: 4,
        visibility: 1,
        vibration: true,
    }).catch(() => {});
    const notification = {
        id: numerico,
        title: title || 'Nequi',
        body: body || title || 'Aviso',
        channelId: 'avisos',
        smallIcon: 'ic_aviso',
        autoCancel: true,
        extra: { aviso: id },
    };
    if (when) notification.schedule = { at: new Date(when).toISOString(), allowWhileIdle: true };
    await plugin.schedule({ notifications: [notification] });
    return true;
}

async function cancelarAvisoNativo(id) {
    if (!id) return;
    const numerico = avisoNumerico(id);
    const propio = avisosPropios();
    if (propio) await propio.cancelar({ id: numerico }).catch(() => {});
    const plugin = avisosNativos();
    if (plugin) await plugin.cancel({ notifications: [{ id: numerico }] }).catch(() => {});
}

async function publicarNtfy(title, body, at, id) {
    const topic = read('nequi-avisos-topic') || avisosTopic();
    write('nequi-avisos-topic', topic);
    const headers = { Title: title || 'Nequi', Tags: 'bell', Priority: '4' };
    if (Number.isFinite(at) && at > Date.now() + 1500) headers.At = String(Math.floor(at / 1000));
    const res = await fetch(NTFY + '/' + topic + '/' + id, {
        method: 'POST',
        headers,
        body: body || title || 'Aviso',
    });
    if (!res.ok) throw new Error('push');
    return true;
}

async function enviarAvisoPush(title, body, at, id = 'aviso') {
    if (enElCelular()) {
        await programarAvisoNativo(title, body, at, id);
        return true;
    }
    return publicarNtfy(title, body, at, id);
}

async function cancelarAvisoPush(id) {
    if (!id) return;
    await cancelarAvisoNativo(id);
    const topic = read('nequi-avisos-topic') || avisosTopic();
    await fetch(NTFY + '/' + topic + '/' + id, { method: 'DELETE' }).catch(() => {});
}

async function programarDerivPush() {
    const notices = pendingNotices('deriv');
    if (!notices) return { scheduled: 0 };
    const stored = read(derivPushKey, []);
    const previous = Array.isArray(stored) ? stored : [];
    const next = [];
    for (const notice of notices) {
        if (!Number.isFinite(notice.at)) continue;
        next.push({ id: derivPushId(notice.tag), at: notice.at, title: notice.title, body: notice.body });
    }
    const prevById = new Map(previous.map(item => [item.id, item]));
    const saved = [];
    let scheduled = 0;
    for (const item of next) {
        const old = prevById.get(item.id);
        if (old && old.at === item.at && old.title === item.title && old.body === item.body) {
            saved.push(item);
            scheduled += 1;
            continue;
        }
        await enviarAvisoPush(item.title, item.body, item.at, item.id);
        saved.push(item);
        scheduled += 1;
    }
    const keep = new Set(saved.map(item => item.id));
    for (const item of previous) {
        if (!keep.has(item.id)) await cancelarAvisoPush(item.id);
    }
    write(derivPushKey, saved);
    return { scheduled };
}

async function reenviarProgramadas() {
    const notice = read(scheduleKey);
    if (notice) await enviarAvisoPush(notice.title, notice.body, notice.at, 'falsa').catch(() => {});
    if (pendingWithdrawals) {
        write(derivPushKey, []);
        await programarDerivPush().catch(() => {});
    }
}

async function activarNotificaciones() {
    allow.disabled = true;
    try {
        if (permission() === 'unsupported') {
            showPermission();
            return;
        }
        const nativo = avisosNativos();
        if (nativo) {
            const nperm = await nativo.requestPermissions();
            if (nperm?.display && nperm.display !== 'granted') {
                showPermission();
                permissionStatus.textContent = 'Permite las notificaciones en el aviso del celular para verlas en la barra.';
                return;
            }
        }
        const perm = await Notification.requestPermission();
        showPermission();
        if (perm !== 'granted' && !nativo) return;
        await suscribirAvisos();
        configurePush();
    } catch {
        showPermission();
        if (avisosNativos()) {
            write('nequi-avisos-on', true);
            permissionStatus.textContent = 'Notificaciones activadas. Deriv y las falsas llegan aunque cierres la app.';
            await reenviarProgramadas();
        } else {
            permissionStatus.textContent = 'No se pudo activar las notificaciones. Revisa el permiso del celular y la conexión.';
        }
    } finally {
        allow.disabled = permission() === 'denied' || permission() === 'unsupported';
    }
}

allow.addEventListener('click', () => {
    activarNotificaciones();
});
el('bell').addEventListener('click', () => {
    showPermission();
    if (!avisosActivos() && permission() !== 'denied' && permission() !== 'unsupported') activarNotificaciones();
});
showPermission();

const system = window.avisosSistema;
async function notifyDevice(title, body, tag) {
    if (enElCelular()) {
        await programarAvisoNativo(title, body, 0, tag || ('aviso-' + Date.now()));
        return;
    }
    if (permission() !== 'granted') return;
    try {
        const registration = await navigator.serviceWorker?.getRegistration();
        await system.show(registration, { title, body, tag });
    } catch {
        permissionStatus.textContent = 'No se pudo mostrar el aviso del sistema. Revisa los permisos del dispositivo.';
    }
}

async function asegurarAvisos() {
    if (enElCelular()) {
        const propio = avisosPropios();
        if (propio) {
            const perm = await propio.permiso();
            if (perm?.display && perm.display !== 'granted') throw permisoDenegado();
        } else {
            const nativo = avisosNativos();
            if (nativo) {
                const perm = await nativo.requestPermissions();
                if (perm?.display && perm.display !== 'granted') throw permisoDenegado();
            }
        }
        write('nequi-avisos-on', true);
        showPermission();
        return true;
    }
    if (permission() === 'granted') return true;
    if (permission() === 'denied' || permission() === 'unsupported') throw permisoDenegado();
    const perm = await Notification.requestPermission();
    showPermission();
    if (perm !== 'granted') throw permisoDenegado();
    write('nequi-avisos-on', true);
    return true;
}

async function mostrarAvisoAhora(title, body, id) {
    await asegurarAvisos();
    await notifyDevice(title, body, id);
}

// Antes de una prueba, asegura el permiso y, en la web, la suscripción push (ntfy),
// para que el aviso llegue de verdad aunque nunca se haya pulsado "Activar notificaciones".
// En la web no interrumpe: aunque falte el permiso, el aviso se muestra dentro de la app.
async function prepararPrueba() {
    if (enElCelular()) {
        await asegurarAvisos();
        return;
    }
    try {
        if (permission() === 'default') await Notification.requestPermission();
        showPermission();
    } catch { /* sin permiso igual se muestra el aviso en la app */ }
    if (permission() === 'granted' && !avisosActivos() && 'PushManager' in window && navigator.serviceWorker) {
        try { await suscribirAvisos(); } catch { /* el aviso local igual se muestra */ }
    }
}

el('test-system').addEventListener('click', async () => {
    try {
        await prepararPrueba();
        await notifyDevice('Aviso de prueba', 'Los avisos del sistema están activos.', 'prueba-sistema-' + Date.now());
        const sent = await enviarAvisoPush('Aviso de prueba', 'Los avisos del sistema están activos.', Date.now(), 'prueba');
        if (sent) permissionStatus.textContent = 'Aviso de prueba enviado. Debe llegar como notificación.';
    } catch (error) {
        permissionStatus.textContent = mensajeFallo(error);
    }
});

function showHistory(notices) {
    el('no-notif').hidden = notices.length > 0;
    el('notice-list').replaceChildren(...notices.map(notice => {
        const row = document.createElement('li');
        const kind = document.createElement('small');
        kind.className = 'notice-kind';
        kind.textContent = notice.source + ' · ' + localTime.format(notice.at);
        const title = document.createElement('strong');
        title.textContent = notice.title;
        const body = document.createElement('p');
        body.textContent = notice.body;
        row.append(kind, title, body);
        return row;
    }));
}

let bannerTimer;
function deliver(source, title, body, tag, deliveredAt = Date.now()) {
    const notices = [{ source, title, body, at: deliveredAt }, ...read(historyKey, [])].slice(0, 10);
    write(historyKey, notices);
    showHistory(notices);
    const banner = el('notice-banner');
    banner.querySelector('strong').textContent = title;
    banner.querySelector('span').textContent = body;
    banner.hidden = false;
    clearTimeout(bannerTimer);
    bannerTimer = setTimeout(() => { banner.hidden = true; }, 5000);
    notifyDevice(title, body, tag).catch(error => {
        permissionStatus.textContent = mensajeFallo(error);
    });
}
showHistory(read(historyKey, []));

function derivFields() {
    return {
        enabled: el('deriv-enabled').checked,
        title: el('deriv-title').value.trim(),
        name: el('deriv-name').value.trim(),
        text: el('deriv-text').value.trim(),
    };
}
const defaults = derivFields();
const savedDeriv = () => ({ ...defaults, ...read(derivKey) });
function derivBody(settings, amount) {
    return [settings.name, settings.text.replaceAll('{monto}', amount)].filter(Boolean).join(' ');
}

function preview() {
    const settings = derivFields();
    el('preview-title').textContent = settings.title;
    el('preview-body').textContent = derivBody(settings, '$ 50.000,00');
    el('deriv-status').textContent = '';
}

function loadDeriv() {
    const settings = savedDeriv();
    el('deriv-enabled').checked = settings.enabled;
    el('deriv-title').value = settings.title;
    el('deriv-name').value = settings.name;
    el('deriv-text').value = settings.text;
    preview();
}
loadDeriv();
el('deriv-form').addEventListener('input', preview);
el('deriv-form').addEventListener('submit', async event => {
    event.preventDefault();
    const settings = derivFields();
    const status = el('deriv-status');
    if (!settings.title || !settings.name || !settings.text) {
        status.textContent = 'Completa el título, el nombre y el mensaje.';
        return;
    }
    if (!write(derivKey, settings)) {
        status.textContent = 'No se pudieron guardar los cambios.';
        return;
    }
    status.textContent = 'Cambios guardados.';
    if (!customDirty && !read(scheduleKey)) useDeriv();
    syncPush('deriv');
    if (!settings.enabled) {
        status.textContent = 'Avisos de Deriv apagados.';
        programarDerivPush().catch(() => {});
        return;
    }
    try {
        const body = derivBody(settings, '$ 50.000,00');
        await mostrarAvisoAhora(settings.title, body, 'deriv-guardado-' + Date.now());
        const result = await programarDerivPush();
        status.textContent = result?.scheduled
            ? 'Aviso de Deriv guardado y notificación mostrada. Los retiros programados también llegan aunque cierres la app.'
            : 'Aviso de Deriv guardado y notificación mostrada.';
    } catch (error) {
        status.textContent = mensajeFallo(error);
    }
});

window.addEventListener('nequi:test-credit', event => {
    const settings = savedDeriv();
    if (!settings.enabled) return;
    const { amount, reference } = event.detail;
    deliver('Deriv', settings.title, derivBody(settings, amount), derivPushId(reference));
});

const customForm = el('custom-form');
const customStatus = el('custom-status');
const customTime = el('custom-time');
let scheduledTimer;
let customDirty = false;
const cop = new Intl.NumberFormat('es-CO', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
function customFields() {
    const text = el('custom-text').value.trim();
    const amount = el('custom-amount').value.trim();
    const valid = /^(?:\d+|\d{1,3}(?:\.\d{3})+)(?:,\d{1,2})?$/.test(amount);
    const value = valid ? Number(amount.replaceAll('.', '').replace(',', '.'))
        : /^\d+\.\d{1,2}$/.test(amount) ? Number(amount) : 0;
    const fields = { name: el('custom-name').value.trim(), title: el('custom-title').value.trim(), text, amount };
    const needsAmount = text.includes('{monto}');
    el('amount-field').hidden = !needsAmount;
    const body = derivBody(fields, value > 0 ? '$ ' + cop.format(value) : '{monto}');
    el('custom-preview-title').textContent = fields.title;
    el('custom-preview-body').textContent = body;
    return { ...fields, body, validAmount: !needsAmount || value > 0 };
}
function useDeriv() {
    const settings = savedDeriv();
    el('custom-title').value = settings.title;
    el('custom-name').value = settings.name;
    el('custom-text').value = settings.text;
    customDirty = false;
    customFields();
}
el('use-deriv').addEventListener('click', useDeriv);
customForm.addEventListener('input', e => {
    if (['custom-title', 'custom-name', 'custom-text'].includes(e.target.id)) customDirty = true;
    customFields();
});

function localInputTime(timestamp) {
    const date = new Date(timestamp);
    return new Date(timestamp - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}

function loadSchedule() {
    clearTimeout(scheduledTimer);
    const notice = read(scheduleKey);
    el('custom-cancel').hidden = !notice;
    el('custom-save').textContent = notice ? 'Guardar cambios' : 'Programar notificación';
    if (!notice) {
        customForm.reset();
        useDeriv();
        customStatus.textContent = '';
        return;
    }
    el('custom-title').value = notice.title;
    // Las programaciones anteriores guardaban el mensaje completo en body.
    el('custom-name').value = notice.name ?? '';
    el('custom-text').value = notice.text ?? notice.body;
    el('custom-amount').value = notice.amount ?? '50.000,00';
    customFields();
    customTime.value = localInputTime(notice.at);
    customStatus.textContent = 'Programada para el ' + localTime.format(notice.at) + '.';
    checkSchedule();
}

function checkSchedule() {
    clearTimeout(scheduledTimer);
    const notice = read(scheduleKey);
    if (!notice) return;
    const delay = notice.at - Date.now();
    if (delay > 0) {
        scheduledTimer = setTimeout(checkSchedule, Math.min(delay, 2147483647));
        return;
    }
    // Vuelve a leer bajo bloqueo por si otra pestaña ya entregó o editó el aviso.
    function deliverDue() {
        const due = read(scheduleKey);
        if (!due || due.at > Date.now()) return;
        if (!write(scheduleKey, null)) {
            customStatus.textContent = 'No se pudo actualizar la programación. Revisa el almacenamiento del navegador.';
            return;
        }
        loadSchedule();
        customStatus.textContent = 'Notificación de prueba entregada.';
        deliver('Programada', due.title, due.body, 'falsa', due.at);
        syncPush('custom');
    }
    if (navigator.locks) navigator.locks.request(scheduleKey, deliverDue);
    else deliverDue();
}

customForm.addEventListener('submit', async event => {
    event.preventDefault();
    const { title, name, text, amount, body, validAmount } = customFields();
    const at = Date.parse(customTime.value);
    if (!title || !text) {
        customStatus.textContent = 'Completa el título y el mensaje.';
    } else if (!validAmount) {
        customStatus.textContent = 'Escribe un monto mayor que cero. Por ejemplo, 50.000,00.';
    } else if (!Number.isFinite(at) || at <= Date.now()) {
        customStatus.textContent = 'Elige una fecha y hora futuras.';
    } else if (!write(scheduleKey, { title, name, text, amount, body, at })) {
        customStatus.textContent = 'No se pudo guardar la notificación.';
    } else {
        loadSchedule();
        syncPush('custom');
        try {
            await mostrarAvisoAhora(title, body, 'falsa-ahora-' + Date.now());
            customStatus.textContent = 'Notificación mostrada y programada para el ' + localTime.format(at);
            try {
                await enviarAvisoPush(title, body, at, 'falsa');
            } catch (error) {
                if (enElCelular()) throw error;
            }
        } catch (error) {
            customStatus.textContent = mensajeFallo(error);
        }
    }
});
function tryFields() {
    const title = el('try-title').value.trim();
    const name = el('try-name').value.trim();
    const text = el('try-text').value.trim();
    const amount = el('try-amount').value.trim();
    const seconds = Number(el('try-seconds').value);
    const valid = /^(?:\d+|\d{1,3}(?:\.\d{3})+)(?:,\d{1,2})?$/.test(amount);
    const value = valid ? Number(amount.replaceAll('.', '').replace(',', '.')) : 0;
    const shown = value > 0 ? '$ ' + cop.format(value) : (amount || '{monto}');
    const body = [name, text.replaceAll('{monto}', shown)].filter(Boolean).join(' ');
    el('try-preview-title').textContent = title;
    el('try-preview-body').textContent = body;
    return { title, body, seconds, validAmount: !text.includes('{monto}') || value > 0 };
}
const tryForm = el('try-form');
const tryStatus = el('try-status');
tryForm.addEventListener('input', tryFields);
tryFields();
tryForm.addEventListener('submit', async event => {
    event.preventDefault();
    const { title, body, seconds, validAmount } = tryFields();
    if (!title || !body) {
        tryStatus.textContent = 'Completa el título y el mensaje.';
        return;
    }
    if (!validAmount) {
        tryStatus.textContent = 'Escribe un monto mayor que cero. Por ejemplo, 50.000,00.';
        return;
    }
    if (!Number.isInteger(seconds) || seconds < 0 || seconds > 86400) {
        tryStatus.textContent = 'Escribe los segundos de espera, desde 0.';
        return;
    }
    const send = el('try-send');
    send.disabled = true;
    try {
        await prepararPrueba();
        const at = seconds === 0 ? Date.now() : Date.now() + seconds * 1000 + 1500;
        try {
            await enviarAvisoPush(title, body, at, 'prueba-barra');
        } catch (error) {
            if (enElCelular()) throw error; // en el celular el permiso es obligatorio
            // En la web seguimos: el aviso se muestra dentro de la app aunque falle el push.
        }
        if (seconds === 0) {
            deliver('Prueba', title, body, 'prueba-barra');
            tryStatus.textContent = (enElCelular() || permission() === 'granted')
                ? 'Enviada. Mírala en la barra de notificaciones del celular.'
                : 'Aviso mostrado en la app. Activa las notificaciones del sistema para que llegue a la barra.';
        } else {
            tryStatus.textContent = 'Programada para dentro de ' + seconds + (seconds === 1 ? ' segundo.' : ' segundos.') + ' Puedes cerrar la app: llega en la barra de notificaciones.';
            const plugin = avisosNativos();
            const exact = plugin ? await plugin.checkExactNotificationSetting().catch(() => null) : null;
            if (exact && exact.exact_alarm !== 'granted') {
                tryStatus.textContent += ' Si no llega a la hora, en Ajustes permite las alarmas exactas de esta app.';
            }
        }
    } catch (error) {
        tryStatus.textContent = mensajeFallo(error);
    } finally {
        send.disabled = false;
    }
});
el('custom-cancel').addEventListener('click', () => {
    if (!write(scheduleKey, null)) {
        customStatus.textContent = 'No se pudo cancelar la notificación.';
        return;
    }
    loadSchedule();
    customStatus.textContent = 'Notificación cancelada.';
    syncPush('custom');
    cancelarAvisoPush('falsa');
});
window.addEventListener('storage', event => {
    if (event.key === scheduleKey) loadSchedule();
    if (event.key === historyKey) showHistory(read(historyKey, []));
    if (event.key === derivKey) {
        loadDeriv();
        if (!customDirty && !read(scheduleKey)) useDeriv();
    }
});
document.addEventListener('visibilitychange', () => {
    if (!document.hidden) {
        showPermission();
        checkSchedule();
        configurePush();
    }
});

// Web Push es opcional. El alojamiento estático sigue funcionando con avisos locales.
const pushEndpoint = './api/avisos';
const pushButton = el('enable-push');
const pushStatus = el('push-status');
let subscription;
let publicKey;
let pendingWithdrawals;
let registration;
const localOnly = 'Mantén la app abierta en segundo plano. Si la cierras, verás los avisos pendientes al volver.';

function pendingNotices(group) {
    if (group === 'custom') {
        const notice = read(scheduleKey);
        return notice ? [{ ...notice, tag: 'prueba-' + notice.at }] : [];
    }
    const settings = savedDeriv();
    if (!settings.enabled) return [];
    if (!pendingWithdrawals) return null; // No borrar retiros mientras se carga la vinculación.
    const rate = read('nequi-usd-cop-rate')?.rate || 3490.52;
    return pendingWithdrawals.map(item => ({
        tag: item.reference, at: item.at, title: settings.title,
        body: derivBody(settings, '$ ' + cop.format(Math.round(item.netCents * rate) / 100)),
    }));
}

async function saveTimes(target, group, times) {
    const response = await fetch(pushEndpoint, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ subscription: target, group, times }),
        signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) throw Error();
}

async function syncPush(group) {
    if (!subscription && !read('nequi-test-push-enabled')) return;
    try {
        await system.withLock('programar-' + group, async () => {
            const notices = pendingNotices(group);
            if (!notices) return;
            // Invalida la programación anterior en el dispositivo incluso sin conexión.
            await system.save(group, notices);
            if (!subscription) return;
            await saveTimes(subscription, group, notices.map(item => item.at));
        });
    } catch {
        pushStatus.textContent = 'No se pudo sincronizar la programación. ' + localOnly;
    }
}

function showPushState() {
    if (avisosActivos()) {
        pushButton.hidden = true;
        return;
    }
    pushButton.hidden = false;
    pushButton.textContent = subscription ? 'Desactivar con la app cerrada' : 'Activar con la app cerrada';
    pushStatus.textContent = subscription
        ? 'Avisos activos con la app cerrada para pruebas programadas y retiros ya sincronizados.'
        : 'Activa Web Push para recibir avisos con la app cerrada. Solo se enviarán la suscripción, el tipo de aviso y las horas.';
    if (subscription) {
        syncPush('custom');
        syncPush('deriv');
    }
}

async function configurePush() {
    if (permission() !== 'granted') return;
    pushStatus.textContent = localOnly;
    if (!('PushManager' in window) || !navigator.serviceWorker) return;
    try {
        const res = await fetch(pushEndpoint, { cache: 'no-store', signal: AbortSignal.timeout(8000) });
        if (!res.ok) throw Error();
        const config = await res.json();
        if (!config.publicKey) throw Error();
        publicKey = config.publicKey;
        registration = await navigator.serviceWorker.ready;
        subscription = await registration.pushManager.getSubscription();
        showPushState();
    } catch {
        pushButton.hidden = avisosActivos() || !subscription;
    }
}

pushButton.addEventListener('click', async () => {
    pushButton.disabled = true;
    try {
        if (subscription) {
            const old = subscription.toJSON();
            if (!await subscription.unsubscribe()) throw Error();
            subscription = null;
            write('nequi-test-push-enabled', null);
            await Promise.all(['custom', 'deriv'].map(group => system.withLock('programar-' + group, async () => {
                await system.save(group, []);
                await saveTimes(old, group, []).catch(() => {});
            })));
        } else {
            const raw = atob(publicKey.replaceAll('-', '+').replaceAll('_', '/'));
            subscription = await registration.pushManager.subscribe({
                userVisibleOnly: true,
                applicationServerKey: Uint8Array.from(raw, c => c.charCodeAt(0)),
            });
            write('nequi-test-push-enabled', true);
        }
        showPushState();
    } catch {
        pushStatus.textContent = 'No se pudo cambiar la suscripción. Revisa tu conexión y los permisos del sistema.';
    } finally {
        pushButton.disabled = false;
    }
});
window.addEventListener('nequi:test-pending', event => {
    pendingWithdrawals = Array.isArray(event.detail) ? event.detail : [];
    syncPush('deriv');
    programarDerivPush().catch(() => {});
});
window.addEventListener('online', configurePush);
configurePush();
loadSchedule();
reenviarProgramadas();
