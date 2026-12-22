// Canal de internet para que el celular y el panel se hablen cuando el servidor local no es alcanzable.
(() => {
  const root = typeof globalThis !== 'undefined' ? globalThis : window;
  const BASE = 'https://ntfy.sh';
  const TOPIC = 'nequi-ryan-castro-enlace-6f01-q4m8';

  function parseLine(line) {
    if (!line || !line.trim()) return null;
    try {
      const data = JSON.parse(line);
      if (!data || data.event !== 'message' || !data.message) return null;
      const payload = JSON.parse(data.message);
      return { id: data.id, time: data.time, payload };
    } catch {
      return null;
    }
  }

  async function publishDirect(payload) {
    const res = await fetch(BASE + '/' + TOPIC, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain' },
      body: JSON.stringify(payload),
      cache: 'no-store',
      signal: AbortSignal.timeout(12000)
    });
    if (!res.ok) throw new Error('No se pudo enviar por internet');
    return res.json().catch(() => ({}));
  }

  async function publishThroughServer(payload) {
    const origin = (root.location && root.location.origin) || '';
    if (!/^https?:$/i.test((root.location && root.location.protocol) || '')) {
      throw new Error('Sin servidor local');
    }
    const res = await fetch(origin + '/api/relay/publish', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      cache: 'no-store',
      signal: AbortSignal.timeout(12000)
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data || data.ok !== true) throw new Error('No se pudo enviar por internet');
    return data;
  }

  function canUseLocalServer() {
    const protocol = (root.location && root.location.protocol) || '';
    const ua = (root.navigator && root.navigator.userAgent) || '';
    if (!/^https?:$/i.test(protocol)) return false;
    if (/capacitor|ionic/i.test(ua)) return false;
    return true;
  }

  async function publish(payload) {
    const attempts = [publishDirect(payload)];
    if (canUseLocalServer()) attempts.push(publishThroughServer(payload));
    try {
      return await Promise.any(attempts);
    } catch (err) {
      const reason = err && err.errors && err.errors[0];
      throw reason || err;
    }
  }

  async function serverIsLive(url) {
    if (!url) return false;
    try {
      const res = await fetch(String(url).replace(/\/+$/, '') + '/api/health', {
        cache: 'no-store',
        signal: AbortSignal.timeout(6000)
      });
      if (!res.ok) return false;
      const data = await res.json();
      return Boolean(data && data.ok === true);
    } catch {
      return false;
    }
  }

  function subscribe(handler, sinceSeconds) {
    let closed = false;
    let es = null;
    let retry = null;
    const seen = new Set();
    const since = sinceSeconds || 120;

    function deliver(item) {
      if (!item || !item.payload) return;
      if (item.id && seen.has(item.id)) return;
      if (item.id) seen.add(item.id);
      try { handler(item.payload, item); } catch {}
    }

    function start() {
      if (closed || typeof EventSource === 'undefined') return;
      const url = BASE + '/' + TOPIC + '/sse?since=' + since + 's';
      es = new EventSource(url);
      es.onmessage = ev => {
        deliver(parseLine(ev.data));
      };
      es.onerror = () => {
        try { es.close(); } catch {}
        es = null;
        if (!closed) retry = setTimeout(start, 4000);
      };
    }

    async function pollOnce() {
      if (closed) return;
      try {
        const res = await fetch(BASE + '/' + TOPIC + '/json?poll=1&since=' + since + 's', {
          cache: 'no-store',
          signal: AbortSignal.timeout(8000)
        });
        if (!res.ok) return;
        const text = await res.text();
        text.split('\n').forEach(line => deliver(parseLine(line)));
      } catch {}
    }

    start();
    pollOnce();
    const pollTimer = setInterval(pollOnce, 700);
    return () => {
      closed = true;
      clearTimeout(retry);
      clearInterval(pollTimer);
      try { if (es) es.close(); } catch {}
    };
  }

  root.NequiInternet = { BASE, TOPIC, publish, subscribe, serverIsLive, parseLine };
})();
