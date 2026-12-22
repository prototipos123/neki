import test from 'node:test';
import assert from 'node:assert/strict';
import { createECDH, randomBytes } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { once } from 'node:events';
import { createServer } from 'node:http';
import webPush from 'web-push';
import { createApp } from './server.mjs';

const origin = 'https://laboratorio.example';
const subscription = {
    endpoint: 'https://fcm.googleapis.com/fcm/send/prueba',
    keys: { auth: randomBytes(16).toString('base64url'), p256dh: createECDH('prime256v1').generateKeys('base64url') },
};
async function setup(t, file = ':memory:') {
    const sent = [];
    const app = createApp({ origin, file, send(target, message, options) {
        webPush.generateRequestDetails(target, message, options);
        sent.push(JSON.parse(message));
    } });
    app.server.listen(0, '127.0.0.1');
    await once(app.server, 'listening');
    const url = 'http://127.0.0.1:' + app.server.address().port;
    const post = (input, from = origin) => fetch(url + '/api/avisos', {
        method: 'POST', headers: { 'Content-Type': 'application/json', Origin: from },
        body: JSON.stringify({ subscription, group: 'custom', ...input }),
    }).then(r => r.status);
    async function close() {
        if (!app.server.listening) return;
        app.server.closeAllConnections?.();
        await new Promise(resolve => app.server.close(resolve));
        await app.close();
    }
    t.after(close);
    return { sent, url, post, close, drain: app.drain };
}

test('una edición reemplaza la fecha, cancelar no envía y los reintentos no duplican', async t => {
    const { post, sent, drain } = await setup(t);
    const at = Date.now() - 500;
    assert.equal(await post({ times: [at + 100000] }), 204);
    await drain();
    assert.deepEqual(sent, []);
    assert.equal(await post({ times: [at] }), 204);
    assert.equal(await post({ times: [] }), 204);
    await drain();
    assert.deepEqual(sent, []);
    await post({ times: [at], title: 'texto que no debe salir' });
    await post({ group: 'deriv', times: [at, at] });
    await Promise.all([drain(), drain()]);
    await drain();
    assert.deepEqual(sent, [{ group: 'custom', at }, { group: 'deriv', at }]);
});

test('las claves y los trabajos se recuperan tras reiniciar el proceso', async t => {
    const dir = await mkdtemp(join(tmpdir(), 'avisos-'));
    const file = join(dir, 'prueba.sqlite');
    try {
        const first = await setup(t, file);
        const key = await fetch(first.url + '/api/avisos').then(r => r.json());
        assert.deepEqual(Object.keys(key), ['publicKey']);
        const at = Date.now();
        await first.post({ times: [at] });
        await first.close();
        const second = await setup(t, file);
        assert.deepEqual(await fetch(second.url + '/api/avisos').then(r => r.json()), key);
        await second.drain();
        assert.deepEqual(second.sent, [{ at, group: 'custom' }]);
        await second.close();
    } finally { await rm(dir, { recursive: true, force: true }); }
});

test('solo acepta el origen de la app, proveedores push compatibles y horarios válidos', async t => {
    const { url, post } = await setup(t);
    assert.equal(await post({ times: [] }, 'https://otro.example'), 403);
    assert.equal(await post({ times: [], subscription: { ...subscription, endpoint: 'https://otro.example/send' } }), 400);
    assert.equal(await post({ times: [NaN] }), 400);
    assert.equal(await post({ times: [1, 2] }), 400);
    assert.equal((await fetch(url + '/avisos/server.mjs')).status, 404);
    assert.equal((await fetch(url + '/avisos.sqlite')).status, 404);
    assert.equal((await fetch(url + '/')).status, 200);
    assert.equal((await fetch(url + '/panel')).status, 200);
    assert.equal((await fetch(url + '/api/version')).status, 200);
});

async function readNextSseEvent(reader, decoder, bufferObj, expectedEvent, timeoutMs = 4000) {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
        const idx = bufferObj.buf.indexOf('\n\n');
        if (idx !== -1) {
            const raw = bufferObj.buf.slice(0, idx);
            bufferObj.buf = bufferObj.buf.slice(idx + 2);
            let eventName = 'message';
            let dataStr = '';
            for (const line of raw.split('\n')) {
                if (line.startsWith('event:')) eventName = line.slice(6).trim();
                else if (line.startsWith('data:')) dataStr += line.slice(5).trim();
            }
            if (dataStr && (!expectedEvent || eventName === expectedEvent)) {
                return { event: eventName, data: JSON.parse(dataStr) };
            }
            continue;
        }
        const chunk = await Promise.race([
            reader.read(),
            new Promise((_, reject) => setTimeout(() => reject(new Error('SSE timeout waiting for ' + expectedEvent)), Math.max(50, deadline - Date.now()))),
        ]);
        if (chunk.done) throw new Error('SSE stream ended early');
        bufferObj.buf += decoder.decode(chunk.value, { stream: true });
    }
    throw new Error('SSE timeout waiting for ' + expectedEvent);
}

