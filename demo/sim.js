(function (root) {
  const FEE = 0.001;

  function num(value) {
    const n = Number(value);
    return Number.isFinite(n) ? n : NaN;
  }

  function round(value, digits) {
    const f = 10 ** digits;
    return Math.round((value + Number.EPSILON) * f) / f;
  }

  function marketOrder(input) {
    const side = input.side;
    const price = num(input.price);
    const qty = num(input.qty);
    const feeRate = input.feeRate == null ? FEE : num(input.feeRate);
    if (!(price > 0) || !(qty > 0) || (side !== "buy" && side !== "sell")) {
      return { ok: false, error: "Cantidad o precio inválido" };
    }
    const notional = round(qty * price, 8);
    const fee = round(notional * feeRate, 8);
    const quote = { ...(input.quoteBal || {}) };
    const base = { ...(input.baseBal || {}) };
    if (side === "buy") {
      const cost = round(notional + fee, 8);
      if ((quote.free || 0) + 1e-12 < cost) return { ok: false, error: "Saldo virtual insuficiente" };
      quote.free = round((quote.free || 0) - cost, 8);
      base.free = round((base.free || 0) + qty, 8);
      return { ok: true, side, qty, price, notional, fee, cost, quote, base, label: "SIMULACIÓN" };
    }
    if ((base.free || 0) + 1e-12 < qty) return { ok: false, error: "Saldo virtual insuficiente" };
    const proceeds = round(notional - fee, 8);
    base.free = round((base.free || 0) - qty, 8);
    quote.free = round((quote.free || 0) + proceeds, 8);
    return { ok: true, side, qty, price, notional, fee, proceeds, quote, base, label: "SIMULACIÓN" };
  }

  function limitOrder(input) {
    const side = input.side;
    const price = num(input.price);
    const qty = num(input.qty);
    if (!(price > 0) || !(qty > 0) || (side !== "buy" && side !== "sell")) {
      return { ok: false, error: "Cantidad o precio inválido" };
    }
    const notional = round(qty * price, 8);
    const fee = round(notional * FEE, 8);
    if (side === "buy" && (input.quoteFree || 0) + 1e-12 < notional + fee) {
      return { ok: false, error: "Saldo virtual insuficiente" };
    }
    if (side === "sell" && (input.baseFree || 0) + 1e-12 < qty) {
      return { ok: false, error: "Saldo virtual insuficiente" };
    }
    return {
      ok: true,
      status: "abierta-demo",
      side,
      price,
      qty,
      notional,
      fee,
      reserveQuote: side === "buy" ? round(notional + fee, 8) : 0,
      reserveBase: side === "sell" ? qty : 0,
      label: "SIMULACIÓN"
    };
  }

  function limitCrossed(order, marketPrice) {
    const price = num(marketPrice);
    if (!order || !(price > 0)) return false;
    if (order.side === "buy") return price <= num(order.price);
    if (order.side === "sell") return price >= num(order.price);
    return false;
  }

  function futuresPnl(input) {
    const entry = num(input.entry);
    const price = num(input.price);
    const qty = num(input.qty);
    if (!(entry > 0) || !(price > 0) || !(qty > 0)) return 0;
    const dir = input.side === "short" ? -1 : 1;
    return round((price - entry) * qty * dir, 8);
  }

  function transfer(input) {
    const amount = num(input.amount);
    const from = num(input.fromFree);
    if (!(amount > 0)) return { ok: false, error: "Cantidad inválida" };
    if (from + 1e-12 < amount) return { ok: false, error: "Saldo virtual insuficiente" };
    if (input.fromAccount === input.toAccount) return { ok: false, error: "Elige cuentas distintas" };
    return {
      ok: true,
      amount: round(amount, 8),
      fromFree: round(from - amount, 8),
      toFree: round(num(input.toFree || 0) + amount, 8),
      label: "SIMULACIÓN",
      note: "Movimiento virtual. No es un pago real."
    };
  }

  function convert(input) {
    const amount = num(input.amount);
    const rate = num(input.rate);
    if (!(amount > 0) || !(rate > 0)) return { ok: false, error: "Cantidad o tasa inválida" };
    if ((input.fromFree || 0) + 1e-12 < amount) return { ok: false, error: "Saldo virtual insuficiente" };
    const gross = round(amount * rate, 8);
    const fee = round(gross * FEE, 8);
    return {
      ok: true,
      amount,
      rate,
      received: round(gross - fee, 8),
      fee,
      fromFree: round(input.fromFree - amount, 8),
      label: "SIMULACIÓN"
    };
  }

  function futuresQuote(input) {
    const price = num(input.price);
    const qty = num(input.qty);
    const leverage = num(input.leverage);
    const side = input.side;
    if (!(price > 0) || !(qty > 0) || !(leverage >= 1) || (side !== "long" && side !== "short")) {
      return { ok: false, error: "Datos de margen inválidos" };
    }
    const notional = round(qty * price, 8);
    const margin = round(notional / leverage, 8);
    const maintRate = 0.005;
    const liq = side === "long"
      ? round(price * (1 - 1 / leverage + maintRate), 8)
      : round(price * (1 + 1 / leverage - maintRate), 8);
    const stop = num(input.stop);
    let risk = null;
    if (stop > 0) {
      const dist = side === "long" ? price - stop : stop - price;
      risk = round(Math.max(0, dist) * qty, 8);
    }
    return {
      ok: true,
      notional,
      margin,
      leverage,
      liquidation: liq,
      risk,
      maintRate,
      label: "SIMULACIÓN EDUCATIVA"
    };
  }

  function earnEstimate(input) {
    const principal = num(input.principal);
    const apr = num(input.apr);
    const days = num(input.days);
    if (!(principal > 0) || !(apr >= 0) || !(days > 0)) return { ok: false, error: "Datos de rendimiento inválidos" };
    const simple = round(principal * (apr / 100) * (days / 365), 8);
    const apy = round((Math.pow(1 + apr / 100 / 365, 365) - 1) * 100, 4);
    const compounded = round(principal * (Math.pow(1 + apr / 100 / 365, days) - 1), 8);
    return { ok: true, principal, apr, apy, days, simple, compounded, source: "escenario educativo simulado" };
  }

  function pctOf(free, pct) {
    const p = Math.min(100, Math.max(0, num(pct)));
    return round((num(free) || 0) * (p / 100), 8);
  }

  const api = { FEE, marketOrder, limitOrder, limitCrossed, futuresPnl, transfer, convert, futuresQuote, earnEstimate, pctOf, round };
  root.NovaxSim = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
