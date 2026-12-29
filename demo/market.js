(function (root) {
  const ASSETS = [
    { symbol: "BTC", name: "Bitcoin", pair: "BTCUSDT", category: "capa1", decimals: 2 },
    { symbol: "ETH", name: "Ethereum", pair: "ETHUSDT", category: "capa1", decimals: 2 },
    { symbol: "BNB", name: "BNB", pair: "BNBUSDT", category: "exchange", decimals: 2 },
    { symbol: "SOL", name: "Solana", pair: "SOLUSDT", category: "capa1", decimals: 2 },
    { symbol: "XRP", name: "XRP", pair: "XRPUSDT", category: "pagos", decimals: 4 },
    { symbol: "ADA", name: "Cardano", pair: "ADAUSDT", category: "capa1", decimals: 4 },
    { symbol: "DOGE", name: "Dogecoin", pair: "DOGEUSDT", category: "meme", decimals: 5 },
    { symbol: "TRX", name: "TRON", pair: "TRXUSDT", category: "pagos", decimals: 5 },
    { symbol: "HOME", name: "Defi App", pair: "HOMEUSDT", category: "defi", decimals: 5 },
    { symbol: "PEPE", name: "Pepe", pair: "PEPEUSDT", category: "meme", decimals: 8 },
    { symbol: "USDC", name: "USD Coin", pair: "USDCUSDT", category: "stable", decimals: 4 },
    { symbol: "AVAX", name: "Avalanche", pair: "AVAXUSDT", category: "capa1", decimals: 2 },
    { symbol: "LINK", name: "Chainlink", pair: "LINKUSDT", category: "defi", decimals: 3 },
    { symbol: "DOT", name: "Polkadot", pair: "DOTUSDT", category: "capa1", decimals: 3 }
  ];

  const tickers = new Map();
  const listeners = new Set();
  let status = "loading";
  let error = "";
  let socket;
  let retry = 0;
  let endpoint = 0;
  let timer;
  let started = false;

  const pairs = ASSETS.map((a) => a.pair);
  const stream = pairs.map((p) => p.toLowerCase() + "@ticker").join("/");
  const endpoints = [
    "wss://data-stream.binance.vision/stream?streams=" + stream,
    "wss://stream.binance.com:443/stream?streams=" + stream
  ];

  function emit() { listeners.forEach((fn) => fn()); }

  function applyTicker(row) {
    const symbol = row.s || row.symbol;
    if (!symbol) return;
    tickers.set(symbol, {
      symbol,
      price: Number(row.c || row.lastPrice),
      change: Number(row.P || row.priceChangePercent),
      high: Number(row.h || row.highPrice),
      low: Number(row.l || row.lowPrice),
      volume: Number(row.v || row.volume),
      quoteVolume: Number(row.q || row.quoteVolume),
      open: Number(row.o || row.openPrice),
      updated: Date.now()
    });
  }

  function get(pair) { return tickers.get(pair) || null; }
  function asset(symbol) { return ASSETS.find((a) => a.symbol === symbol); }
  function priceOf(symbol) {
    if (symbol === "USDT" || symbol === "USDC") return symbol === "USDT" ? 1 : (get("USDCUSDT")?.price || 1);
    if (symbol === "COP") return null;
    return get(symbol + "USDT")?.price || null;
  }

  async function seed() {
    status = tickers.size ? status : "loading";
    error = "";
    emit();
    try {
      const url = "https://data-api.binance.vision/api/v3/ticker/24hr?symbols=" + encodeURIComponent(JSON.stringify(pairs));
      const res = await fetch(url);
      if (!res.ok) throw new Error("HTTP " + res.status);
      const rows = await res.json();
      rows.forEach(applyTicker);
      status = "ready";
      emit();
    } catch (err) {
      status = tickers.size ? "ready" : "error";
      error = "No se pudieron cargar los precios públicos.";
      emit();
    }
  }

  async function depth(pair, limit) {
    const url = "https://data-api.binance.vision/api/v3/depth?symbol=" + pair + "&limit=" + (limit || 8);
    const res = await fetch(url);
    if (!res.ok) throw new Error("Libro no disponible");
    const data = await res.json();
    return {
      bids: (data.bids || []).map((row) => ({ price: Number(row[0]), qty: Number(row[1]) })),
      asks: (data.asks || []).map((row) => ({ price: Number(row[0]), qty: Number(row[1]) }))
    };
  }

  async function klines(pair, interval, limit) {
    const url = "https://data-api.binance.vision/api/v3/klines?symbol=" + pair + "&interval=" + interval + "&limit=" + (limit || 180);
    const res = await fetch(url);
    if (!res.ok) throw new Error("Historial no disponible");
    const rows = await res.json();
    return rows.map((k) => ({
      time: Math.floor(k[0] / 1000),
      open: Number(k[1]),
      high: Number(k[2]),
      low: Number(k[3]),
      close: Number(k[4]),
      volume: Number(k[5])
    }));
  }

  function connect() {
    clearTimeout(timer);
    try { socket && socket.close(); } catch {}
    socket = new WebSocket(endpoints[endpoint]);
    socket.onopen = () => { retry = 0; };
    socket.onmessage = (event) => {
      try {
        const payload = JSON.parse(event.data);
        const row = payload.data || payload;
        if (row.s && row.c) {
          applyTicker(row);
          status = "ready";
          emit();
        }
      } catch {}
    };
    socket.onerror = () => socket.close();
    socket.onclose = () => {
      endpoint = (endpoint + 1) % endpoints.length;
      const delay = Math.min(15000, 1000 * Math.pow(2, retry++));
      timer = setTimeout(connect, delay);
    };
  }

  function start() {
    if (started) {
      seed();
      return;
    }
    started = true;
    seed().finally(connect);
  }

  root.NovaxMarket = {
    ASSETS,
    start,
    get,
    asset,
    priceOf,
    klines,
    depth,
    all: () => ASSETS.map((a) => ({ ...a, ticker: get(a.pair) })),
    status: () => status,
    error: () => error,
    on: (fn) => { listeners.add(fn); return () => listeners.delete(fn); }
  };
})(window);