test('panel con contraseña 1090274993, flujo Solicitar/Aceptar/Denegar, edición, suspensión y eliminación en tiempo real', async t => {
    const { url } = await setup(t);

    // 1. Sin token el panel rechaza acceso
    assert.equal((await fetch(url + '/api/panel/accounts')).status, 401);

    // 2. Contraseña incorrecta devuelve 401
    const badAuth = await fetch(url + '/api/panel/auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: 'wrong-password' }),
    });
    assert.equal(badAuth.status, 401);

    // 3. Contraseña correcta 1090274993 devuelve token válido
    const goodAuth = await fetch(url + '/api/panel/auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: '1090274993' }),
    });
    assert.equal(goodAuth.status, 200);
    const { token } = await goodAuth.json();
    assert.ok(token && token.length >= 16);

    // 4. Conectar stream SSE del panel
    const panelAbort = new AbortController();
    t.after(() => panelAbort.abort());
    const panelStreamRes = await fetch(url + '/api/panel/stream?token=' + encodeURIComponent(token), { signal: panelAbort.signal });
    assert.equal(panelStreamRes.status, 200);
    const panelReader = panelStreamRes.body.getReader();
    const decoder = new TextDecoder();
    const panelBuf = { buf: '' };
    const snapEv = await readNextSseEvent(panelReader, decoder, panelBuf, 'snapshot');
    assert.deepEqual(snapEv.data.accounts, []);

    // 5. Persona abre la app (hello) y conecta su stream SSE
    const deviceId = 'dev-test-ryan-01';
    const helloRes = await fetch(url + '/api/client/hello', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            id: deviceId,
            screen: 's-gate',
            balance: 150000,
            profile: { name: 'Ryan Castro', nick: 'Ryan', phone: '3001234567', email: 'ryan@example.com', dt: 'CC', doc: '1090111222', acct: 'ahorros' },
        }),
    });
    assert.equal(helloRes.status, 200);
    const visitEv = await readNextSseEvent(panelReader, decoder, panelBuf, 'account_visit');
    assert.equal(visitEv.data.account.id, deviceId);
    assert.equal(visitEv.data.account.balance, 150000);

    const clientAbort = new AbortController();
    t.after(() => clientAbort.abort());
    const clientStreamRes = await fetch(url + '/api/client/stream?id=' + encodeURIComponent(deviceId), { signal: clientAbort.signal });
    assert.equal(clientStreamRes.status, 200);
    const clientReader = clientStreamRes.body.getReader();
    const clientBuf = { buf: '' };
    const initialState = await readNextSseEvent(clientReader, decoder, clientBuf, 'state');
    assert.equal(initialState.data.account.status, 'idle');
    assert.equal(initialState.data.account.online, true);

    // 6. Persona pulsa "Solicitar" -> notificación inmediata al panel
    const reqRes = await fetch(url + '/api/client/request', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: deviceId, screen: 's-gate' }),
    });
    assert.equal(reqRes.status, 200);
    const reqEv = await readNextSseEvent(panelReader, decoder, panelBuf, 'access_request');
    assert.equal(reqEv.data.account.status, 'pending');

    // 7. Panel deniega -> el cliente recibe decision 'denied' para volver a solicitar
    const denyRes = await fetch(url + '/api/panel/accounts/' + deviceId + '/deny', {
        method: 'POST',
        headers: { 'x-panel-token': token },
    });
    assert.equal(denyRes.status, 200);
    const clientDenied = await readNextSseEvent(clientReader, decoder, clientBuf, 'decision');
    assert.equal(clientDenied.data.status, 'denied');

    // 8. Persona vuelve a solicitar y el panel acepta -> cliente recibe 'approved'
    await fetch(url + '/api/client/request', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: deviceId, screen: 's-gate' }),
    });
    const acceptRes = await fetch(url + '/api/panel/accounts/' + deviceId + '/accept', {
        method: 'POST',
        headers: { 'x-panel-token': token },
    });
    assert.equal(acceptRes.status, 200);
    const clientApproved = await readNextSseEvent(clientReader, decoder, clientBuf, 'decision');
    assert.equal(clientApproved.data.status, 'approved');

    // 9. Cliente sincroniza PIN y pantalla en tiempo real
    const syncRes = await fetch(url + '/api/client/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: deviceId, screen: 's-home', pin: '4321', balance: 250000, eventType: 'pin', detail: 'Inició sesión' }),
    });
    assert.equal(syncRes.status, 200);
    const syncBody = await syncRes.json();
    assert.equal(syncBody.account.pin, '4321');
    assert.equal(syncBody.account.balance, 250000);

    // 10. Panel edita cuenta (saldo + nombre + documento) y el teléfono lo recibe en vivo
    const patchRes = await fetch(url + '/api/panel/accounts/' + deviceId, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', 'x-panel-token': token },
        body: JSON.stringify({ name: 'Ryan Editado', balance: 987654.5, docType: 'CC', docNumber: '999888777', acctType: 'bajo', pin: '1234' }),
    });
    assert.equal(patchRes.status, 200);
    const syncFromPanel = await readNextSseEvent(clientReader, decoder, clientBuf, 'sync_from_panel');
    assert.equal(syncFromPanel.data.account.name, 'Ryan Editado');
    assert.equal(syncFromPanel.data.account.balance, 987654.5);
    assert.equal(syncFromPanel.data.account.docNumber, '999888777');
    assert.equal(syncFromPanel.data.account.pin, '1234');

    // 11. Panel suspende y luego reactiva la cuenta
    const suspRes = await fetch(url + '/api/panel/accounts/' + deviceId + '/suspend', {
        method: 'POST',
        headers: { 'x-panel-token': token },
    });
    assert.equal(suspRes.status, 200);
    const clientSusp = await readNextSseEvent(clientReader, decoder, clientBuf, 'suspended');
    assert.equal(clientSusp.data.account.status, 'suspended');

    const reactRes = await fetch(url + '/api/panel/accounts/' + deviceId + '/reactivate', {
        method: 'POST',
        headers: { 'x-panel-token': token },
    });
    assert.equal(reactRes.status, 200);
    const clientReact = await readNextSseEvent(clientReader, decoder, clientBuf, 'reactivated');
    assert.equal(clientReact.data.account.status, 'approved');

    // 12. Panel elimina la cuenta
    const delRes = await fetch(url + '/api/panel/accounts/' + deviceId, {
        method: 'DELETE',
        headers: { 'x-panel-token': token },
    });
    assert.equal(delRes.status, 200);
    const clientDeleted = await readNextSseEvent(clientReader, decoder, clientBuf, 'deleted');
    assert.equal(clientDeleted.data.id, deviceId);

    const listAfter = await fetch(url + '/api/panel/accounts', { headers: { 'x-panel-token': token } }).then(r => r.json());
    assert.equal(listAfter.accounts.length, 0);

    await panelReader.cancel().catch(() => {});
    await clientReader.cancel().catch(() => {});
    panelAbort.abort();
    clientAbort.abort();
});

