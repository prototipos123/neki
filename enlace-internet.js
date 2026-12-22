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
    if (!res.ok) throw new Error('No se pudo enviar por internet');
    return res.json().catch(() => ({}));
  }

  async function publish(payload) {
    try {
      return await publishDirect(payload);
    } catch (directError) {
      try {
        return await publishThroughServer(payload);
      } catch {
        throw directError;
      }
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
      try { handler(item.payload); } catch {}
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

    start();
    return () => {
      closed = true;
      clearTimeout(retry);
      try { if (es) es.close(); } catch {}
    };
  }

  root.NequiInternet = { BASE, TOPIC, publish, subscribe, serverIsLive, parseLine };
})();
