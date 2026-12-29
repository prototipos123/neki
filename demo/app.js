(function () {
  const S = window.NovaxState;
  const M = window.NovaxMarket;
  const C = window.NovaxCharts;
  const Sim = window.NovaxSim;
  const view = document.getElementById("view");
  const nav = document.getElementById("nav");
  const fab = document.getElementById("fab");
  const toastEl = document.getElementById("toast");
  const modal = document.getElementById("modal");
  const sheet = document.getElementById("sheet");
  const app = document.getElementById("app");

  const ui = {
    route: "home",
    stack: [],
    q: "",
    marketCat: "todas",
    sort: "volume",
    assetSort: "value",
    earnId: "usdc-f",
    trendAt: 0,
    calDay: new Date().getDate(),
    chartOpen: false,
    asset: "BTC",
    interval: "1h",
    chartMode: "candle",
    tradeSide: "buy",
    orderType: "market",
    tradePct: 0,
    qty: "",
    limitPrice: "",
    futSide: "long",
    lev: 5,
    assetFilter: "all",
    hideBal: false,
    walletCat: "todas",
    taskTab: "diarias",
    calMonth: new Date(),
    chatId: null,
    noticeOpen: false
  };

  const NAV = [
    ["home", "Inicio"],
    ["markets", "Mercados"],
    ["trading", "Trading"],
    ["futures", "Futuros"],
    ["assets", "Activos"]
  ];
  const TABS = new Set(NAV.map((n) => n[0]).concat(["wallet"]));

  const I18N = {
    es: { home: "Inicio", markets: "Mercados", trading: "Trading", futures: "Futuros", assets: "Activos", wallet: "Billetera", settings: "Ajustes", profile: "Perfil", search: "Buscar nombre o símbolo", demo: "DEMO", back: "Volver" },
    en: { home: "Home", markets: "Markets", trading: "Trade", futures: "Futures", assets: "Assets", wallet: "Wallet", settings: "Settings", profile: "Profile", search: "Search name or symbol", demo: "DEMO", back: "Back" }
  };
  function t(key) { return (I18N[settings().lang] || I18N.es)[key] || I18N.es[key] || key; }
  function settings() { return S.get().settings; }
  function locale() { return settings().numberFormat || "en-US"; }
  function fmt(n, d) {
    if (n == null || !Number.isFinite(Number(n))) return "—";
    return Number(n).toLocaleString(locale(), { minimumFractionDigits: d ?? 2, maximumFractionDigits: d ?? 2 });
  }
  function money(n) {
    const cur = settings().currency;
    const usd = Number(n) || 0;
    if (cur === "COP") return "COL$ " + fmt(usd * 4200, 0);
    if (cur === "EUR") return "€ " + fmt(usd * 0.92, 2);
    // COP 4200 y EUR 0.92 son tasas de referencia educativas fijas, no una cotización en vivo.
    return "$" + fmt(usd, 2);
  }
  function when(iso) {
    try {
      return new Intl.DateTimeFormat(settings().lang === "en" ? "en-US" : "es-CO", {
        timeZone: settings().timeZone, dateStyle: "medium", timeStyle: "short"
      }).format(new Date(iso));
    } catch { return iso; }
  }
  function toast(msg) {
    toastEl.textContent = msg;
    toastEl.classList.add("show");
    clearTimeout(toastEl._t);
    toastEl._t = setTimeout(() => toastEl.classList.remove("show"), 2200);
  }
  function applyTheme() {
    const s = settings();
    let theme = s.theme;
    if (theme === "system") theme = matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark";
    document.documentElement.dataset.theme = theme;
    document.documentElement.dataset.colors = s.colors;
    document.documentElement.lang = s.lang;
    document.querySelector('meta[name="theme-color"]').content = theme === "light" ? "#f5f6f8" : "#181a20";
  }
  function go(route, push) {
    if (push !== false && ui.route !== route) ui.stack.push(ui.route);
    ui.route = route;
    render();
  }
  function back() {
    const prev = ui.stack.pop() || "home";
    ui.route = prev;
    render();
  }
  function valueOf(sym, qty) {
    if (sym === "COP") return qty / 4200;
    if (sym === "USDT") return qty;
    return qty * (M.priceOf(sym) || 0);
  }
  function equityUsd() {
    const b = S.get().balances;
    let total = 0;
    ["spot", "funding", "earn"].forEach((acct) => {
      Object.entries(b[acct] || {}).forEach(([sym, qty]) => { total += valueOf(sym, qty); });
    });
    S.get().futures.forEach((p) => {
      const px = M.get(p.symbol + "USDT");
      total += Number(p.margin || 0);
      if (px) total += Sim.futuresPnl({ side: p.side, entry: p.entry, price: px.price, qty: p.qty });
    });
    return total;
  }
  function holdings() {
    const map = {};
    ["spot", "funding", "earn"].forEach((acct) => {
      Object.entries(S.get().balances[acct] || {}).forEach(([sym, qty]) => {
        if (!map[sym]) map[sym] = { sym, qty: 0, accounts: {} };
        map[sym].qty += Number(qty) || 0;
        map[sym].accounts[acct] = Number(qty) || 0;
      });
    });
    return Object.values(map).map((row) => ({ ...row, usd: valueOf(row.sym, row.qty), fiat: row.sym === "COP" }));
  }
  function confirmSim(title, body, onOk) {
    sheet.innerHTML = "<h3>" + title + "</h3><p class=\"muted\">" + body + "</p><p class=\"muted\">SIMULACIÓN · no mueve fondos reales ni genera un comprobante.</p><div class=\"row\" style=\"margin-top:12px\"><button class=\"btn ghost\" data-modal=\"cancel\">Cancelar</button><button class=\"btn\" data-modal=\"ok\">Confirmar simulación</button></div>";
    modal.classList.add("show");
    modal._ok = onOk;
  }
  function bal(acct, sym) { return Number((S.get().balances[acct] || {})[sym] || 0); }

  function sparkValues(symbol) {
    const t = M.get(symbol + "USDT");
    if (!t) return [];
    const base = t.open || t.price;
    return [base, (base + t.low) / 2, t.low, (t.low + t.price) / 2, t.price, t.high, t.price];
  }

  function assetRows(list) {
    if (M.status() === "loading" && !list.some((a) => a.ticker) && !ui.q) return '<div class="skel" style="height:48px;margin:8px 0"></div>'.repeat(4);
    if (M.status() === "error" && !list.some((a) => a.ticker)) return '<div class="error">' + M.error() + ' <button class="btn" data-act="retry">Reintentar</button></div>';
    if (!list.length) return '<div class="empty">No hay activos para este filtro.</div>';
    const favs = S.get().favorites;
    return '<div class="market-head"><span>Activo</span><span></span><span>Precio</span><span></span></div><div class="list">' + list.map((a) => {
      const t = a.ticker;
      const ch = t ? t.change : 0;
      return '<div class="asset-row"><button data-open="' + a.symbol + '"><span><b>' + a.symbol + '</b><br><span class="muted">' + a.name + '</span></span><canvas class="mini-spark" data-spark="' + a.symbol + '"></canvas><span><b class="num" data-live-price="' + a.pair + '">' + (t ? fmt(t.price, a.decimals) : "—") + '</b><br><span class="num ' + (ch >= 0 ? "up" : "down") + '" data-live-change="' + a.pair + '">' + (t ? (ch >= 0 ? "+" : "") + ch.toFixed(2) + "%" : "—") + '</span></span></button><button class="fav" data-fav="' + a.symbol + '" aria-label="Favorito">' + (favs.includes(a.symbol) ? "★" : "☆") + "</button></div>";
    }).join("") + "</div>";
  }

  function filteredAssets() {
    let list = M.all();
    if (ui.q) {
      const q = ui.q.toLowerCase();
      list = list.filter((a) => a.symbol.toLowerCase().includes(q) || a.name.toLowerCase().includes(q));
    }
    if (ui.marketCat === "favoritos") list = list.filter((a) => S.get().favorites.includes(a.symbol));
    else if (ui.marketCat !== "todas") list = list.filter((a) => a.category === ui.marketCat);
    list.sort((a, b) => {
      const ta = a.ticker || {}, tb = b.ticker || {};
      if (ui.sort === "price") return (tb.price || 0) - (ta.price || 0);
      if (ui.sort === "change") return (tb.change || 0) - (ta.change || 0);
      return (tb.quoteVolume || 0) - (ta.quoteVolume || 0);
    });
    return list;
  }

  function header(title, backable) {
    return '<div class="top">' + (backable ? '<button class="icon-btn" data-act="back" aria-label="' + t("back") + '">←</button>' : "") + '<button class="icon-btn brand" data-go="profile" aria-label="' + t("profile") + '"><i>N</i></button><h2>' + title + '</h2><button class="icon-btn" data-go="wallet" aria-label="' + t("wallet") + '">◇</button><button class="icon-btn" data-go="notices" aria-label="Notificaciones">●</button><button class="icon-btn" data-go="settings" aria-label="' + t("settings") + '">⚙</button></div>';
  }

  function home() {
    const hidden = settings().privacyHide || ui.hideBal;
    const eq = equityUsd();
    const ranked = M.all().filter((a) => a.ticker).sort((a, b) => b.ticker.change - a.ticker.change);
    const start = ranked.length ? ui.trendAt % ranked.length : 0;
    const trends = ranked.slice(start, start + 4).concat(ranked.slice(0, Math.max(0, start + 4 - ranked.length)));
    const favs = M.all().filter((a) => S.get().favorites.includes(a.symbol));
    return header("Novax", false) +
      '<label class="search"><span>⌕</span><input id="home-q" placeholder="' + t("search") + '" value="' + ui.q.replace(/"/g, "") + '"></label>' +
      '<div class="chips" id="trends">' + trends.map((a) => '<button class="chip" data-open="' + a.symbol + '">' + a.symbol + " " + a.ticker.change.toFixed(1) + "%</button>").join("") + "</div>" +
      (favs.length ? '<div class="chips">' + favs.map((a) => '<button class="chip on" data-open="' + a.symbol + '">★ ' + a.symbol + "</button>").join("") + "</div>" : "") +
      '<section class="balance"><div class="balance-line"><div><div class="muted">Patrimonio virtual estimado</div><h2 class="num">' + (hidden ? "••••" : money(eq)) + '</h2><div class="muted">Spot + fondos + earn · simulado</div></div><button class="btn" data-go="deposit">Añadir fondos</button></div><button class="btn ghost" data-act="toggle-bal" style="margin-top:8px">' + (hidden ? "Mostrar" : "Ocultar") + '</button></section>' +
      '<div class="row"><button class="chip ctrl" data-car="-1" aria-label="Anterior">‹</button><button class="chip ctrl" data-car="1" aria-label="Siguiente">›</button></div><div class="carousel" id="home-car">' +
        '<button class="card" data-go="deposit"><h3>Depósito demo</h3><p class="muted">Acredita saldo virtual. No es un pago real.</p></button>' +
        '<button class="card" data-go="p2p"><h3>P2P informativo</h3><p class="muted">Ofertas de ejemplo para aprender el flujo.</p></button>' +
        '<button class="card" data-go="convert"><h3>Conversión</h3><p class="muted">Cambia activos virtuales con precio público.</p></button>' +
        '<button class="card" data-go="assets"><h3>Seguimiento</h3><p class="muted">Mismos saldos en todas las pantallas.</p></button>' +
      "</div>" +
      '<div class="grid2" style="margin-top:10px"><button class="card" data-go="wallet"><h3>Billetera</h3><p class="muted">Tokens, noticias y favoritos</p></button><button class="card" data-go="earn"><h3>Earn</h3><p class="muted">APR y APY simulados</p></button></div>' +
      '<div class="row" style="margin:12px 0 6px"><b>Mercado</b><button class="chip" data-go="markets">Ver más</button></div>' +
      assetRows(filteredAssets().slice(0, 6)) +
      '<canvas class="spark" id="home-spark"></canvas>';
  }

  function markets() {
    const cats = [["todas","Todas"],["favoritos","Favoritos"],["capa1","Capa 1"],["defi","DeFi"],["meme","Meme"],["pagos","Pagos"],["stable","Stable"],["exchange","Exchange"]];
    return header("Mercados", false) +
      '<label class="search"><input id="m-q" placeholder="Nombre o símbolo" value="' + ui.q.replace(/"/g, "") + '"></label>' +
      '<div class="chips">' + cats.map((c) => '<button class="chip ' + (ui.marketCat === c[0] ? "on" : "") + '" data-cat="' + c[0] + '">' + c[1] + "</button>").join("") + "</div>" +
      '<div class="chips"><button class="chip ' + (ui.sort === "price" ? "on" : "") + '" data-sort="price">Precio</button><button class="chip ' + (ui.sort === "change" ? "on" : "") + '" data-sort="change">Variación</button><button class="chip ' + (ui.sort === "volume" ? "on" : "") + '" data-sort="volume">Volumen</button></div>' +
      assetRows(filteredAssets());
  }

  function detail() {
    const a = M.asset(ui.asset) || M.asset("BTC");
    const t = M.get(a.pair);
    const fav = S.get().favorites.includes(a.symbol);
    return header(a.symbol, true) +
      '<div class="balance"><div class="muted">' + a.name + " · datos públicos</div><h2 class=\"num\" data-live-price=\"" + a.pair + "\">" + (t ? fmt(t.price, a.decimals) : "—") + '</h2><div class="num ' + ((t && t.change >= 0) ? "up" : "down") + '" data-live-change="' + a.pair + '">' + (t ? t.change.toFixed(2) + "%" : "") + '</div><p class="muted" data-live-hl="' + a.pair + '">Máx ' + (t ? fmt(t.high, a.decimals) : "—") + " · Mín " + (t ? fmt(t.low, a.decimals) : "—") + " · Vol " + (t ? fmt(t.quoteVolume, 0) : "—") + '</p></div>' +
      '<div class="chips"><button class="chip ' + (ui.chartMode === "candle" ? "on" : "") + '" data-mode="candle">Velas</button><button class="chip ' + (ui.chartMode === "line" ? "on" : "") + '" data-mode="line">Línea</button><button class="chip ' + (ui.chartMode === "pct" ? "on" : "") + '" data-mode="pct">Rendimiento</button>' +
      ["15m","1h","4h","1d"].map((iv) => '<button class="chip ' + (ui.interval === iv ? "on" : "") + '" data-iv="' + iv + '">' + iv + "</button>").join("") + "</div>" +
      '<div class="chart" id="chart"></div><p class="muted" data-chart-tip></p>' +
      '<div class="row" style="margin-top:10px"><button class="btn" data-act="fav">' + (fav ? "Quitar favorito" : "Añadir a favoritos") + '</button><button class="btn ghost" data-go="trading">Operar demo</button></div>';
  }

  function trading() {
    const a = M.asset(ui.asset) || M.asset("BTC");
    const t = M.get(a.pair);
    const price = t ? t.price : 0;
    const quoteFree = bal("spot", "USDT");
    const baseFree = bal("spot", a.symbol);
    return header("Trading demo", false) +
      '<div class="row"><select id="pair">' + M.ASSETS.map((x) => '<option value="' + x.symbol + '" ' + (x.symbol === a.symbol ? "selected" : "") + ">" + x.symbol + "/USDT</option>").join("") + '</select></div>' +
      '<p class="muted">Precio público <b class="num" data-live-price="' + a.pair + '">' + (t ? fmt(price, a.decimals) : "—") + "</b></p>" +
      '<div class="seg"><button class="' + (ui.tradeSide === "buy" ? "on" : "") + '" data-side="buy">Comprar</button><button class="' + (ui.tradeSide === "sell" ? "on" : "") + '" data-side="sell">Vender</button></div>' +
      '<div class="field"><label>Tipo</label><select id="otype"><option value="market">Mercado</option><option value="limit" ' + (ui.orderType === "limit" ? "selected" : "") + ">Límite</option></select></div>" +
      '<div class="field"><label>Precio límite</label><input id="limit-price" inputmode="decimal" value="' + (ui.limitPrice || price || "") + '" ' + (ui.orderType === "market" ? "disabled" : "") + "></div>" +
      '<div class="field"><label>Cantidad (' + a.symbol + ')</label><input id="qty" inputmode="decimal" placeholder="0.00" value="' + String(ui.qty || "").replace(/"/g, "") + '"></div>' +
      '<input id="pct" type="range" min="0" max="100" value="' + ui.tradePct + '"><p class="muted" id="trade-est">Comisión simulada 0,10% · disponible ' + fmt(ui.tradeSide === "buy" ? quoteFree : baseFree, 4) + "</p>" +
      '<button class="btn block" data-act="place">Confirmar simulación</button>' +
      '<button class="btn ghost block" data-act="toggle-chart" style="margin-top:8px">Gráfica</button><div class="chart" id="trade-chart" hidden></div>' +
      "<h3 style=\"margin-top:12px\">Libro informativo</h3><p class=\"muted\">Profundidad pública de Binance Vision. No es un libro operable.</p><div id=\"book\" class=\"book\"></div>" +
      "<h3 style=\"margin-top:12px\">Órdenes demo</h3>" + orderList() +
      "<h3 style=\"margin-top:12px\">Operaciones virtuales</h3>" + tradeList();
  }

  function orderList() {
    const orders = S.get().orders;
    if (!orders.length) return '<div class="empty">No hay órdenes virtuales.</div>';
    return orders.slice().reverse().map((o) => '<div class="card" style="margin-top:8px"><b>' + o.side + " " + o.symbol + '</b> · ' + o.status + '<div class="muted num">' + o.qty + " @ " + o.price + " · " + o.label + "</div>" + (o.status === "abierta-demo" ? '<button class="btn ghost" data-cancel="' + o.id + '">Cancelar simulación</button>' : "") + "</div>").join("");
  }
  function tradeList() {
    const trades = S.get().trades;
    if (!trades.length) return '<div class="empty">No hay operaciones virtuales.</div>';
    return trades.slice().reverse().slice(0, 12).map((o) => '<div class="card" style="margin-top:8px"><b>' + o.side + " " + o.symbol + '</b><div class="muted num">' + o.qty + " @ " + o.price + " · comisión " + fmt(o.fee, 4) + " · " + when(o.at) + "</div></div>").join("");
  }

  function futures() {
    const a = M.asset(ui.asset) || M.asset("BTC");
    const t = M.get(a.pair);
    return header("Futuros educativos", false) +
      '<p class="muted">Herramienta de aprendizaje. Las posiciones son simuladas y no representan exposición real.</p>' +
      '<div class="field"><label>Contrato</label><select id="pair">' + M.ASSETS.filter((x) => x.category !== "stable").map((x) => '<option value="' + x.symbol + '" ' + (x.symbol === a.symbol ? "selected" : "") + ">" + x.symbol + "USDT</option>").join("") + "</select></div>" +
      '<div class="seg"><button class="' + (ui.futSide === "long" ? "on" : "") + '" data-fut="long">Long</button><button class="' + (ui.futSide === "short" ? "on" : "") + '" data-fut="short">Short</button></div>' +
      '<div class="field"><label>Apalancamiento virtual</label><input id="lev" type="range" min="1" max="20" value="' + ui.lev + '"><span id="lev-label">' + ui.lev + "x</span></div>" +
      '<div class="field"><label>Cantidad</label><input id="fqty" inputmode="decimal" value="0.01"></div>' +
      '<div class="field"><label>Stop educativo</label><input id="fstop" inputmode="decimal" placeholder="Precio stop"></div>' +
      '<div class="card" id="fut-calc">Completa cantidad para ver margen, riesgo y liquidación.</div>' +
      '<button class="btn block" data-act="fut-open" style="margin-top:8px">Abrir posición simulada</button>' +
      '<div class="chart" id="fut-chart" style="margin-top:10px"></div>' +
      "<h3 style=\"margin-top:12px\">Posiciones simuladas</h3>" + futList() +
      "<h3 style=\"margin-top:12px\">Historial simulado</h3>" + futHistory() +
      '<div class="card" style="margin-top:10px"><h3>TP y SL</h3><p class="muted">Take profit cierra la simulación al alcanzar un objetivo. Stop loss la cierra para limitar la pérdida educativa. Ninguno envía una orden real.</p></div>';
  }

  function futList() {
    const rows = S.get().futures;
    if (!rows.length) return '<div class="empty">Sin posiciones simuladas.</div>';
    return rows.map((p) => {
      const px = M.get(p.symbol + "USDT");
      const pnl = px ? Sim.futuresPnl({ side: p.side, entry: p.entry, price: px.price, qty: p.qty }) : 0;
      return '<div class="card" style="margin-top:8px"><b>' + p.side + " " + p.symbol + " " + p.leverage + 'x</b><div class="muted">Entrada ' + fmt(p.entry, 2) + " · Margen " + fmt(p.margin, 2) + " · PnL educativo " + fmt(pnl, 2) + " · Liq. aprox. " + fmt(p.liquidation, 2) + ' · SIMULACIÓN</div><button class="btn ghost" data-close-fut="' + p.id + '">Cerrar simulación</button></div>';
    }).join("");
  }
  function futHistory() {
    const rows = S.get().futuresHistory || [];
    if (!rows.length) return '<div class="empty">Sin cierres simulados.</div>';
    return rows.slice().reverse().map((p) => '<div class="card" style="margin-top:8px"><b>' + p.side + " " + p.symbol + '</b><div class="muted">PnL ' + fmt(p.pnl, 2) + " · " + p.reason + " · SIMULACIÓN</div></div>").join("");
  }

  function assets() {
    const hidden = settings().privacyHide || ui.hideBal;
    let rows = holdings();
    if (ui.assetFilter === "fiat") rows = rows.filter((r) => r.fiat);
    if (ui.assetFilter === "crypto") rows = rows.filter((r) => !r.fiat);
    if (ui.q) rows = rows.filter((r) => r.sym.toLowerCase().includes(ui.q.toLowerCase()));
    if (settings().hideSmall) rows = rows.filter((r) => r.usd >= 1);
    rows.sort((a, b) => ui.assetSort === "name" ? a.sym.localeCompare(b.sym) : ui.assetSort === "qty" ? b.qty - a.qty : b.usd - a.usd);
    const total = rows.reduce((s, r) => s + r.usd, 0) || 1;
    return header("Activos demo", false) +
      '<div class="balance"><div class="muted">Patrimonio virtual</div><h2 class="num">' + (hidden ? "••••" : money(equityUsd())) + '</h2><button class="btn ghost" data-act="toggle-bal">Ocultar saldos</button></div>' +
      '<label class="search"><input id="a-q" placeholder="Buscar activo" value="' + ui.q.replace(/"/g, "") + '"></label>' +
      '<div class="chips"><button class="chip ' + (ui.assetFilter === "all" ? "on" : "") + '" data-af="all">Todos</button><button class="chip ' + (ui.assetFilter === "fiat" ? "on" : "") + '" data-af="fiat">Fiat</button><button class="chip ' + (ui.assetFilter === "crypto" ? "on" : "") + '" data-af="crypto">Cripto</button><button class="chip" data-go="wallet-demo">Cuentas</button><button class="chip" data-go="transfer">Transferir</button></div>' +
      '<div class="chips"><button class="chip ' + (ui.assetSort === "value" ? "on" : "") + '" data-asort="value">Valor</button><button class="chip ' + (ui.assetSort === "name" ? "on" : "") + '" data-asort="name">Nombre</button><button class="chip ' + (ui.assetSort === "qty" ? "on" : "") + '" data-asort="qty">Cantidad</button><button class="chip" data-go="settings">Moneda ' + settings().currency + "</button></div>" +
      (rows.length ? rows.map((r) => '<button class="asset-row" data-holding="' + r.sym + '"><span><b>' + r.sym + '</b><div class="bar" style="margin-top:6px"><i style="width:' + Math.max(4, r.usd / total * 100) + '%"></i></div></span><span class="num">' + (hidden ? "••••" : fmt(r.qty, r.fiat ? 0 : 4)) + "<br><span class=\"muted\">" + (hidden ? "" : money(r.usd)) + "</span></span></button>").join("") : '<div class="empty">No hay activos en este filtro.</div>') +
      '<canvas class="spark" id="eq-spark" style="margin-top:12px"></canvas><p class="muted">Patrimonio histórico de la sesión demo. COP usa tasa educativa fija.</p>';
  }

  function wallet() {
    let list = M.all();
    if (ui.walletCat === "favoritos") list = list.filter((a) => S.get().walletFavs.includes(a.symbol));
    else if (ui.walletCat === "tendencias") list = list.filter((a) => a.ticker).sort((a, b) => b.ticker.change - a.ticker.change);
    else if (ui.walletCat === "volumen") list = list.filter((a) => a.ticker).sort((a, b) => b.ticker.quoteVolume - a.ticker.quoteVolume);
    else if (ui.walletCat !== "todas") list = list.filter((a) => a.category === ui.walletCat);
    if (ui.q) list = list.filter((a) => (a.symbol + a.name).toLowerCase().includes(ui.q.toLowerCase()));
    const favs = S.get().walletFavs;
    const movers = M.all().filter((a) => a.ticker).sort((a, b) => Math.abs(b.ticker.change) - Math.abs(a.ticker.change)).slice(0, 3);
    return header("Billetera", true) +
      '<p class="muted">Exploración informativa. No pedimos frase semilla, clave privada ni credenciales.</p>' +
      '<label class="search"><input id="w-q" placeholder="Buscar token" value="' + ui.q.replace(/"/g, "") + '"></label>' +
      '<div class="chips">' + [["todas","Todas"],["tendencias","Tendencias"],["volumen","Volumen"],["favoritos","Favoritos"],["capa1","Capa 1"],["defi","DeFi"],["meme","Meme"],["pagos","Pagos"]].map((c) => '<button class="chip ' + (ui.walletCat === c[0] ? "on" : "") + '" data-wcat="' + c[0] + '">' + c[1] + "</button>").join("") + "</div>" +
      (M.status() === "loading" && !list.some((a) => a.ticker) ? '<div class="skel" style="height:80px"></div>' : "") +
      (M.status() === "error" && !list.some((a) => a.ticker) ? '<div class="error">' + M.error() + ' <button class="btn" data-act="retry">Reintentar</button></div>' : "") +
      (!list.length ? '<div class="empty">No hay tokens para este filtro.</div>' : list.map((a) => '<div class="card" style="margin-top:8px"><div class="row"><b>' + a.name + '</b><button class="chip" data-wfav="' + a.symbol + '">' + (favs.includes(a.symbol) ? "★" : "☆") + '</button></div><div class="muted num">Vol ' + (a.ticker ? fmt(a.ticker.quoteVolume, 0) : "—") + " · " + (a.ticker ? a.ticker.change.toFixed(2) + "%" : "") + '</div><p class="muted">' + protocolNote(a) + '</p><button class="btn ghost" data-open="' + a.symbol + '">Ver gráfica</button></div>').join("")) +
      '<div class="card" style="margin-top:10px"><h3>Actividad pública</h3>' + (movers.length ? movers.map((a) => '<p class="muted">' + a.symbol + " " + a.ticker.change.toFixed(2) + "% · dato público 24 h</p>").join("") : '<p class="muted">Esperando precios públicos.</p>') + "</div>" +
      '<div class="card" style="margin-top:8px"><h3>Rendimientos</h3><p class="muted">Earn muestra escenarios simulados, no una oferta.</p><button class="btn" data-go="earn">Abrir Earn</button></div>';
  }
  function protocolNote(a) {
    const notes = { BTC: "Red pública de Bitcoin. Solo lectura educativa.", ETH: "Red pública Ethereum. Sin conexión de billetera.", SOL: "Red pública Solana.", BNB: "Activo de referencia de mercado público.", USDC: "Stablecoin cotizada en el mercado público." };
    return notes[a.symbol] || ("Categoría " + a.category + ". Nota educativa, sin custodia.");
  }

  function profile() {
    const p = S.get().profile;
    return header("Perfil", true) +
      '<div class="card"><svg class="art" viewBox="0 0 320 92" aria-hidden="true"><circle cx="46" cy="46" r="24" fill="#1d4ed8"/><rect x="86" y="24" width="140" height="12" rx="6" fill="#334155"/><rect x="86" y="46" width="96" height="10" rx="5" fill="#475569"/><path d="M250 62c12-22 28-22 40 0" fill="none" stroke="#38bdf8" stroke-width="3"/></svg><div class="brand"><i>N</i><div><b>' + p.name + '</b><div class="muted">Verificación simulada · cuenta DEMO</div></div></div><p class="muted" style="margin-top:8px">' + p.bio + '</p><p class="muted">La insignia no acredita una identidad real.</p></div>' +
      '<div class="grid2" style="margin-top:10px"><button class="card" data-go="settings"><h3>Ajustes</h3></button><button class="card" data-go="account"><h3>Preferencias</h3></button><button class="card" data-go="rewards"><h3>Recompensas</h3></button><button class="card" data-go="notices"><h3>Avisos</h3></button></div>' +
      '<div class="card" style="margin-top:10px"><h3>Tareas</h3><div class="seg"><button class="' + (ui.taskTab === "diarias" ? "on" : "") + '" data-tasktab="diarias">Diarias</button><button class="' + (ui.taskTab === "mensuales" ? "on" : "") + '" data-tasktab="mensuales">Mensuales</button></div><div class="task-track" id="tasks"></div><div class="muted" id="timer">Temporizador</div></div>' +
      '<div class="card" style="margin-top:10px"><h3>Calendario</h3><div class="cal" id="cal"></div></div>' +
      '<div class="card" style="margin-top:10px"><h3>Estadísticas</h3><p class="muted">Operaciones demo: ' + S.get().trades.length + " · Recompensas: " + S.get().rewards.reduce((s, r) => s + r.pts, 0) + " pts</p><canvas class=\"spark\" id=\"stat-spark\"></canvas></div>";
  }

  function settingsScreen() {
    const s = settings();
    const opt = (id, label, values) => '<div class="field"><label>' + label + '</label><select data-set="' + id + '">' + values.map((v) => '<option value="' + v[0] + '" ' + (String(s[id]) === String(v[0]) ? "selected" : "") + ">" + v[1] + "</option>").join("") + "</select></div>";
    const sw = (id, label) => '<label class="switch"><span>' + label + '</span><input type="checkbox" data-set="' + id + '" ' + (s[id] ? "checked" : "") + "></label>";
    return header("Ajustes", true) +
      opt("lang", "Idioma", [["es","Español"],["en","English"]]) +
      opt("currency", "Moneda de referencia", [["USD","USD"],["COP","COP"],["EUR","EUR"]]) +
      opt("theme", "Tema", [["dark","Oscuro"],["light","Claro"],["system","Sistema"]]) +
      opt("colors", "Colores financieros", [["green-up","Verde sube"],["red-up","Rojo sube"]]) +
      opt("numberFormat", "Formato de números", [["en-US","1,234.56"],["es-CO","1.234,56"],["de-DE","1.234,56 DE"]]) +
      '<p class="muted">COP y EUR usan una tasa de referencia educativa fija (4200 y 0,92). No es una cotización en vivo.</p>' +
      opt("timeZone", "Zona horaria", [["America/Bogota","Bogotá"],["UTC","UTC"],["America/New_York","Nueva York"],["Europe/Madrid","Madrid"]]) +
      sw("notifyPrice", "Avisos de precio") + sw("notifyOrders", "Avisos de órdenes demo") + sw("notifyNews", "Avisos de noticias") +
      opt("aiTone", "Tono del asistente", [["claro","Claro"],["breve","Breve"]]) +
      sw("aiCharts", "Análisis educativo de gráficas") +
      sw("privacyHide", "Ocultar saldos por privacidad") +
      sw("hideSmall", "Ocultar cantidades pequeñas") +
      '<button class="btn ghost block" data-act="reset" style="margin-top:12px">Restablecer datos demo</button>';
  }

  function simple(title, body) { return header(title, true) + body; }

  function renderTasks() {
    const box = document.getElementById("tasks");
    if (!box) return;
    const items = ui.taskTab === "diarias"
      ? [["d1","Revisar un precio público",40],["d2","Abrir una gráfica",70],["d3","Completar una simulación",100]]
      : [["m1","Usar Earn educativo",30],["m2","Revisar ajustes",55],["m3","Leer explicación de margen",80]];
    const done = S.get().tasksDone;
    box.innerHTML = items.map((item) => '<div class="card"><div class="row"><span>' + item[1] + '</span><button class="chip" data-task="' + item[0] + '">' + (done.includes(item[0]) ? "Hecha" : "Marcar") + '</button></div><div class="bar"><i style="width:' + (done.includes(item[0]) ? 100 : item[2]) + '%"></i></div></div>').join("");
  }

  function renderCal() {
    const box = document.getElementById("cal");
    if (!box) return;
    const d = ui.calMonth;
    const y = d.getFullYear(), m = d.getMonth();
    const first = new Date(y, m, 1).getDay();
    const days = new Date(y, m + 1, 0).getDate();
    let html = '<button data-cal="-1">‹</button><b style="grid-column:span 5;text-align:center">' + d.toLocaleString("es", { month: "long", year: "numeric" }) + '</b><button data-cal="1">›</button>';
    for (let i = 0; i < first; i++) html += "<span></span>";
    for (let day = 1; day <= days; day++) {
      const on = day === ui.calDay;
      html += '<button class="' + (on ? "on" : "") + '" data-day="' + day + '">' + day + "</button>";
    }
    const stamp = y + "-" + String(m + 1).padStart(2, "0") + "-" + String(ui.calDay).padStart(2, "0");
    const hits = S.get().ledger.filter((l) => String(l.at).slice(0, 10) === stamp);
    html += '<p class="muted" style="grid-column:1/-1">' + (hits.length ? hits.map((l) => l.kind + " " + l.asset).join(" · ") : "Sin movimientos demo este día.") + "</p>";
    box.innerHTML = html;
  }

  function paintSparks() {
    document.querySelectorAll("[data-spark]").forEach((canvas) => {
      const symbol = canvas.getAttribute("data-spark");
      const tick = M.get(symbol + "USDT");
      C.spark(canvas, sparkValues(symbol), !tick || tick.change >= 0);
    });
  }
  function paintLive() {
    M.ASSETS.forEach((a) => {
      const t = M.get(a.pair);
      if (!t) return;
      document.querySelectorAll('[data-live-price="' + a.pair + '"]').forEach((n) => {
        const next = fmt(t.price, a.decimals);
        if (n.textContent !== next) { n.textContent = next; n.classList.remove("flash"); void n.offsetWidth; n.classList.add("flash"); }
      });
      document.querySelectorAll('[data-live-hl="' + a.pair + '"]').forEach((n) => {
        n.textContent = "Máx " + fmt(t.high, a.decimals) + " · Mín " + fmt(t.low, a.decimals) + " · Vol " + fmt(t.quoteVolume, 0);
      });
      document.querySelectorAll('[data-live-change="' + a.pair + '"]').forEach((n) => {
        n.textContent = (t.change >= 0 ? "+" : "") + t.change.toFixed(2) + "%";
        n.classList.toggle("up", t.change >= 0);
        n.classList.toggle("down", t.change < 0);
      });
    });
  }

  async function loadChart(elId, chartId) {
    const el = document.getElementById(elId);
    if (!el) return;
    el.hidden = false;
    const a = M.asset(ui.asset);
    try {
      const candles = await M.klines(a.pair, ui.interval, 180);
      ui._candles = candles;
      C.mount(chartId, el, candles, ui.chartMode);
    } catch {
      el.outerHTML = '<div class="error">No se pudo cargar el historial público.</div>';
    }
  }

  function renderBook() {
    const box = document.getElementById("book");
    const a = M.asset(ui.asset);
    const tick = a && M.get(a.pair);
    if (!box || !a) return;
    if (ui._bookPair === a.pair && ui._book && Date.now() - ui._bookAt < 8000) {
      paintBook(box, a, ui._book, tick);
      return;
    }
    if (ui._bookLoading === a.pair) return;
    ui._bookLoading = a.pair;
    box.innerHTML = '<div class="skel" style="height:80px"></div>';
    M.depth(a.pair, 6).then((book) => {
      ui._bookLoading = "";
      ui._book = book; ui._bookPair = a.pair; ui._bookAt = Date.now();
      if (document.getElementById("book")) paintBook(document.getElementById("book"), a, book, M.get(a.pair));
    }).catch(() => {
      ui._bookLoading = "";
      if (!document.getElementById("book") || !tick) return;
      box.innerHTML = '<div class="error">Libro público no disponible. Se muestra una referencia estimada, no operable.</div>';
    });
  }
  function paintBook(box, a, book, tick) {
    const side = (rows, cls) => rows.map((r) => '<div class="' + cls + ' num">' + fmt(r.price, a.decimals) + " · " + fmt(r.qty, 4) + "</div>").join("");
    box.innerHTML = "<div><b>Asks</b>" + side(book.asks.slice(0, 6), "down") + "</div><div><b>Bids</b>" + side(book.bids.slice(0, 6), "up") + '</div><div class="muted">Último ' + (tick ? fmt(tick.price, a.decimals) : "—") + "</div>";
  }

  function estimateTrade() {
    const a = M.asset(ui.asset);
    const t = M.get(a.pair);
    const qty = Number(document.getElementById("qty")?.value || 0);
    const price = ui.orderType === "limit" ? Number(document.getElementById("limit-price")?.value || 0) : (t ? t.price : 0);
    const est = document.getElementById("trade-est");
    if (!est || !t) return;
    const notional = qty * price;
    est.textContent = "Total " + fmt(notional, 2) + " USDT · comisión demo " + fmt(notional * Sim.FEE, 4) + " · disponible " + fmt(ui.tradeSide === "buy" ? bal("spot", "USDT") : bal("spot", a.symbol), 4);
  }

  function render() {
    applyTheme();
    app.classList.toggle("hide-nav", !TABS.has(ui.route) && ui.route !== "home");
    const map = {
      home, markets, trading, futures, assets, wallet, profile,
      settings: settingsScreen,
      detail,
      deposit: () => simple("Depósito demo", '<p class="muted">Acredita saldo virtual. No hay cobro real ni comprobante bancario.</p><div class="field"><label>Cuenta</label><select id="dep-acct"><option value="spot">Spot</option><option value="funding">Fondos</option><option value="earn">Earn</option></select></div><div class="field"><label>Activo</label><select id="dep-asset"><option>USDT</option><option>COP</option><option>BTC</option><option>ETH</option></select></div><div class="field"><label>Cantidad</label><input id="dep-amt" inputmode="decimal"></div><button class="btn block" data-act="deposit">Acreditar simulación</button>'),
      p2p: () => simple("P2P informativo", [["Ejemplo A","USDT","4.180 COP"],["Ejemplo B","USDT","4.210 COP"],["Ejemplo C","BTC","referencia pública"]].map((o) => '<div class="card" style="margin-top:8px"><b>' + o[0] + "</b><p class=\"muted\">" + o[1] + " · " + o[2] + " · sin contraparte real</p><button class=\"btn ghost\" data-act=\"p2p\">Ver explicación</button></div>").join("")),
      holding: () => {
        const row = holdings().find((r) => r.sym === ui.asset) || { sym: ui.asset, qty: 0, usd: 0, accounts: {}, fiat: ui.asset === "COP" };
        return simple(row.sym, '<div class="balance"><div class="muted">Saldo virtual total</div><h2 class="num">' + fmt(row.qty, row.fiat ? 0 : 6) + '</h2><p class="muted">' + money(row.usd) + '</p></div>' + ["spot","funding","earn"].map((acct) => '<div class="card" style="margin-top:8px"><b>' + acct + '</b><div class="num">' + fmt(row.accounts[acct] || 0, row.fiat ? 0 : 6) + "</div></div>").join("") + (row.fiat ? '<p class="muted">COP usa la tasa educativa fija.</p>' : '<button class="btn block" style="margin-top:10px" data-open="' + row.sym + '">Ver gráfica pública</button>'));
      },
      convert: () => simple("Conversión demo", '<div class="field"><label>De</label><select id="cv-from"><option>USDT</option><option>BTC</option><option>ETH</option></select></div><div class="field"><label>A</label><select id="cv-to"><option>BTC</option><option>ETH</option><option>USDT</option></select></div><div class="field"><label>Cantidad</label><input id="cv-amt" inputmode="decimal"></div><button class="btn block" data-act="convert">Convertir en demo</button><p class="muted" id="cv-out"></p>'),
      earn: () => simple("Earn educativo", '<label class="search"><input id="e-q" placeholder="Buscar producto"></label><div class="chips"><button class="chip on" data-earn="todos">Todos</button><button class="chip" data-earn="flexible">Flexible</button><button class="chip" data-earn="locked">Bloqueado</button></div><div id="earn-list"></div><div class="card" style="margin-top:10px"><h3>Calculadora</h3><div class="field"><label>Capital virtual</label><input id="earn-p" value="1000"></div><div class="field"><label>Días</label><input id="earn-d" value="30"></div><button class="btn" data-act="earn-calc">Calcular</button><p class="muted" id="earn-out">Tasas de escenario educativo simulado.</p></div><div class="card" style="margin-top:8px"><h3>Riesgos</h3><p class="muted">Un rendimiento simulado puede no repetirse. No es una oferta ni un depósito garantizado.</p></div>'),
      transfer: () => simple("Transferencia virtual", '<div class="field"><label>Desde</label><select id="tf-from"><option value="spot">Spot</option><option value="funding">Fondos</option><option value="earn">Earn</option></select></div><div class="field"><label>Hacia</label><select id="tf-to"><option value="funding">Fondos</option><option value="spot">Spot</option><option value="earn">Earn</option></select></div><div class="field"><label>Activo</label><select id="tf-asset"><option>USDT</option><option>BTC</option><option>COP</option></select></div><div class="field"><label>Cantidad</label><input id="tf-amt" inputmode="decimal"></div><button class="btn block" data-act="transfer">Confirmar simulación</button>'),
      "wallet-demo": () => simple("Cuentas virtuales", ["spot","funding","earn"].map((acct) => '<div class="card" style="margin-top:8px"><h3>' + acct + '</h3>' + Object.entries(S.get().balances[acct] || {}).map(([sym, qty]) => '<div class="row"><span>' + sym + '</span><span class="num">' + fmt(qty, sym === "COP" ? 0 : 4) + "</span></div>").join("") + "</div>").join("") + "<h3 style=\"margin-top:12px\">Historial educativo</h3>" + (S.get().ledger.length ? S.get().ledger.slice().reverse().map((l) => '<div class="card" style="margin-top:8px"><b>' + l.kind + "</b> " + l.amount + " " + l.asset + '<div class="muted">' + l.note + " · " + when(l.at) + "</div></div>").join("") : '<div class="empty">Sin movimientos.</div>')),
      account: () => simple("Preferencias", '<div class="field"><label>Nombre visible</label><input id="pf-name" value="' + S.get().profile.name.replace(/"/g, "") + '"></div><div class="field"><label>Nota</label><textarea id="pf-bio">' + S.get().profile.bio + '</textarea></div><button class="btn block" data-act="save-profile">Guardar</button><p class="muted">La insignia de verificado indica una simulación, no una identidad comprobada.</p>'),
      rewards: () => simple("Recompensas virtuales", S.get().rewards.map((r) => '<div class="card" style="margin-top:8px"><b>' + r.title + "</b><div class=\"muted\">" + r.pts + " pts · " + r.at + "</div></div>").join("")),
      notices: () => simple("Notificaciones", S.get().notices.map((n) => '<button class="card" style="margin-top:8px;width:100%;text-align:left" data-read="' + n.id + '"><b>' + n.title + "</b><p class=\"muted\">" + n.body + "</p></button>").join("")),
      ai: aiScreen,
      messages: () => simple("Mensajes", '<div class="empty">Bandeja demo. No hay mensajería real.</div>'),
      pay: () => simple("Pagos demo", '<p class="muted">Los pagos de esta pantalla son ilustrativos y no mueven fondos reales.</p><button class="btn" data-go="transfer">Transferir entre cuentas virtuales</button>')
    };
    const fn = map[ui.route] || home;
    view.innerHTML = '<div class="screen-enter">' + fn() + "</div>";
    const icons = {
      home: '<svg viewBox="0 0 24 24"><path d="M4 11.5 12 5l8 6.5V20H4z"/></svg>',
      markets: '<svg viewBox="0 0 24 24"><path d="M4 16l5-5 4 3 7-8"/></svg>',
      trading: '<svg viewBox="0 0 24 24"><path d="M7 7h10M7 12h10M7 17h6"/></svg>',
      futures: '<svg viewBox="0 0 24 24"><path d="M5 19V9m7 10V5m7 14v-7"/></svg>',
      assets: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="7"/><path d="M12 8v8M9 12h6"/></svg>'
    };
    nav.innerHTML = NAV.map((n) => '<button data-go="' + n[0] + '" class="' + (ui.route === n[0] ? "on" : "") + '">' + icons[n[0]] + t(n[0]) + "</button>").join("");
    afterRender();
  }

  function aiScreen() {
    const chats = S.get().chats;
    const chat = chats.find((c) => c.id === ui.chatId) || chats[0];
    return header("Asistente Novax", true) +
      '<div class="row"><button class="btn ghost" data-act="new-chat">Nuevo chat</button></div>' +
      '<div class="chips">' + chats.map((c) => '<button class="chip ' + (chat && c.id === chat.id ? "on" : "") + '" data-chat="' + c.id + '">' + c.title + "</button>").join("") + "</div>" +
      '<div id="msgs">' + ((chat && chat.messages) || []).map((m) => '<div class="card" style="margin-top:8px"><b>' + (m.role === "user" ? "Tú" : "Novax") + "</b><p>" + m.text + "</p></div>").join("") + "</div>" +
      '<div class="chips" style="margin-top:8px"><button class="chip" data-ask="¿Cuál es el precio de BTC?">Precio BTC</button><button class="chip" data-ask="Explica las velas">Velas</button><button class="chip" data-ask="¿Qué es la liquidación?">Liquidación</button></div>' +
      '<div class="field"><label>Pregunta</label><input id="ai-text" placeholder="Pregunta sobre datos públicos"></div>' +
      '<div class="row"><button class="btn" data-act="ai-send">Enviar</button><button class="btn ghost" data-act="ai-mic">Micrófono</button></div>' +
      '<p class="muted">El asistente no ejecuta operaciones.</p>';
  }

  function afterRender() {
    renderTasks();
    renderCal();
    paintLive();
    paintSparks();
    renderBook();
    const homeSpark = document.getElementById("home-spark");
    if (homeSpark) {
      C.spark(homeSpark, sparkValues("BTC"), true);
      M.klines("BTCUSDT", "1h", 24).then((rows) => {
        if (document.getElementById("home-spark")) C.spark(homeSpark, rows.map((c) => c.close), rows[rows.length - 1].close >= rows[0].close);
      }).catch(() => {});
    }
    const eq = document.getElementById("eq-spark");
    if (eq) C.spark(eq, (S.get().equity.length ? S.get().equity : [equityUsd()]), true);
    const st = document.getElementById("stat-spark");
    if (st) C.spark(st, S.get().equity.length ? S.get().equity : [S.get().trades.length, S.get().rewards.length], true);
    if (ui.route === "detail") loadChart("chart", "detail");
    if (ui.route === "futures") loadChart("fut-chart", "fut");
    if (ui.route === "trading" && ui.chartOpen) loadChart("trade-chart", "trade");
    if (ui.route === "earn") renderEarn();
    const timer = document.getElementById("timer");
    clearInterval(ui._timer);
    if (timer) {
      const tick = () => {
        const end = new Date(); end.setHours(24, 0, 0, 0);
        const ms = Math.max(0, end - Date.now());
        timer.textContent = "Reinicio de tareas en " + Math.floor(ms / 3600000) + " h " + Math.floor(ms % 3600000 / 60000) + " min";
      };
      tick();
      ui._timer = setInterval(tick, 30000);
    }
    updateFutCalc();
  }

  const EARN = [
    { id: "usdc-f", name: "USDC flexible", apr: 4.2, kind: "flexible" },
    { id: "usdt-f", name: "USDT flexible", apr: 3.8, kind: "flexible" },
    { id: "eth-l", name: "ETH 30 días", apr: 5.1, kind: "locked" }
  ];
  function renderEarn(filter, q) {
    const box = document.getElementById("earn-list");
    if (!box) return;
    let rows = EARN.filter((p) => (!filter || filter === "todos" || p.kind === filter) && (!q || p.name.toLowerCase().includes(q)));
    box.innerHTML = rows.length ? rows.map((p) => {
      const est = Sim.earnEstimate({ principal: 1000, apr: p.apr, days: 365 });
      return '<button class="card" style="margin-top:8px;width:100%;text-align:left" data-pick="' + p.id + '"><b>' + p.name + '</b><div class="muted">APR simulado ' + p.apr + "% · APY " + (est.ok ? est.apy : "—") + "% · " + p.kind + (ui.earnId === p.id ? " · seleccionado" : "") + "</div></button>";
    }).join("") : '<div class="empty">Sin productos.</div>';
  }

  function updateFutCalc() {
    const box = document.getElementById("fut-calc");
    if (!box) return;
    const a = M.asset(ui.asset);
    const t = M.get(a.pair);
    const qty = Number(document.getElementById("fqty")?.value || 0);
    const stop = Number(document.getElementById("fstop")?.value || 0);
    if (!t || !(qty > 0)) return;
    const q = Sim.futuresQuote({ side: ui.futSide, price: t.price, qty, leverage: ui.lev, stop });
    if (!q.ok) { box.textContent = q.error; return; }
    box.innerHTML = "Nocional " + fmt(q.notional, 2) + " · Margen " + fmt(q.margin, 2) + " · Liquidación aprox. " + fmt(q.liquidation, 2) + (q.risk != null ? " · Riesgo al stop " + fmt(q.risk, 2) : "") + '<div class="muted">Cálculo educativo, no es una posición real.</div>';
  }

  function placeOrder() {
    const a = M.asset(ui.asset);
    const tick = M.get(a.pair);
    if (!tick) return toast("Precio público no disponible");
    const qty = Number(document.getElementById("qty").value || ui.qty);
    const price = ui.orderType === "limit" ? Number(document.getElementById("limit-price").value || ui.limitPrice) : tick.price;
    confirmSim("Confirmar orden demo", ui.tradeSide + " " + qty + " " + a.symbol + " a " + price, () => {
      if (ui.orderType === "limit") {
        const res = Sim.limitOrder({ side: ui.tradeSide, qty, price, quoteFree: bal("spot", "USDT"), baseFree: bal("spot", a.symbol) });
        if (!res.ok) return toast(res.error);
        S.update((st) => {
          if (res.reserveQuote) st.balances.spot.USDT = Sim.round(st.balances.spot.USDT - res.reserveQuote, 8);
          if (res.reserveBase) st.balances.spot[a.symbol] = Sim.round((st.balances.spot[a.symbol] || 0) - res.reserveBase, 8);
          st.orders.push({ id: "o" + Date.now(), symbol: a.symbol, side: ui.tradeSide, qty, price, status: res.status, label: res.label, reserveQuote: res.reserveQuote, reserveBase: res.reserveBase });
        });
        toast("Orden demo abierta y saldo virtual reservado.");
        render();
        return;
      }
      const res = Sim.marketOrder({
        side: ui.tradeSide, qty, price,
        quoteBal: { free: bal("spot", "USDT") },
        baseBal: { free: bal("spot", a.symbol) }
      });
      if (!res.ok) return toast(res.error);
      S.update((st) => {
        st.balances.spot.USDT = res.quote.free;
        st.balances.spot[a.symbol] = res.base.free;
        st.trades.push({ id: "t" + Date.now(), symbol: a.symbol, side: ui.tradeSide, qty, price, fee: res.fee, at: new Date().toISOString() });
        st.orders.push({ id: "o" + Date.now(), symbol: a.symbol, side: ui.tradeSide, qty, price, status: "ejecutada-demo", label: res.label });
        st.ledger.push({ id: "l" + Date.now(), kind: "operacion", asset: a.symbol, amount: qty, account: "spot", at: new Date().toISOString(), note: "Simulación de mercado" });
      });
      if (settings().notifyOrders) toast("Simulación confirmada. Fondos virtuales actualizados.");
      render();
    });
  }

  function settleMarket() {
    const fills = [];
    S.get().orders.forEach((order) => {
      if (order.status !== "abierta-demo") return;
      const px = M.get(order.symbol + "USDT");
      if (px && Sim.limitCrossed(order, px.price)) fills.push(order.id);
    });
    if (fills.length) {
      S.update((st) => {
        fills.forEach((id) => {
          const o = st.orders.find((x) => x.id === id);
          if (!o || o.status !== "abierta-demo") return;
          o.status = "ejecutada-demo";
          if (o.side === "buy") st.balances.spot[o.symbol] = Sim.round((st.balances.spot[o.symbol] || 0) + o.qty, 8);
          else st.balances.spot.USDT = Sim.round((st.balances.spot.USDT || 0) + o.qty * o.price * (1 - Sim.FEE), 8);
          st.trades.push({ id: "t" + Date.now() + id, symbol: o.symbol, side: o.side, qty: o.qty, price: o.price, fee: o.qty * o.price * Sim.FEE, at: new Date().toISOString() });
        });
      });
    }
    const liq = [];
    S.get().futures.forEach((p) => {
      const px = M.get(p.symbol + "USDT");
      if (!px) return;
      if ((p.side === "long" && px.price <= p.liquidation) || (p.side === "short" && px.price >= p.liquidation)) liq.push(p.id);
    });
    liq.forEach((id) => closeFuture(id, "liquidacion educativa"));
    if ((fills.length || liq.length) && (ui.route === "trading" || ui.route === "futures" || ui.route === "assets")) render();
  }

  function closeFuture(id, reason) {
    const p = S.get().futures.find((x) => x.id === id);
    if (!p) return;
    const px = M.get(p.symbol + "USDT");
    const price = reason === "liquidacion educativa" ? p.liquidation : (px ? px.price : p.entry);
    const pnl = reason === "liquidacion educativa" ? -p.margin : Sim.futuresPnl({ side: p.side, entry: p.entry, price, qty: p.qty });
    S.update((st) => {
      st.futures = st.futures.filter((x) => x.id !== id);
      st.balances.spot.USDT = Sim.round((st.balances.spot.USDT || 0) + p.margin + pnl, 8);
      st.futuresHistory = st.futuresHistory || [];
      st.futuresHistory.push({ id: p.id, symbol: p.symbol, side: p.side, pnl, reason, at: new Date().toISOString() });
      st.ledger.push({ id: "l" + Date.now(), kind: "futuros", asset: "USDT", amount: p.margin + pnl, account: "spot", at: new Date().toISOString(), note: "Cierre simulado: " + reason });
    });
  }

  view.addEventListener("click", (e) => {
    const t = e.target.closest("button, [data-go], [data-open]");
    if (!t) return;
    if (t.dataset.go) return go(t.dataset.go);
    if (t.dataset.open) { ui.asset = t.dataset.open; return go("detail"); }
    if (t.dataset.holding) { ui.asset = t.dataset.holding; return go("holding"); }
    if (t.dataset.fav) {
      S.update((st) => {
        const i = st.favorites.indexOf(t.dataset.fav);
        if (i >= 0) st.favorites.splice(i, 1); else st.favorites.push(t.dataset.fav);
      });
      return render();
    }
    if (t.dataset.car) {
      const car = document.getElementById("home-car");
      if (car) car.scrollBy({ left: Number(t.dataset.car) * 220, behavior: "smooth" });
      return;
    }
    if (t.dataset.pick) { ui.earnId = t.dataset.pick; return renderEarn((document.querySelector("[data-earn].on") || {}).dataset?.earn, (document.getElementById("e-q") || {}).value); }
    if (t.dataset.cancel) {
      const order = S.get().orders.find((o) => o.id === t.dataset.cancel);
      if (!order || order.status !== "abierta-demo") return;
      S.update((st) => {
        const o = st.orders.find((x) => x.id === order.id);
        o.status = "cancelada-demo";
        if (o.reserveQuote) st.balances.spot.USDT = Sim.round((st.balances.spot.USDT || 0) + o.reserveQuote, 8);
        if (o.reserveBase) st.balances.spot[o.symbol] = Sim.round((st.balances.spot[o.symbol] || 0) + o.reserveBase, 8);
      });
      toast("Orden demo cancelada. Reserva virtual liberada.");
      return render();
    }
    if (t.dataset.act === "back") return back();
    if (t.dataset.cat) { ui.marketCat = t.dataset.cat; return render(); }
    if (t.dataset.sort) { ui.sort = t.dataset.sort; return render(); }
    if (t.dataset.af) { ui.assetFilter = t.dataset.af; return render(); }
    if (t.dataset.asort) { ui.assetSort = t.dataset.asort; return render(); }
    if (t.dataset.wcat) { ui.walletCat = t.dataset.wcat; return render(); }
    if (t.dataset.side) { ui.tradeSide = t.dataset.side; return render(); }
    if (t.dataset.fut) { ui.futSide = t.dataset.fut; return render(); }
    if (t.dataset.mode) { ui.chartMode = t.dataset.mode; return render(); }
    if (t.dataset.iv) { ui.interval = t.dataset.iv; return render(); }
    if (t.dataset.tasktab) { ui.taskTab = t.dataset.tasktab; return render(); }
    if (t.dataset.cal) { ui.calMonth = new Date(ui.calMonth.getFullYear(), ui.calMonth.getMonth() + Number(t.dataset.cal), 1); return render(); }
    if (t.dataset.day) { ui.calDay = Number(t.dataset.day); return render(); }
    if (t.dataset.chat) { ui.chatId = t.dataset.chat; return render(); }
    if (t.dataset.ask) return sendAI(t.dataset.ask);
    if (t.dataset.earn) return renderEarn(t.dataset.earn, (document.getElementById("e-q") || {}).value);
    if (t.dataset.wfav) {
      S.update((st) => {
        const i = st.walletFavs.indexOf(t.dataset.wfav);
        if (i >= 0) st.walletFavs.splice(i, 1); else st.walletFavs.push(t.dataset.wfav);
      });
      return render();
    }
    if (t.dataset.task) {
      S.update((st) => { if (!st.tasksDone.includes(t.dataset.task)) st.tasksDone.push(t.dataset.task); });
      return render();
    }
    if (t.dataset.read) {
      S.update((st) => { const n = st.notices.find((x) => x.id === t.dataset.read); if (n) n.read = true; });
      return toast("Aviso marcado como leído");
    }
    if (t.dataset.closeFut) {
      confirmSim("Cerrar posición simulada", "El margen y el PnL educativo vuelven a Spot virtual.", () => {
        closeFuture(t.dataset.closeFut, "cierre manual");
        toast("Posición simulada cerrada");
        render();
      });
      return;
    }
    const act = t.dataset.act;
    if (act === "retry") { M.start(); return; }
    if (act === "toggle-bal") { ui.hideBal = !ui.hideBal; return render(); }
    if (act === "fav") {
      S.update((st) => {
        const i = st.favorites.indexOf(ui.asset);
        if (i >= 0) st.favorites.splice(i, 1); else st.favorites.push(ui.asset);
      });
      return render();
    }
    if (act === "place") return placeOrder();
    if (act === "toggle-chart") { ui.chartOpen = !ui.chartOpen; const el = document.getElementById("trade-chart"); if (el) el.hidden = !ui.chartOpen; if (ui.chartOpen) return loadChart("trade-chart", "trade"); return; }
    if (act === "fut-open") {
      const a = M.asset(ui.asset);
      const px = M.get(a.pair);
      const qty = Number(document.getElementById("fqty").value);
      const q = Sim.futuresQuote({ side: ui.futSide, price: px && px.price, qty, leverage: ui.lev, stop: Number(document.getElementById("fstop").value) });
      if (!q.ok) return toast(q.error);
      if (bal("spot", "USDT") < q.margin) return toast("Margen virtual insuficiente en Spot");
      confirmSim("Abrir posición simulada", ui.futSide + " " + a.symbol + " · margen " + fmt(q.margin, 2) + " USDT", () => {
        S.update((st) => {
          st.balances.spot.USDT = Sim.round(st.balances.spot.USDT - q.margin, 8);
          st.futures.push({ id: "f" + Date.now(), symbol: a.symbol, side: ui.futSide, leverage: ui.lev, qty, entry: px.price, margin: q.margin, liquidation: q.liquidation });
        });
        toast("Posición simulada registrada. No es exposición real.");
        render();
      });
      return;
    }
    if (act === "deposit") {
      const asset = document.getElementById("dep-asset").value;
      const acct = document.getElementById("dep-acct").value;
      const amt = Number(document.getElementById("dep-amt").value);
      if (!(amt > 0)) return toast("Cantidad inválida");
      confirmSim("Acreditar saldo virtual", amt + " " + asset + " en " + acct, () => {
        S.update((st) => {
          st.balances[acct][asset] = (st.balances[acct][asset] || 0) + amt;
          st.ledger.push({ id: "l" + Date.now(), kind: "deposito", asset, amount: amt, account: acct, at: new Date().toISOString(), note: "Acreditación virtual de demostración" });
        });
        toast("Saldo virtual acreditado. No es un depósito real.");
        go("assets");
      });
      return;
    }
    if (act === "p2p") return toast("Flujo informativo: no hay pago ni contraparte real.");
    if (act === "convert") {
      const from = document.getElementById("cv-from").value;
      const to = document.getElementById("cv-to").value;
      const amt = Number(document.getElementById("cv-amt").value);
      const pf = M.priceOf(from), pt = M.priceOf(to);
      if (!pf || !pt) return toast("Precio público no disponible");
      const res = Sim.convert({ amount: amt, rate: pf / pt, fromFree: bal("spot", from) });
      if (!res.ok) return toast(res.error);
      confirmSim("Convertir en demo", amt + " " + from + " → " + fmt(res.received, 6) + " " + to, () => {
        S.update((st) => {
          st.balances.spot[from] = res.fromFree;
          st.balances.spot[to] = (st.balances.spot[to] || 0) + res.received;
          st.ledger.push({ id: "l" + Date.now(), kind: "conversion", asset: to, amount: res.received, account: "spot", at: new Date().toISOString(), note: "Conversión virtual" });
        });
        toast("Conversión demo: recibes " + fmt(res.received, 6) + " " + to);
        render();
      });
      return;
    }
    if (act === "transfer") {
      const from = document.getElementById("tf-from").value;
      const to = document.getElementById("tf-to").value;
      const asset = document.getElementById("tf-asset").value;
      const amt = Number(document.getElementById("tf-amt").value);
      const res = Sim.transfer({ amount: amt, fromFree: bal(from, asset), toFree: bal(to, asset), fromAccount: from, toAccount: to });
      if (!res.ok) return toast(res.error);
      confirmSim("Transferencia virtual", amt + " " + asset + " de " + from + " a " + to, () => {
        S.update((st) => {
          st.balances[from][asset] = res.fromFree;
          st.balances[to][asset] = res.toFree;
          st.ledger.push({ id: "l" + Date.now(), kind: "transferencia", asset, amount: amt, account: to, at: new Date().toISOString(), note: res.note });
        });
        toast(res.note);
        render();
      });
      return;
    }
    if (act === "earn-calc") {
      const p = EARN.find((x) => x.id === ui.earnId) || EARN[0];
      const res = Sim.earnEstimate({ principal: Number(document.getElementById("earn-p").value), apr: p.apr, days: Number(document.getElementById("earn-d").value) });
      document.getElementById("earn-out").textContent = res.ok ? ("Simple " + fmt(res.simple, 2) + " · compuesto " + fmt(res.compounded, 2) + " · APY " + res.apy + "% · " + res.source) : res.error;
    }
    if (act === "save-profile") {
      S.update((st) => { st.profile.name = document.getElementById("pf-name").value || "Usuario Demo"; st.profile.bio = document.getElementById("pf-bio").value; });
      toast("Preferencias guardadas");
    }
    if (act === "reset") { confirmSim("Restablecer demo", "Se borran saldos, órdenes y chats de este dispositivo.", () => { S.reset(); toast("Datos demo restablecidos"); render(); }); }
    if (act === "new-chat") {
      const id = "c" + Date.now();
      S.update((st) => st.chats.unshift({ id, title: "Chat " + (st.chats.length + 1), messages: [] }));
      ui.chatId = id;
      return render();
    }
    if (act === "ai-send") return sendAI(document.getElementById("ai-text").value);
    if (act === "ai-mic") {
      const Rec = window.SpeechRecognition || window.webkitSpeechRecognition;
      if (!Rec) return toast("El micrófono no está disponible en este navegador");
      const rec = new Rec();
      rec.lang = "es-CO";
      rec.onresult = (ev) => sendAI(ev.results[0][0].transcript);
      rec.start();
      toast("Escuchando…");
    }
  });

  view.addEventListener("input", (e) => {
    if (e.target.id === "home-q" || e.target.id === "m-q" || e.target.id === "a-q" || e.target.id === "w-q") {
      ui.q = e.target.value;
      const id = e.target.id;
      render();
      const again = document.getElementById(id);
      if (again) { again.focus(); again.setSelectionRange(again.value.length, again.value.length); }
    }
    if (e.target.id === "e-q") renderEarn("todos", e.target.value.toLowerCase());
    if (e.target.id === "qty") { ui.qty = e.target.value; estimateTrade(); }
    if (e.target.id === "limit-price") { ui.limitPrice = e.target.value; estimateTrade(); }
    if (e.target.id === "pct") {
      ui.tradePct = Number(e.target.value);
      const a = M.asset(ui.asset);
      const t = M.get(a.pair);
      const qtyEl = document.getElementById("qty");
      if (ui.tradeSide === "sell") qtyEl.value = Sim.pctOf(bal("spot", a.symbol), ui.tradePct);
      else if (t) qtyEl.value = Sim.pctOf(bal("spot", "USDT") / (t.price * (1 + Sim.FEE)), ui.tradePct);
      ui.qty = qtyEl.value;
      estimateTrade();
    }
    if (e.target.id === "lev") { ui.lev = Number(e.target.value); document.getElementById("lev-label").textContent = ui.lev + "x"; updateFutCalc(); }
    if (e.target.id === "fqty" || e.target.id === "fstop") updateFutCalc();
    if (e.target.dataset.set) {
      const key = e.target.dataset.set;
      const value = e.target.type === "checkbox" ? e.target.checked : e.target.value;
      S.update((st) => { st.settings[key] = value; });
      applyTheme();
      if (["lang","currency","numberFormat","timeZone","theme","colors"].includes(key)) render();
    }
  });
  view.addEventListener("change", (e) => {
    if (e.target.id === "pair") { ui.asset = e.target.value; ui._bookPair = ""; render(); }
    if (e.target.id === "otype") { ui.orderType = e.target.value; render(); }
    if (e.target.dataset.set && e.target.tagName === "SELECT") {
      S.update((st) => { st.settings[e.target.dataset.set] = e.target.value; });
      applyTheme();
      render();
    }
  });

  function sendAI(text) {
    if (!text) return;
    let chat = S.get().chats.find((c) => c.id === ui.chatId) || S.get().chats[0];
    if (!chat) {
      const id = "c" + Date.now();
      S.update((st) => st.chats.unshift({ id, title: "Chat 1", messages: [] }));
      chat = S.get().chats[0];
      ui.chatId = chat.id;
    }
    const reply = window.NovaxAI.answer(text, { ...S.get(), selectedAsset: ui.asset });
    S.update((st) => {
      const c = st.chats.find((x) => x.id === chat.id);
      c.messages.push({ role: "user", text }, { role: "ai", text: reply });
    });
    ui.route = "ai";
    render();
  }

  nav.addEventListener("click", (e) => {
    const b = e.target.closest("[data-go]");
    if (b) { ui.stack = []; ui.q = ""; go(b.dataset.go, false); }
  });
  let fabMoved = false;
  fab.addEventListener("click", () => { if (fabMoved) { fabMoved = false; return; } go("ai"); });
  modal.addEventListener("click", (e) => {
    if (e.target === modal || e.target.dataset.modal === "cancel") { modal.classList.remove("show"); modal._ok = null; return; }
    if (e.target.dataset.modal === "ok") {
      const fn = modal._ok;
      modal.classList.remove("show");
      modal._ok = null;
      if (fn) fn();
    }
  });
  view.addEventListener("focusin", (e) => { if (e.target.matches("input,textarea,select")) e.target.scrollIntoView({ block: "center", behavior: "smooth" }); });

  let drag = null;
  fab.addEventListener("pointerdown", (e) => { drag = { x: e.clientX, y: e.clientY, l: fab.offsetLeft, t: fab.offsetTop }; fab.setPointerCapture(e.pointerId); });
  fab.addEventListener("pointermove", (e) => {
    if (!drag) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (Math.abs(dx) + Math.abs(dy) < 4) return;
    fabMoved = true;
    fab.style.left = Math.max(8, Math.min(app.clientWidth - 60, drag.l + dx)) + "px";
    fab.style.top = Math.max(40, Math.min(app.clientHeight - 120, drag.t + dy)) + "px";
    fab.style.right = "auto";
    fab.style.bottom = "auto";
  });
  fab.addEventListener("pointerup", () => { drag = null; });

  let marketPainted = false;
  M.on(() => {
    paintLive();
    paintSparks();
    renderBook();
    settleMarket();
    if (!marketPainted && (M.status() === "ready" || M.status() === "error")) {
      marketPainted = true;
      const active = document.activeElement;
      if (!active || !active.matches("input, textarea, select")) render();
    }
    if (ui._candles && ui._candles.length) {
      const a = M.asset(ui.asset);
      const t = a && M.get(a.pair);
      const last = ui._candles[ui._candles.length - 1];
      if (t && last) {
        last.close = t.price;
        last.high = Math.max(last.high, t.price);
        last.low = Math.min(last.low, t.price);
        C.updateLast("detail", last);
        C.updateLast("trade", last);
        C.updateLast("fut", last);
      }
    }
  });

  setInterval(() => {
    if (ui.route !== "home" || ui.q) return;
    const ranked = M.all().filter((a) => a.ticker);
    if (!ranked.length) return;
    ui.trendAt = (ui.trendAt + 1) % ranked.length;
    const box = document.getElementById("trends");
    if (!box) return;
    const start = ui.trendAt % ranked.length;
    const trends = ranked.slice(start, start + 4).concat(ranked.slice(0, Math.max(0, start + 4 - ranked.length)));
    box.innerHTML = trends.map((a) => '<button class="chip" data-open="' + a.symbol + '">' + a.symbol + " " + a.ticker.change.toFixed(1) + "%</button>").join("");
  }, 4000);

  setInterval(() => {
    const eq = equityUsd();
    if (!eq) return;
    S.update((st) => {
      st.equity.push(Number(eq.toFixed(2)));
      if (st.equity.length > 40) st.equity.shift();
    });
  }, 15000);

  matchMedia("(prefers-color-scheme: light)").addEventListener("change", () => { if (settings().theme === "system") render(); });

  M.start();
  applyTheme();
  render();
})();
