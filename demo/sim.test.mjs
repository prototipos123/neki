import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const sim = createRequire(import.meta.url)("./sim.js");

test("compra de mercado descuenta comisión y no deja saldo negativo", () => {
  const result = sim.marketOrder({
    side: "buy",
    qty: 0.01,
    price: 50000,
    quoteBal: { free: 1000 },
    baseBal: { free: 0 }
  });
  assert.equal(result.ok, true);
  assert.equal(result.notional, 500);
  assert.equal(result.fee, 0.5);
  assert.equal(result.quote.free, 499.5);
  assert.equal(result.base.free, 0.01);
  assert.equal(result.label, "SIMULACIÓN");
});

test("rechaza una compra sin saldo virtual", () => {
  const result = sim.marketOrder({
    side: "buy",
    qty: 1,
    price: 50000,
    quoteBal: { free: 10 },
    baseBal: { free: 0 }
  });
  assert.equal(result.ok, false);
});

test("venta de mercado acredita el neto", () => {
  const result = sim.marketOrder({
    side: "sell",
    qty: 0.02,
    price: 1000,
    quoteBal: { free: 0 },
    baseBal: { free: 0.05 }
  });
  assert.equal(result.ok, true);
  assert.equal(result.proceeds, 19.98);
  assert.equal(result.base.free, 0.03);
});

test("transferencia virtual valida cantidad y cuentas", () => {
  const bad = sim.transfer({ amount: 0, fromFree: 10, toFree: 0, fromAccount: "spot", toAccount: "funding" });
  assert.equal(bad.ok, false);
  const ok = sim.transfer({ amount: 4, fromFree: 10, toFree: 1, fromAccount: "spot", toAccount: "funding" });
  assert.equal(ok.fromFree, 6);
  assert.equal(ok.toFree, 5);
  assert.match(ok.note, /virtual/i);
});

test("conversión y margen usan el mismo redondeo", () => {
  const conv = sim.convert({ amount: 100, rate: 0.00002, fromFree: 150 });
  assert.equal(conv.ok, true);
  assert.equal(conv.received, 0.001998);
  const fut = sim.futuresQuote({ side: "long", price: 100, qty: 2, leverage: 10, stop: 95 });
  assert.equal(fut.margin, 20);
  assert.equal(fut.risk, 10);
  assert.ok(fut.liquidation < 100);
});

test("earn estima APR simple y APY compuesto como escenario simulado", () => {
  const earn = sim.earnEstimate({ principal: 1000, apr: 5, days: 365 });
  assert.equal(earn.simple, 50);
  assert.ok(earn.apy > 5);
  assert.equal(earn.source, "escenario educativo simulado");
});

test("una orden límite reserva el nocional y solo cruza con el precio público", () => {
  const order = sim.limitOrder({ side: "buy", qty: 1, price: 100, quoteFree: 200, baseFree: 0 });
  assert.equal(order.ok, true);
  assert.equal(order.reserveQuote, 100.1);
  assert.equal(sim.limitCrossed(order, 101), false);
  assert.equal(sim.limitCrossed(order, 99), true);
  assert.equal(sim.futuresPnl({ side: "long", entry: 100, price: 110, qty: 2 }), 20);
  assert.equal(sim.futuresPnl({ side: "short", entry: 100, price: 110, qty: 2 }), -20);
});

test("el deslizador porcentual no supera el saldo", () => {
  assert.equal(sim.pctOf(200, 25), 50);
  assert.equal(sim.pctOf(200, 150), 200);
});
