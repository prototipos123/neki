(function (root) {
  const KEY = "novax-demo-v1";

  const defaults = () => ({
    settings: {
      lang: "es",
      currency: "USD",
      theme: "dark",
      colors: "green-up",
      numberFormat: "en-US",
      timeZone: "America/Bogota",
      notifyPrice: true,
      notifyOrders: true,
      notifyNews: false,
      aiTone: "claro",
      aiCharts: true,
      privacyHide: false,
      hideSmall: false
    },
    profile: {
      name: "Usuario Demo",
      bio: "Cuenta de demostración. La verificación es simulada.",
      verifiedSim: true
    },
    favorites: ["BTC", "ETH"],
    walletFavs: ["SOL", "BTC"],
    balances: {
      spot: { USDT: 10000, BTC: 0.042, ETH: 0.8, BNB: 1.5, SOL: 4, COP: 250000, USDC: 120, TRX: 80, XRP: 40 },
      funding: { USDT: 500, COP: 180000, BTC: 0.002 },
      earn: { USDC: 300, USDT: 150 }
    },
    orders: [],
    trades: [],
    futures: [],
    futuresHistory: [],
    ledger: [
      { id: "l1", kind: "deposito", asset: "USDT", amount: 10000, account: "spot", at: "2026-12-01T15:00:00Z", note: "Saldo virtual inicial" },
      { id: "l2", kind: "transferencia", asset: "USDT", amount: 500, account: "funding", at: "2026-12-02T12:00:00Z", note: "Asignación virtual a fondos" }
    ],
    rewards: [
      { id: "r1", title: "Bienvenida demo", pts: 20, at: "2026-12-10" },
      { id: "r2", title: "Primera simulación", pts: 10, at: "2026-12-18" }
    ],
    tasksDone: [],
    chats: [],
    notices: [
      { id: "n1", title: "Entorno DEMO", body: "Los saldos y órdenes son virtuales.", read: false },
      { id: "n2", title: "Precios públicos", body: "BTC, ETH y el resto se actualizan con datos públicos de mercado.", read: false }
    ],
    following: {},
    equity: []
  });

  function load() {
    try {
      const raw = localStorage.getItem(KEY);
      if (!raw) return defaults();
      const parsed = JSON.parse(raw);
      const base = defaults();
      return {
        ...base,
        ...parsed,
        settings: { ...base.settings, ...(parsed.settings || {}) },
        profile: { ...base.profile, ...(parsed.profile || {}) },
        balances: {
          spot: { ...base.balances.spot, ...((parsed.balances || {}).spot || {}) },
          funding: { ...base.balances.funding, ...((parsed.balances || {}).funding || {}) },
          earn: { ...base.balances.earn, ...((parsed.balances || {}).earn || {}) }
        },
        futuresHistory: parsed.futuresHistory || [],
        orders: parsed.orders || [],
        trades: parsed.trades || [],
        futures: parsed.futures || [],
        ledger: parsed.ledger || base.ledger,
        chats: parsed.chats || [],
        equity: parsed.equity || []
      };
    } catch {
      return defaults();
    }
  }

  let state = load();
  const listeners = new Set();

  function save() {
    localStorage.setItem(KEY, JSON.stringify(state));
    listeners.forEach((fn) => fn(state));
  }

  function get() { return state; }
  function set(patch) {
    state = { ...state, ...patch };
    save();
  }
  function update(mutator) {
    mutator(state);
    save();
  }
  function on(fn) { listeners.add(fn); return () => listeners.delete(fn); }
  function reset() { state = defaults(); save(); }

  root.NovaxState = { get, set, update, on, reset, KEY };
})(window);