test('el servidor reenvía solicitudes y decisiones sin que el navegador publique en internet', async t => {
    const published = [];
    const app = createApp({
        origin,
        file: ':memory:',
        publishRelay: async payload => { published.push(JSON.parse(payload)); },
    });
    app.server.listen(0, '127.0.0.1');
    await once(app.server, 'listening');
    const url = 'http://127.0.0.1:' + app.server.address().port;
    t.after(async () => {
        app.server.closeAllConnections?.();
        await new Promise(resolve => app.server.close(resolve));
        await app.close();
    });

    const bad = await fetch(url + '/api/relay/publish', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ from: 'phone', kind: 'request' }),
    });
    assert.equal(bad.status, 400);

    const ok = await fetch(url + '/api/relay/publish', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            from: 'panel',
            kind: 'decision',
            id: 'dev-relay-test',
            status: 'approved',
            account: { id: 'dev-relay-test', status: 'approved' },
        }),
    });
    assert.equal(ok.status, 200);
    assert.equal(published.length, 1);
    assert.equal(published[0].from, 'panel');
    assert.equal(published[0].kind, 'decision');
    assert.equal(published[0].id, 'dev-relay-test');
    assert.equal(published[0].status, 'approved');
});

test('el panel recibe la solicitud del teléfono por el canal de internet y responde al aceptar', async t => {
    const published = [];
    const requestLine = JSON.stringify({
        id: 'ntfy-phone-1',
        time: Math.floor(Date.now() / 1000),
        event: 'message',
        message: JSON.stringify({
            from: 'phone',
            kind: 'request',
            id: 'dev-phone-live',
            status: 'pending',
            account: { id: 'dev-phone-live', name: 'Celular prueba', status: 'pending', balance: 0 },
        }),
    });
    const ntfy = createServer((req, res) => {
        if (req.method === 'GET' && String(req.url || '').includes('/json')) {
            res.writeHead(200, { 'Content-Type': 'application/x-ndjson' });
            res.end(requestLine + '\n');
            return;
        }
        if (req.method === 'POST') {
            const chunks = [];
            req.on('data', chunk => chunks.push(chunk));
            req.on('end', () => {
                published.push(JSON.parse(Buffer.concat(chunks).toString('utf8')));
                res.writeHead(200, { 'Content-Type': 'application/json' });
                res.end('{"ok":true}');
            });
            return;
        }
        res.writeHead(404).end();
    });
    ntfy.listen(0, '127.0.0.1');
    await once(ntfy, 'listening');
    const ntfyBase = 'http://127.0.0.1:' + ntfy.address().port;
    const app = createApp({
        origin,
        file: ':memory:',
        ntfyBase,
        ntfyTopic: 'panel-relay-test',
        listenRelay: true,
        relayPollMs: 300,
    });
    app.server.listen(0, '127.0.0.1');
    await once(app.server, 'listening');
    const url = 'http://127.0.0.1:' + app.server.address().port;
    t.after(async () => {
        app.server.closeAllConnections?.();
        await new Promise(resolve => app.server.close(resolve));
        await app.close();
        ntfy.closeAllConnections?.();
        await new Promise(resolve => ntfy.close(resolve));
    });

    const auth = await fetch(url + '/api/panel/auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: '1090274993' }),
    }).then(r => r.json());

    let pending = null;
    for (let i = 0; i < 20 && !pending; i++) {
        await app.pollRelay();
        const list = await fetch(url + '/api/panel/accounts', { headers: { 'x-panel-token': auth.token } }).then(r => r.json());
        pending = (list.accounts || []).find(account => account.id === 'dev-phone-live' && account.status === 'pending');
        if (!pending) await new Promise(resolve => setTimeout(resolve, 100));
    }
    assert.ok(pending, 'la solicitud del teléfono debe aparecer en el panel');
    assert.equal(pending.relay, true);

    const accepted = await fetch(url + '/api/panel/accounts/dev-phone-live/accept', {
        method: 'POST',
        headers: { 'x-panel-token': auth.token },
    }).then(r => r.json());
    assert.equal(accepted.account.status, 'approved');
    assert.equal(published.length, 1);
    assert.equal(published[0].from, 'panel');
    assert.equal(published[0].kind, 'decision');
    assert.equal(published[0].id, 'dev-phone-live');
    assert.equal(published[0].status, 'approved');
});

