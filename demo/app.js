(function () {
  const S = window.NovaxState;
  const M = window.NovaxMarket;
  const C = window.NovaxCharts;
  const Sim = window.NovaxSim;
  const I = window.NovaxIcons;
  const ic = I.icon;
  const view = document.getElementById("view");
  const stage = document.getElementById("stage");
  const nav = document.getElementById("nav");
  const fab = document.getElementById("fab");
  const toastEl = document.getElementById("toast");
  const modal = document.getElementById("modal");
  const sheet = document.getElementById("sheet");
  const panel = sheet.parentElement;
  const app = document.getElementById("app");
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const $ = (id) => document.getElementById(id);

  const ui = {
    route: "home",
    stack: [],
    q: "",
    marketCat: "todas",
    sort: "volume",
    assetSort: "value",
    earnId: "usdc-f",
    earnFilter: "todos",
    earnQ: "",
    trendAt: 0,
    calDay: new Date().getDate(),
    chartOpen: false,
    futChartOpen: true,
    asset: "BTC",
    hold: "BTC",
    interval: "1h",
    chartMode: "candle",
    tradeSide: "buy",
    orderType: "market",
    tradePct: 0,
    qty: "",
    limitPrice: "",
    futSide: "long",
    lev: 5,
    fqty: "0.01",
    fstop: "",
    fpct: 0,
    assetFilter: "all",
    assetSearch: false,
    hideBal: false,
    walletCat: "todas",
    homeTab: "populares",
    tradeTab: "orders",
    futTab: "pos",
    eqRange: "24h",
    taskTab: "diarias",
    calMonth: new Date(),
    chatId: null,
    noticeOpen: false,
    form: {},
    scrolls: {}
  };

  const NAV = [
    ["home", "Inicio"],
    ["markets", "Mercados"],
    ["trading", "Trading"],
    ["futures", "Futuros"],
    ["assets", "Activos"]
  ];
  const TABS = new Set(NAV.map((n) => n[0]).concat(["wallet"]));
  const ORDER = ["home", "wallet", "markets", "trading", "futures", "assets"];

  const I18N = {
    es: { home: "Inicio", markets: "Mercados", trading: "Trading", futures: "Futuros", assets: "Activos", wallet: "Billetera", settings: "Ajustes", profile: "Perfil", search: "Buscar nombre o símbolo", demo: "DEMO", back: "Volver" },
    en: { home: "Home", markets: "Markets", trading: "Trade", futures: "Futures", assets: "Assets", wallet: "Wallet", settings: "Settings", profile: "Profile", search: "Search name or symbol", demo: "DEMO", back: "Back" }
  };
  const ACCT = { spot: "Spot", funding: "Fondos", earn: "Earn" };
  const ACCT_IC = { spot: "trading", funding: "assets", earn: "earn" };
  const ACCTS = Object.entries(ACCT);
  const SIDE = { buy: "Compra", sell: "Venta", long: "Long", short: "Short" };
  const STATUS = { "abierta-demo": "Abierta", "ejecutada-demo": "Ejecutada", "cancelada-demo": "Cancelada" };
  const KIND = { deposito: ["Depósito", "deposit"], transferencia: ["Transferencia", "transfer"], operacion: ["Operación", "trading"], conversion: ["Conversión", "convert"], futuros: ["Futuros", "futures"] };
  const CAT = { capa1: "Capa 1", defi: "DeFi", meme: "Meme", pagos: "Pagos", stable: "Stable", exchange: "Exchange" };
  const EARN = [
    { id: "usdc-f", name: "USDC flexible", apr: 4.2, kind: "flexible" },
    { id: "usdt-f", name: "USDT flexible", apr: 3.8, kind: "flexible" },
    { id: "eth-l", name: "ETH 30 días", apr: 5.1, kind: "locked" }
  ];

  function t(key) { return (I18N[settings().lang] || I18N.es)[key] || I18N.es[key] || key; }
  function settings() { return S.get().settings; }
  function locale() { return settings().numberFormat || "en-US"; }
  function esc(v) { return String(v == null ? "" : v).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); }
  const nfCache = {};
  function nf(key, o) { return nfCache[locale() + key] || (nfCache[locale() + key] = new Intl.NumberFormat(locale(), o)); }
  function fmt(n, d) {
    if (n == null || !Number.isFinite(Number(n))) return "—";
    d = d ?? 2;
    return nf("f" + d, { minimumFractionDigits: d, maximumFractionDigits: d }).format(Number(n));
  }
  function compact(n) {
    if (n == null || !Number.isFinite(Number(n))) return "—";
    return nf("c", { notation: "compact", maximumFractionDigits: 1 }).format(Number(n));
  }
  function qtyFmt(n, sym) {
    n = Number(n) || 0;
    if (sym === "COP") return fmt(n, 0);
    const abs = Math.abs(n);
    const d = abs >= 1000 ? 2 : abs >= 1 ? 4 : 6;
    return nf("q" + d, { minimumFractionDigits: abs >= 1000 ? 2 : 0, maximumFractionDigits: d }).format(n);
  }
  function dec(sym) { const a = M.asset(sym); return a ? a.decimals : 2; }
  function nameOf(sym) { const a = M.asset(sym); return a ? ({ BNB: "BNB Chain", XRP: "XRP Ledger" }[sym] || a.name) : ({ USDT: "Tether", COP: "Peso colombiano" }[sym] || sym); }
  function money(n) {
    const cur = settings().currency;
    const usd = Number(n) || 0;
    if (cur === "COP") return "COL$ " + fmt(usd * 4200, 0);
    if (cur === "EUR") return "€ " + fmt(usd * 0.92, 2);
    // COP 4200 y EUR 0.92 son tasas de referencia educativas fijas, no una cotización en vivo.
    return "$" + fmt(usd, 2);
  }
  function signed(n) { return (n < 0 ? "−" : "+") + money(Math.abs(n)); }
  function pct(n) { return (n >= 0 ? "+" : "") + fmt(n, 2) + "%"; }
  function dir(n) { return n >= 0 ? "up" : "down"; }
  function hidden() { return !!(settings().privacyHide || ui.hideBal); }
  function mask(v) { return hidden() ? "••••" : v; }
  function when(iso) {
    try {
      return new Intl.DateTimeFormat(settings().lang === "en" ? "en-US" : "es-CO", {
        timeZone: settings().timeZone, dateStyle: "medium", timeStyle: "short"
      }).format(new Date(iso));
    } catch { return iso; }
  }
  function toast(msg, kind) {
    const bad = kind === "err" || /inválid|insuficiente|no disponible|no está disponible|distintas|no se pud/i.test(msg);
    toastEl.innerHTML = ic(bad ? "alert" : "check") + "<span>" + esc(msg) + "</span>";
    toastEl.classList.toggle("bad", bad);
    toastEl.classList.add("show");
    clearTimeout(toastEl._t);
    toastEl._t = setTimeout(() => toastEl.classList.remove("show"), 2400);
  }
  function applyTheme() {
    const s = settings();
    let theme = s.theme;
    if (theme === "system") theme = matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark";
    document.documentElement.dataset.theme = theme;
    document.documentElement.dataset.colors = s.colors;
    document.documentElement.lang = s.lang;
    document.querySelector('meta[name="theme-color"]').content = theme === "light" ? "#f6f6fa" : "#0e0f14";
  }
  function current() { return M.asset(ui.asset) || M.asset("BTC"); }
  function setAsset(sym) {
    if (!M.asset(sym)) return;
    if (sym !== ui.asset) { ui.qty = ""; ui.limitPrice = ""; ui.tradePct = 0; ui.fstop = ""; ui.fpct = 0; ui._bookPair = ""; }
    ui.asset = sym;
  }
  function go(route, push) {
    if (route === ui.route) return render();
    if (push !== false) { ui.stack.push(ui.route); ui.scrolls[ui.route] = view.scrollTop; }
    const a = ORDER.indexOf(ui.route), b = ORDER.indexOf(route);
    ui.navDir = a >= 0 && b >= 0 && b < a ? "back" : "fwd";
    ui.navKind = a >= 0 && b >= 0 ? "tab" : "push";
    if (route !== "markets" || ui.route !== "home") ui.q = "";
    ui.route = route;
    render();
  }
  function back() {
    const prev = ui.stack.pop() || "home";
    ui.route = prev;
    ui.q = "";
    ui.navDir = "back";
    ui.navKind = "push";
    ui.restore = true;
    render();
  }
  function valueOf(sym, qty) {
    if (sym === "COP") return qty / 4200;
    if (sym === "USDT") return qty;
    return qty * (M.priceOf(sym) || 0);
  }
  function acctValue(acct) {
    return Object.entries(S.get().balances[acct] || {}).reduce((s, [sym, qty]) => s + valueOf(sym, qty), 0);
  }
  function futPnl(p) {
    const px = M.get(p.symbol + "USDT");
    return px ? Sim.futuresPnl({ side: p.side, entry: p.entry, price: px.price, qty: p.qty }) : 0;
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
  // Display-only metric: 24 h price move applied to current holdings, plus open futures PnL.
  function dayPnl() {
    let pnl = 0;
    holdings().forEach((r) => {
      const tk = M.get(r.sym + "USDT");
      if (tk && tk.open) pnl += r.qty * (tk.price - tk.open);
    });
    S.get().futures.forEach((p) => { pnl += futPnl(p); });
    const base = equityUsd() - pnl;
    return { pnl, pct: base > 0 ? (pnl / base) * 100 : 0 };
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
  function bal(acct, sym) { return Number((S.get().balances[acct] || {})[sym] || 0); }

  /* ---------- UI building blocks ---------- */
  function btn(label, attrs, o) {
    o = o || {};
    return `<button type="button" class="btn ${o.cls || ""}" ${attrs} ${o.off ? "disabled" : ""}>${o.ic ? ic(o.ic) : ""}<span>${label}</span></button>`;
  }
  function ibtn(name, attrs, label, cls) {
    return `<button type="button" class="ibtn ${cls || ""}" ${attrs} aria-label="${label}" title="${label}">${ic(name)}</button>`;
  }
  function tabs(key, attr, items, active, cls) {
    return `<div class="tabs ${cls || ""}" data-ind="${key}" data-keep="${key}" role="tablist">${items.map(([v, l]) => `<button type="button" role="tab" aria-selected="${v === active}" class="${v === active ? "on" : ""}" ${attr}="${v}">${l}</button>`).join("")}<i class="ind"></i></div>`;
  }
  function seg(key, attr, items, active, cls) {
    const i = Math.max(0, items.findIndex((x) => x[0] === active));
    return `<div class="seg ${cls || ""}" data-seg="${key}" data-i="${i}" style="--n:${items.length};--i:${i}"><i class="thumb"></i>${items.map(([v, l, extra]) => `<button type="button" class="${v === active ? "on" : ""}" aria-pressed="${v === active}" ${attr}="${v}" ${extra || ""}>${l}</button>`).join("")}</div>`;
  }
  function chips(key, attr, items, active) {
    return `<div class="chips" data-keep="${key}">${items.map(([v, l]) => `<button type="button" class="chip ${v === active ? "on" : ""}" aria-pressed="${v === active}" ${attr}="${v}">${l}</button>`).join("")}</div>`;
  }
  function search(id, ph, val) {
    return `<label class="search">${ic("search")}<input id="${id}" type="search" autocomplete="off" placeholder="${esc(ph)}" aria-label="${esc(ph)}" value="${esc(val)}"></label>`;
  }
  function empty(title, sub, action, icon) {
    return `<div class="empty"><span class="empty-ic">${ic(icon || "empty")}</span><b>${title}</b>${sub ? `<p>${sub}</p>` : ""}${action || ""}</div>`;
  }
  function errorBox(msg) {
    return `<div class="empty error"><span class="empty-ic">${ic("alert")}</span><b>${esc(msg)}</b>${btn("Reintentar", 'data-act="retry"', { ic: "reset", cls: "ghost sm" })}</div>`;
  }
  function skelRows(n) {
    return '<div class="skel-row"><i class="skel c"></i><span><i class="skel" style="width:46%"></i><i class="skel" style="width:70%"></i></span><i class="skel r"></i></div>'.repeat(n || 5);
  }
  function note(text, icon) { return `<p class="note">${ic(icon || "info")}<span>${text}</span></p>`; }
  function kv(k, v, cls) { return `<div class="kv"><span>${k}</span><b class="num ${cls || ""}">${v}</b></div>`; }
  function section(title, right) { return `<div class="sec"><h3>${title}</h3>${right || ""}</div>`; }
  function tag(text, cls) { return `<span class="tag ${cls || ""}">${text}</span>`; }
  function livePrice(a, cls) { return `<b class="num ${cls || ""}" data-live-price="${a.pair}">${a.ticker ? fmt(a.ticker.price, a.decimals) : "—"}</b>`; }
  function liveChg(a, cls) {
    const tk = a.ticker;
    return `<span class="${cls || "chg"} num ${tk ? dir(tk.change) : ""}" data-live-change="${a.pair}">${tk ? pct(tk.change) : "—"}</span>`;
  }
  function withTick(a) { return { ...a, ticker: M.get(a.pair) }; }
  function sparkEl(sym, cls) { return `<canvas class="${cls || "mini-spark"}" data-spark="${sym}"></canvas>`; }
  function numField(id, label, val, o) {
    o = o || {};
    const step = o.step ? `<button type="button" class="step" data-step="-1" data-for="${id}" aria-label="Disminuir">${ic("minus")}</button>` : "";
    const stepUp = o.step ? `<button type="button" class="step" data-step="1" data-for="${id}" aria-label="Aumentar">${ic("plus")}</button>` : "";
    return `<label class="nf ${o.cls || ""} ${o.off ? "off" : ""}">${step}<span class="nf-in"><small>${label}</small><input id="${id}" inputmode="decimal" autocomplete="off" placeholder="${o.ph || "0.00"}" value="${esc(val)}" ${o.off ? "disabled" : ""}></span>${o.unit ? `<em>${o.unit}</em>` : ""}${o.extra || ""}${stepUp}</label>`;
  }
  function slider(id, min, max, val, marks, label) {
    const f = ((val - min) / (max - min)) * 100;
    return `<div class="slider" style="--f:${f}%"><div class="sl-track"><i></i>${marks.map((m) => `<s style="left:${((m - min) / (max - min)) * 100}%" class="${m <= val ? "on" : ""}" data-m="${m}"></s>`).join("")}<input id="${id}" type="range" min="${min}" max="${max}" value="${val}" aria-label="${label}"></div><div class="sl-marks">${marks.map((m) => `<button type="button" data-mark="${m}" data-for="${id}" style="left:${((m - min) / (max - min)) * 100}%" class="${m === Number(val) ? "on" : ""}">${m}${id === "lev" ? "x" : "%"}</button>`).join("")}</div></div>`;
  }
  function paintSlider(input) {
    const box = input.closest(".slider");
    if (!box) return;
    const v = Number(input.value), min = Number(input.min), max = Number(input.max);
    box.style.setProperty("--f", ((v - min) / (max - min)) * 100 + "%");
    box.querySelectorAll("s").forEach((s) => s.classList.toggle("on", Number(s.dataset.m) <= v));
    box.querySelectorAll("[data-mark]").forEach((b) => b.classList.toggle("on", Number(b.dataset.mark) === v));
  }

  // A native select stays in the DOM as the source of truth; a sheet-based picker drives it.
  const PICKERS = {};
  function picker(id, title, options, value, o) {
    o = o || {};
    value = o.keep && ui.form[id] && options.some((x) => x[0] === ui.form[id]) ? ui.form[id] : value;
    PICKERS[id] = { title, options, kind: o.kind };
    const cur = options.find((x) => String(x[0]) === String(value)) || options[0];
    const sel = `<select id="${id}" ${o.set ? `data-set="${o.set}"` : ""} hidden tabindex="-1" aria-hidden="true">${options.map((x) => `<option value="${x[0]}" ${x[0] === cur[0] ? "selected" : ""}>${x[1]}</option>`).join("")}</select>`;
    const lead = o.kind === "coin" ? I.coin(cur[0], "sm") : o.ic ? `<span class="lead">${ic(o.ic)}</span>` : "";
    return `<div class="pick-wrap ${o.cls || ""}">${sel}<button type="button" class="pick" data-picker="${id}" aria-haspopup="dialog">${lead}${o.label ? `<span class="pick-l">${o.label}</span>` : ""}<b class="pick-v">${o.text || cur[1]}</b>${ic(o.cls === "row-pick" ? "next" : "down", "caret")}</button></div>`;
  }
  function refreshPicker(id) {
    const sel = $(id);
    if (!sel) return;
    const p = sel.parentElement.querySelector(".pick");
    const opt = sel.options[sel.selectedIndex];
    if (p && opt) {
      p.querySelector(".pick-v").textContent = opt.textContent;
      const c = p.querySelector(".coin");
      if (c) c.outerHTML = I.coin(sel.value, "sm");
    }
  }
  function choose(id, value) {
    const sel = $(id);
    if (!sel) return;
    sel.value = value;
    ui.form[id] = value;
    refreshPicker(id);
    sel.dispatchEvent(new Event("change", { bubbles: true }));
  }
  function pickRows(id, q) {
    const P = PICKERS[id];
    const sel = $(id);
    const rows = P.options.filter((x) => !q || (x[0] + " " + x[1] + " " + nameOf(x[0])).toLowerCase().includes(q.toLowerCase()));
    if (!rows.length) return empty("Sin resultados", "Prueba con otro nombre o símbolo.", "", "search");
    return rows.map(([v, l]) => {
      const on = sel && sel.value === String(v);
      let lead = "", sub = "", right = "";
      if (P.kind === "pair") {
        const a = withTick(M.asset(v));
        lead = I.coin(v); sub = a.name;
        right = `<span class="r">${livePrice(a)}${liveChg(a)}</span>`;
      } else if (P.kind === "coin") { lead = I.coin(v); sub = nameOf(v); }
      else if (P.kind === "acct") { lead = `<span class="lead lg">${ic(ACCT_IC[v])}</span>`; sub = mask(money(acctValue(v))); }
      return `<button type="button" class="opt ${on ? "on" : ""}" data-choose="${v}" data-for="${id}">${lead}<span class="grow"><b>${l}</b>${sub ? `<small>${sub}</small>` : ""}</span>${right}<span class="tick">${on ? ic("check") : ""}</span></button>`;
    }).join("");
  }
  function openPicker(id) {
    const P = PICKERS[id];
    openSheet(sheetHead(P.title) + (P.options.length > 6 ? search("pick-q", "Buscar activo", "") : "") + `<div class="opts" id="pick-list">${pickRows(id)}</div>`);
    modal._pick = id;
  }

  /* ---------- Bottom sheet ---------- */
  function sheetHead(title) { return `<div class="sheet-h"><h3>${title}</h3>${ibtn("close", 'data-modal="cancel"', "Cerrar")}</div>`; }
  function openSheet(html) {
    sheet.innerHTML = html;
    sheet.scrollTop = 0;
    panel.style.transform = "";
    modal._ok = null;
    modal.classList.add("show");
    app.classList.add("locked");
  }
  function closeSheet() {
    modal.classList.remove("show");
    app.classList.remove("locked");
    panel.style.transform = "";
    modal._ok = null;
  }
  function confirmSim(title, body, onOk, rows) {
    openSheet(sheetHead(title) + (rows ? `<div class="sum">${rows.map((r) => kv(r[0], r[1], r[2])).join("")}</div>` : `<p class="sheet-p">${body}</p>`) +
      note("SIMULACIÓN · no mueve fondos reales.", "shield") +
      `<div class="actions">${btn("Cancelar", 'data-modal="cancel"', { cls: "ghost lg" })}${btn("Confirmar", 'data-modal="ok"', { cls: "lg", ic: "check" })}</div>`);
    modal._ok = onOk;
  }
  function infoSheet(title, body) {
    openSheet(sheetHead(title) + `<div class="sheet-p">${body}</div>` + `<div class="actions">${btn("Entendido", 'data-modal="cancel"', { cls: "lg" })}</div>`);
  }

  /* ---------- Sparklines from public 1h candles ---------- */
  const hist = {};
  function loadHist(sym) {
    const h = hist[sym];
    if (h && Date.now() - h.at < 300000) return h.p;
    const entry = hist[sym] = { at: Date.now(), v: h ? h.v : null };
    entry.p = M.klines(sym + "USDT", "1h", 24).then((rows) => { entry.v = rows.map((c) => c.close); schedulePaint(); }).catch(() => { entry.at = Date.now() - 240000; entry.fail = true; schedulePaint(); });
    return entry.p;
  }
  function sparkValues(symbol) {
    const tk = M.get(symbol + "USDT");
    if (!tk) return [];
    loadHist(symbol);
    const h = hist[symbol];
    if (h.v && h.v.length) return h.v.slice(0, -1).concat(tk.price);
    if (h.fail) return [tk.open || tk.price, tk.price];
    return [];
  }
  // Value of today's holdings over the last 24 h.
  function equityHistory() {
    const rows = holdings();
    let fixed = 0;
    const moving = [];
    let ready = true;
    rows.forEach((r) => {
      if (!M.asset(r.sym)) { fixed += r.usd; return; }
      const v = sparkValues(r.sym);
      if (!v.length) ready = false; else moving.push([r.qty, v]);
    });
    S.get().futures.forEach((p) => { fixed += Number(p.margin || 0) + futPnl(p); });
    if (!ready || !moving.length) return [];
    const n = Math.min(...moving.map((m) => m[1].length));
    return Array.from({ length: n }, (_, i) => moving.reduce((s, [q, v]) => s + q * v[v.length - n + i], fixed));
  }

  /* ---------- Screens ---------- */
  function marketState(list) {
    if (M.status() === "loading" && !list.some((a) => a.ticker) && !ui.q) return skelRows(5);
    if (M.status() === "error" && !list.some((a) => a.ticker)) return errorBox(M.error());
    return "";
  }
  function assetRows(list, o) {
    o = o || {};
    const st = marketState(list);
    if (st) return st;
    if (!list.length) return o.fav && !ui.q ? empty("Sin favoritos", "Marca un activo con la estrella.", "", "star") : empty("No hay activos", "Prueba con otro filtro o búsqueda.", "", "search");
    const favs = S.get().favorites;
    const head = o.sort
      ? `<div class="mhead"><button type="button" class="${ui.sort === "volume" ? "on" : ""}" data-sort="volume">Volumen${ic("down")}</button><button type="button" class="${ui.sort === "price" ? "on" : ""}" data-sort="price">Precio${ic("down")}</button><button type="button" class="${ui.sort === "change" ? "on" : ""}" data-sort="change">24 h${ic("down")}</button></div>`
      : `<div class="mhead"><span>Activo</span><span>Precio</span><span>24 h</span></div>`;
    return head + '<div class="list">' + list.map((a) => {
      const on = favs.includes(a.symbol);
      return `<div class="mrow"><button type="button" class="fav ${on ? "on" : ""}" data-fav="${a.symbol}" aria-pressed="${on}" aria-label="Favorito ${a.symbol}">${ic("star")}</button><button type="button" class="mmain" data-open="${a.symbol}">${I.coin(a.symbol)}<span class="mname"><b>${a.symbol}</b><small>${o.sort && a.ticker ? "Vol " + compact(a.ticker.quoteVolume) : a.name}</small></span>${sparkEl(a.symbol)}${livePrice(a, "mprice")}${liveChg(a, "pill")}</button></div>`;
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

  function bell() {
    const n = S.get().notices.filter((x) => !x.read).length;
    return `<button type="button" class="ibtn" data-go="notices" aria-label="Notificaciones" title="Notificaciones">${ic("bell")}${n ? `<i class="badge">${n}</i>` : ""}</button>`;
  }
  function avatar() { return `<button type="button" class="ibtn brand" data-go="profile" aria-label="${t("profile")}" title="${t("profile")}">${I.logo}</button>`; }
  function header(title, backable, right) {
    if (backable) {
      return `<header class="top sub">${ibtn("back", 'data-act="back"', t("back"))}<h2>${title}</h2><div class="top-r">${right || ""}${ibtn("more", 'data-act="shortcuts"', "Accesos")}</div></header>`;
    }
    return `<header class="top">${avatar()}<h2>${title}</h2><div class="top-r">${right || ""}${ibtn("wallet", 'data-go="wallet"', t("wallet"))}${bell()}${ibtn("settings", 'data-go="settings"', t("settings"))}</div></header>`;
  }
  function switchHeader(active) {
    return `<header class="top sw">${avatar()}${seg("mode", "data-go", [["home", "Exchange"], ["wallet", t("wallet"), `aria-label="${t("wallet")}"`]], active, "mode")}<div class="top-r">${bell()}${ibtn("settings", 'data-go="settings"', t("settings"))}</div></header>`;
  }
  function quick(items) {
    return `<div class="quick">${items.map(([r, i, l]) => `<button type="button" data-go="${r}"><span>${ic(i)}</span>${l}</button>`).join("")}</div>`;
  }
  function eye() { return ibtn(hidden() ? "eyeOff" : "eye", 'data-act="toggle-bal"', hidden() ? "Mostrar saldos" : "Ocultar saldos", "xs"); }
  function eqValue() {
    if (hidden()) return '<div class="eq-v num">••••</div>';
    if (M.status() === "loading") return '<div class="eq-v"><i class="skel" style="width:150px;height:26px"></i></div>';
    if (M.status() === "error") return '<div class="eq-v num">—</div>';
    const v = money(equityUsd());
    return `<div class="eq-v num ${v.length > 13 ? "long" : ""}" data-eq>${v}</div>`;
  }
  function pnlLine() {
    if (hidden()) return '<div class="pnl"><span>PnL 24 h</span><b>••••</b></div>';
    if (M.status() !== "ready") return '<div class="pnl"><span>PnL 24 h</span><b>—</b></div>';
    const d = dayPnl();
    return `<div class="pnl"><span>PnL 24 h</span><b class="num ${dir(d.pnl)}" data-pnl>${signed(d.pnl)} (${pct(d.pct)})</b></div>`;
  }

  function ranked() { return M.all().filter((a) => a.ticker).sort((a, b) => b.ticker.change - a.ticker.change); }
  function trendHint() {
    const r = ranked().slice(0, 5);
    if (!r.length) return "";
    const a = r[ui.trendAt % r.length];
    return `${ic("flame")}<span>${a.symbol} en tendencia</span><b class="num ${dir(a.ticker.change)}">${pct(a.ticker.change)}</b>`;
  }
  function homeList() {
    if (ui.q) {
      const q = ui.q.toLowerCase();
      return assetRows(M.all().filter((a) => a.symbol.toLowerCase().includes(q) || a.name.toLowerCase().includes(q)));
    }
    let list = M.all();
    if (ui.homeTab === "favoritos") list = list.filter((a) => S.get().favorites.includes(a.symbol));
    else if (ui.homeTab === "subidas") list = list.filter((a) => a.ticker).sort((a, b) => b.ticker.change - a.ticker.change);
    else list.sort((a, b) => ((b.ticker || {}).quoteVolume || 0) - ((a.ticker || {}).quoteVolume || 0));
    return assetRows(list.slice(0, 6), { fav: ui.homeTab === "favoritos" });
  }
  function featCard(a) {
    return `<button type="button" class="feat" data-open="${a.symbol}"><span class="feat-h">${I.coin(a.symbol, "sm")}<b>${a.symbol}</b></span>${livePrice(a, "feat-p")}${liveChg(a)}${sparkEl(a.symbol, "feat-s")}</button>`;
  }
  function home() {
    const tools = [
      ["deposit", "deposit", "Depósito", "Saldo virtual"],
      ["p2p", "p2p", "P2P", "Ofertas guía"],
      ["earn", "earn", "Earn", "Hasta " + fmt(Math.max(...EARN.map((e) => e.apr)), 1) + "% APR"],
      ["wallet", "wallet", "Explorar", "Tokens"],
      ["futures", "futures", "Futuros", "Hasta 20x"],
      ["assets", "track", "Seguimiento", holdings().length + " activos"],
      ["convert", "convert", "Conversión", "Al instante"],
      ["ai", "ai", "Asistente", "Pregunta"]
    ];
    const r = ranked();
    const feats = r.length ? r.slice(0, 6).map(featCard).join("") : (M.status() === "loading" ? '<div class="feat skel"></div>'.repeat(3) : "");
    return switchHeader("home") +
      `<div class="hsearch">${search("home-q", t("search"), ui.q)}<span class="hint" id="trends">${trendHint()}</span></div>
      <div id="home-res">${ui.q ? homeList() : ""}</div>
      <div id="home-body" ${ui.q ? "hidden" : ""}>
      <section class="equity"><div class="grow"><div class="eq-l">Patrimonio virtual ${eye()}</div>${eqValue()}${pnlLine()}</div>${btn("Fondos", 'data-go="deposit"', { ic: "plus", cls: "eq-b" })}</section>
      ${quick([["convert", "convert", "Convertir"], ["transfer", "transfer", "Transferir"], ["earn", "earn", "Earn"], ["rewards", "gift", "Premios"]])}
      <div class="tools carousel" data-keep="tools">${tools.map(([g, a, l, s]) => `<button type="button" class="tool" data-go="${g}"><span><b>${l}</b><small>${s}</small></span>${I.art(a)}</button>`).join("")}</div>
      ${feats ? section("Destacados", `<div class="car-c">${ibtn("back", 'data-car="-1"', "Anterior", "xs fill")}${ibtn("next", 'data-car="1"', "Siguiente", "xs fill")}</div>`) + `<div class="carousel feats" id="home-car" data-keep="feats">${feats}</div>` : ""}
      <section class="panel mpanel"><div class="mp-h">${tabs("home", "data-htab", [["favoritos", "Favoritos"], ["populares", "Populares"], ["subidas", "Subidas"]], ui.homeTab)}</div>
      <div id="list">${homeList()}</div>
      <button type="button" class="more" data-go="markets">Ver más mercados${ic("next")}</button></section></div>`;
  }

  function markets() {
    const cats = [["todas", "Todas"], ["favoritos", "Favoritos"]].concat(Object.entries(CAT));
    const r = ranked();
    const ups = r.filter((a) => a.ticker.change >= 0).length;
    const vol = r.reduce((s, a) => s + a.ticker.quoteVolume, 0);
    const pulse = r.length ? `<div class="pulse"><div><small>Volumen 24 h</small><b class="num">$${compact(vol)}</b></div><div class="grow"><small><span class="up">${ups} suben</span><span class="down">${r.length - ups} bajan</span></small><div class="split"><i style="flex:${ups}"></i><i style="flex:${r.length - ups}"></i></div></div></div>` : "";
    return header(t("markets"), false) + search("m-q", t("search"), ui.q) + pulse +
      tabs("cats", "data-cat", cats, ui.marketCat, "line") + `<div id="list">${marketList()}</div>`;
  }
  function marketList() { return assetRows(filteredAssets(), { sort: true, fav: ui.marketCat === "favoritos" }); }

  function chartBox(id, cls) {
    return `<div class="cbox ${cls || ""}" data-cbox="${id}"><div class="ctip num" data-chart-tip></div><div class="chart" id="${id}"><div class="skel full"></div></div></div>`;
  }
  function chartBar() {
    return `<div class="cbar">${tabs("iv", "data-iv", ["15m", "1h", "4h", "1d"].map((x) => [x, x]), ui.interval, "sm")}<div class="cmodes">${[["candle", "futures", "Velas"], ["line", "line", "Línea"], ["pct", "pct", "Rendimiento"]].map(([m, i, l]) => `<button type="button" class="ibtn sm ${ui.chartMode === m ? "on" : ""}" data-mode="${m}" aria-pressed="${ui.chartMode === m}" aria-label="${l}" title="${l}">${ic(i)}</button>`).join("")}</div></div>`;
  }
  function drawer(id, open, a) {
    return `<section class="drawer ${open ? "open" : ""}"><button type="button" class="drawer-h" data-act="toggle-chart" aria-expanded="${open}">${ic("line")}<span>Gráfica ${a.symbol}/USDT</span>${ic("down", "caret")}</button><div class="drawer-b"><div>${chartBar()}${chartBox(id, "short")}</div></div></section>`;
  }

  function detail() {
    const a = withTick(current());
    const tk = a.ticker;
    const fav = S.get().favorites.includes(a.symbol);
    const held = holdings().find((r) => r.sym === a.symbol);
    const stat = (k, f, v) => `<div><small>${k}</small><b class="num" data-live-${f}="${a.pair}">${v}</b></div>`;
    return header(`${I.coin(a.symbol, "sm")}${a.symbol}<span class="dim">/USDT</span>`, true, `<button type="button" class="ibtn fav ${fav ? "on" : ""}" data-act="fav" aria-pressed="${fav}" aria-label="Favorito">${ic("star")}</button>`) +
      `<section class="dhead"><div class="grow"><small>${a.name} · ${CAT[a.category]}</small><div class="dprice ${tk ? dir(tk.change) : ""}">${livePrice(a)}</div>${liveChg(a, "tag")}</div>
      <div class="dstats">${stat("Máx 24 h", "high", tk ? fmt(tk.high, a.decimals) : "—")}${stat("Mín 24 h", "low", tk ? fmt(tk.low, a.decimals) : "—")}${stat("Vol (USDT)", "vol", tk ? compact(tk.quoteVolume) : "—")}</div></section>` +
      chartBar() + chartBox("chart", "tall") +
      (held ? `<button type="button" class="lrow panel" data-holding="${a.symbol}"><span class="lead lg">${ic("assets")}</span><span class="grow"><b>Tu saldo virtual</b><small class="num">${mask(qtyFmt(held.qty, a.symbol) + " " + a.symbol)}</small></span><b class="num">${mask(money(held.usd))}</b>${ic("next", "caret")}</button>` : "") +
      section("Libro de órdenes", tag("Informativo")) + `<div id="book" class="book wide"></div>` +
      `<div class="dock">${btn("Comprar", 'data-trade="buy"', { cls: "buy lg", ic: "trendUp" })}${btn("Vender", 'data-trade="sell"', { cls: "sell lg", ic: "trendDown" })}</div>`;
  }

  function pairHead(a, fut) {
    const opts = M.ASSETS.filter((x) => !fut || x.category !== "stable").map((x) => [x.symbol, x.symbol + (fut ? "USDT" : "/USDT")]);
    const label = a.symbol + (fut ? "USDT" : "/USDT");
    return `<header class="top">${avatar()}<h2>${fut ? t("futures") : t("trading")} ${tag(fut ? "Educativo" : "Spot", "acc")}</h2><div class="top-r">${ibtn("wallet", 'data-go="wallet"', t("wallet"))}${bell()}${ibtn("settings", 'data-go="settings"', t("settings"))}</div></header>
    <div class="pairbar"><div class="grow">${picker("pair", fut ? "Contrato" : "Par de trading", opts, a.symbol, { kind: "pair", cls: "pair-pick", text: I.coin(a.symbol, "sm") + label })}<div class="pair-m">${livePrice(a)}${liveChg(a, "tag")}</div></div>${ibtn("markets", `data-open="${a.symbol}"`, "Ver detalle", "fill")}</div>`;
  }

  function trading() {
    const a = withTick(current());
    const tk = a.ticker;
    const price = tk ? tk.price : 0;
    const buy = ui.tradeSide === "buy";
    const lim = ui.orderType === "limit";
    const st = S.get();
    return pairHead(a, false) + drawer("trade-chart", ui.chartOpen, a) +
      `<div class="desk"><div class="form">
        ${seg("side", "data-side", [["buy", "Comprar"], ["sell", "Vender"]], ui.tradeSide, "side")}
        ${picker("otype", "Tipo de orden", [["market", "Mercado"], ["limit", "Límite"]], ui.orderType, { cls: "box-pick", label: "Tipo" })}
        ${lim ? numField("limit-price", "Precio (USDT)", ui.limitPrice || (price ? clean(price) : ""), { step: true, cls: "mid" }) : numField("limit-price", "Precio (USDT)", "", { off: true, ph: "Precio de mercado", cls: "mid" })}
        ${numField("qty", "Cantidad (" + a.symbol + ")", ui.qty || "", { step: true, cls: "mid" })}
        ${slider("pct", 0, 100, ui.tradePct, [0, 25, 50, 75, 100], "Porcentaje del saldo")}
        <div id="trade-est" class="est"></div>
        ${btn((buy ? "Comprar " : "Vender ") + a.symbol, 'data-act="place"', { cls: (buy ? "buy" : "sell") + " block", off: !(Number(ui.qty) > 0) })}
      </div><div id="book" class="book"></div></div>
      ${tabs("tt", "data-ttab", [["orders", `Órdenes (${st.orders.length})`], ["trades", `Operaciones (${st.trades.length})`]], ui.tradeTab, "line")}
      <div id="list">${ui.tradeTab === "orders" ? orderList() : tradeList()}</div>`;
  }

  function sideTag(side) { return tag(SIDE[side] || side, side === "buy" || side === "long" ? "up" : "down"); }
  function cells(list) { return `<div class="cells">${list.map(([k, v, c]) => `<div><small>${k}</small><b class="num ${c || ""}">${v}</b></div>`).join("")}</div>`; }
  function orderList() {
    const orders = S.get().orders;
    if (!orders.length) return empty("No hay órdenes virtuales", "Tus órdenes demo aparecerán aquí.");
    return orders.slice().reverse().map((o) => {
      const open = o.status === "abierta-demo";
      return `<div class="ord" data-status="${o.status}"><div class="ord-h">${sideTag(o.side)}<b>${o.symbol}/USDT</b>${tag("SIMULACIÓN")}<span class="grow"></span>${open ? btn("Cancelar", `data-cancel="${o.id}"`, { cls: "ghost sm" }) : `<span class="st ${o.status === "ejecutada-demo" ? "up" : ""}">${STATUS[o.status] || o.status}</span>`}</div>${cells([["Cantidad", qtyFmt(o.qty)], ["Precio", fmt(o.price, dec(o.symbol))], open ? ["Estado", STATUS[o.status], "acc-t"] : ["Total USDT", fmt(o.qty * o.price, 2)]])}</div>`;
    }).join("");
  }
  function tradeList() {
    const trades = S.get().trades;
    if (!trades.length) return empty("No hay operaciones virtuales", "El historial de ejecuciones demo va aquí.", "", "history");
    return trades.slice().reverse().slice(0, 12).map((o) => `<div class="ord"><div class="ord-h">${sideTag(o.side)}<b>${o.symbol}/USDT</b><span class="grow"></span><small>${when(o.at)}</small></div>${cells([["Cantidad", qtyFmt(o.qty)], ["Precio", fmt(o.price, dec(o.symbol))], ["Comisión", fmt(o.fee, 4)]])}</div>`).join("");
  }

  function futures() {
    const a = withTick(current());
    const long = ui.futSide === "long";
    const st = S.get();
    return pairHead(a, true) + drawer("fut-chart", ui.futChartOpen, a) +
      `<div class="desk"><div class="form">
        ${seg("fut", "data-fut", [["long", "Long"], ["short", "Short"]], ui.futSide, "side")}
        <div class="lev"><span>Apalancamiento</span><b class="num" id="lev-label">${ui.lev}x</b></div>
        ${slider("lev", 1, 20, ui.lev, [1, 5, 10, 15, 20], "Apalancamiento virtual")}
        ${numField("fqty", "Cantidad (" + a.symbol + ")", ui.fqty, { step: true, cls: "mid" })}
        ${slider("fpct", 0, 100, ui.fpct, [0, 25, 50, 75, 100], "Porcentaje del margen")}
        ${numField("fstop", "Stop loss opcional (USDT)", ui.fstop, { ph: "—" })}
        <div id="fut-calc" class="est"></div>
        ${btn("Abrir " + (long ? "Long" : "Short"), 'data-act="fut-open"', { cls: (long ? "buy" : "sell") + " block", off: !(Number(ui.fqty) > 0) })}
      </div><div id="book" class="book"></div></div>
      <div class="tabrow">${tabs("ft", "data-ftab", [["pos", `Posiciones (${st.futures.length})`], ["hist", `Historial (${(st.futuresHistory || []).length})`]], ui.futTab)}${ibtn("info", 'data-act="tpsl"', "TP y SL", "sm")}</div>
      <div id="list">${ui.futTab === "pos" ? futList() : futHistory()}</div>`;
  }

  function futList() {
    const rows = S.get().futures;
    if (!rows.length) return empty("Sin posiciones simuladas", "Abre una posición educativa para practicar.", "", "futures");
    return rows.map((p) => {
      const pnl = futPnl(p);
      const d = dec(p.symbol);
      return `<div class="ord"><div class="ord-h">${sideTag(p.side)}<b>${p.symbol}USDT</b>${tag(p.leverage + "x", "acc")}${tag("SIMULACIÓN")}</div>
      <div class="ord-p"><div><small>PnL educativo (USDT)</small><b class="num ${dir(pnl)}" data-fpnl="${p.id}">${(pnl >= 0 ? "+" : "") + fmt(pnl, 2)}</b></div><div class="r"><small>ROE</small><b class="num ${dir(pnl)}" data-froe="${p.id}">${pct(p.margin ? pnl / p.margin * 100 : 0)}</b></div></div>
      ${cells([["Cantidad", qtyFmt(p.qty)], ["Margen", fmt(p.margin, 2)], ["Entrada", fmt(p.entry, d)]])}
      <div class="ord-f"><span><small>Liq. aprox.</small> <b class="num warn">${fmt(p.liquidation, d)}</b></span>${btn("Cerrar", `data-close-fut="${p.id}"`, { cls: "ghost sm", ic: "close" })}</div></div>`;
    }).join("");
  }
  function futHistory() {
    const rows = S.get().futuresHistory || [];
    if (!rows.length) return empty("Sin cierres simulados", "", "", "history");
    return rows.slice().reverse().map((p) => `<div class="lrow">${sideTag(p.side)}<span class="grow"><b>${p.symbol}USDT</b><small>${p.reason === "cierre manual" ? "Cierre manual" : "Liquidación educativa"} · ${when(p.at)}</small></span><span class="r"><b class="num ${dir(p.pnl)}">${(p.pnl >= 0 ? "+" : "") + fmt(p.pnl, 2)}</b><small>SIMULACIÓN</small></span></div>`).join("");
  }

  const SORTS = [["value", "Valor"], ["name", "Nombre"], ["qty", "Cantidad"]];
  function holdingActions(sym, cls) {
    const list = [];
    if (M.asset(sym)) list.push([`data-trade="buy" data-sym="${sym}"`, "trading", "Operar"]);
    if (["USDT", "BTC", "ETH"].includes(sym)) list.push([`data-pre="convert" data-sym="${sym}"`, "convert", "Convertir"]);
    if (["USDT", "BTC", "COP"].includes(sym)) list.push([`data-pre="transfer" data-sym="${sym}"`, "transfer", "Transferir"]);
    if (["USDT", "COP", "BTC", "ETH"].includes(sym) && list.length < 3) list.push([`data-pre="deposit" data-sym="${sym}"`, "deposit", "Depositar"]);
    if (sym === "USDC") list.push(['data-go="earn"', "earn", "Earn"]);
    if (list.length < 2 && M.asset(sym)) list.push([`data-open="${sym}"`, "markets", "Gráfica"]);
    return list.map(([at, i, l]) => btn(l, at, { ic: i, cls: cls || "ghost xs" })).join("");
  }
  function assetList() {
    let rows = holdings();
    if (ui.assetFilter === "fiat") rows = rows.filter((r) => r.fiat);
    if (ui.assetFilter === "crypto") rows = rows.filter((r) => !r.fiat);
    if (ui.q) { const q = ui.q.toLowerCase(); rows = rows.filter((r) => (r.sym + " " + nameOf(r.sym)).toLowerCase().includes(q)); }
    if (settings().hideSmall) rows = rows.filter((r) => r.usd >= 1);
    rows.sort((a, b) => ui.assetSort === "name" ? a.sym.localeCompare(b.sym) : ui.assetSort === "qty" ? b.qty - a.qty : b.usd - a.usd);
    if (!rows.length) return empty("No hay activos", "Ningún saldo coincide con este filtro.", "", "search");
    return rows.map((r) => {
      const a = M.asset(r.sym);
      const perf = a ? liveChg(withTick(a), "tag") : tag(r.fiat ? "Tasa fija" : "0.00%", "flat");
      return `<div class="hold"><button type="button" class="hold-m" data-holding="${r.sym}">${I.coin(r.sym, "lg")}<span class="grow"><b>${r.sym}</b><small>${nameOf(r.sym)}</small></span><span class="r"><b class="num">${mask(qtyFmt(r.qty, r.sym))}</b><small class="num" data-hval="${r.sym}">${mask(money(r.usd))}</small></span></button><div class="hold-a"><span class="perf" title="Rendimiento 24 h">${perf}</span><span class="hold-b">${holdingActions(r.sym)}</span></div></div>`;
    }).join("");
  }
  function alloc() {
    const parts = ["spot", "funding", "earn"].map((k) => [k, acctValue(k)]);
    const fut = S.get().futures.reduce((s, p) => s + Number(p.margin || 0) + futPnl(p), 0);
    if (fut > 0) parts.push(["fut", fut]);
    const total = parts.reduce((s, p) => s + p[1], 0) || 1;
    return `<div class="alloc"><div class="alloc-b">${parts.map(([k, v]) => `<i class="a-${k}" style="flex:${Math.max(v / total, 0.01)}"></i>`).join("")}</div><div class="alloc-l">${parts.map(([k, v]) => `<span><i class="a-${k}"></i>${ACCT[k] || "Futuros"} <b class="num">${hidden() ? "••" : (v / total < 0.01 && v > 0 ? "&lt;1%" : fmt(v / total * 100, 0) + "%")}</b></span>`).join("")}</div></div>`;
  }
  function assets() {
    const sortL = SORTS.find((s) => s[0] === ui.assetSort)[1];
    return header(t("assets"), false) +
      `<section class="equity"><div class="grow"><div class="eq-l">Patrimonio virtual ${eye()}</div><div class="eq-row">${eqValue()}<button type="button" class="cur" data-go="settings" aria-label="Moneda">${settings().currency}${ic("down")}</button></div>${pnlLine()}</div></section>
      <section class="eqc ${hidden() ? "blur" : ""}"><div class="eqc-h"><small id="eq-cap" class="num"></small>${seg("eqr", "data-eqr", [["24h", "24 h"], ["sesion", "Sesión"]], ui.eqRange, "xs")}</div><div class="eqc-w" id="eqc"><canvas class="spark" id="eq-spark"></canvas><i class="cursor"></i><i class="skel full" id="eq-skel"></i><p class="eqc-e" id="eq-empty" hidden>La sesión registra un punto cada 15 s.</p></div></section>` +
      alloc() +
      quick([["deposit", "deposit", "Depositar"], ["transfer", "transfer", "Transferir"], ["convert", "convert", "Convertir"], ["wallet-demo", "layers", "Cuentas"]]) +
      `<div class="filters">${seg("af", "data-af", [["all", "Todos"], ["crypto", "Cripto"], ["fiat", "Fiat"]], ui.assetFilter, "xs grow")}${ibtn("search", 'data-act="asearch"', "Buscar activo", "sm fill" + (ui.assetSearch ? " on" : ""))}<button type="button" class="btn ghost sm" data-act="asort" aria-label="Ordenar">${ic("sort")}<span>${sortL}</span></button></div>` +
      (ui.assetSearch ? `<div class="reveal">${search("a-q", "Buscar activo", ui.q)}</div>` : "") +
      `<div id="list">${assetList()}</div>`;
  }

  function walletList() {
    let list = M.all();
    const favs = S.get().walletFavs;
    if (ui.walletCat === "favoritos") list = list.filter((a) => favs.includes(a.symbol));
    else if (ui.walletCat === "tendencias") list = list.filter((a) => a.ticker).sort((a, b) => b.ticker.change - a.ticker.change);
    else if (ui.walletCat === "volumen") list = list.filter((a) => a.ticker).sort((a, b) => b.ticker.quoteVolume - a.ticker.quoteVolume);
    else if (ui.walletCat !== "todas") list = list.filter((a) => a.category === ui.walletCat);
    if (ui.q) list = list.filter((a) => (a.symbol + " " + a.name).toLowerCase().includes(ui.q.toLowerCase()));
    const st = marketState(list);
    if (st) return st;
    if (!list.length) return empty("No hay tokens", "Prueba con otro filtro o búsqueda.", "", "search");
    return list.map((a) => {
      const on = favs.includes(a.symbol);
      return `<div class="wrow"><button type="button" class="wmain" data-open="${a.symbol}">${I.coin(a.symbol, "lg")}<span class="grow"><b>${a.symbol} <em>${a.name === a.symbol ? "" : a.name}</em></b><small><span class="num">Vol ${a.ticker ? compact(a.ticker.quoteVolume) : "—"}</span> · ${protocolNote(a)}</small></span><span class="r">${livePrice(a)}${liveChg(a)}</span></button><button type="button" class="fav ${on ? "on" : ""}" data-wfav="${a.symbol}" aria-pressed="${on}" aria-label="Favorito ${a.symbol}">${ic("star")}</button></div>`;
    }).join("");
  }
  function wallet() {
    const movers = M.all().filter((a) => a.ticker).sort((a, b) => Math.abs(b.ticker.change) - Math.abs(a.ticker.change)).slice(0, 5);
    return switchHeader("wallet") + search("w-q", "Buscar token", ui.q) +
      `<section class="hero"><div class="grow">${tag("Solo lectura", "acc")}<h3>Explora tokens</h3><p>${ic("shield")}Sin frases semilla ni claves</p>${btn("Ver Earn", 'data-go="earn"', { ic: "earn", cls: "sm" })}</div>${I.art("hero")}</section>` +
      (movers.length ? section("Actividad pública", '<small class="dim">Mayor movimiento 24 h</small>') + `<div class="carousel feats" data-keep="movers">${movers.map(featCard).join("")}</div>` : "") +
      tabs("wcat", "data-wcat", [["todas", "Todas"], ["tendencias", "Tendencias"], ["volumen", "Volumen"], ["favoritos", "Favoritos"], ["capa1", "Capa 1"], ["defi", "DeFi"], ["meme", "Meme"], ["pagos", "Pagos"]], ui.walletCat, "line") +
      `<div id="list">${walletList()}</div>`;
  }
  function protocolNote(a) {
    const notes = { BTC: "Red Bitcoin", ETH: "Red Ethereum", SOL: "Red Solana", BNB: "Ref. de mercado", USDC: "Stablecoin" };
    return notes[a.symbol] || CAT[a.category];
  }

  function points() { return S.get().rewards.reduce((s, r) => s + r.pts, 0); }
  function profile() {
    const p = S.get().profile;
    const st = S.get();
    return header(t("profile"), true, ibtn("settings", 'data-go="settings"', t("settings"))) +
      `<section class="prof"><span class="ava">${esc((p.name || "N").trim().charAt(0).toUpperCase())}</span><div class="grow"><b>${esc(p.name)}</b><div>${tag(ic("shield") + "Verificación simulada", "acc")}</div><p>${esc(p.bio)}</p></div>${ibtn("edit", 'data-go="account"', "Preferencias", "fill")}</section>
      <div class="stats panel"><div><b class="num">${st.trades.length}</b><small>Operaciones</small></div><div><b class="num">${points()}</b><small>Puntos</small></div><div><b class="num">${st.tasksDone.length}/6</b><small>Tareas</small></div></div>` +
      quick([["settings", "settings", "Ajustes"], ["account", "user", "Preferencias"], ["rewards", "gift", "Premios"], ["notices", "bell", "Avisos"]]) +
      section("Tareas", `<small class="timer num">${ic("clock")}<span id="timer"></span></small>`) +
      seg("tt", "data-tasktab", [["diarias", "Diarias"], ["mensuales", "Mensuales"]], ui.taskTab) +
      `<div class="task-track carousel" id="tasks" data-keep="tasks"></div>` +
      section("Calendario") + `<div class="cal panel" id="cal"></div>` +
      section("Evolución 24 h") + `<div class="panel statc"><canvas class="spark" id="stat-spark"></canvas></div>`;
  }

  function settingsScreen() {
    const s = settings();
    const opt = (id, i, label, values) => picker("set-" + id, label, values, s[id], { set: id, ic: i, label, cls: "row-pick" });
    const sw = (id, i, label) => `<label class="switch"><span class="lead">${ic(i)}</span><span class="grow">${label}</span><input type="checkbox" role="switch" data-set="${id}" ${s[id] ? "checked" : ""}><i></i></label>`;
    const grp = (h, body) => `<h4 class="grp">${h}</h4><div class="group">${body}</div>`;
    return header(t("settings"), true) +
      grp("General", opt("lang", "globe", "Idioma", [["es", "Español"], ["en", "English"]]) +
        opt("currency", "coin", "Moneda", [["USD", "USD"], ["COP", "COP"], ["EUR", "EUR"]]) +
        opt("numberFormat", "hash", "Formato numérico", [["en-US", "1,234.56"], ["es-CO", "1.234,56"], ["de-DE", "1.234,56 DE"]]) +
        opt("timeZone", "clock", "Zona horaria", [["America/Bogota", "Bogotá"], ["UTC", "UTC"], ["America/New_York", "Nueva York"], ["Europe/Madrid", "Madrid"]])) +
      note("Tasas fijas educativas: 1 USD = 4200 COP = 0,92 EUR.") +
      grp("Apariencia", opt("theme", "moon", "Tema", [["dark", "Oscuro"], ["light", "Claro"], ["system", "Sistema"]]) +
        opt("colors", "palette", "Colores", [["green-up", "Verde sube"], ["red-up", "Rojo sube"]])) +
      grp("Avisos", sw("notifyPrice", "trendUp", "Avisos de precio") + sw("notifyOrders", "trading", "Órdenes demo") + sw("notifyNews", "book", "Noticias")) +
      grp("Asistente", opt("aiTone", "spark", "Tono", [["claro", "Claro"], ["breve", "Breve"]]) + sw("aiCharts", "markets", "Análisis de gráficas")) +
      grp("Privacidad", sw("privacyHide", "eyeOff", "Ocultar saldos") + sw("hideSmall", "filter", "Ocultar saldos < $1")) +
      btn("Restablecer demo", 'data-act="reset"', { ic: "reset", cls: "danger block lg gap" });
  }

  function simple(title, body, right) { return header(title, true, right) + body; }

  function renderTasks() {
    const box = $("tasks");
    if (!box) return;
    const items = ui.taskTab === "diarias"
      ? [["d1", "Revisar un precio público", 40], ["d2", "Abrir una gráfica", 70], ["d3", "Completar una simulación", 100]]
      : [["m1", "Usar Earn educativo", 30], ["m2", "Revisar ajustes", 55], ["m3", "Leer explicación de margen", 80]];
    const done = S.get().tasksDone;
    box.innerHTML = items.map((item) => {
      const ok = done.includes(item[0]);
      const v = ok ? 100 : item[2];
      return `<div class="task panel"><b>${item[1]}</b><div class="bar"><i style="width:${v}%"></i></div><div class="task-f"><small class="num">${v}%</small>${btn(ok ? "Hecha" : "Marcar", `data-task="${item[0]}"`, { ic: "check", cls: "sm" + (ok ? " done" : ""), off: ok })}</div></div>`;
    }).join("");
  }

  function dayKey(iso) {
    try { return new Intl.DateTimeFormat("en-CA", { timeZone: settings().timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(iso)); } catch { return String(iso).slice(0, 10); }
  }
  function renderCal() {
    const box = $("cal");
    if (!box) return;
    const d = ui.calMonth;
    const y = d.getFullYear(), m = d.getMonth();
    const first = new Date(y, m, 1).getDay();
    const days = new Date(y, m + 1, 0).getDate();
    const pre = y + "-" + String(m + 1).padStart(2, "0") + "-";
    const marked = new Set(S.get().ledger.map((l) => dayKey(l.at)).filter((k) => k.startsWith(pre)).map((k) => Number(k.slice(8, 10))));
    const month = d.toLocaleString("es", { month: "long", year: "numeric" });
    let html = `<div class="cal-h">${ibtn("back", 'data-cal="-1"', "Mes anterior", "sm")}<b>${month}</b>${ibtn("next", 'data-cal="1"', "Mes siguiente", "sm")}</div><div class="cal-g">` + "DLMMJVS".split("").map((x) => `<small>${x}</small>`).join("");
    for (let i = 0; i < first; i++) html += "<span></span>";
    for (let day = 1; day <= days; day++) {
      html += `<button type="button" class="${day === ui.calDay ? "on" : ""} ${marked.has(day) ? "mark" : ""}" data-day="${day}">${day}</button>`;
    }
    const stamp = pre + String(ui.calDay).padStart(2, "0");
    const hits = S.get().ledger.filter((l) => dayKey(l.at) === stamp);
    html += `</div><p class="cal-f">${hits.length ? hits.map((l) => (KIND[l.kind] || [l.kind])[0] + " " + l.asset).join(" · ") : "Sin movimientos demo este día."}</p>`;
    box.innerHTML = html;
  }

  const coins = (l) => l.map((x) => [x, x]);
  function amountBox(id, label, pick, extra) {
    return `<div class="amt"><div class="amt-h"><small>${label}</small>${extra || ""}</div><div class="amt-b">${pick}<input id="${id}" class="num" inputmode="decimal" autocomplete="off" placeholder="0.00" aria-label="${label}"></div><div class="amt-f" id="${id}-f"></div></div>`;
  }
  function ledgerRow(l) {
    const k = KIND[l.kind] || [l.kind, "history"];
    return `<div class="lrow"><span class="lead lg">${ic(k[1])}</span><span class="grow"><b>${k[0]}</b><small>${esc(l.note)}</small><small>${when(l.at)}</small></span><span class="r"><b class="num">${mask(qtyFmt(l.amount, l.asset))} ${l.asset}</b><small>${ACCT[l.account] || ""}</small></span></div>`;
  }
  function recent(kind) {
    const rows = S.get().ledger.filter((l) => l.kind === kind).slice(-4).reverse();
    return section("Recientes", `<button type="button" class="link" data-go="wallet-demo">Ver todo${ic("next")}</button>`) + (rows.length ? rows.map(ledgerRow).join("") : empty("Sin movimientos", "", "", "history"));
  }
  function deposit() {
    return simple("Depósito demo", `<h4 class="grp">Cuenta destino</h4>${picker("dep-acct", "Cuenta destino", ACCTS, "spot", { kind: "acct", cls: "box-pick big", ic: "layers", keep: true })}
      ${amountBox("dep-amt", "Cantidad virtual", picker("dep-asset", "Activo", coins(["USDT", "COP", "BTC", "ETH"]), "USDT", { kind: "coin", cls: "coin-pick", keep: true }))}
      <div class="presets" id="dep-pre"></div>` + note("Saldo virtual. Sin cobro real ni comprobante.", "shield") +
      btn("Acreditar", 'data-act="deposit"', { ic: "deposit", cls: "block lg", off: true }) + recent("deposito"));
  }
  function convert() {
    return simple("Conversión demo", `<div class="swap">${amountBox("cv-amt", "Pagas", picker("cv-from", "Pagas con", coins(["USDT", "BTC", "ETH"]), "USDT", { kind: "coin", cls: "coin-pick", keep: true }), '<button type="button" class="link" data-max="cv-amt">Máx</button>')}
      <button type="button" class="flip" data-act="flip" aria-label="Invertir">${ic("swapv")}</button>
      <div class="amt"><div class="amt-h"><small>Recibes</small></div><div class="amt-b">${picker("cv-to", "Recibes", coins(["BTC", "ETH", "USDT"]), "BTC", { kind: "coin", cls: "coin-pick", keep: true })}<output id="cv-get" class="num">0.00</output></div></div></div>
      <div class="sum" id="cv-out"></div>` + btn("Convertir", 'data-act="convert"', { ic: "convert", cls: "block lg", off: true }) + note("Conversión virtual con precio público.", "shield") + recent("conversion"));
  }
  function transfer() {
    return simple("Transferencia", `<div class="tf panel"><div class="grow">${picker("tf-from", "Desde", ACCTS, "spot", { kind: "acct", cls: "tf-pick", label: "Desde", keep: true })}${picker("tf-to", "Hacia", ACCTS, "funding", { kind: "acct", cls: "tf-pick", label: "Hacia", keep: true })}</div><button type="button" class="flip in" data-act="flip" aria-label="Invertir">${ic("swapv")}</button></div>
      ${amountBox("tf-amt", "Cantidad", picker("tf-asset", "Activo", coins(["USDT", "BTC", "COP"]), "USDT", { kind: "coin", cls: "coin-pick", keep: true }), '<button type="button" class="link" data-max="tf-amt">Máx</button>')}` +
      btn("Transferir", 'data-act="transfer"', { ic: "transfer", cls: "block lg", off: true }) + note("Movimiento virtual entre tus cuentas demo.", "shield") + recent("transferencia"));
  }
  function p2p() {
    return simple("P2P informativo", note("Ofertas de ejemplo, sin contraparte real.") +
      [["Ejemplo A", "USDT", fmt(4180, 0), "COP"], ["Ejemplo B", "USDT", fmt(4210, 0), "COP"], ["Ejemplo C", "BTC", "", "USDT"]].map((o) => {
        const btc = withTick(M.asset("BTC"));
        return `<div class="offer"><div class="offer-h"><span class="ava sm">${o[0].slice(-1)}</span><b>${o[0]}</b><span class="grow"></span>${tag(I.coin(o[1], "xs") + o[1])}</div><div class="offer-b"><div class="grow"><div class="offer-p">${o[2] ? `<b class="num">${o[2]}</b>` : livePrice(btc)} <small>${o[3]}</small></div><small>${o[2] ? "Precio de ejemplo" : "Referencia pública"}</small></div>${btn("Ver flujo", 'data-act="p2p"', { cls: "ghost sm", ic: "info" })}</div></div>`;
      }).join(""));
  }
  function holding() {
    const row = holdings().find((r) => r.sym === ui.hold) || { sym: ui.hold, qty: 0, usd: 0, accounts: {}, fiat: ui.hold === "COP" };
    const a = M.asset(row.sym);
    const d = row.fiat ? 0 : 6;
    return simple(I.coin(row.sym, "sm") + row.sym, `<section class="equity"><div class="grow"><div class="eq-l">Saldo virtual · ${nameOf(row.sym)}</div><div class="eq-v num">${mask(fmt(row.qty, d))}</div><div class="pnl"><span class="num">≈ ${mask(money(row.usd))}</span>${a ? liveChg(withTick(a), "tag") : ""}</div></div></section>
      <div class="hacts">${holdingActions(row.sym, "ghost sm").replace(/<button[^>]*data-open[^]*?<\/button>/, "")}</div>` +
      (a ? `<button type="button" class="panel hchart" data-open="${row.sym}"><span class="hchart-h"><span class="grow"><small>Precio público</small>${livePrice(withTick(a))}</span><span class="link">Ver gráfica${ic("next")}</span></span>${sparkEl(row.sym, "spark")}</button>` : "") +
      section("Distribución") + `<div class="group">${["spot", "funding", "earn"].map((acct) => {
        const q = row.accounts[acct] || 0;
        return `<div class="lrow"><span class="lead lg">${ic(ACCT_IC[acct])}</span><span class="grow"><b>${ACCT[acct]}</b><span class="bar"><i style="width:${row.qty ? q / row.qty * 100 : 0}%"></i></span></span><b class="num">${mask(fmt(q, d))}</b></div>`;
      }).join("")}</div>` + (row.fiat ? note("COP usa la tasa educativa fija de 4200 por USD.") : ""));
  }
  function earn() {
    return simple("Earn educativo", search("e-q", "Buscar producto", ui.earnQ) +
      chips("earn", "data-earn", [["todos", "Todos"], ["flexible", "Flexible"], ["locked", "Bloqueado"]], ui.earnFilter) +
      `<div class="mhead e"><span>Producto</span><span>APR simulado</span></div><div id="earn-list"></div>` +
      section("Calculadora", '<span id="earn-sel"></span>') +
      `<div class="panel calc"><div class="two">${numField("earn-p", "Capital virtual", "1000")}${numField("earn-d", "Días", "30")}</div>${btn("Calcular", 'data-act="earn-calc"', { ic: "calc", cls: "block" })}<div id="earn-out"></div></div>` +
      note("Escenario simulado. No es una oferta ni un rendimiento garantizado.", "alert"));
  }
  function accounts() {
    const led = S.get().ledger;
    return simple("Cuentas virtuales", `<section class="equity"><div class="grow"><div class="eq-l">Patrimonio virtual</div>${eqValue()}</div>${btn("Transferir", 'data-go="transfer"', { ic: "transfer", cls: "ghost sm" })}</section>` + alloc() +
      ["spot", "funding", "earn"].map((acct) => {
        const rows = Object.entries(S.get().balances[acct] || {}).sort((x, y) => valueOf(y[0], y[1]) - valueOf(x[0], x[1]));
        return `<details class="group acc" ${acct === "spot" ? "open" : ""}><summary class="lrow"><span class="lead lg">${ic(ACCT_IC[acct])}</span><span class="grow"><b>${ACCT[acct]}</b><small>${rows.length} activos</small></span><b class="num">${mask(money(acctValue(acct)))}</b>${ic("down", "caret")}</summary>${rows.map(([sym, qty]) => `<button type="button" class="lrow tight" data-holding="${sym}">${I.coin(sym, "sm")}<b class="grow">${sym}</b><span class="r"><b class="num">${mask(qtyFmt(qty, sym))}</b><small class="num">${mask(money(valueOf(sym, qty)))}</small></span></button>`).join("")}</details>`;
      }).join("") + section("Historial") +
      (led.length ? led.slice().reverse().map(ledgerRow).join("") : empty("Sin movimientos")));
  }
  function account() {
    const p = S.get().profile;
    return simple("Preferencias", `<div class="center"><span class="ava lg">${esc((p.name || "N").trim().charAt(0).toUpperCase())}</span></div>
      <label class="fld"><small>Nombre visible</small><input id="pf-name" maxlength="32" value="${esc(p.name)}"></label>
      <label class="fld"><small>Nota</small><textarea id="pf-bio" rows="3" maxlength="140">${esc(p.bio)}</textarea></label>` +
      btn("Guardar", 'data-act="save-profile"', { ic: "check", cls: "block lg" }) + note("La insignia de verificación es simulada."));
  }
  function rewards() {
    return simple("Recompensas", `<section class="hero"><div class="grow"><small>Puntos virtuales</small><div class="eq-v num">${points()} <small>pts</small></div>${btn("Ver tareas", 'data-go="profile"', { cls: "sm", ic: "check" })}</div>${I.art("gift")}</section>` + section("Historial") +
      (S.get().rewards.length ? S.get().rewards.map((r) => `<div class="lrow"><span class="lead lg">${ic("gift")}</span><span class="grow"><b>${esc(r.title)}</b><small>${r.at}</small></span><b class="num up">+${r.pts} pts</b></div>`).join("") : empty("Sin recompensas")));
  }
  function notices() {
    const list = S.get().notices;
    return simple("Notificaciones", list.length ? list.map((n) => `<button type="button" class="lrow notice ${n.read ? "" : "unread"}" data-read="${n.id}"><span class="lead lg">${ic(n.id === "n2" ? "trendUp" : "bell")}</span><span class="grow"><b>${esc(n.title)}</b><small>${esc(n.body)}</small></span><i class="dot"></i></button>`).join("") : empty("Sin notificaciones", "", "", "bell"));
  }
  function aiScreen() {
    const chats = S.get().chats;
    const chat = chats.find((c) => c.id === ui.chatId) || chats[0];
    const msgs = (chat && chat.messages) || [];
    const asks = [["¿Cuál es el precio de BTC?", "Precio BTC", "coin"], ["Explica las velas", "Velas", "futures"], ["¿Qué es la liquidación?", "Liquidación", "alert"], ["¿Cómo se calcula la comisión?", "Comisión", "pct"]];
    return header("Asistente Novax", true, ibtn("edit", 'data-act="new-chat"', "Nuevo chat")) +
      `<div class="chat">${chats.length ? chips("chats", "data-chat", chats.map((c) => [c.id, ic("chat") + esc(c.title)]), chat && chat.id) : ""}
      <div id="msgs">${msgs.length ? msgs.map((m) => `<div class="msg ${m.role === "user" ? "me" : "bot"}">${m.role === "user" ? "" : `<span class="bot-a">${I.orb}</span>`}<p>${esc(m.text)}</p></div>`).join("") : `<div class="hello"><span class="hello-o">${I.orb}</span><h3>¿Qué quieres aprender?</h3><p>Precios públicos, gráficas y conceptos.</p><div class="sugg">${asks.map((x) => `<button type="button" data-ask="${x[0]}">${ic(x[2])}${x[1]}</button>`).join("")}</div></div>`}</div>
      <div class="composer">${msgs.length ? `<div class="chips" data-keep="asks">${asks.map((x) => `<button type="button" class="chip" data-ask="${x[0]}">${ic(x[2])}${x[1]}</button>`).join("")}</div>` : ""}
      <div class="cbar2">${ibtn("mic", 'data-act="ai-mic"', "Micrófono")}<input id="ai-text" autocomplete="off" enterkeyhint="send" placeholder="Escribe tu pregunta" aria-label="Pregunta"><button type="button" class="ibtn send" data-act="ai-send" aria-label="Enviar" disabled>${ic("send")}</button></div>
      <small class="cnote">El asistente no ejecuta operaciones.</small></div></div>`;
  }

  /* ---------- Live painting ---------- */
  function setText(n, v) { if (n.textContent !== v) { n.textContent = v; return true; } return false; }
  function tone(n, v) { n.classList.toggle("up", v >= 0); n.classList.toggle("down", v < 0); }
  function tween(n, to, f) {
    const from = n._v;
    n._v = to;
    cancelAnimationFrame(n._raf);
    if (reduced || from == null || from === to || Math.abs(to - from) > Math.max(1, Math.abs(from)) * 0.5 && !n._intro) { setText(n, f(to)); return; }
    n._intro = false;
    const start = performance.now(), dur = n._dur || 450;
    n._dur = 0;
    const step = (now) => {
      const k = Math.min(1, Math.max(0, (now - start) / dur));
      setText(n, f(from + (to - from) * (1 - Math.pow(1 - k, 3))));
      if (k < 1) n._raf = requestAnimationFrame(step);
    };
    n._raf = requestAnimationFrame(step);
  }
  function flash(n, up) {
    if (reduced || !n.animate) return;
    const c = getComputedStyle(document.documentElement).getPropertyValue(up ? "--up" : "--down").trim();
    n.animate([{ color: c }, { color: c, offset: 0.4 }, {}], { duration: 700, easing: "ease-out" });
  }
  let paintQueued = 0;
  function schedulePaint() {
    if (paintQueued) return;
    paintQueued = setTimeout(() => { paintQueued = 0; requestAnimationFrame(() => { paintLive(); paintSparks(); }); }, 250);
  }
  function paintSparks() {
    view.querySelectorAll("[data-spark]").forEach((canvas) => {
      const symbol = canvas.dataset.spark;
      const tick = M.get(symbol + "USDT");
      const v = sparkValues(symbol);
      canvas.classList.toggle("wait", !v.length && M.status() !== "error");
      if (v.length) C.spark(canvas, v, !tick || tick.change >= 0);
    });
    paintEquity();
    const st = $("stat-spark");
    if (st) {
      const v = equityHistory();
      if (v.length) C.spark(st, v, v[v.length - 1] >= v[0], { pad: 6, width: 2 });
    }
  }
  function eqCaption(i) {
    const cap = $("eq-cap"), c = $("eq-spark");
    if (!cap || !c || !c._vals) return;
    const v = c._vals;
    if (i == null) setText(cap, ui.eqRange === "24h" ? "Valor de tus saldos en 24 h" : "Historial de la sesión");
    else setText(cap, mask(money(v[i])) + (ui.eqRange === "24h" && v.length > 2 ? " · " + (i === v.length - 1 ? "ahora" : "hace " + (v.length - 1 - i) + " h") : ""));
  }
  function paintEquity() {
    const c = $("eq-spark");
    if (!c || c._scrub) return;
    const v = ui.eqRange === "24h" ? equityHistory() : S.get().equity.slice();
    const loading = ui.eqRange === "24h" && !v.length && M.status() !== "error";
    $("eq-skel").hidden = !loading;
    $("eq-empty").hidden = !(ui.eqRange === "sesion" && v.length < 2);
    c._vals = v;
    eqCaption();
    if (v.length < 2) { c.getContext("2d").clearRect(0, 0, c.width, c.height); c._key = ""; c._pts = null; return; }
    C.spark(c, v, v[v.length - 1] >= v[0], { pad: 8, width: 2 });
  }
  function paintLive() {
    const each = (attr, fn) => app.querySelectorAll("[" + attr + "]").forEach((n) => {
      const pair = n.getAttribute(attr);
      const tk = M.get(pair);
      if (tk) fn(n, tk, M.asset(pair.replace(/USDT$/, "")));
    });
    each("data-live-price", (n, tk, a) => {
      const prev = n._p;
      n._p = tk.price;
      if (n.parentElement.classList.contains("dprice")) {
        tone(n.parentElement, tk.change);
        if (prev !== tk.price) tween(n, tk.price, (x) => fmt(x, a.decimals));
      } else if (setText(n, fmt(tk.price, a.decimals)) && prev != null) flash(n, tk.price > prev);
    });
    each("data-live-change", (n, tk) => { setText(n, pct(tk.change)); tone(n, tk.change); });
    each("data-live-high", (n, tk, a) => setText(n, fmt(tk.high, a.decimals)));
    each("data-live-low", (n, tk, a) => setText(n, fmt(tk.low, a.decimals)));
    each("data-live-vol", (n, tk) => setText(n, compact(tk.quoteVolume)));
    const eq = view.querySelector("[data-eq]");
    if (eq) { const v = equityUsd(); if (eq._v !== v) tween(eq, v, money); }
    const pn = view.querySelector("[data-pnl]");
    if (pn) { const d = dayPnl(); setText(pn, signed(d.pnl) + " (" + pct(d.pct) + ")"); tone(pn, d.pnl); }
    if (!hidden()) {
      const hv = view.querySelectorAll("[data-hval]");
      if (hv.length) { const map = {}; holdings().forEach((r) => { map[r.sym] = r.usd; }); hv.forEach((n) => setText(n, money(map[n.dataset.hval]))); }
    }
    S.get().futures.forEach((p) => {
      const n = view.querySelector(`[data-fpnl="${p.id}"]`);
      if (!n) return;
      const r = view.querySelector(`[data-froe="${p.id}"]`);
      const v = futPnl(p);
      setText(n, (v >= 0 ? "+" : "") + fmt(v, 2)); tone(n, v);
      setText(r, pct(p.margin ? v / p.margin * 100 : 0)); tone(r, v);
    });
    estimateTrade();
    updateFutCalc();
    if (ui.route === "convert") updateForm();
  }

  /* ---------- Charts ---------- */
  const CHARTS = { detail: ["chart", "detail"], futures: ["fut-chart", "fut"], trading: ["trade-chart", "trade"] };
  function chartKey() { return [ui.route, current().pair, ui.interval, ui.chartMode, document.documentElement.dataset.theme, settings().colors, locale()].join("|"); }
  function chartWanted() { return ui.route === "detail" || (ui.route === "futures" && ui.futChartOpen) || (ui.route === "trading" && ui.chartOpen); }
  async function loadChart(elId, chartId) {
    const el = $(elId);
    if (!el) return;
    const key = chartKey();
    if (ui._ckey === key && (C.has(chartId, el) || ui._cloading)) return;
    const a = current();
    ui._ckey = key; ui._cloading = true; ui._candles = null;
    try {
      const candles = await M.klines(a.pair, ui.interval, 180);
      if (ui._ckey !== key) return;
      ui._cloading = false;
      if (!el.isConnected) { ui._ckey = ""; return; }
      ui._candles = candles; ui._cid = chartId; ui._cpair = a.pair;
      if (!C.mount(chartId, el, candles, ui.chartMode, { decimals: a.decimals, locale: locale() })) throw new Error("lib");
      el.classList.add("ready");
    } catch {
      if (ui._ckey !== key) return;
      ui._cloading = false; ui._ckey = "";
      el.innerHTML = `<div class="empty error"><span class="empty-ic">${ic("alert")}</span><b>Historial no disponible</b>${btn("Reintentar", 'data-act="rechart"', { ic: "reset", cls: "ghost sm" })}</div>`;
    }
  }

  /* ---------- Order book ---------- */
  function bookRows() { return ui.route === "detail" || ui.route === "futures" ? 8 : 6; }
  function renderBook() {
    const box = $("book");
    if (!box) return;
    const a = current();
    const cached = ui._bookPair === a.pair && ui._book;
    if (cached) paintBook(box, a, ui._book);
    if (cached && Date.now() - ui._bookAt < 5000) return;
    if (ui._bookFail === a.pair && Date.now() - ui._bookAt < 8000) { if (!cached) bookError(box); return; }
    if (!cached && !box.firstChild) box.innerHTML = '<div class="skel-book">' + '<i class="skel"></i>'.repeat(bookRows() * 2) + "</div>";
    if (ui._bookLoading === a.pair) return;
    ui._bookLoading = a.pair;
    M.depth(a.pair, 20).then((book) => {
      ui._bookLoading = "";
      ui._book = book; ui._bookPair = a.pair; ui._bookAt = Date.now(); ui._bookFail = "";
      const b = $("book");
      if (b && current().pair === a.pair) paintBook(b, a, book);
    }).catch(() => {
      ui._bookLoading = ""; ui._bookFail = a.pair; ui._bookAt = Date.now();
      const b = $("book");
      if (b && ui._bookPair !== a.pair) bookError(b);
    });
  }
  function bookError(box) {
    if (!box.querySelector(".empty")) box.innerHTML = `<div class="empty error"><span class="empty-ic">${ic("alert")}</span><b>Libro no disponible</b></div>`;
  }
  function bookQty(q) { return q >= 1000 ? compact(q) : fmt(q, q >= 100 ? 1 : q >= 1 ? 2 : 4); }
  function paintBook(box, a, book) {
    const n = bookRows();
    const wide = box.classList.contains("wide");
    const asks = book.asks.slice(0, n), bids = book.bids.slice(0, n);
    const key = a.pair + n + wide;
    if (box._key !== key) {
      box._key = key;
      box.classList.toggle("long", a.decimals >= 8);
      const row = (c) => `<button type="button" class="lvl ${c}" data-lvl=""><i></i><span class="num"></span><span class="num"></span></button>`;
      const col = (c, k) => `<div class="lvls ${k}">${row(c).repeat(n)}</div>`;
      const tk = withTick(a);
      box.innerHTML = wide
        ? `<div class="bh"><span>Compra</span><span>Venta</span></div><div class="ratio"><b class="num up"></b><div class="split"><i></i><i></i></div><b class="num down"></b></div><div class="bcols">${col("up", "bids")}${col("down", "asks")}</div>`
        : `<div class="bh"><span>Precio<br>(USDT)</span><span>Cant.<br>(${a.symbol})</span></div>${col("down", "asks")}<div class="bmid ${tk.ticker ? dir(tk.ticker.change) : ""}">${livePrice(tk)}</div>${col("up", "bids")}<div class="ratio"><b class="num up"></b><div class="split"><i></i><i></i></div><b class="num down"></b></div>`;
    }
    const max = Math.max(...asks.concat(bids).map((r) => r.qty), 1e-12);
    const fill = (sel, rows) => box.querySelectorAll(sel + " .lvl").forEach((el, i) => {
      const r = rows[i];
      if (!r) return;
      el.dataset.lvl = r.price;
      el.children[0].style.transform = `scaleX(${Math.max(0.03, r.qty / max).toFixed(3)})`;
      setText(el.children[1], fmt(r.price, a.decimals));
      setText(el.children[2], bookQty(r.qty));
    });
    fill(".asks", wide ? asks : asks.slice().reverse());
    fill(".bids", bids);
    const sum = (rows) => rows.reduce((s, r) => s + r.qty, 0);
    const b = sum(book.bids), s = sum(book.asks), share = Math.round(b / ((b + s) || 1) * 100);
    const ratio = box.querySelector(".ratio");
    setText(ratio.children[0], share + "%");
    setText(ratio.children[2], (100 - share) + "%");
    ratio.children[1].children[0].style.flex = share;
    ratio.children[1].children[1].style.flex = 100 - share;
    const mid = box.querySelector(".bmid"), tk = M.get(a.pair);
    if (mid && tk) tone(mid, tk.change);
  }
  function html(el, h) { if (el && el._h !== h) { el._h = h; el.innerHTML = h; } }
  function gate(act, ok) { const b = view.querySelector(`[data-act="${act}"]`); if (b) b.disabled = !ok; }

  function estimateTrade() {
    const est = $("trade-est");
    if (!est) return;
    const a = current();
    const tk = M.get(a.pair);
    const qty = Number($("qty")?.value || 0) || 0;
    const price = ui.orderType === "limit" ? Number($("limit-price")?.value || 0) || 0 : (tk ? tk.price : 0);
    const notional = qty * price;
    const buy = ui.tradeSide === "buy";
    html(est, kv("Disponible", buy ? fmt(bal("spot", "USDT"), 2) + " USDT" : qtyFmt(bal("spot", a.symbol)) + " " + a.symbol) +
      kv("Total", fmt(notional, 2) + " USDT") + kv("Comisión 0.1%", fmt(notional * Sim.FEE, 4)));
    gate("place", qty > 0 && price > 0);
  }

  /* ---------- Render ---------- */
  const indPos = {};
  function placeInd(box, animate) {
    const on = box.querySelector("button.on"), ind = box.querySelector(".ind");
    if (!ind) return;
    if (!on) { ind.style.opacity = 0; return; }
    const key = box.dataset.ind;
    const w = Math.min(on.offsetWidth, 22);
    const x = on.offsetLeft + (on.offsetWidth - w) / 2;
    const to = `translateX(${x}px)`;
    ind.style.width = w + "px";
    if (animate && indPos[key] != null && indPos[key] !== x && !reduced) {
      ind.style.transition = "none";
      ind.style.transform = `translateX(${indPos[key]}px)`;
      void ind.offsetWidth;
      ind.style.transition = "";
    }
    ind.style.transform = to;
    indPos[key] = x;
    if (box.scrollWidth > box.clientWidth) {
      const l = on.offsetLeft, r = l + on.offsetWidth;
      if (l < box.scrollLeft || r > box.scrollLeft + box.clientWidth) box.scrollLeft = Math.max(0, l - 40);
    }
  }
  function placeSeg(box, animate) {
    const key = "seg:" + box.dataset.seg, i = Number(box.dataset.i), th = box.querySelector(".thumb");
    if (animate && indPos[key] != null && indPos[key] !== i && !reduced) {
      th.style.transition = "none";
      th.style.transform = `translateX(${indPos[key] * 100}%)`;
      void th.offsetWidth;
      th.style.transition = "";
      th.style.transform = "";
    }
    indPos[key] = i;
  }
  function renderNav() {
    if (nav._lang !== settings().lang) {
      nav._lang = settings().lang;
      nav.innerHTML = '<i class="nav-ind"></i>' + NAV.map((n) => `<button type="button" data-go="${n[0]}"><span class="nav-i">${ic(n[0])}</span><span>${t(n[0])}</span></button>`).join("");
    }
    const active = ui.route === "wallet" ? "home" : ui.route;
    const i = NAV.findIndex((n) => n[0] === active);
    if (i >= 0) nav.style.setProperty("--i", i);
    nav.querySelectorAll("button").forEach((b) => {
      const on = b.dataset.go === active;
      b.classList.toggle("on", on);
      if (on) b.setAttribute("aria-current", "page"); else b.removeAttribute("aria-current");
    });
  }
  function leave(old, top, dirn, kind) {
    stage.querySelectorAll(".ghost-screen").forEach((g) => g.remove());
    if (reduced || !old) return;
    const g = document.createElement("div");
    g.className = "view ghost-screen";
    g.setAttribute("aria-hidden", "true");
    g.inert = true;
    old.querySelectorAll("[id]").forEach((n) => n.removeAttribute("id"));
    old.querySelectorAll("*").forEach((n) => { for (const at of Array.from(n.attributes)) if (at.name.startsWith("data-")) n.removeAttribute(at.name); });
    g.appendChild(old);
    stage.appendChild(g);
    g.scrollTop = top;
    const s = dirn === "back" ? -1 : 1;
    const ease = "cubic-bezier(.2,.8,.2,1)";
    let out;
    if (kind === "tab") {
      out = g.animate([{ transform: "none", opacity: 1 }, { transform: `translateX(${-s * 18}%)`, opacity: 0 }], { duration: 220, easing: ease, fill: "forwards" });
      view.animate([{ transform: `translateX(${s * 22}%)`, opacity: 0 }, { transform: "none", opacity: 1 }], { duration: 260, easing: ease });
    } else if (s > 0) {
      out = g.animate([{ transform: "none", opacity: 1 }, { transform: "translateX(-28%)", opacity: 0.3 }], { duration: 300, easing: ease, fill: "forwards" });
      view.style.zIndex = 2;
      view.animate([{ transform: "translateX(100%)" }, { transform: "none" }], { duration: 300, easing: ease });
    } else {
      g.style.zIndex = 3;
      out = g.animate([{ transform: "none" }, { transform: "translateX(100%)" }], { duration: 280, easing: ease, fill: "forwards" });
      view.animate([{ transform: "translateX(-28%)", opacity: 0.4 }, { transform: "none", opacity: 1 }], { duration: 280, easing: ease });
    }
    const done = () => { g.remove(); view.style.zIndex = ""; };
    out.onfinish = done; out.oncancel = done;
  }

  function render() {
    applyTheme();
    if (!M.asset(ui.asset)) ui.asset = "BTC";
    if (ui.route === "futures" && current().category === "stable") setAsset("BTC");
    app.classList.toggle("hide-nav", !TABS.has(ui.route));
    app.dataset.route = ui.route;
    const map = {
      home, markets, trading, futures, assets, wallet, profile,
      settings: settingsScreen, detail, deposit, p2p, holding, convert, earn, transfer,
      "wallet-demo": accounts, account, rewards, notices, ai: aiScreen,
      messages: () => simple("Mensajes", empty("Bandeja demo", "No hay mensajería real.", "", "chat")),
      pay: () => simple("Pagos demo", note("Los pagos son ilustrativos.") + btn("Transferir", 'data-go="transfer"', { ic: "transfer" }))
    };
    const fn = map[ui.route] || home;
    const old = view.firstElementChild;
    const same = !!old && ui._shown === ui.route;
    const top = view.scrollTop;
    const keep = {};
    let kept = null;
    const ch = CHARTS[ui.route];
    if (same) {
      old.querySelectorAll("[data-keep]").forEach((n) => { keep[n.dataset.keep] = n.scrollLeft; });
      if (ch && ui._ckey === chartKey()) kept = old.querySelector("[data-cbox]");
      if (kept) kept.remove();
    }
    if (!kept) {
      Object.values(CHARTS).forEach((c) => C.destroy(c[1]));
      ui._ckey = ""; ui._candles = null; ui._cloading = false;
    }
    const screen = document.createElement("div");
    screen.className = "screen s-" + ui.route + (same ? "" : " enter");
    screen.innerHTML = fn();
    if (kept) screen.querySelector("[data-cbox]").replaceWith(kept);
    view.replaceChildren(screen);
    ui._shown = ui.route;
    renderNav();
    afterRender();
    screen.querySelectorAll("[data-keep]").forEach((n) => { if (keep[n.dataset.keep]) n.scrollLeft = keep[n.dataset.keep]; });
    screen.querySelectorAll("[data-ind]").forEach((n) => placeInd(n, same));
    screen.querySelectorAll("[data-seg]").forEach((n) => placeSeg(n, same || (n.dataset.seg === "mode" && ui.navKind === "tab")));
    view.scrollLeft = 0;
    view.scrollTop = same ? top : ui.restore ? (ui.scrolls[ui.route] || 0) : 0;
    if (!same) {
      leave(old, top, ui.navDir, ui.navKind);
      const eq = screen.querySelector("[data-eq]");
      if (eq && !reduced && !ui._introDone) { ui._introDone = true; const v = equityUsd(); eq._v = v * 0.92; eq._dur = 600; eq._intro = true; tween(eq, v, money); }
    }
    ui.restore = false; ui.navDir = null; ui.navKind = null;
  }

  function refreshList(animate) {
    const fns = { home: homeList, markets: marketList, assets: assetList, wallet: walletList };
    if (ui.route === "home") {
      const res = $("home-res"), body = $("home-body");
      const was = body.hidden;
      body.hidden = !!ui.q;
      if (ui.q) { res.innerHTML = homeList(); paintSparks(); return; }
      res.innerHTML = "";
      if (was) body.querySelectorAll("[data-ind]").forEach((n) => placeInd(n, false));
    }
    const list = $("list");
    if (!list || !fns[ui.route]) return;
    list.innerHTML = fns[ui.route]();
    if (animate && !reduced) list.animate([{ opacity: 0, transform: "translateY(6px)" }, { opacity: 1, transform: "none" }], { duration: 200, easing: "ease-out" });
    paintSparks();
  }

  function afterRender() {
    renderTasks();
    renderCal();
    paintLive();
    paintSparks();
    renderBook();
    const ch = CHARTS[ui.route];
    if (ch && chartWanted()) loadChart(ch[0], ch[1]);
    if (ui.route === "earn") { renderEarn(); earnCalc(); }
    const timer = $("timer");
    clearInterval(ui._timer);
    if (timer) {
      const tick = () => {
        const end = new Date(); end.setHours(24, 0, 0, 0);
        const ms = Math.max(0, end - Date.now());
        timer.textContent = "Reinicio en " + Math.floor(ms / 3600000) + " h " + Math.floor(ms % 3600000 / 60000) + " min";
      };
      tick();
      ui._timer = setInterval(tick, 30000);
    }
    updateFutCalc();
    updateForm();
    syncCar();
    const msgs = $("msgs");
    if (msgs) msgs.scrollTop = msgs.scrollHeight;
  }
  function syncCar() {
    const car = $("home-car");
    if (!car) return;
    const [p, n] = view.querySelectorAll("[data-car]");
    p.disabled = car.scrollLeft < 4;
    n.disabled = car.scrollLeft + car.clientWidth > car.scrollWidth - 4;
  }

  function renderEarn() {
    const box = $("earn-list");
    if (!box) return;
    const q = ui.earnQ.toLowerCase();
    const rows = EARN.filter((p) => (ui.earnFilter === "todos" || p.kind === ui.earnFilter) && (!q || p.name.toLowerCase().includes(q)));
    box.innerHTML = rows.length ? rows.map((p) => {
      const est = Sim.earnEstimate({ principal: 1000, apr: p.apr, days: 365 });
      const on = ui.earnId === p.id;
      return `<button type="button" class="opt erow ${on ? "on" : ""}" data-pick="${p.id}" aria-pressed="${on}">${I.coin(p.name.split(" ")[0], "lg")}<span class="grow"><b>${p.name}</b><small>${p.kind === "locked" ? "Bloqueado" : "Flexible"} · APY ${est.ok ? fmt(est.apy, 2) : "—"}%</small></span><b class="num up apr">${fmt(p.apr, 2)}%</b><span class="radio">${on ? ic("check") : ""}</span></button>`;
    }).join("") : empty("Sin productos", "Prueba con otro filtro.", "", "search");
    const p = EARN.find((x) => x.id === ui.earnId) || EARN[0];
    $("earn-sel").innerHTML = tag(p.name, "acc");
  }
  function earnCalc() {
    const p = EARN.find((x) => x.id === ui.earnId) || EARN[0];
    const res = Sim.earnEstimate({ principal: Number($("earn-p").value), apr: p.apr, days: Number($("earn-d").value) });
    $("earn-out").innerHTML = res.ok ? cells([["Simple", "+" + fmt(res.simple, 2), "up"], ["Compuesto", "+" + fmt(res.compounded, 2), "up"], ["APY", fmt(res.apy, 2) + "%"]]) : `<p class="down err">${res.error}</p>`;
  }

  function updateFutCalc() {
    const box = $("fut-calc");
    if (!box) return;
    const a = current();
    const tk = M.get(a.pair);
    const qty = Number($("fqty")?.value || 0);
    const stop = Number($("fstop")?.value || 0);
    const q = Sim.futuresQuote({ side: ui.futSide, price: tk && tk.price, qty, leverage: ui.lev, stop });
    const free = bal("spot", "USDT");
    html(box, kv("Disponible", fmt(free, 2) + " USDT") + kv("Nocional", q.ok ? fmt(q.notional, 2) : "—") +
      kv("Margen", q.ok ? fmt(q.margin, 2) : "—", q.ok && q.margin > free ? "down" : "") +
      kv("Liq. aprox.", q.ok ? fmt(q.liquidation, a.decimals) : "—", "warn") +
      (q.ok && q.risk != null ? kv("Riesgo al stop", fmt(q.risk, 2), "down") : ""));
    gate("fut-open", q.ok);
  }

  const PRESETS = { USDT: [100, 500, 1000, 5000], COP: [50000, 100000, 500000, 1000000], BTC: [0.01, 0.05, 0.1, 0.5], ETH: [0.1, 0.5, 1, 5] };
  function updateForm() {
    const val = (id) => ($(id) || {}).value;
    if ($("dep-amt")) {
      const s = val("dep-asset"), amt = Number(val("dep-amt")) || 0;
      html($("dep-amt-f"), `<span>Saldo actual <b class="num">${qtyFmt(bal(val("dep-acct"), s), s)} ${s}</b></span><span class="num">≈ ${money(valueOf(s, amt))}</span>`);
      html($("dep-pre"), PRESETS[s].map((v) => `<button type="button" class="chip ${v === amt ? "on" : ""}" data-fill="${v}" data-for="dep-amt">${v >= 10000 ? compact(v) : v}</button>`).join(""));
      gate("deposit", amt > 0);
    }
    if ($("cv-amt")) {
      const f = val("cv-from"), to = val("cv-to"), amt = Number(val("cv-amt")) || 0;
      const pf = M.priceOf(f), pt = M.priceOf(to), free = bal("spot", f);
      const res = pf && pt ? Sim.convert({ amount: amt, rate: pf / pt, fromFree: free }) : { ok: false };
      html($("cv-amt-f"), `<span>Disponible <b class="num ${amt > free ? "down" : ""}">${qtyFmt(free, f)} ${f}</b></span>`);
      const out = $("cv-get");
      setText(out, res.ok ? qtyFmt(res.received, to) : "0.00");
      out.classList.toggle("has", res.ok);
      const rate = pf && pt ? pf / pt : 0;
      html($("cv-out"), kv("Tasa", rate ? `1 ${f} ≈ ${rate < 1 ? fmt(rate, 6) : fmt(rate, 2)} ${to}` : "—") + kv("Comisión 0.1%", res.ok ? qtyFmt(res.fee, to) + " " + to : "—"));
      gate("convert", amt > 0);
    }
    if ($("tf-amt")) {
      const s = val("tf-asset"), amt = Number(val("tf-amt")) || 0, free = bal(val("tf-from"), s);
      html($("tf-amt-f"), `<span>Disponible <b class="num ${amt > free ? "down" : ""}">${qtyFmt(free, s)} ${s}</b></span>`);
      gate("transfer", amt > 0);
    }
  }

  function placeOrder() {
    const a = current();
    const tick = M.get(a.pair);
    if (!tick) return toast("Precio público no disponible");
    const qty = Number(document.getElementById("qty").value || ui.qty);
    const price = ui.orderType === "limit" ? Number(document.getElementById("limit-price").value || ui.limitPrice) : tick.price;
    const pre = ui.orderType === "limit"
      ? Sim.limitOrder({ side: ui.tradeSide, qty, price, quoteFree: bal("spot", "USDT"), baseFree: bal("spot", a.symbol) })
      : Sim.marketOrder({ side: ui.tradeSide, qty, price, quoteBal: { free: bal("spot", "USDT") }, baseBal: { free: bal("spot", a.symbol) } });
    if (!pre.ok) return toast(pre.error);
    confirmSim("Confirmar orden demo", "", () => {
      if (ui.orderType === "limit") {
        const res = Sim.limitOrder({ side: ui.tradeSide, qty, price, quoteFree: bal("spot", "USDT"), baseFree: bal("spot", a.symbol) });
        if (!res.ok) return toast(res.error);
        S.update((st) => {
          if (res.reserveQuote) st.balances.spot.USDT = Sim.round(st.balances.spot.USDT - res.reserveQuote, 8);
          if (res.reserveBase) st.balances.spot[a.symbol] = Sim.round((st.balances.spot[a.symbol] || 0) - res.reserveBase, 8);
          st.orders.push({ id: "o" + Date.now(), symbol: a.symbol, side: ui.tradeSide, qty, price, status: res.status, label: res.label, reserveQuote: res.reserveQuote, reserveBase: res.reserveBase });
        });
        ui.qty = ""; ui.tradePct = 0; ui.tradeTab = "orders";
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
      ui.qty = ""; ui.tradePct = 0;
      if (settings().notifyOrders) toast("Simulación confirmada. Fondos virtuales actualizados.");
      render();
    }, [["Par", a.symbol + "/USDT"], ["Lado", SIDE[ui.tradeSide], ui.tradeSide === "buy" ? "up" : "down"], ["Tipo", ui.orderType === "limit" ? "Límite" : "Mercado"], ["Precio", fmt(price, a.decimals) + " USDT"], ["Cantidad", fmt(qty, qty >= 1 ? 4 : 8) + " " + a.symbol], ["Comisión", fmt(pre.fee, 4) + " USDT"], ["Total", fmt(pre.notional, 2) + " USDT"]]);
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

  function toggleIn(list, sym) {
    S.update((st) => {
      const i = st[list].indexOf(sym);
      if (i >= 0) st[list].splice(i, 1); else st[list].push(sym);
    });
    return S.get()[list].includes(sym);
  }
  function mark(b, on) { b.classList.toggle("on", on); b.setAttribute("aria-pressed", on); }
  function setInput(id, v) {
    const el = $(id);
    if (!el) return;
    el.value = v;
    el.dispatchEvent(new Event("input", { bubbles: true }));
  }
  function clean(n) { const s = String(n); return s.includes("e") ? Number(n).toFixed(8).replace(/\.?0+$/, "") : s; }
  function stepInput(id, d) {
    const el = $(id), a = current(), tk = M.get(a.pair);
    const px = tk ? tk.price : 1;
    const v = Number(el.value) || 0;
    let step;
    if (id === "limit-price") step = Math.max(1 / 10 ** a.decimals, 10 ** Math.floor(Math.log10(px) - 3));
    else step = 10 ** Math.floor(Math.log10(100 / px));
    const next = Math.max(0, v + d * step);
    setInput(id, next ? clean(Sim.round(next, 8)) : (id === "limit-price" ? clean(v) : ""));
  }
  function shortcuts() {
    const items = [["profile", "user", t("profile")], ["wallet", "wallet", t("wallet")], ["notices", "bell", "Notificaciones"], ["settings", "settings", t("settings")], ["home", "home", t("home")]].filter((x) => x[0] !== ui.route);
    openSheet(sheetHead("Accesos") + `<div class="opts">${items.map(([r, i, l]) => `<button type="button" class="opt" data-go="${r}"><span class="lead lg">${ic(i)}</span><b class="grow">${l}</b>${ic("next", "caret")}</button>`).join("")}</div>`);
  }

  view.addEventListener("click", (e) => {
    const t = e.target.closest("button, [data-go], [data-open]");
    if (!t || t.disabled) return;
    const d = t.dataset;
    if (d.go) return go(d.go);
    if (d.open) { setAsset(d.open); return go("detail"); }
    if (d.holding) { ui.hold = d.holding; return go("holding"); }
    if (d.trade) { if (d.sym) setAsset(d.sym); if (ui.tradeSide !== d.trade) { ui.tradePct = 0; } ui.tradeSide = d.trade; return go("trading"); }
    if (d.pre) {
      if (d.pre === "convert") { ui.form["cv-from"] = d.sym; ui.form["cv-to"] = d.sym === "USDT" ? "BTC" : "USDT"; }
      if (d.pre === "transfer") {
        ui.form["tf-asset"] = d.sym;
        const from = ["spot", "funding", "earn"].find((k) => bal(k, d.sym) > 0) || "spot";
        ui.form["tf-from"] = from; ui.form["tf-to"] = from === "spot" ? "funding" : "spot";
      }
      if (d.pre === "deposit") ui.form["dep-asset"] = d.sym;
      return go(d.pre);
    }
    if (d.picker) return openPicker(d.picker);
    if (d.step) { e.preventDefault(); return stepInput(d.for, Number(d.step)); }
    if (d.mark) return setInput(d.for, d.mark);
    if (d.fill) return setInput(d.for, d.fill);
    if (d.max) {
      const v = d.max === "cv-amt" ? bal("spot", $("cv-from").value) : bal($("tf-from").value, $("tf-asset").value);
      return setInput(d.max, v ? clean(v) : "");
    }
    if (d.lvl) {
      if (ui.route === "trading") {
        ui.limitPrice = clean(d.lvl);
        if (ui.orderType !== "limit") { ui.orderType = "limit"; return render(); }
        return setInput("limit-price", ui.limitPrice);
      }
      if (ui.route === "futures") return setInput("fstop", clean(d.lvl));
      return;
    }
    if (d.fav) {
      mark(t, toggleIn("favorites", d.fav));
      if ((ui.route === "markets" && ui.marketCat === "favoritos") || (ui.route === "home" && ui.homeTab === "favoritos")) refreshList();
      return;
    }
    if (d.car) {
      const car = $("home-car");
      if (car) car.scrollBy({ left: Number(d.car) * Math.round(car.clientWidth * 0.75), behavior: "smooth" });
      return;
    }
    if (d.pick) { ui.earnId = d.pick; renderEarn(); return earnCalc(); }
    if (d.cancel) {
      const order = S.get().orders.find((o) => o.id === d.cancel);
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
    const fade = () => { render(); const l = $("list"); if (l && !reduced) l.animate([{ opacity: 0, transform: "translateY(6px)" }, { opacity: 1, transform: "none" }], { duration: 200, easing: "ease-out" }); };
    if (d.act === "back") return back();
    if (d.cat) { ui.marketCat = d.cat; return fade(); }
    if (d.htab) { ui.homeTab = d.htab; return fade(); }
    if (d.ttab) { ui.tradeTab = d.ttab; return fade(); }
    if (d.ftab) { ui.futTab = d.ftab; return fade(); }
    if (d.sort) { ui.sort = d.sort; return refreshList(true); }
    if (d.af) { ui.assetFilter = d.af; return fade(); }
    if (d.eqr) { ui.eqRange = d.eqr; return render(); }
    if (d.wcat) { ui.walletCat = d.wcat; return fade(); }
    if (d.side) { if (ui.tradeSide !== d.side) { ui.tradePct = 0; } ui.tradeSide = d.side; return render(); }
    if (d.fut) { ui.futSide = d.fut; return render(); }
    if (d.mode) { ui.chartMode = d.mode; return render(); }
    if (d.iv) { ui.interval = d.iv; return render(); }
    if (d.tasktab) { ui.taskTab = d.tasktab; return render(); }
    if (d.cal) { ui.calMonth = new Date(ui.calMonth.getFullYear(), ui.calMonth.getMonth() + Number(d.cal), 1); return renderCal(); }
    if (d.day) { ui.calDay = Number(d.day); return renderCal(); }
    if (d.chat) { ui.chatId = d.chat; return render(); }
    if (d.ask) return sendAI(d.ask);
    if (d.earn) {
      ui.earnFilter = d.earn;
      view.querySelectorAll("[data-earn]").forEach((b) => mark(b, b === t));
      return renderEarn();
    }
    if (d.wfav) {
      mark(t, toggleIn("walletFavs", d.wfav));
      if (ui.walletCat === "favoritos") refreshList();
      return;
    }
    if (d.task) {
      S.update((st) => { if (!st.tasksDone.includes(d.task)) st.tasksDone.push(d.task); });
      return render();
    }
    if (d.read) {
      S.update((st) => { const n = st.notices.find((x) => x.id === d.read); if (n) n.read = true; });
      t.classList.remove("unread");
      return toast("Aviso marcado como leído");
    }
    if (d.closeFut) {
      const p = S.get().futures.find((x) => x.id === d.closeFut);
      if (!p) return;
      const pnl = futPnl(p);
      confirmSim("Cerrar posición simulada", "", () => {
        closeFuture(d.closeFut, "cierre manual");
        toast("Posición simulada cerrada");
        render();
      }, [["Contrato", p.symbol + "USDT " + SIDE[p.side]], ["Margen", fmt(p.margin, 2) + " USDT"], ["PnL educativo", fmt(pnl, 2) + " USDT", dir(pnl)], ["Destino", "Spot virtual"]]);
      return;
    }
    const act = d.act;
    if (act === "retry") { M.start(); return render(); }
    if (act === "rechart") { const ch = CHARTS[ui.route]; $(ch[0]).innerHTML = '<div class="skel full"></div>'; return loadChart(ch[0], ch[1]); }
    if (act === "shortcuts") return shortcuts();
    if (act === "toggle-bal") {
      if (settings().privacyHide) { S.update((st) => { st.settings.privacyHide = false; }); ui.hideBal = false; }
      else ui.hideBal = !ui.hideBal;
      return render();
    }
    if (act === "asearch") {
      ui.assetSearch = !ui.assetSearch;
      if (!ui.assetSearch) ui.q = "";
      render();
      if (ui.assetSearch) $("a-q").focus({ preventScroll: true });
      return;
    }
    if (act === "asort") return openSheet(sheetHead("Ordenar por") + `<div class="opts">${SORTS.map(([v, l]) => `<button type="button" class="opt ${ui.assetSort === v ? "on" : ""}" data-asort="${v}"><b class="grow">${l}</b><span class="tick">${ui.assetSort === v ? ic("check") : ""}</span></button>`).join("")}</div>`);
    if (act === "fav") { mark(t, toggleIn("favorites", ui.asset)); return; }
    if (act === "place") return placeOrder();
    if (act === "toggle-chart") {
      const k = ui.route === "futures" ? "futChartOpen" : "chartOpen";
      ui[k] = !ui[k];
      t.closest(".drawer").classList.toggle("open", ui[k]);
      t.setAttribute("aria-expanded", ui[k]);
      if (ui[k]) { const ch = CHARTS[ui.route]; loadChart(ch[0], ch[1]); }
      return;
    }
    if (act === "tpsl") return infoSheet("TP y SL", "<p><b>Take profit</b> cierra la simulación al alcanzar un objetivo.</p><p><b>Stop loss</b> estima la pérdida educativa hasta un precio límite. Toca un precio del libro para usarlo.</p><p>Las posiciones son simuladas y no representan exposición real.</p>");
    if (act === "fut-open") {
      const a = current();
      const px = M.get(a.pair);
      const qty = Number($("fqty").value);
      const q = Sim.futuresQuote({ side: ui.futSide, price: px && px.price, qty, leverage: ui.lev, stop: Number($("fstop").value) });
      if (!q.ok) return toast(q.error);
      if (bal("spot", "USDT") < q.margin) return toast("Margen virtual insuficiente en Spot");
      confirmSim("Abrir posición simulada", "", () => {
        S.update((st) => {
          st.balances.spot.USDT = Sim.round(st.balances.spot.USDT - q.margin, 8);
          st.futures.push({ id: "f" + Date.now(), symbol: a.symbol, side: ui.futSide, leverage: ui.lev, qty, entry: px.price, margin: q.margin, liquidation: q.liquidation });
        });
        ui.futTab = "pos"; ui.fpct = 0;
        toast("Posición simulada registrada. No es exposición real.");
        render();
      }, [["Contrato", a.symbol + "USDT"], ["Lado", SIDE[ui.futSide] + " " + ui.lev + "x", ui.futSide === "long" ? "up" : "down"], ["Cantidad", qty + " " + a.symbol], ["Entrada", fmt(px.price, a.decimals)], ["Margen", fmt(q.margin, 2) + " USDT"], ["Liq. aprox.", fmt(q.liquidation, a.decimals), "warn"]]);
      return;
    }
    if (act === "deposit") {
      const asset = $("dep-asset").value;
      const acct = $("dep-acct").value;
      const amt = Number($("dep-amt").value);
      if (!(amt > 0)) return toast("Cantidad inválida");
      confirmSim("Acreditar saldo virtual", "", () => {
        S.update((st) => {
          st.balances[acct][asset] = (st.balances[acct][asset] || 0) + amt;
          st.ledger.push({ id: "l" + Date.now(), kind: "deposito", asset, amount: amt, account: acct, at: new Date().toISOString(), note: "Acreditación virtual de demostración" });
        });
        toast("Saldo virtual acreditado. No es un depósito real.");
        ui.stack = [];
        go("assets", false);
      }, [["Activo", asset], ["Cuenta", ACCT[acct]], ["Cantidad", amt + " " + asset], ["Equivalente", money(valueOf(asset, amt))]]);
      return;
    }
    if (act === "p2p") return infoSheet("Flujo P2P", '<ol class="steps"><li>Elige una oferta y revisa el precio.</li><li>El vendedor bloquea el cripto en garantía.</li><li>El comprador paga y el vendedor libera.</li></ol>' + note("Flujo informativo: no hay pago ni contraparte real."));
    if (act === "flip") {
      const [x, y] = ui.route === "convert" ? ["cv-from", "cv-to"] : ["tf-from", "tf-to"];
      const a = $(x).value, b = $(y).value;
      choose(x, b); choose(y, a);
      t.classList.toggle("spun");
      return;
    }
    if (act === "convert") {
      const from = $("cv-from").value;
      const to = $("cv-to").value;
      const amt = Number($("cv-amt").value);
      const pf = M.priceOf(from), pt = M.priceOf(to);
      if (!pf || !pt) return toast("Precio público no disponible");
      const res = Sim.convert({ amount: amt, rate: pf / pt, fromFree: bal("spot", from) });
      if (!res.ok) return toast(res.error);
      confirmSim("Convertir en demo", "", () => {
        S.update((st) => {
          st.balances.spot[from] = res.fromFree;
          st.balances.spot[to] = (st.balances.spot[to] || 0) + res.received;
          st.ledger.push({ id: "l" + Date.now(), kind: "conversion", asset: to, amount: res.received, account: "spot", at: new Date().toISOString(), note: "Conversión virtual" });
        });
        toast("Conversión demo: recibes " + fmt(res.received, 6) + " " + to);
        render();
      }, [["Pagas", amt + " " + from], ["Comisión", fmt(res.fee, 6) + " " + to], ["Recibes", fmt(res.received, 6) + " " + to, "up"]]);
      return;
    }
    if (act === "transfer") {
      const from = $("tf-from").value;
      const to = $("tf-to").value;
      const asset = $("tf-asset").value;
      const amt = Number($("tf-amt").value);
      const res = Sim.transfer({ amount: amt, fromFree: bal(from, asset), toFree: bal(to, asset), fromAccount: from, toAccount: to });
      if (!res.ok) return toast(res.error);
      confirmSim("Transferencia virtual", "", () => {
        S.update((st) => {
          st.balances[from][asset] = res.fromFree;
          st.balances[to][asset] = res.toFree;
          st.ledger.push({ id: "l" + Date.now(), kind: "transferencia", asset, amount: amt, account: to, at: new Date().toISOString(), note: res.note });
        });
        toast(res.note);
        render();
      }, [["Desde", ACCT[from]], ["Hacia", ACCT[to]], ["Cantidad", amt + " " + asset]]);
      return;
    }
    if (act === "earn-calc") {
      earnCalc();
      if (!reduced) $("earn-out").animate([{ opacity: 0.2, transform: "translateY(4px)" }, { opacity: 1, transform: "none" }], { duration: 220 });
    }
    if (act === "save-profile") {
      S.update((st) => { st.profile.name = $("pf-name").value.trim() || "Usuario Demo"; st.profile.bio = $("pf-bio").value; });
      toast("Preferencias guardadas");
    }
    if (act === "reset") { confirmSim("Restablecer demo", "Se borran saldos, órdenes y chats de este dispositivo.", () => { S.reset(); ui.form = {}; ui.chatId = null; toast("Datos demo restablecidos"); render(); }); }
    if (act === "new-chat") {
      const id = "c" + Date.now();
      S.update((st) => st.chats.unshift({ id, title: "Chat " + (st.chats.length + 1), messages: [] }));
      ui.chatId = id;
      return render();
    }
    if (act === "ai-send") return sendAI($("ai-text").value);
    if (act === "ai-mic") {
      const Rec = window.SpeechRecognition || window.webkitSpeechRecognition;
      if (!Rec) return toast("El micrófono no está disponible en este navegador");
      const rec = new Rec();
      rec.lang = "es-CO";
      rec.onresult = (ev) => sendAI(ev.results[0][0].transcript);
      rec.onend = () => t.classList.remove("on", "rec");
      rec.onerror = () => toast("No se pudo usar el micrófono");
      rec.start();
      t.classList.add("on", "rec");
      toast("Escuchando…");
    }
  });

  view.addEventListener("input", (e) => {
    const el = e.target, id = el.id;
    if (el.inputMode === "decimal" && /[^0-9.]/.test(el.value)) el.value = el.value.replace(/,/g, ".").replace(/[^0-9.]/g, "");
    if (el.type === "range") paintSlider(el);
    if (id === "home-q" || id === "m-q" || id === "a-q" || id === "w-q") { ui.q = el.value; refreshList(); }
    if (id === "e-q") { ui.earnQ = el.value; renderEarn(); }
    if (id === "earn-p" || id === "earn-d") earnCalc();
    if (id === "qty") { ui.qty = el.value; ui.tradePct = 0; $("pct").value = 0; paintSlider($("pct")); estimateTrade(); }
    if (id === "limit-price") { ui.limitPrice = el.value; estimateTrade(); }
    if (id === "pct") {
      ui.tradePct = Number(el.value);
      const a = current();
      const tk = M.get(a.pair);
      const qtyEl = $("qty");
      const px = ui.orderType === "limit" && Number($("limit-price").value) > 0 ? Number($("limit-price").value) : tk && tk.price;
      // Round down so 100% never exceeds the free balance.
      const floor = (v) => Math.floor(v * 1e8) / 1e8;
      let v = 0;
      if (ui.tradeSide === "sell") v = Sim.pctOf(bal("spot", a.symbol), ui.tradePct);
      else if (px) v = floor(Sim.pctOf(bal("spot", "USDT") / (px * (1 + Sim.FEE)), ui.tradePct) * 0.999999);
      qtyEl.value = v ? clean(v) : "";
      ui.qty = qtyEl.value;
      estimateTrade();
    }
    if (id === "lev") { ui.lev = Number(el.value); $("lev-label").textContent = ui.lev + "x"; updateFutCalc(); }
    if (id === "fpct") {
      ui.fpct = Number(el.value);
      const tk = M.get(current().pair);
      if (tk) {
        const v = Math.floor(Sim.pctOf(bal("spot", "USDT") * ui.lev / tk.price, ui.fpct) * 0.999999 * 1e6) / 1e6;
        ui.fqty = v ? clean(v) : "";
        $("fqty").value = ui.fqty;
      }
      updateFutCalc();
    }
    if (id === "fqty") { ui.fqty = el.value; ui.fpct = 0; $("fpct").value = 0; paintSlider($("fpct")); updateFutCalc(); }
    if (id === "fstop") { ui.fstop = el.value; updateFutCalc(); }
    if (id === "dep-amt" || id === "cv-amt" || id === "tf-amt") updateForm();
    if (id === "ai-text") gate("ai-send", !!el.value.trim());
    if (el.dataset.set && el.type === "checkbox") {
      S.update((st) => { st.settings[el.dataset.set] = el.checked; });
      if (el.dataset.set === "privacyHide") ui.hideBal = false;
      applyTheme();
    }
  });
  view.addEventListener("change", (e) => {
    const el = e.target;
    if (el.id === "pair") { setAsset(el.value); render(); }
    if (el.id === "otype") { ui.orderType = el.value; render(); }
    if (/^(dep|cv|tf)-/.test(el.id)) updateForm();
    if (el.dataset.set && el.tagName === "SELECT") {
      S.update((st) => { st.settings[el.dataset.set] = el.value; });
      applyTheme();
      render();
    }
  });
  view.addEventListener("keydown", (e) => { if (e.key === "Enter" && e.target.id === "ai-text") sendAI(e.target.value); });

  function sendAI(text) {
    text = String(text || "").trim();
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
    const m = $("msgs");
    if (m) Array.from(m.children).slice(-2).forEach((n) => n.classList.add("new"));
  }

  nav.addEventListener("click", (e) => {
    const b = e.target.closest("[data-go]");
    if (b) { ui.stack = []; ui.q = ""; go(b.dataset.go, false); }
  });

  /* ---------- Sheet events ---------- */
  modal.addEventListener("click", (e) => {
    if (e.target === modal) return closeSheet();
    const b = e.target.closest("button");
    if (!b) return;
    const d = b.dataset;
    if (d.modal === "cancel") return closeSheet();
    if (d.modal === "ok") { const fn = modal._ok; closeSheet(); if (fn) fn(); return; }
    if (d.choose) { closeSheet(); return choose(d.for, d.choose); }
    if (d.asort) { closeSheet(); ui.assetSort = d.asort; return render(); }
    if (d.go) { closeSheet(); if (d.go === "home") { ui.stack = []; return go("home", false); } return go(d.go); }
  });
  modal.addEventListener("input", (e) => { if (e.target.id === "pick-q") $("pick-list").innerHTML = pickRows(modal._pick, e.target.value); });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && modal.classList.contains("show")) closeSheet(); });

  let pull = null;
  const pullStart = (y, target) => {
    if (target.closest("input")) return;
    if (sheet.contains(target) && sheet.scrollTop > 0) return;
    pull = { y, dy: 0, t: Date.now(), on: false };
  };
  const pullMove = (y, e) => {
    if (!pull) return;
    pull.dy = y - pull.y;
    if (!pull.on && pull.dy < -4) { pull = null; return; }
    if (!pull.on && pull.dy > 6) { pull.on = true; panel.classList.add("drag"); }
    if (pull.on) { if (e.cancelable) e.preventDefault(); panel.style.transform = `translateY(${Math.max(0, pull.dy)}px)`; }
  };
  const pullEnd = () => {
    if (!pull) return;
    const p = pull; pull = null;
    if (!p.on) return;
    panel.classList.remove("drag");
    if (p.dy > Math.min(120, panel.offsetHeight * 0.3) || (p.dy > 40 && p.dy / (Date.now() - p.t) > 0.6)) closeSheet();
    else panel.style.transform = "";
  };
  panel.addEventListener("touchstart", (e) => pullStart(e.touches[0].clientY, e.target), { passive: true });
  panel.addEventListener("touchmove", (e) => pullMove(e.touches[0].clientY, e), { passive: false });
  panel.addEventListener("touchend", pullEnd);
  panel.addEventListener("touchcancel", pullEnd);
  const grab = $("grab");
  grab.addEventListener("mousedown", (e) => pullStart(e.clientY, e.target));
  window.addEventListener("mousemove", (e) => { if (pull) pullMove(e.clientY, e); });
  window.addEventListener("mouseup", pullEnd);

  /* ---------- Carousels: touch uses native scroll; mouse can drag ---------- */
  let swipe = null, swallow = false;
  view.addEventListener("pointerdown", (e) => {
    const c = e.target.closest(".carousel, .tabs, .chips");
    if (c && e.pointerType === "mouse") swipe = { c, x: e.clientX, l: c.scrollLeft, on: false };
  });
  window.addEventListener("pointermove", (e) => {
    if (!swipe) return;
    const dx = e.clientX - swipe.x;
    if (!swipe.on && Math.abs(dx) > 6) { swipe.on = true; swipe.c.classList.add("dragging"); }
    if (swipe.on) swipe.c.scrollLeft = swipe.l - dx;
  });
  window.addEventListener("pointerup", () => {
    if (!swipe) return;
    if (swipe.on) { swipe.c.classList.remove("dragging"); swallow = true; setTimeout(() => { swallow = false; }, 0); }
    swipe = null;
  });
  view.addEventListener("click", (e) => { if (swallow) { e.stopPropagation(); e.preventDefault(); } }, true);
  view.addEventListener("scroll", (e) => { if (e.target.id === "home-car") syncCar(); }, true);

  /* ---------- Equity chart scrubbing ---------- */
  const scrub = (e) => {
    const w = e.target.closest && e.target.closest("#eqc");
    const c = $("eq-spark");
    if (!w || !c || !c._pts || !c._vals.length) return;
    const r = c.getBoundingClientRect();
    const i = Math.max(0, Math.min(c._vals.length - 1, Math.round((e.clientX - r.left) / r.width * (c._vals.length - 1))));
    c._scrub = true;
    w.classList.add("scrub");
    w.style.setProperty("--x", c._pts[i][0] + "px");
    w.style.setProperty("--y", c._pts[i][1] + "px");
    eqCaption(i);
  };
  const unscrub = () => {
    const c = $("eq-spark");
    if (c && c._scrub) { c._scrub = false; $("eqc").classList.remove("scrub"); eqCaption(); }
  };
  view.addEventListener("pointerdown", scrub);
  view.addEventListener("pointermove", scrub);
  window.addEventListener("pointerup", unscrub);
  window.addEventListener("pointercancel", unscrub);
  view.addEventListener("pointerout", (e) => { if (e.pointerType === "mouse" && e.target.closest("#eqc")) unscrub(); });

  /* ---------- Floating assistant ---------- */
  fab.innerHTML = `<i class="fab-halo"></i><span class="fab-in">${I.orb}</span>`;
  let fabMoved = false, drag = null, tuckT;
  fab.addEventListener("click", () => {
    if (fabMoved) { fabMoved = false; return; }
    fab.classList.add("burst");
    setTimeout(() => fab.classList.remove("burst"), 400);
    go("ai");
  });
  fab.addEventListener("pointerdown", (e) => { fabMoved = false; drag = { x: e.clientX, y: e.clientY, l: fab.offsetLeft, t: fab.offsetTop }; fab.setPointerCapture(e.pointerId); });
  fab.addEventListener("pointermove", (e) => {
    if (!drag) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (!fabMoved && Math.abs(dx) + Math.abs(dy) < 6) return;
    fabMoved = true;
    fab.classList.add("drag");
    fab.style.left = Math.max(0, Math.min(app.clientWidth - fab.offsetWidth, drag.l + dx)) + "px";
    fab.style.top = Math.max(80, Math.min(app.clientHeight - 130, drag.t + dy)) + "px";
    fab.style.right = "auto";
    fab.style.bottom = "auto";
  });
  const dropFab = () => {
    if (!drag) return;
    drag = null;
    if (!fabMoved) return;
    fab.classList.remove("drag");
    const left = fab.offsetLeft + fab.offsetWidth / 2 < app.clientWidth / 2;
    fab.classList.toggle("left", left);
    fab.style.left = (left ? 0 : app.clientWidth - fab.offsetWidth) + "px";
  };
  fab.addEventListener("pointerup", dropFab);
  fab.addEventListener("pointercancel", dropFab);
  view.addEventListener("scroll", () => {
    if (view.scrollLeft) view.scrollLeft = 0;
    fab.classList.add("tuck");
    clearTimeout(tuckT);
    tuckT = setTimeout(() => fab.classList.remove("tuck"), 700);
  }, { passive: true });

  /* ---------- Market loop ---------- */
  let seen = M.status();
  M.on(() => {
    schedulePaint();
    settleMarket();
    const now = M.status();
    if (now !== seen) {
      seen = now;
      if (now === "ready" || now === "error") {
        const active = document.activeElement;
        if (active && view.contains(active) && active.matches("input, textarea")) { refreshList(); paintLive(); updateForm(); }
        else render();
      }
    }
    if (ui._candles && ui._candles.length) {
      const tk = M.get(ui._cpair);
      const last = ui._candles[ui._candles.length - 1];
      if (tk && last && last.close !== tk.price) {
        last.close = tk.price;
        last.high = Math.max(last.high, tk.price);
        last.low = Math.min(last.low, tk.price);
        C.updateLast(ui._cid, last);
      }
    }
  });
  setInterval(() => { if (!document.hidden) renderBook(); }, 5000);

  setInterval(() => {
    if (ui.route !== "home" || ui.q) return;
    const box = $("trends");
    if (!box || !ranked().length) return;
    ui.trendAt = (ui.trendAt + 1) % 5;
    box.innerHTML = trendHint();
    if (!reduced) box.animate([{ opacity: 0, transform: "translateY(8px)" }, { opacity: 1, transform: "none" }], { duration: 300, easing: "ease-out" });
  }, 4000);

  setInterval(() => {
    const eq = equityUsd();
    if (!eq) return;
    S.update((st) => {
      st.equity.push(Number(eq.toFixed(2)));
      if (st.equity.length > 40) st.equity.shift();
    });
    if (ui.eqRange === "sesion") paintEquity();
  }, 15000);

  matchMedia("(prefers-color-scheme: light)").addEventListener("change", () => { if (settings().theme === "system") render(); });
  const relayout = () => { view.querySelectorAll("[data-ind]").forEach((n) => placeInd(n, false)); paintSparks(); syncCar(); };
  window.addEventListener("resize", relayout);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(relayout);

  M.start();
  applyTheme();
  render();
})();
