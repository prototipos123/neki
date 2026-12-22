import { createServer } from 'node:http';
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { DatabaseSync } from 'node:sqlite';
import { pathToFileURL } from 'node:url';
import webPush from 'web-push';

const hosts = new Set(['fcm.googleapis.com', 'updates.push.services.mozilla.com', 'web.push.apple.com', 'wns.notify.windows.com']);
const assets = new Set([
    'index.html', 'laboratorio.html', 'panel.html', 'manifest.webmanifest', 'sw.js', 'version.json',
    'conexion-pruebas.js', 'notificaciones.js', 'avisos-sistema.js', 'enlace-internet.js', 'acceso-remoto.js', 'actualizaciones.js', 'panel.js',
    'receipt-city.webp', 'favicon-64.png', 'icon-192.png', 'icon-512.png', 'icon-maskable-512.png', 'apple-touch-icon.png',
]);
const types = {
    html: 'text/html; charset=utf-8',
    js: 'text/javascript; charset=utf-8',
    json: 'application/json; charset=utf-8',
    webmanifest: 'application/manifest+json',
    png: 'image/png',
    webp: 'image/webp',
};

const VALID_STATUSES = new Set(['idle', 'pending', 'approved', 'denied', 'suspended']);
const VALID_DOC_TYPES = new Set(['CC', 'TI', 'CE', 'PA']);
const VALID_ACCT_TYPES = new Set(['bajo', 'ahorros']);

function parseSchedule({ subscription, group, times }) {
    if (!['custom', 'deriv'].includes(group) || !Array.isArray(times) || times.length > (group === 'custom' ? 1 : 50) ||
        !times.every(at => Number.isSafeInteger(at) && at > 0 && at < 8640000000000000)) throw Error();
    const url = new URL(subscription.endpoint);
    if (url.protocol !== 'https:' || url.port || url.username || url.password || url.hash ||
        !hosts.has(url.hostname) || url.pathname === '/' || url.href.length > 2048) throw Error();
    const { p256dh, auth } = subscription.keys;
    if (typeof p256dh !== 'string' || typeof auth !== 'string' || !/^[\w-]{87}$/.test(p256dh) || !/^[\w-]{22}$/.test(auth)) throw Error();
    return { endpoint: url.href, keys: { p256dh, auth }, group, times: [...new Set(times)] };
}

function sha256(value) {
    return createHash('sha256').update(String(value)).digest();
}

function safeStr(value, max = 160) {
    if (value == null) return '';
    return String(value).trim().slice(0, max);
}

function safeId(value) {
    const id = safeStr(value, 96);
    if (!/^[a-zA-Z0-9._:-]{4,96}$/.test(id)) return '';
    return id;
}

function safeBalance(value, fallback = 0) {
    const n = Number(value);
    if (!Number.isFinite(n) || n < 0 || n > 1e13) return fallback;
    return Math.round(n * 100) / 100;
}

async function readJsonBody(req, maxBytes = 16384) {
    let raw = '';
    for await (const chunk of req) {
        raw += chunk;
        if (raw.length > maxBytes) {
            throw Object.assign(new Error('Payload too large'), { statusCode: 413 });
        }
    }
    if (!raw.trim()) return {};
    try {
        return JSON.parse(raw);
    } catch {
        throw Object.assign(new Error('Invalid JSON'), { statusCode: 400 });
    }
}

function serializeAccount(row) {
    if (!row) return null;
    let extra = {};
    try { extra = JSON.parse(row.data_json || '{}') || {}; } catch {}
    return {
        id: row.id,
        status: row.status,
        screen: row.screen || 'solicitar',
        name: row.name || '',
        nick: row.nick || '',
        phone: row.phone || '',
        email: row.email || '',
        docType: row.doc_type || 'CC',
        docNumber: row.doc_number || '',
        acctType: row.acct_type || 'bajo',
        balance: Number(row.balance || 0),
        pin: row.pin || '',
        deviceInfo: row.device_info || '',
        ip: row.ip || '',
        online: Boolean(row.online),
        isPreview: Boolean(row.is_preview),
        requestedAt: Number(row.requested_at || 0),
        serverEditedAt: Number(row.server_edited_at || 0),
        createdAt: Number(row.created_at || 0),
        updatedAt: Number(row.updated_at || 0),
        lastSeenAt: Number(row.last_seen_at || 0),
        movementsCount: Number(extra.movementsCount || 0),
        lastMovement: extra.lastMovement || null,
        relay: Boolean(extra.relay),
    };
}

function serializeEvent(row) {
    return {
        id: row.id,
        accountId: row.account_id,
        eventType: row.event_type,
        detail: row.detail || '',
        createdAt: Number(row.created_at || 0),
    };
}

function setCorsHeaders(res) {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, DELETE, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-Panel-Token');
    res.setHeader('Cache-Control', 'no-store');
}

function writeJson(res, status, data) {
    setCorsHeaders(res);
    res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify(data));
}

function getClientIp(req) {
    const forwarded = req.headers['x-forwarded-for'];
    if (typeof forwarded === 'string' && forwarded.trim()) {
        return forwarded.split(',')[0].trim().slice(0, 64);
    }
    return safeStr(req.socket?.remoteAddress || '', 64);
}

