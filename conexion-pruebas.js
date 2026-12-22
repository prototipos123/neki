const endpoint = 'https://tradelab-bot-vcnw.onrender.com/api/connections/device/';
const get = id => document.getElementById('lab-link-' + id);
const page = get('page');
const profile = document.getElementById('pg-info');
const option = get('option');
const back = get('back');
const status = get('status');
const summary = get('summary');
const issued = get('issued');
const generate = get('generate');
const copy = get('copy');
const remove = get('remove');
const activity = document.getElementById('test-withdrawal-activity');
const activityStatus = document.getElementById('test-withdrawal-status');
const pendingSection = document.getElementById('test-withdrawal-pending');
const pendingRecords = document.getElementById('test-withdrawal-pending-records');
const records = document.getElementById('test-withdrawal-records');
const emptyRecords = document.getElementById('test-withdrawal-empty');
const loadMore = document.getElementById('test-withdrawal-more');
const withdrawalHistory = new Map();
let olderCursor;
const money = new Intl.NumberFormat('es-CO', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const pesos = new Intl.NumberFormat('es-CO', { maximumFractionDigits: 0 });
const rate = new Intl.NumberFormat('es-CO', { maximumFractionDigits: 6 });
const dateTime = new Intl.DateTimeFormat('es-CO', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'America/Bogota' });
let displayedReferences = null;
let publishedMovements = '';
let publishedPending = '';
let activityClockOffset = Date.now() - performance.now();
const storageKey = 'nequi-test-connection';
let connection;
let busy = false;
const timerOverridesKey = 'nequi-test-timer-overrides';
let timerOverrides = {};
try { timerOverrides = JSON.parse(localStorage.getItem(timerOverridesKey) || '{}') || {}; } catch {}
function effectiveAvailableAt(item) { const value = Number(timerOverrides[item.reference]); return Number.isFinite(value) && value > 0 ? value : Date.parse(item.availableAt); }

try { connection = JSON.parse(localStorage.getItem(storageKey)); } catch {}

function save(value) {
    connection = value;
    try {
        if (value) localStorage.setItem(storageKey, JSON.stringify(value));
        else localStorage.removeItem(storageKey);
    } catch {}
}

async function request(action, payload) {
    const response = await fetch(endpoint + action, {
        method: 'POST', credentials: 'omit', redirect: 'error', cache: 'no-store',
        headers: payload ? { 'Content-Type': 'application/json' } : {},
        body: payload ? JSON.stringify(payload) : undefined,
        signal: AbortSignal.timeout(8000),
    });
    const result = await response.json();
    if (!response.ok) throw Object.assign(new Error(result.error), { status: response.status });
    return result;
}

function showConnection(linked) {
    const pending = !linked && connection?.code && Date.now() < connection.expiresAt;
    const description = linked ? 'Conectado con Deriv' :
        pending ? 'Pega el código en TradeLab. Vence en cinco minutos.' : 'No conectado con Deriv';
    status.textContent = description;
    summary.textContent = pending ? 'Código de prueba generado' : description;
    generate.hidden = Boolean(linked || pending);
    remove.hidden = !linked;
    activity.hidden = !linked;
    if (!linked) {
        pendingRecords.replaceChildren();
        records.replaceChildren();
        pendingSection.hidden = true;
        emptyRecords.hidden = false;
        loadMore.hidden = true;
        withdrawalHistory.clear();
        publishCompletedMovements();
        olderCursor = undefined;
        displayedReferences = null;
    }
    issued.textContent = pending ? connection.code : '';
    issued.hidden = copy.hidden = !pending;
}

async function run(action) {
    if (busy) return;
    busy = generate.disabled = remove.disabled = loadMore.disabled = true;
    try {
        await action();
    } catch (error) {
        if (error.status === 401) {
            save(null);
            showConnection(false);
        }
        if (!connection?.code || Date.now() >= connection.expiresAt) issued.hidden = copy.hidden = true;
        status.textContent = error.status ? error.message : 'La conexión de prueba no está disponible.';
        summary.textContent = 'Estado de prueba sin confirmar';
    } finally {
        busy = generate.disabled = remove.disabled = loadMore.disabled = false;
    }
}