test('una solicitud nueva llega al panel por el canal en vivo sin esperar el sondeo', async t => {
    let sseRes = null;
    const ntfy = createServer((req, res) => {
        const url = String(req.url || '');
        if (req.method === 'GET' && url.includes('/sse')) {
            res.writeHead(200, {
                'Content-Type': 'text/event-stream',
                'Cache-Control': 'no-cache',
                Connection: 'keep-alive',
            });
            res.write('event: open\ndata: {"event":"open"}\n\n');
            sseRes = res;
            return;
        }
        if (req.method === 'GET' && url.includes('/json')) {
            res.writeHead(200, { 'Content-Type': 'application/x-ndjson' });
            res.end('');
            return;
        }
        res.writeHead(404).end();
    });
    ntfy.listen(0, '127.0.0.1');
    await once(ntfy, 'listening');
    const app = createApp({
        origin,
        file: ':memory:',
        ntfyBase: 'http://127.0.0.1:' + ntfy.address().port,
        ntfyTopic: 'panel-relay-live',
        listenRelay: true,
        relayPollMs: 15000,
    });
    app.server.listen(0, '127.0.0.1');
    await once(app.server, 'listening');
    const url = 'http://127.0.0.1:' + app.server.address().port;
    t.after(async () => {
        app.server.closeAllConnections?.();
        await new Promise(resolve => app.server.close(resolve));
        await app.close();
        ntfy.closeAllConnections?.();
        await new Promise(resolve => ntfy.close(resolve));
    });

    await fetch(url + '/api/panel/auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: '1090274993' }),
    }).then(r => r.json());

    for (let i = 0; i < 30 && !sseRes; i++) await new Promise(resolve => setTimeout(resolve, 50));
    assert.ok(sseRes, 'el panel debe abrir el canal en vivo');

    const auth = await fetch(url + '/api/panel/auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: '1090274993' }),
    }).then(r => r.json());

    const started = Date.now();
    sseRes.write('data: ' + JSON.stringify({
        id: 'ntfy-live-1',
        time: Math.floor(Date.now() / 1000),
        event: 'message',
        message: JSON.stringify({
            from: 'phone',
            kind: 'request',
            id: 'dev-phone-stream',
            status: 'pending',
            account: { id: 'dev-phone-stream', name: 'Celular en vivo', status: 'pending' },
        }),
    }) + '\n\n');

    let pending = null;
    while (!pending && Date.now() - started < 1500) {
        const list = await fetch(url + '/api/panel/accounts', { headers: { 'x-panel-token': auth.token } }).then(r => r.json());
        pending = (list.accounts || []).find(account => account.id === 'dev-phone-stream' && account.status === 'pending');
        if (!pending) await new Promise(resolve => setTimeout(resolve, 40));
    }
    assert.ok(pending, 'la solicitud debe aparecer en el panel al instante');
    assert.ok(Date.now() - started < 1500);
});