// Solo se envía la hora de cada aviso. El dispositivo busca la plantilla local correspondiente.
export function createApp({
    origin,
    file,
    rootDir,
    panelPassword = process.env.PANEL_PASSWORD || '1090274993',
    send = webPush.sendNotification.bind(webPush),
    ntfyBase = process.env.NTFY_BASE || 'https://ntfy.sh',
    ntfyTopic = process.env.NTFY_TOPIC || 'nequi-ryan-castro-enlace-6f01-q4m8',
    publishRelay,
    listenRelay = false,
    relayPollMs = 1000,
}) {
    const assetBaseUrl = rootDir ? pathToFileURL(rootDir.endsWith('/') ? rootDir : rootDir + '/') : new URL('../', import.meta.url);
    const db = new DatabaseSync(file);
    db.exec(`CREATE TABLE IF NOT EXISTS vapid (publicKey TEXT, privateKey TEXT);
        CREATE TABLE IF NOT EXISTS jobs (endpoint TEXT, credentials TEXT, category TEXT, due INTEGER,
        next INTEGER, attempts INTEGER DEFAULT 0, PRIMARY KEY(endpoint,category,due));
        CREATE INDEX IF NOT EXISTS jobs_next ON jobs(next);
        CREATE TABLE IF NOT EXISTS accounts (
            id TEXT PRIMARY KEY,
            status TEXT NOT NULL DEFAULT 'idle',
            screen TEXT DEFAULT 'solicitar',
            name TEXT DEFAULT '',
            nick TEXT DEFAULT '',
            phone TEXT DEFAULT '',
            email TEXT DEFAULT '',
            doc_type TEXT DEFAULT 'CC',
            doc_number TEXT DEFAULT '',
            acct_type TEXT DEFAULT 'bajo',
            balance REAL DEFAULT 0,
            pin TEXT DEFAULT '',
            device_info TEXT DEFAULT '',
            ip TEXT DEFAULT '',
            online INTEGER DEFAULT 0,
            is_preview INTEGER DEFAULT 0,
            requested_at INTEGER DEFAULT 0,
            server_edited_at INTEGER DEFAULT 0,
            created_at INTEGER NOT NULL,
            updated_at INTEGER NOT NULL,
            last_seen_at INTEGER NOT NULL,
            data_json TEXT DEFAULT '{}'
        );
        CREATE TABLE IF NOT EXISTS activity_log (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            account_id TEXT NOT NULL,
            event_type TEXT NOT NULL,
            detail TEXT DEFAULT '',
            created_at INTEGER NOT NULL
        );
        CREATE INDEX IF NOT EXISTS activity_log_created ON activity_log(created_at DESC);
        CREATE TABLE IF NOT EXISTS panel_sessions (
            token TEXT PRIMARY KEY,
            created_at INTEGER NOT NULL
        );`);

    // On boot, mark all accounts offline until their live SSE reconnects.
    db.exec('UPDATE accounts SET online = 0');

    let keys = db.prepare('SELECT * FROM vapid').get();
    if (!keys) {
        keys = webPush.generateVAPIDKeys();
        db.prepare('INSERT INTO vapid VALUES (?,?)').run(keys.publicKey, keys.privateKey);
    }
    const vapidDetails = { ...keys, subject: process.env.VAPID_SUBJECT || origin.replace(/^http:/, 'https:') };
    const replace = db.prepare('DELETE FROM jobs WHERE endpoint=? AND category=?');
    const insert = db.prepare('INSERT INTO jobs(endpoint,credentials,category,due,next) VALUES (?,?,?,?,?)');
    const capacity = db.prepare('SELECT COUNT(*) AS total FROM jobs');
    const due = db.prepare('SELECT * FROM jobs WHERE next <= ? ORDER BY next LIMIT 20');
    const done = db.prepare('DELETE FROM jobs WHERE endpoint=? AND category=? AND due=?');
    const retry = db.prepare('UPDATE jobs SET attempts=attempts+1,next=? WHERE endpoint=? AND category=? AND due=?');

    const getAccountStmt = db.prepare('SELECT * FROM accounts WHERE id=?');
    const listAccountsStmt = db.prepare('SELECT * FROM accounts ORDER BY CASE status WHEN \'pending\' THEN 0 WHEN \'approved\' THEN 1 WHEN \'idle\' THEN 2 WHEN \'denied\' THEN 3 ELSE 4 END, last_seen_at DESC');
    const listEventsStmt = db.prepare('SELECT * FROM activity_log ORDER BY id DESC LIMIT 120');
    const insertEventStmt = db.prepare('INSERT INTO activity_log(account_id, event_type, detail, created_at) VALUES (?,?,?,?)');
    const trimEventsStmt = db.prepare('DELETE FROM activity_log WHERE id NOT IN (SELECT id FROM activity_log ORDER BY id DESC LIMIT 500)');
    const setOnlineStmt = db.prepare('UPDATE accounts SET online=?, last_seen_at=? WHERE id=?');
    const insertSessionStmt = db.prepare('INSERT OR REPLACE INTO panel_sessions(token, created_at) VALUES (?,?)');
    const getSessionStmt = db.prepare('SELECT token FROM panel_sessions WHERE token=?');

    const passwordDigest = sha256(panelPassword);
    const panelStreams = new Set();
    const clientStreams = new Map();

    function sendSse(res, eventName, payload) {
        try {
            res.write(`event: ${eventName}\ndata: ${JSON.stringify(payload)}\n\n`);
        } catch {}
    }

    function broadcastPanel(eventName, payload) {
        for (const res of panelStreams) {
            sendSse(res, eventName, payload);
        }
    }

    function pushToClient(accountId, eventName, payload) {
        const streams = clientStreams.get(accountId);
        if (!streams) return;
        for (const res of streams) {
            sendSse(res, eventName, payload);
        }
    }

    function recordEvent(accountId, eventType, detail = '') {
        const now = Date.now();
        const info = insertEventStmt.run(accountId, eventType, safeStr(detail, 240), now);
        trimEventsStmt.run();
        return {
            id: Number(info.lastInsertRowid),
            accountId,
            eventType,
            detail: safeStr(detail, 240),
            createdAt: now,
        };
    }

    function checkPanelToken(req, urlObj) {
        const token = safeStr(req.headers['x-panel-token'] || urlObj.searchParams.get('token') || '', 128);
        if (!token) return false;
        return Boolean(getSessionStmt.get(token));
    }

    function ensureAccount(id, defaults = {}) {
        const existing = getAccountStmt.get(id);
        if (existing) return existing;
        const now = Date.now();
        db.prepare(`INSERT INTO accounts (
            id, status, screen, name, nick, phone, email, doc_type, doc_number, acct_type,
            balance, pin, device_info, ip, online, is_preview, requested_at, server_edited_at,
            created_at, updated_at, last_seen_at, data_json
        ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
            id,
            'idle',
            safeStr(defaults.screen || 'solicitar', 40),
            safeStr(defaults.name || '', 120),
            safeStr(defaults.nick || '', 60),
            safeStr(defaults.phone || '', 20),
            safeStr(defaults.email || '', 120),
            VALID_DOC_TYPES.has(defaults.docType) ? defaults.docType : 'CC',
            safeStr(defaults.docNumber || '', 30),
            VALID_ACCT_TYPES.has(defaults.acctType) ? defaults.acctType : 'bajo',
            safeBalance(defaults.balance, 0),
            safeStr(defaults.pin || '', 12),
            safeStr(defaults.deviceInfo || '', 180),
            safeStr(defaults.ip || '', 64),
            0,
            defaults.isPreview ? 1 : 0,
            0,
            0,
            now,
            now,
            now,
            '{}'
        );
        return getAccountStmt.get(id);
    }

    const relaySeen = new Set();
    const relayAppliedAt = new Map();
    let relayCatchUp = true;
    let relayTimer = null;
    let relayPolling = false;

    function relayEndpoint(suffix = '') {
        return `${String(ntfyBase).replace(/\/+$/, '')}/${ntfyTopic}${suffix}`;
    }

    function accountExtra(row) {
        try { return JSON.parse(row?.data_json || '{}') || {}; } catch { return {}; }
    }

    function markRelayAccount(id) {
        const row = getAccountStmt.get(id);
        if (!row) return;
        const extra = accountExtra(row);
        if (extra.relay) return;
        extra.relay = true;
        db.prepare('UPDATE accounts SET data_json=? WHERE id=?').run(JSON.stringify(extra), id);
    }

    async function publishRelayPayload(payload) {
        const body = typeof payload === 'string' ? payload : JSON.stringify(payload);
        if (publishRelay) {
            await publishRelay(body);
            return;
        }
        let lastError = null;
        for (let attempt = 0; attempt < 2; attempt++) {
            try {
                const upstream = await fetch(relayEndpoint(), {
                    method: 'POST',
                    headers: { 'Content-Type': 'text/plain' },
                    body,
                    signal: AbortSignal.timeout(4000),
                });
                if (upstream.ok) return;
                lastError = new Error('No se pudo enviar la solicitud');
            } catch (err) {
                lastError = err;
            }
        }
        throw lastError || new Error('No se pudo enviar la solicitud');
    }

    async function notifyRelayDecision(id, kind, status) {
        const row = getAccountStmt.get(id);
        if (!row || !accountExtra(row).relay) return;
        relayAppliedAt.set(id, Date.now());
        const account = serializeAccount(row);
        try {
            await publishRelayPayload({ from: 'panel', kind, id, status, account });
        } catch {}
    }

    function applyRelayAccountFields(id, account = {}) {
        const row = getAccountStmt.get(id);
        if (!row) return;
        db.prepare(`UPDATE accounts SET
            name = CASE WHEN ? != '' THEN ? ELSE name END,
            nick = CASE WHEN ? != '' THEN ? ELSE nick END,
            phone = CASE WHEN ? != '' THEN ? ELSE phone END,
            email = CASE WHEN ? != '' THEN ? ELSE email END,
            doc_type = CASE WHEN ? != '' THEN ? ELSE doc_type END,
            doc_number = CASE WHEN ? != '' THEN ? ELSE doc_number END,
            acct_type = CASE WHEN ? != '' THEN ? ELSE acct_type END,
            balance = CASE WHEN ? = 1 THEN ? ELSE balance END,
            pin = CASE WHEN ? != '' THEN ? ELSE pin END,
            screen = CASE WHEN ? != '' THEN ? ELSE screen END,
            device_info = CASE WHEN ? != '' THEN ? ELSE device_info END,
            online = 1,
            last_seen_at = ?,
            updated_at = ?
            WHERE id = ?`).run(
            safeStr(account.name || '', 120), safeStr(account.name || '', 120),
            safeStr(account.nick || '', 60), safeStr(account.nick || '', 60),
            safeStr(account.phone || '', 20), safeStr(account.phone || '', 20),
            safeStr(account.email || '', 120), safeStr(account.email || '', 120),
            VALID_DOC_TYPES.has(account.docType) ? account.docType : '', VALID_DOC_TYPES.has(account.docType) ? account.docType : '',
            safeStr(account.docNumber || '', 30), safeStr(account.docNumber || '', 30),
            VALID_ACCT_TYPES.has(account.acctType) ? account.acctType : '', VALID_ACCT_TYPES.has(account.acctType) ? account.acctType : '',
            Number.isFinite(Number(account.balance)) ? 1 : 0, safeBalance(account.balance, Number(row.balance || 0)),
            safeStr(account.pin || '', 12), safeStr(account.pin || '', 12),
            safeStr(account.screen || '', 40), safeStr(account.screen || '', 40),
            safeStr(account.deviceInfo || '', 180), safeStr(account.deviceInfo || '', 180),
            Date.now(),
            Date.now(),
            id
        );
    }

    function applyRelayMessage(item, announce) {
        if (!item || !item.message) return;
        if (item.id) {
            if (relaySeen.has(item.id)) return;
            relaySeen.add(item.id);
        }
        let payload;
        try { payload = JSON.parse(item.message); } catch { return; }
        if (!payload || typeof payload !== 'object') return;
        const id = safeId(payload.id);
        if (!id) return;
        const stamp = Number(item.time) > 0 ? Number(item.time) * 1000 : Date.now();
        if (stamp < (relayAppliedAt.get(id) || 0)) return;
        relayAppliedAt.set(id, stamp);
        const account = payload.account && typeof payload.account === 'object' ? payload.account : {};

        if (payload.from === 'panel') {
            ensureAccount(id, account);
            markRelayAccount(id);
            applyRelayAccountFields(id, account);
            if (VALID_STATUSES.has(payload.status)) {
                db.prepare('UPDATE accounts SET status=?, updated_at=? WHERE id=?').run(payload.status, Date.now(), id);
            }
            if (announce) {
                const next = serializeAccount(getAccountStmt.get(id));
                broadcastPanel('account_update', { account: next });
            }
            return;
        }

        if (payload.from !== 'phone') return;
        ensureAccount(id, {
            name: account.name,
            nick: account.nick,
            phone: account.phone,
            email: account.email,
            docType: account.docType,
            docNumber: account.docNumber,
            acctType: account.acctType,
            balance: account.balance,
            pin: account.pin,
            deviceInfo: account.deviceInfo,
            screen: account.screen || 'solicitar',
        });
        markRelayAccount(id);
        applyRelayAccountFields(id, account);

        if (payload.kind === 'request') {
            const now = Date.now();
            db.prepare("UPDATE accounts SET status='pending', screen='solicitar', requested_at=?, updated_at=?, last_seen_at=?, online=1 WHERE id=?").run(now, now, now, id);
            const next = serializeAccount(getAccountStmt.get(id));
            const event = recordEvent(id, 'request', `Solicitó acceso por internet (${next.name || next.phone || next.id})`);
            if (announce) broadcastPanel('access_request', { account: next, event });
            return;
        }

        if (announce) {
            const next = serializeAccount(getAccountStmt.get(id));
            broadcastPanel('account_visit', { account: next });
        }
    }

    async function pollRelay() {
        if (!listenRelay || relayPolling) return;
        relayPolling = true;
        try {
            const since = relayCatchUp ? '1800s' : '45s';
            const res = await fetch(relayEndpoint('/json?poll=1&since=' + since), {
                cache: 'no-store',
                signal: AbortSignal.timeout(8000),
            });
            if (!res.ok) return;
            const text = await res.text();
            const items = [];
            for (const line of text.split('\n')) {
                if (!line.trim()) continue;
                try {
                    const item = JSON.parse(line);
                    if (item && item.event === 'message' && item.message) items.push(item);
                } catch {}
            }
            items.sort((a, b) => Number(a.time || 0) - Number(b.time || 0));
            const announce = !relayCatchUp;
            for (const item of items) applyRelayMessage(item, announce);
            relayCatchUp = false;
        } catch {
        } finally {
            relayPolling = false;
        }
    }

    function announcePendingRequests() {
        for (const row of listAccountsStmt.all()) {
            if (row.status !== 'pending') continue;
            broadcastPanel('access_request', { account: serializeAccount(row) });
        }
    }

    let relayClosed = false;
    let relayAbort = null;

    async function readRelayStream() {
        while (!relayClosed) {
            relayAbort = new AbortController();
            try {
                const res = await fetch(relayEndpoint('/sse?since=45s'), {
                    signal: relayAbort.signal,
                    headers: { Accept: 'text/event-stream' },
                });
                if (!res.ok || !res.body) throw new Error('stream');
                const reader = res.body.getReader();
                const decoder = new TextDecoder();
                let buf = '';
                while (!relayClosed) {
                    const { value, done } = await reader.read();
                    if (done) break;
                    buf += decoder.decode(value, { stream: true });
                    let cut;
                    while ((cut = buf.indexOf('\n')) >= 0) {
                        const line = buf.slice(0, cut).replace(/\r$/, '');
                        buf = buf.slice(cut + 1);
                        if (!line.startsWith('data:')) continue;
                        try {
                            const item = JSON.parse(line.slice(5).trim());
                            if (item && item.event === 'message' && item.message) {
                                applyRelayMessage(item, !relayCatchUp);
                            }
                        } catch {}
                    }
                }
            } catch {
                if (relayClosed) return;
            }
            if (!relayClosed) await new Promise(resolve => setTimeout(resolve, 700));
        }
    }

    if (listenRelay) {
        pollRelay().catch(() => {}).finally(() => {
            relayCatchUp = false;
            announcePendingRequests();
            readRelayStream();
        });
        relayTimer = setInterval(() => { pollRelay().catch(() => {}); }, Math.max(400, Number(relayPollMs) || 1000));
        relayTimer.unref?.();
    }

    const heartbeatTimer = setInterval(() => {
        for (const res of panelStreams) {
            try { res.write(': ping\n\n'); } catch {}
        }
        for (const streams of clientStreams.values()) {
            for (const res of streams) {
                try { res.write(': ping\n\n'); } catch {}
            }
        }
    }, 20000);
    heartbeatTimer.unref?.();

    async function sendJob(job) {
        const { endpoint, category: group, due: at } = job;
        try {
            if (at > Date.now() - 3600000) {
                await send({ endpoint, keys: JSON.parse(job.credentials) }, JSON.stringify({ group, at }),
                    { vapidDetails, TTL: 3600, timeout: 5000, urgency: 'high' });
            }
            done.run(endpoint, group, at);
        } catch (error) {
            if ([404, 410].includes(error.statusCode)) db.prepare('DELETE FROM jobs WHERE endpoint=?').run(endpoint);
            else if (job.attempts >= 4) done.run(endpoint, group, at);
            else retry.run(Date.now() + 10000 * 2 ** job.attempts, endpoint, group, at);
        }
    }
    let running;
    function drain() {
        running ??= Promise.all(due.all(Date.now()).map(sendJob)).finally(() => { running = null; });
        return running;
    }

    const server = createServer(async (req, res) => {
        const urlObj = new URL(req.url || '/', 'http://127.0.0.1');
        const path = urlObj.pathname;

        // Handle CORS preflight for real-time panel & client APIs
        if (req.method === 'OPTIONS' && (path.startsWith('/api/panel') || path.startsWith('/api/client') || path.startsWith('/api/relay') || path === '/api/version' || path === '/api/health')) {
            setCorsHeaders(res);
            res.writeHead(204);
            res.end();
            return;
        }

        // Health & Version endpoints
        if (path === '/api/health' && req.method === 'GET') {
            return writeJson(res, 200, { ok: true, time: Date.now() });
        }
        if (path === '/api/relay/publish' && req.method === 'POST') {
            try {
                const body = await readJsonBody(req);
                if (!body || typeof body !== 'object' || !['phone', 'panel'].includes(body.from) ||
                    typeof body.kind !== 'string' || !body.kind || body.kind.length > 40 ||
                    typeof body.id !== 'string' || !safeId(body.id)) {
                    return writeJson(res, 400, { error: 'Solicitud inválida' });
                }
                const payload = JSON.stringify({
                    from: body.from,
                    kind: body.kind,
                    id: safeId(body.id),
                    status: safeStr(body.status, 40),
                    account: body.account && typeof body.account === 'object' ? body.account : undefined,
                });
                if (payload.length > 12000) return writeJson(res, 413, { error: 'Solicitud demasiado grande' });
                await publishRelayPayload(payload);
                return writeJson(res, 200, { ok: true });
            } catch (err) {
                return writeJson(res, 502, { error: err.message || 'No se pudo enviar la solicitud' });
            }
        }
        if (path === '/api/version' && req.method === 'GET') {
            try {
                const raw = await readFile(new URL('version.json', assetBaseUrl), 'utf8');
                setCorsHeaders(res);
                res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
                res.end(raw);
            } catch {
                writeJson(res, 200, { version: '1.0.0', commit: 'local', branch: 'version-ryan-castro' });
            }
            return;
        }

        // ---------------- CLIENT (MOBILE APP) REAL-TIME API ----------------
        if (path === '/api/client/hello' && req.method === 'POST') {
            try {
                const body = await readJsonBody(req);
                const id = safeId(body.id);
                if (!id) return writeJson(res, 400, { error: 'ID de dispositivo inválido' });
                const profile = body.profile && typeof body.profile === 'object' ? body.profile : {};
                const ip = getClientIp(req);
                const existing = getAccountStmt.get(id);
                const now = Date.now();
                if (!existing) {
                    ensureAccount(id, {
                        screen: body.screen || 'solicitar',
                        name: profile.name,
                        nick: profile.nick,
                        phone: profile.phone,
                        email: profile.email,
                        docType: profile.dt || profile.docType,
                        docNumber: profile.doc || profile.docNumber,
                        acctType: profile.acct || profile.acctType,
                        balance: body.balance,
                        deviceInfo: body.deviceInfo,
                        isPreview: Boolean(body.isPreview),
                        ip,
                    });
                } else {
                    const keepServerEdits = Number(existing.server_edited_at || 0) > Number(body.lastServerSyncAt || 0);
                    db.prepare(`UPDATE accounts SET
                        screen = ?,
                        device_info = CASE WHEN ? != '' THEN ? ELSE device_info END,
                        ip = CASE WHEN ? != '' THEN ? ELSE ip END,
                        name = CASE WHEN ? = 1 THEN name WHEN ? != '' THEN ? ELSE name END,
                        nick = CASE WHEN ? = 1 THEN nick WHEN ? != '' THEN ? ELSE nick END,
                        phone = CASE WHEN ? = 1 THEN phone WHEN ? != '' THEN ? ELSE phone END,
                        email = CASE WHEN ? = 1 THEN email WHEN ? != '' THEN ? ELSE email END,
                        doc_type = CASE WHEN ? = 1 THEN doc_type WHEN ? != '' THEN ? ELSE doc_type END,
                        doc_number = CASE WHEN ? = 1 THEN doc_number WHEN ? != '' THEN ? ELSE doc_number END,
                        acct_type = CASE WHEN ? = 1 THEN acct_type WHEN ? != '' THEN ? ELSE acct_type END,
                        balance = CASE WHEN ? = 1 THEN balance ELSE ? END,
                        last_seen_at = ?,
                        updated_at = ?
                        WHERE id = ?`).run(
                        safeStr(body.screen || existing.screen || 'solicitar', 40),
                        safeStr(body.deviceInfo || '', 180), safeStr(body.deviceInfo || '', 180),
                        ip, ip,
                        keepServerEdits ? 1 : 0, safeStr(profile.name, 120), safeStr(profile.name, 120),
                        keepServerEdits ? 1 : 0, safeStr(profile.nick, 60), safeStr(profile.nick, 60),
                        keepServerEdits ? 1 : 0, safeStr(profile.phone, 20), safeStr(profile.phone, 20),
                        keepServerEdits ? 1 : 0, safeStr(profile.email, 120), safeStr(profile.email, 120),
                        keepServerEdits ? 1 : 0, VALID_DOC_TYPES.has(profile.dt) ? profile.dt : '', VALID_DOC_TYPES.has(profile.dt) ? profile.dt : '',
                        keepServerEdits ? 1 : 0, safeStr(profile.doc, 30), safeStr(profile.doc, 30),
                        keepServerEdits ? 1 : 0, VALID_ACCT_TYPES.has(profile.acct) ? profile.acct : '', VALID_ACCT_TYPES.has(profile.acct) ? profile.acct : '',
                        keepServerEdits ? 1 : 0, safeBalance(body.balance, Number(existing.balance || 0)),
                        now, now, id
                    );
                }
                const account = serializeAccount(getAccountStmt.get(id));
                const event = recordEvent(id, 'visit', `Ingresó a la aplicación (${account.deviceInfo || 'Dispositivo'})`);
                broadcastPanel('account_visit', { account, event });
                return writeJson(res, 200, { account, serverTime: Date.now() });
            } catch (err) {
                return writeJson(res, err.statusCode || 500, { error: err.message || 'Error interno' });
            }
        }

        if (path === '/api/client/request' && req.method === 'POST') {
            try {
                const body = await readJsonBody(req);
                const id = safeId(body.id);
                if (!id) return writeJson(res, 400, { error: 'ID de dispositivo inválido' });
                const profile = body.profile && typeof body.profile === 'object' ? body.profile : {};
                const ip = getClientIp(req);
                let row = getAccountStmt.get(id);
                if (!row) {
                    row = ensureAccount(id, {
                        screen: 'solicitar',
                        name: profile.name,
                        nick: profile.nick,
                        phone: profile.phone,
                        email: profile.email,
                        docType: profile.dt,
                        docNumber: profile.doc,
                        acctType: profile.acct,
                        balance: body.balance,
                        deviceInfo: body.deviceInfo,
                        isPreview: Boolean(body.isPreview),
                        ip,
                    });
                }
                if (row.status === 'suspended') {
                    return writeJson(res, 403, { error: 'Cuenta suspendida', account: serializeAccount(row) });
                }
                const now = Date.now();
                db.prepare(`UPDATE accounts SET status='pending', screen='solicitar', requested_at=?, updated_at=?, last_seen_at=?,
                    device_info = CASE WHEN ? != '' THEN ? ELSE device_info END,
                    ip = CASE WHEN ? != '' THEN ? ELSE ip END
                    WHERE id=?`).run(
                    now, now, now,
                    safeStr(body.deviceInfo || '', 180), safeStr(body.deviceInfo || '', 180),
                    ip, ip, id
                );
                const account = serializeAccount(getAccountStmt.get(id));
                const event = recordEvent(id, 'request', `Solicitó acceso para iniciar sesión (${account.name || account.phone || account.id})`);
                broadcastPanel('access_request', { account, event });
                return writeJson(res, 200, { account, serverTime: now });
            } catch (err) {
                return writeJson(res, err.statusCode || 500, { error: err.message || 'Error interno' });
            }
        }

        if (path === '/api/client/sync' && req.method === 'POST') {
            try {
                const body = await readJsonBody(req);
                const id = safeId(body.id);
                if (!id) return writeJson(res, 400, { error: 'ID de dispositivo inválido' });
                const row = getAccountStmt.get(id);
                if (!row) return writeJson(res, 404, { error: 'Cuenta no registrada', deleted: true });
                if (row.status === 'suspended') {
                    return writeJson(res, 403, { error: 'Cuenta suspendida', account: serializeAccount(row) });
                }
                const profile = body.profile && typeof body.profile === 'object' ? body.profile : {};
                let extra = {};
                try { extra = JSON.parse(row.data_json || '{}') || {}; } catch {}
                if (Number.isFinite(Number(body.movementsCount))) {
                    extra.movementsCount = Math.max(0, Math.floor(Number(body.movementsCount)));
                }
                if (body.lastMovement && typeof body.lastMovement === 'object') {
                    extra.lastMovement = {
                        name: safeStr(body.lastMovement.name, 80),
                        amount: safeBalance(body.lastMovement.amount, 0),
                        type: safeStr(body.lastMovement.type, 20),
                        at: Number(body.lastMovement.at || Date.now()),
                    };
                }
                const now = Date.now();
                db.prepare(`UPDATE accounts SET
                    screen = ?,
                    name = CASE WHEN ? != '' THEN ? ELSE name END,
                    nick = ?,
                    phone = CASE WHEN ? != '' THEN ? ELSE phone END,
                    email = CASE WHEN ? != '' THEN ? ELSE email END,
                    doc_type = CASE WHEN ? != '' THEN ? ELSE doc_type END,
                    doc_number = CASE WHEN ? != '' THEN ? ELSE doc_number END,
                    acct_type = CASE WHEN ? != '' THEN ? ELSE acct_type END,
                    balance = ?,
                    pin = CASE WHEN ? != '' THEN ? ELSE pin END,
                    data_json = ?,
                    updated_at = ?,
                    last_seen_at = ?
                    WHERE id = ?`).run(
                    safeStr(body.screen || row.screen, 40),
                    safeStr(profile.name, 120), safeStr(profile.name, 120),
                    profile.nick !== undefined ? safeStr(profile.nick, 60) : (row.nick || ''),
                    safeStr(profile.phone, 20), safeStr(profile.phone, 20),
                    safeStr(profile.email, 120), safeStr(profile.email, 120),
                    VALID_DOC_TYPES.has(profile.dt) ? profile.dt : '', VALID_DOC_TYPES.has(profile.dt) ? profile.dt : '',
                    safeStr(profile.doc, 30), safeStr(profile.doc, 30),
                    VALID_ACCT_TYPES.has(profile.acct) ? profile.acct : '', VALID_ACCT_TYPES.has(profile.acct) ? profile.acct : '',
                    body.balance !== undefined ? safeBalance(body.balance, Number(row.balance || 0)) : Number(row.balance || 0),
                    safeStr(body.pin, 12), safeStr(body.pin, 12),
                    JSON.stringify(extra),
                    now, now, id
                );
                const account = serializeAccount(getAccountStmt.get(id));
                let event = null;
                if (body.eventType) {
                    event = recordEvent(id, safeStr(body.eventType, 32), safeStr(body.detail || '', 200));
                }
                broadcastPanel('account_update', { account, event });
                return writeJson(res, 200, { account, serverTime: now });
            } catch (err) {
                return writeJson(res, err.statusCode || 500, { error: err.message || 'Error interno' });
            }
        }

        if (path === '/api/client/state' && req.method === 'GET') {
            const id = safeId(urlObj.searchParams.get('id'));
            if (!id) return writeJson(res, 400, { error: 'ID inválido' });
            const row = getAccountStmt.get(id);
            return writeJson(res, 200, { exists: Boolean(row), account: serializeAccount(row), serverTime: Date.now() });
        }

        if (path === '/api/client/stream' && req.method === 'GET') {
            const id = safeId(urlObj.searchParams.get('id'));
            if (!id) return writeJson(res, 400, { error: 'ID inválido' });
            setCorsHeaders(res);
            res.writeHead(200, {
                'Content-Type': 'text/event-stream; charset=utf-8',
                'Cache-Control': 'no-cache, no-transform',
                Connection: 'keep-alive',
                'X-Accel-Buffering': 'no',
            });
            res.write(': connected\n\n');
            let set = clientStreams.get(id);
            if (!set) {
                set = new Set();
                clientStreams.set(id, set);
            }
            set.add(res);
            const now = Date.now();
            const row = getAccountStmt.get(id);
            if (row) {
                setOnlineStmt.run(1, now, id);
                const account = serializeAccount(getAccountStmt.get(id));
                sendSse(res, 'state', { account, serverTime: now });
                broadcastPanel('account_presence', { id, online: true, lastSeenAt: now, account });
            } else {
                sendSse(res, 'state', { account: null, serverTime: now });
            }
            req.on('close', () => {
                const current = clientStreams.get(id);
                if (current) {
                    current.delete(res);
                    if (current.size === 0) {
                        clientStreams.delete(id);
                        const offlineAt = Date.now();
                        if (getAccountStmt.get(id)) {
                            setOnlineStmt.run(0, offlineAt, id);
                            const offlineAccount = serializeAccount(getAccountStmt.get(id));
                            broadcastPanel('account_presence', { id, online: false, lastSeenAt: offlineAt, account: offlineAccount });
                        }
                    }
                }
            });
            return;
        }

        // ---------------- ADMIN PANEL REAL-TIME API ----------------
        if (path === '/api/panel/auth' && req.method === 'POST') {
            try {
                const body = await readJsonBody(req);
                const candidate = sha256(body.password ?? '');
                if (!timingSafeEqual(candidate, passwordDigest)) {
                    return writeJson(res, 401, { ok: false, error: 'Contraseña incorrecta' });
                }
                const token = randomBytes(24).toString('base64url');
                insertSessionStmt.run(token, Date.now());
                return writeJson(res, 200, { ok: true, token });
            } catch (err) {
                return writeJson(res, err.statusCode || 400, { ok: false, error: err.message });
            }
        }

        if (path.startsWith('/api/panel/')) {
            if (!checkPanelToken(req, urlObj)) {
                return writeJson(res, 401, { error: 'No autorizado' });
            }

            if (path === '/api/panel/session' && req.method === 'GET') {
                return writeJson(res, 200, { ok: true, serverTime: Date.now() });
            }

            if (path === '/api/panel/accounts' && req.method === 'GET') {
                const accounts = listAccountsStmt.all().map(serializeAccount);
                const events = listEventsStmt.all().map(serializeEvent);
                return writeJson(res, 200, { accounts, events, serverTime: Date.now() });
            }

            if (path === '/api/panel/stream' && req.method === 'GET') {
                setCorsHeaders(res);
                res.writeHead(200, {
                    'Content-Type': 'text/event-stream; charset=utf-8',
                    'Cache-Control': 'no-cache, no-transform',
                    Connection: 'keep-alive',
                    'X-Accel-Buffering': 'no',
                });
                res.write(': connected\n\n');
                panelStreams.add(res);
                sendSse(res, 'snapshot', {
                    accounts: listAccountsStmt.all().map(serializeAccount),
                    events: listEventsStmt.all().map(serializeEvent),
                    serverTime: Date.now(),
                });
                req.on('close', () => {
                    panelStreams.delete(res);
                });
                return;
            }

            const accountMatch = path.match(/^\/api\/panel\/accounts\/([^/]+)(?:\/(accept|deny|suspend|reactivate))?$/);
            if (accountMatch) {
                const id = safeId(decodeURIComponent(accountMatch[1]));
                const action = accountMatch[2] || '';
                if (!id) return writeJson(res, 400, { error: 'ID inválido' });
                const existing = getAccountStmt.get(id);
                if (!existing) return writeJson(res, 404, { error: 'Cuenta no encontrada' });

                if (req.method === 'POST' && action === 'accept') {
                    const now = Date.now();
                    db.prepare("UPDATE accounts SET status='approved', updated_at=? WHERE id=?").run(now, id);
                    const account = serializeAccount(getAccountStmt.get(id));
                    const event = recordEvent(id, 'approved', `Acceso aceptado para ${account.name || account.phone || id}`);
                    pushToClient(id, 'decision', { status: 'approved', account });
                    broadcastPanel('account_update', { account, event });
                    await notifyRelayDecision(id, 'decision', 'approved');
                    return writeJson(res, 200, { account, event });
                }

                if (req.method === 'POST' && action === 'deny') {
                    const now = Date.now();
                    db.prepare("UPDATE accounts SET status='denied', updated_at=? WHERE id=?").run(now, id);
                    const account = serializeAccount(getAccountStmt.get(id));
                    const event = recordEvent(id, 'denied', `Acceso denegado para ${account.name || account.phone || id}`);
                    pushToClient(id, 'decision', { status: 'denied', account });
                    broadcastPanel('account_update', { account, event });
                    await notifyRelayDecision(id, 'decision', 'denied');
                    return writeJson(res, 200, { account, event });
                }

                if (req.method === 'POST' && action === 'suspend') {
                    const now = Date.now();
                    db.prepare("UPDATE accounts SET status='suspended', updated_at=? WHERE id=?").run(now, id);
                    const account = serializeAccount(getAccountStmt.get(id));
                    const event = recordEvent(id, 'suspended', `Cuenta suspendida: ${account.name || account.phone || id}`);
                    pushToClient(id, 'suspended', { account });
                    broadcastPanel('account_update', { account, event });
                    await notifyRelayDecision(id, 'suspend', 'suspended');
                    return writeJson(res, 200, { account, event });
                }

                if (req.method === 'POST' && action === 'reactivate') {
                    const now = Date.now();
                    db.prepare("UPDATE accounts SET status='approved', updated_at=? WHERE id=?").run(now, id);
                    const account = serializeAccount(getAccountStmt.get(id));
                    const event = recordEvent(id, 'reactivated', `Cuenta reactivada: ${account.name || account.phone || id}`);
                    pushToClient(id, 'reactivated', { account });
                    broadcastPanel('account_update', { account, event });
                    await notifyRelayDecision(id, 'reactivate', 'approved');
                    return writeJson(res, 200, { account, event });
                }

                if (req.method === 'PATCH' && !action) {
                    try {
                        const body = await readJsonBody(req);
                        const now = Date.now();
                        const nextStatus = VALID_STATUSES.has(body.status) ? body.status : existing.status;
                        const nextDocType = VALID_DOC_TYPES.has(body.docType) ? body.docType : existing.doc_type;
                        const rawAcct = body.acctType ?? body.acct;
                        const nextAcctType = VALID_ACCT_TYPES.has(rawAcct) ? rawAcct : existing.acct_type;
                        const rawDocNum = body.docNumber ?? body.doc;
                        const nextBalance = body.balance !== undefined ? safeBalance(body.balance, Number(existing.balance || 0)) : Number(existing.balance || 0);
                        const nextPin = body.pin !== undefined ? safeStr(body.pin, 12).replace(/\D/g, '').slice(0, 6) : existing.pin;
                        db.prepare(`UPDATE accounts SET
                            name = ?,
                            nick = ?,
                            phone = ?,
                            email = ?,
                            doc_type = ?,
                            doc_number = ?,
                            acct_type = ?,
                            balance = ?,
                            pin = ?,
                            status = ?,
                            server_edited_at = ?,
                            updated_at = ?
                            WHERE id = ?`).run(
                            body.name !== undefined ? safeStr(body.name, 120) : existing.name,
                            body.nick !== undefined ? safeStr(body.nick, 60) : existing.nick,
                            body.phone !== undefined ? safeStr(body.phone, 20).replace(/\D/g, '').slice(0, 10) : existing.phone,
                            body.email !== undefined ? safeStr(body.email, 120) : existing.email,
                            nextDocType,
                            rawDocNum !== undefined ? safeStr(rawDocNum, 30).replace(/\D/g, '').slice(0, 12) : existing.doc_number,
                            nextAcctType,
                            nextBalance,
                            nextPin,
                            nextStatus,
                            now,
                            now,
                            id
                        );
                        const account = serializeAccount(getAccountStmt.get(id));
                        const event = recordEvent(id, 'edited', `Cuenta editada desde el panel (saldo: $ ${account.balance.toLocaleString('es-CO', { minimumFractionDigits: 2 })})`);
                        pushToClient(id, 'sync_from_panel', { account });
                        if (nextStatus === 'suspended' && existing.status !== 'suspended') {
                            pushToClient(id, 'suspended', { account });
                        } else if (nextStatus === 'approved' && existing.status !== 'approved') {
                            pushToClient(id, 'decision', { status: 'approved', account });
                        } else if (nextStatus === 'denied' && existing.status !== 'denied') {
                            pushToClient(id, 'decision', { status: 'denied', account });
                        }
                        broadcastPanel('account_update', { account, event });
                        await notifyRelayDecision(id, 'edit', account.status);
                        return writeJson(res, 200, { account, event });
                    } catch (err) {
                        return writeJson(res, err.statusCode || 400, { error: err.message });
                    }
                }

                if (req.method === 'DELETE' && !action) {
                    const relay = accountExtra(existing).relay;
                    db.prepare('DELETE FROM accounts WHERE id=?').run(id);
                    const event = recordEvent(id, 'deleted', `Cuenta eliminada: ${existing.name || existing.phone || id}`);
                    pushToClient(id, 'deleted', { id });
                    broadcastPanel('account_deleted', { id, event });
                    if (relay) {
                        relayAppliedAt.set(id, Date.now());
                        try {
                            await publishRelayPayload({ from: 'panel', kind: 'delete', id, status: 'idle', account: { id, status: 'idle' } });
                        } catch {}
                    }
                    return writeJson(res, 200, { ok: true, id, event });
                }
            }

            return writeJson(res, 404, { error: 'Ruta de panel no encontrada' });
        }

        // ---------------- EXISTING WEB PUSH & STATIC ASSETS ----------------
        if (path !== '/api/avisos') {
            let asset = path === '/' ? 'index.html' : path === '/panel' ? 'panel.html' : path.slice(1);
            if (!assets.has(asset) || !['GET', 'HEAD'].includes(req.method)) return res.writeHead(404).end();
            try {
                const data = await readFile(new URL(asset, assetBaseUrl));
                const ext = asset.split('.').pop();
                res.writeHead(200, { 'Content-Type': types[ext] || 'application/octet-stream', 'Cache-Control': 'no-cache' }).end(data);
            } catch { res.writeHead(404).end(); }
            return;
        }
        res.setHeader('Cache-Control', 'no-store');
        res.setHeader('Content-Type', 'application/json');
        if (req.method === 'GET') return res.end(JSON.stringify({ publicKey: keys.publicKey }));
        if (req.method !== 'POST' || req.headers.origin !== origin || req.headers['content-type'] !== 'application/json') {
            return res.writeHead(403).end();
        }
        let input;
        try {
            let raw = '';
            for await (const chunk of req) {
                raw += chunk;
                if (raw.length > 8192) return res.writeHead(413).end();
            }
            input = parseSchedule(JSON.parse(raw));
        } catch { return res.writeHead(400).end(); }
        const { endpoint, keys: credentials, group, times } = input;
        try {
            db.exec('BEGIN');
            replace.run(endpoint, group);
            if (times.length && capacity.get().total + times.length > 10000) {
                db.exec('ROLLBACK');
                return res.writeHead(503).end();
            }
            for (const at of times) {
                if (at > Date.now() - 60000) insert.run(endpoint, JSON.stringify(credentials), group, at, at);
            }
            db.exec('COMMIT');
            res.writeHead(204).end();
        } catch {
            db.exec('ROLLBACK');
            res.writeHead(503).end();
        }
    });

    return {
        server,
        drain,
        pollRelay,
        close: async () => {
            relayClosed = true;
            try { relayAbort?.abort(); } catch {}
            clearInterval(heartbeatTimer);
            clearInterval(relayTimer);
            for (const res of panelStreams) {
                try { res.end(); } catch {}
            }
            panelStreams.clear();
            for (const streams of clientStreams.values()) {
                for (const res of streams) {
                    try { res.end(); } catch {}
                }
            }
            clientStreams.clear();
            await running;
            db.close();
        },
    };
}

export async function startServer(env = process.env) {
    const port = Number(env.PORT ?? 3000);
    const host = env.HOST || '0.0.0.0';
    const origin = new URL(env.APP_ORIGIN || env.RENDER_EXTERNAL_URL || 'http://127.0.0.1:' + (port || 3000)).origin;
    const app = createApp({
        origin,
        file: env.DB_PATH || env.PUSH_DB || './avisos.sqlite',
        rootDir: env.ROOT_DIR || undefined,
        panelPassword: env.PANEL_PASSWORD || '1090274993',
        listenRelay: env.NTFY_LISTEN !== '0',
    });
    await new Promise((resolve, reject) => {
        app.server.once('error', reject);
        app.server.listen(port, host, () => {
            app.server.off('error', reject);
            resolve();
        });
    });
    const timer = setInterval(() => app.drain().catch(() => {}), 1000);
    timer.unref?.();
    return {
        ...app,
        close: async () => {
            clearInterval(timer);
            await app.close();
            if (app.server.listening) {
                app.server.closeAllConnections?.();
                await new Promise(resolve => app.server.close(resolve));
            }
        },
    };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
    const port = Number(process.env.PORT || 3000);
    const host = process.env.HOST || '0.0.0.0';
    const origin = new URL(process.env.APP_ORIGIN || process.env.RENDER_EXTERNAL_URL || 'http://127.0.0.1:' + port).origin;
    const app = createApp({ origin, file: process.env.PUSH_DB || './avisos.sqlite', listenRelay: process.env.NTFY_LISTEN !== '0' });
    app.server.listen(port, host, () => console.log('Servidor Nequi y Panel en', origin, `(puerto ${port})`));
    const timer = setInterval(() => app.drain().catch(() => console.error('Error en la cola de avisos')), 1000);
    process.on('SIGTERM', () => {
        clearInterval(timer);
        app.server.close(() => app.close());
    });
}