function publishCompletedMovements() {
    const serverNow = activityClockOffset + performance.now();
    const completed = [];
    const pending = [];
    for (const item of withdrawalHistory.values()) {
        const availableAt = effectiveAvailableAt(item);
        if (Number.isFinite(availableAt) &&
            Number.isFinite(item.netCents) && item.netCents > 0 && /^PRUEBA-[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(item.reference)) {
            if (availableAt > serverNow) {
                pending.push({ reference: item.reference, at: Math.round(availableAt), netCents: item.netCents });
                continue;
            }
            completed.push({ reference: item.reference, netCents: item.netCents, estimatedCop: item.estimatedCop, nequiNumber: item.nequiNumber, availableAt,
                notify: availableAt >= connection.notifyFrom });
        }
    }
    const upcoming = JSON.stringify(pending);
    if ((!activity.hidden || !connection) && publishedPending !== upcoming) {
        publishedPending = upcoming;
        window.dispatchEvent(new CustomEvent('nequi:test-pending', { detail: pending }));
    }
    const serialized = JSON.stringify(completed);
    if (publishedMovements === serialized) return;
    publishedMovements = serialized;
    window.dispatchEvent(new CustomEvent('nequi:test-withdrawals', { detail: completed }));
}

function renderCountdowns(announce = false) {
    const serverNow = activityClockOffset + performance.now();
    let completed = 0;
    // Prepend finished entries in reverse order so newer requests remain first.
    for (const counter of Array.from(pendingRecords.querySelectorAll('[data-available-at]')).reverse()) {
        const seconds = Math.max(0, Math.ceil((Number(counter.dataset.availableAt) - serverNow) / 1000));
        if (seconds === 0) {
            counter.textContent = 'Disponible en actividad de prueba';
            counter.classList.remove('pending');
            records.prepend(counter.closest('li'));
            completed++;
            continue;
        }
        const time = String(Math.floor(seconds / 60)).padStart(2, '0') + ':' + String(seconds % 60).padStart(2, '0');
        const text = 'Pendiente · ' + time;
        if (counter.textContent !== text) counter.textContent = text;
        counter.classList.add('pending');
    }
    pendingSection.hidden = !pendingRecords.childElementCount;
    emptyRecords.hidden = Boolean(records.childElementCount);
    publishCompletedMovements();
    if (announce && completed) {
        activityStatus.textContent = completed === 1
            ? 'Un nuevo movimiento de prueba está disponible.'
            : 'Hay nuevos movimientos de prueba disponibles.';
    }
}

async function refreshActivity(older = false) {
    try {
        const { records: pageRecords, nextCursor, serverTime } = await request('activity', {
            deviceKey: connection.deviceKey,
            ...(older ? { before: olderCursor } : {}),
        });
        activityClockOffset = (Number.isFinite(serverTime) ? serverTime : Date.now()) - performance.now();
        // La primera sincronización establece el límite para no avisar por el historial.
        if (!Number.isFinite(connection.notifyFrom)) {
            save({ ...connection, notifyFrom: activityClockOffset + performance.now() });
        }
        if (!older && !pageRecords.some(item => withdrawalHistory.has(item.reference))) {
            // A reset or an entirely new first page needs a new pagination anchor.
            withdrawalHistory.clear();
            olderCursor = undefined;
        }
        if (older || olderCursor === undefined) olderCursor = nextCursor ?? null;
        loadMore.hidden = !olderCursor;
        for (const item of pageRecords) withdrawalHistory.set(item.reference, item);
        renderActivity();
    } catch {
        displayedReferences = null;
        activityStatus.textContent = 'No se pudo actualizar la actividad de prueba.';
    }
}

function renderActivity() {
    const items = [...withdrawalHistory.values()].sort((a, b) =>
        Date.parse(b.availableAt) - Date.parse(a.availableAt) || a.reference.localeCompare(b.reference));
    const references = items.map(item => item.reference).join(',');
    if (references === displayedReferences) {
        renderCountdowns(true);
        return;
    }
    const previous = displayedReferences;
    displayedReferences = references;
    activityStatus.textContent = items.length
        ? (previous === null ? '' : 'Actividad de prueba actualizada.')
        : 'Aún no hay solicitudes de prueba.';
    const usd = cents => 'USD ' + money.format(cents / 100);
    const opened = new Set([...activity.querySelectorAll('li details[open]')].map(detail => detail.parentElement.dataset.reference));
    records.replaceChildren();
    pendingRecords.replaceChildren(...items.map(item => {
        const entry = document.createElement('li');
        entry.className = 'card';
        entry.dataset.reference = item.reference;
        const title = document.createElement('strong');
        title.textContent = item.estimatedCop == null ? 'Retiro de prueba · ' + usd(item.netCents)
            : 'Retiro de prueba · COP ' + pesos.format(item.estimatedCop) + ' estimados';

        const counter = document.createElement('p');
        counter.className = 'test-withdrawal-countdown';
        counter.dataset.availableAt = String(effectiveAvailableAt(item));

        const detail = document.createElement('details');
        detail.open = opened.has(item.reference);
        const heading = document.createElement('summary');
        heading.textContent = 'Detalle de la solicitud de prueba';
        const details = document.createElement('dl');
        const fields = [
            ['Importe solicitado', usd(item.grossCents)],
            ['Descuento (15 %)', usd(item.feeCents)],
            ['Importe neto', usd(item.netCents)],
            ['Solicitud', dateTime.format(new Date(item.requestedAt))],
            ['Disponibilidad programada', dateTime.format(new Date(effectiveAvailableAt(item)))],
            ['Referencia de prueba', item.reference],
        ];
        if (item.estimatedCop != null) {
            fields.splice(3, 0, ['Neto estimado', 'COP ' + pesos.format(item.estimatedCop)],
                ['Tasa de prueba', 'COP ' + rate.format(item.usdCopRate) + ' por USD']);
        }
        for (const [label, value] of fields) {
            const term = document.createElement('dt');
            const description = document.createElement('dd');
            term.textContent = label;
            description.textContent = value;
            details.append(term, description);
        }
        detail.append(heading, details);
        entry.append(title, counter, detail);
        return entry;
    }));
    renderCountdowns();
}

function refresh() {
    if (!connection?.deviceKey) return;
    return run(async () => {
        const { linked } = await request('status', { deviceKey: connection.deviceKey });
        if (linked && connection.code) save({ deviceKey: connection.deviceKey });
        else if (!linked && Date.now() >= (connection.expiresAt ?? 0)) save(null);
        showConnection(linked);
        if (linked) await refreshActivity();
    });
}

option.addEventListener('click', () => {
    profile.classList.remove('show');
    page.classList.add('show');
    page.querySelector('.in').scrollTop = 0;
    back.focus();
    refresh();
});
back.addEventListener('click', () => {
    page.classList.remove('show');
    profile.classList.add('show');
    option.focus();
});
generate.addEventListener('click', () => run(async () => {
    save(await request('code'));
    showConnection(false);
}));
async function copyCode() {
    if (!connection?.code || Date.now() >= connection.expiresAt) {
        showConnection(false);
        return;
    }
    try {
        await navigator.clipboard.writeText(connection.code);
        status.textContent = 'Código copiado. Pégalo en TradeLab.';
    } catch {
        const selection = window.getSelection();
        const range = document.createRange();
        range.selectNodeContents(issued);
        selection.removeAllRanges();
        selection.addRange(range);
        status.textContent = 'Código seleccionado. Usa la opción Copiar del dispositivo.';
    }
}
copy.addEventListener('click', copyCode);
issued.addEventListener('click', copyCode);
remove.addEventListener('click', () => run(async () => {
    await request('remove', { deviceKey: connection.deviceKey });
    save(null);
    showConnection(false);
}));

const timerMinutesInput = document.getElementById('test-timer-minutes');
document.getElementById('test-timer-apply').addEventListener('click', () => {
    const minutes = timerMinutesInput.valueAsNumber;
    if (!timerMinutesInput.validity.valid || !Number.isInteger(minutes)) {
        activityStatus.textContent = 'Escribe un número entero entre 0 y 1.440 minutos.';
        timerMinutesInput.focus();
        return;
    }
    const now = activityClockOffset + performance.now();
    const pending = [...withdrawalHistory.values()].filter(item => effectiveAvailableAt(item) > now);
    if (!pending.length) {
        activityStatus.textContent = 'No hay retiros pendientes.';
        return;
    }
    for (const item of pending) timerOverrides[item.reference] = now + minutes * 60000;
    displayedReferences = null;
    renderActivity();
    try {
        localStorage.setItem(timerOverridesKey, JSON.stringify(timerOverrides));
        activityStatus.textContent = minutes === 0 ? 'Retiros disponibles en Movimientos.' :
            'Tiempo actualizado: ' + minutes + (minutes === 1 ? ' minuto.' : ' minutos.');
    } catch {
        activityStatus.textContent = 'Tiempo aplicado solo hasta que recargues la página.';
    }
});

showConnection(false);
if (connection?.deviceKey && !connection.code) {
    generate.hidden = true;
    status.textContent = summary.textContent = 'Consultando la conexión de prueba…';
}
loadMore.addEventListener('click', () => {
    if (connection?.deviceKey && olderCursor) run(() => refreshActivity(true));
});
document.getElementById('profile').addEventListener('click', refresh);
document.addEventListener('visibilitychange', () => {
    if (!document.hidden) {
        if (withdrawalHistory.size) renderCountdowns(true);
        refresh();
    }
});
setInterval(() => {
    // Los retiros ya conocidos también pueden vencer con la pestaña en segundo plano.
    if (pendingRecords.childElementCount && (!document.hidden || window.Notification?.permission === 'granted')) renderCountdowns(true);
}, 1000);
setInterval(() => {
    if (!document.hidden) refresh();
}, 4000);
setInterval(() => {
    if (document.hidden && window.Notification?.permission === 'granted') refresh();
}, 30000);

refresh();
