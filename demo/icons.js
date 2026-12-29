(function (root) {
  const P = {
    back: '<path d="M15 5l-7 7 7 7"/>',
    next: '<path d="M9 5l7 7-7 7"/>',
    down: '<path d="M6 9l6 6 6-6"/>',
    up: '<path d="M6 15l6-6 6 6"/>',
    close: '<path d="M6 6l12 12M18 6L6 18"/>',
    check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    minus: '<path d="M5 12h14"/>',
    search: '<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4 4"/>',
    bell: '<path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15z"/><path d="M10 20.5a2.2 2.2 0 0 0 4 0"/>',
    settings: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2.2"/><circle cx="9" cy="17" r="2.2"/>',
    eye: '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="2.8"/>',
    eyeOff: '<path d="M4 4l16 16M9.8 6A9.6 9.6 0 0 1 12 5.5c6 0 9.5 6.5 9.5 6.5a16 16 0 0 1-2.8 3.6M6.3 7.6A16 16 0 0 0 2.5 12S6 18.5 12 18.5c1.6 0 3-.4 4.2-1.1"/>',
    home: '<path d="M4 10.5L12 4l8 6.5V19a1 1 0 0 1-1 1h-4.5v-5.5h-5V20H5a1 1 0 0 1-1-1z"/>',
    markets: '<path d="M4 4v16h16"/><path d="M7.5 15l3.5-4.5 3 2.5 5-6"/>',
    trading: '<path d="M5 8.5h13l-3.5-3.5M19 15.5H6l3.5 3.5"/>',
    futures: '<path d="M7 3.5v3M7 16v4.5M17 3.5v6M17 17.5v3"/><rect x="4.5" y="6.5" width="5" height="9.5" rx="1.2"/><rect x="14.5" y="9.5" width="5" height="8" rx="1.2"/>',
    assets: '<path d="M4 7.5A2.5 2.5 0 0 1 6.5 5H18v3"/><rect x="4" y="8" width="16" height="11" rx="2.5"/><path d="M16 13.5h.01" stroke-width="2.6"/>',
    deposit: '<path d="M12 4v11M7.5 10.5L12 15l4.5-4.5M5 19.5h14"/>',
    transfer: '<path d="M4 8h15l-3.5-3.5M20 16H5l3.5 3.5"/>',
    convert: '<path d="M19.5 12a7.5 7.5 0 0 1-13 5.1M4.5 12a7.5 7.5 0 0 1 13-5.1"/><path d="M17.8 3.5v3.6h-3.6M6.2 20.5v-3.6h3.6"/>',
    swapv: '<path d="M8 20V5L4.5 8.5M16 4v15l3.5-3.5"/>',
    earn: '<path d="M12 20v-8"/><path d="M12 13c0-4 2.5-7 7-7 0 4.5-3 7-7 7zM12 15c0-3-2-5-6-5 0 3.5 2.5 5 6 5z"/>',
    history: '<path d="M4.5 12a7.5 7.5 0 1 0 2.2-5.3L4.5 9"/><path d="M4.5 4.5V9H9M12 8v4.5l3 1.8"/>',
    layers: '<path d="M12 4l8.5 4.5L12 13 3.5 8.5z"/><path d="M3.5 12.5L12 17l8.5-4.5M3.5 16.5L12 21l8.5-4.5"/>',
    star: '<path d="M12 3.8l2.5 5.1 5.6.8-4 4 1 5.6-5.1-2.7-5.1 2.7 1-5.6-4-4 5.6-.8z"/>',
    flame: '<path d="M12 3.5c.5 3.5 5.5 5.5 5.5 11a5.5 5.5 0 0 1-11 0c0-2.5 1.5-4 2.5-5 .3 1.8 1 2.7 2 3 .5-3 0-6 1-9z"/>',
    sort: '<path d="M8 5v14M4.5 15.5L8 19l3.5-3.5M16 19V5M12.5 8.5L16 5l3.5 3.5"/>',
    line: '<path d="M3.5 16.5l5-6 4 3.5 8-8"/>',
    pct: '<path d="M18 6L6 18"/><circle cx="7.5" cy="7.5" r="2.3"/><circle cx="16.5" cy="16.5" r="2.3"/>',
    info: '<circle cx="12" cy="12" r="8.5"/><path d="M12 11v5.5M12 7.8v.01"/>',
    alert: '<path d="M12 4l9 15.5H3z"/><path d="M12 10v4.5M12 17v.01"/>',
    shield: '<path d="M12 3.5l7 2.8v5.2c0 4.3-2.8 7.4-7 9-4.2-1.6-7-4.7-7-9V6.3z"/><path d="M9 12l2.2 2.2L15.2 10"/>',
    user: '<circle cx="12" cy="8.5" r="3.8"/><path d="M4.5 20c.8-3.8 3.8-5.5 7.5-5.5s6.7 1.7 7.5 5.5"/>',
    gift: '<rect x="4" y="9" width="16" height="4" rx="1"/><path d="M5.5 13v7h13v-7M12 9v11M12 9C10 5 6.5 5.5 7 7.5 7.3 8.8 9.5 9 12 9zm0 0c2-4 5.5-3.5 5-1.5-.3 1.3-2.5 1.5-5 1.5z"/>',
    clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
    globe: '<circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c2.5 2.5 3.5 5.5 3.5 8.5s-1 6-3.5 8.5c-2.5-2.5-3.5-5.5-3.5-8.5s1-6 3.5-8.5z"/>',
    coin: '<circle cx="12" cy="12" r="8.5"/><path d="M14.5 9.2c-.5-.8-1.4-1.2-2.5-1.2-1.5 0-2.5.8-2.5 2s1 1.7 2.5 2 2.5.8 2.5 2-1 2-2.5 2c-1.2 0-2.1-.5-2.6-1.3M12 6.5V8m0 8v1.5"/>',
    moon: '<path d="M19.5 14.5A8 8 0 0 1 9.5 4.5a8 8 0 1 0 10 10z"/>',
    palette: '<path d="M12 3.5a8.5 8.5 0 0 0 0 17c1.5 0 2-1 1.5-2.2-.6-1.4.2-2.8 1.8-2.8H17a3.5 3.5 0 0 0 3.5-3.5c0-4.7-3.8-8.5-8.5-8.5z"/><path d="M8 11h.01M11 7.5h.01M15.5 8.5h.01" stroke-width="2.4"/>',
    hash: '<path d="M9.5 4l-2 16M16.5 4l-2 16M4.5 9h15M4 15h15"/>',
    lock: '<rect x="5" y="10.5" width="14" height="9.5" rx="2"/><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5"/>',
    spark: '<path d="M12 3.5l1.9 5.6 5.6 1.9-5.6 1.9L12 18.5l-1.9-5.6L4.5 11l5.6-1.9z"/><path d="M18.5 16.5v4M16.5 18.5h4"/>',
    mic: '<rect x="9" y="3.5" width="6" height="11" rx="3"/><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v2.5"/>',
    send: '<path d="M12 19V5M6 11l6-6 6 6"/>',
    edit: '<path d="M4.5 19.5l1-4L16 5a2.1 2.1 0 0 1 3 3L8.5 18.5z"/><path d="M14 7l3 3"/>',
    reset: '<path d="M4.5 12a7.5 7.5 0 1 0 2.2-5.3L4.5 9"/><path d="M4.5 4.5V9H9"/>',
    empty: '<path d="M4 13l2.5-7.5h11L20 13v5.5H4z"/><path d="M4 13h4.5l1.5 2.5h4l1.5-2.5H20"/>',
    people: '<circle cx="9" cy="8.5" r="3.3"/><path d="M3 19.5c.6-3.3 3-5 6-5s5.4 1.7 6 5M15.5 5.5a3.3 3.3 0 0 1 0 6.2M17.5 14.8c2 .6 3.1 2.2 3.5 4.7"/>',
    more: '<path d="M6 12h.01M12 12h.01M18 12h.01" stroke-width="2.8"/>',
    filter: '<path d="M4 6h16l-6 7v6l-4-2v-4z"/>',
    chat: '<path d="M4.5 6.5a2 2 0 0 1 2-2h11a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H10l-5.5 3.5z"/>',
    book: '<path d="M5 4.5h10.5A3.5 3.5 0 0 1 19 8v11.5H8.5A3.5 3.5 0 0 1 5 16z"/><path d="M5 16a3 3 0 0 1 3-3h11"/>',
    calc: '<rect x="5" y="3.5" width="14" height="17" rx="2.5"/><path d="M8.5 8h7M9 12.5h.01M12 12.5h.01M15 12.5h.01M9 16.5h.01M12 16.5h.01M15 16.5h.01" stroke-width="2"/>',
    trendUp: '<path d="M4 17l6-6 4 4 6-7M15 8h5v5"/>',
    trendDown: '<path d="M4 7l6 6 4-4 6 7M15 16h5v-5"/>',
    wallet: '<path d="M12 3l7.8 4.5v9L12 21l-7.8-4.5v-9z"/><circle cx="12" cy="12" r="3"/>'
  };

  function icon(name, cls) {
    return '<svg class="ic' + (cls ? " " + cls : "") + '" viewBox="0 0 24 24" aria-hidden="true">' + (P[name] || P.info) + "</svg>";
  }

  const logo = '<svg class="logo" viewBox="0 0 32 32" aria-hidden="true"><rect width="32" height="32" rx="10" fill="var(--accent)"/><path d="M10 22V13a3 3 0 0 1 5.4-1.8l1.2 1.6M22 10v9a3 3 0 0 1-5.4 1.8l-1.2-1.6" fill="none" stroke="var(--accent-ink)" stroke-width="3" stroke-linecap="round"/><circle cx="16" cy="16" r="1.8" fill="var(--accent-ink)"/></svg>';

  const orb = '<svg class="orb" viewBox="0 0 40 40" aria-hidden="true"><circle class="orb-ring" cx="20" cy="20" r="17" fill="none" stroke="currentColor" stroke-width="1.6" stroke-dasharray="26 10 8 10" stroke-linecap="round"/><g class="orb-core"><path d="M20 10.5l2.4 7.1 7.1 2.4-7.1 2.4-2.4 7.1-2.4-7.1-7.1-2.4 7.1-2.4z" fill="currentColor"/></g></svg>';

  // Original duotone illustrations for the home tools.
  const A = {
    deposit: '<rect x="8" y="26" width="48" height="28" rx="8" fill="var(--art-2)"/><rect x="16" y="34" width="18" height="4" rx="2" fill="var(--art-3)"/><circle cx="42" cy="22" r="13" fill="var(--accent)"/><path d="M42 15v13m-5-5l5 5 5-5" fill="none" stroke="var(--accent-ink)" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>',
    p2p: '<circle cx="20" cy="22" r="9" fill="var(--accent)"/><path d="M5 50c1-10 7-15 15-15s14 5 15 15z" fill="var(--accent)" opacity=".75"/><circle cx="44" cy="26" r="8" fill="var(--art-3)"/><path d="M32 52c1-9 5-14 12-14s11 5 12 14z" fill="var(--art-2)"/><path d="M30 10h14l-4-4m4 4l-4 4" fill="none" stroke="var(--art-3)" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>',
    convert: '<path d="M14 28a18 18 0 0 1 31-10M50 36a18 18 0 0 1-31 10" fill="none" stroke="var(--art-3)" stroke-width="3.5" stroke-linecap="round"/><path d="M46 10v9h-9M18 54v-9h9" fill="none" stroke="var(--art-3)" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/><circle cx="26" cy="30" r="9" fill="var(--art-2)"/><circle cx="37" cy="35" r="10" fill="var(--accent)"/><circle cx="37" cy="35" r="4" fill="var(--accent-ink)" opacity=".5"/>',
    track: '<rect x="8" y="12" width="48" height="40" rx="8" fill="var(--art-2)"/><rect x="16" y="34" width="7" height="11" rx="2" fill="var(--art-3)"/><rect x="28.5" y="27" width="7" height="18" rx="2" fill="var(--art-3)"/><rect x="41" y="20" width="7" height="25" rx="2" fill="var(--accent)"/>',
    wallet: '<path d="M32 6l22 12.5v27L32 58 10 45.5v-27z" fill="var(--art-2)"/><path d="M32 18l12 7v14l-12 7-12-7V25z" fill="var(--accent)"/><circle cx="32" cy="32" r="5" fill="var(--accent-ink)" opacity=".6"/><circle cx="54" cy="18.5" r="4" fill="var(--art-3)"/><circle cx="10" cy="45.5" r="4" fill="var(--art-3)"/>',
    earn: '<ellipse cx="26" cy="50" rx="17" ry="6" fill="var(--art-2)"/><path d="M9 42v8c0 3.3 7.6 6 17 6s17-2.7 17-6v-8z" fill="var(--art-2)"/><ellipse cx="26" cy="42" rx="17" ry="6" fill="var(--art-3)"/><path d="M38 40V24" stroke="var(--accent)" stroke-width="3.5" stroke-linecap="round"/><path d="M38 28c0-10 6-17 18-17 0 11-7 17-18 17z" fill="var(--accent)"/><path d="M38 32c0-7-5-11-13-11 0 7 5 11 13 11z" fill="var(--accent)" opacity=".6"/>',
    futures: '<rect x="8" y="10" width="48" height="44" rx="8" fill="var(--art-2)"/><path d="M20 18v28M32 22v24M44 16v26" stroke="var(--art-3)" stroke-width="2.5" stroke-linecap="round"/><rect x="16" y="28" width="8" height="12" rx="2" fill="var(--art-3)"/><rect x="28" y="27" width="8" height="13" rx="2" fill="var(--accent)" opacity=".7"/><rect x="40" y="21" width="8" height="14" rx="2" fill="var(--accent)"/>',
    ai: '<rect x="10" y="14" width="44" height="34" rx="12" fill="var(--art-2)"/><path d="M20 46v10l11-10z" fill="var(--art-2)"/><path d="M32 20l3 8 8 3-8 3-3 8-3-8-8-3 8-3z" fill="var(--accent)"/><circle cx="50" cy="14" r="5" fill="var(--art-3)"/>',
    transfer: '<rect x="8" y="10" width="26" height="20" rx="6" fill="var(--art-2)"/><rect x="30" y="34" width="26" height="20" rx="6" fill="var(--accent)"/><path d="M40 18h6a4 4 0 0 1 4 4v6m-5-4l5 5 5-5M24 46h-6a4 4 0 0 1-4-4v-6m-5 4l5-5 5 5" fill="none" stroke="var(--art-3)" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>',
    gift: '<rect x="12" y="28" width="40" height="26" rx="6" fill="var(--art-2)"/><rect x="8" y="20" width="48" height="12" rx="4" fill="var(--art-3)"/><rect x="28" y="20" width="8" height="34" fill="var(--accent)"/><path d="M32 20c-4-10-14-11-14-5 0 4 7 5 14 5zm0 0c4-10 14-11 14-5 0 4-7 5-14 5z" fill="var(--accent)"/>',
    hero: '<g fill="none" stroke="var(--accent)" stroke-width="1.4"><path d="M60 8l44 25v50l-44 25-44-25V33z" opacity=".5"/><path d="M60 26l28 16v32l-28 16-28-16V42z" opacity=".8"/></g><path d="M60 42l14 8v16l-14 8-14-8V50z" fill="var(--accent)"/><g fill="var(--art-3)"><circle cx="60" cy="8" r="4"/><circle cx="104" cy="83" r="4"/><circle cx="16" cy="83" r="4"/></g>'
  };
  function art(name) {
    const vb = name === "hero" ? "0 0 120 116" : "0 0 64 64";
    return '<svg class="ill" viewBox="' + vb + '" aria-hidden="true">' + A[name] + "</svg>";
  }

  // Neutral monogram badges; no third-party logos.
  const COINS = {
    BTC: ["#e8892b", "₿"], ETH: ["#6b7fe0", "Ξ"], BNB: ["#c9a227", "B"], SOL: ["#8a5cf0", "S"],
    XRP: ["#5d6b7e", "X"], ADA: ["#3461c9", "A"], DOGE: ["#b89a3a", "Ð"], TRX: ["#d64550", "T"],
    HOME: ["#2f9e8f", "H"], PEPE: ["#4f9a45", "P"], USDC: ["#2f73c9", "$"], AVAX: ["#d9534f", "A"],
    LINK: ["#3a5fd6", "L"], DOT: ["#d23c86", "D"], USDT: ["#26a17b", "₮"], COP: ["#7a6a2e", "$"]
  };
  function coin(sym, cls) {
    const c = COINS[sym] || ["#5d6b7e", String(sym).slice(0, 1)];
    return '<span class="coin' + (cls ? " " + cls : "") + '" style="--c:' + c[0] + '" aria-hidden="true">' + c[1] + "</span>";
  }

  root.NovaxIcons = { icon, art, coin, logo, orb };
})(window);
