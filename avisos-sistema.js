// Compartido por la página y el service worker. Los textos solo se guardan en este dispositivo.
self.avisosSistema = (() => {
    const storage = 'avisos-locales-v1';
    const key = name => new URL('./_avisos/' + name, self.location.href).href;
    const withLock = (name, action) => navigator.locks ? navigator.locks.request(name, action) : action();
    async function load(name) {
        const cache = await caches.open(storage);
        return (await cache.match(key(name)))?.json();
    }
    async function save(name, value) {
        const cache = await caches.open(storage);
        await cache.put(key(name), Response.json(value));
    }
    async function show(registration, { title, body, tag }) {
        const heading = title;
        const options = { body, tag, lang: 'es-CO' };
        if (!registration?.active || !registration.showNotification) {
            new Notification(heading, options);
            return;
        }
        // La página y Web Push pueden coincidir al vencer un mismo temporizador.
        return withLock('avisos-mostrados', async () => {
            const seen = await load('mostrados').catch(() => []) || [];
            if (seen.some(entry => entry.tag === tag)) return;
            await registration.showNotification(heading, options);
            seen.unshift({ tag, at: Date.now() });
            await save('mostrados', seen.filter(entry => Date.now() - entry.at < 7 * 86400000).slice(0, 200)).catch(() => {});
        });
    }
    async function receive(registration, { group, at }) {
        if (!['deriv', 'custom'].includes(group) || !Number.isSafeInteger(at)) return;
        const notices = await load(group) || [];
        // Un aviso cancelado o reprogramado ya no coincide con la fecha recibida.
        for (const notice of notices) {
            if (notice.at === at) await show(registration, notice);
        }
    }
    return { show, receive, save, load, withLock };
})();
