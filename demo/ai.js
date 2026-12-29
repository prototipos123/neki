(function (root) {
  function answer(text, ctx) {
    const q = String(text || "").trim().toLowerCase();
    if (!q) return "Escribe una pregunta sobre precios públicos, gráficas o conceptos. No ejecuto operaciones.";
    const market = root.NovaxMarket;
    const hit = market.ASSETS.find((a) => q.includes(a.symbol.toLowerCase()) || q.includes(a.name.toLowerCase()));
    if (hit) {
      const t = market.get(hit.pair);
      if (!t) return hit.name + " todavía no tiene un precio público cargado.";
      return hit.name + " (" + hit.symbol + ") cotiza " + t.price + " USDT según el ticker público. Variación 24 h: " + t.change.toFixed(2) + "%. Máximo " + t.high + ", mínimo " + t.low + ". Es información de mercado, no una recomendación ni una orden.";
    }
    if (q.includes("deposit")) return "En esta demo, Añadir fondos acredita un saldo virtual en la cuenta que elijas. No mueve dinero real ni genera un comprobante bancario.";
    if (q.includes("p2p")) return "El módulo P2P es informativo: muestra ofertas de ejemplo para explicar el flujo. No hay contraparte real ni pago.";
    if (q.includes("apalanc") || q.includes("liquid")) return "El margen virtual es nocional / apalancamiento. La liquidación educativa estima el precio donde el margen ya no cubre el mantenimiento. Una posición simulada no es una posición financiera real.";
    if (q.includes("apr") || q.includes("apy") || q.includes("earn")) return "APR es la tasa anual simple. APY incluye capitalización. Las tasas de Earn en esta app son escenarios educativos simulados, no una oferta de rendimiento.";
    if (q.includes("vela") || q.includes("gráfic") || q.includes("grafica")) {
      if (!ctx.settings.aiCharts) return "El análisis de gráficas está desactivado en Ajustes.";
      const selected = market.asset(ctx.selectedAsset || "BTC");
      const tick = selected && market.get(selected.pair);
      const move = tick ? (" " + selected.symbol + " marca " + tick.price + " USDT, con máximo " + tick.high + " y mínimo " + tick.low + " en 24 h.") : "";
      return "Una vela resume apertura, máximo, mínimo y cierre del intervalo elegido. El volumen va debajo. Toca un punto para ver esos valores." + move + " Cambiar el intervalo conserva el activo. Esto es lectura educativa, no una señal para operar.";
    }
    if (q.includes("comision") || q.includes("comisión")) return "La comisión de la simulación es 0,10% del nocional. En una compra se suma al costo; en una venta se resta del ingreso. No se cobra en una cuenta real.";
    if (q.includes("favorit")) return "Los favoritos se guardan en este dispositivo y filtran mercados y la billetera informativa.";
    if (q.includes("compr") || q.includes("vend") || q.includes("orden")) return "Puedo explicar el cálculo, pero no ejecuto órdenes. Una operación demo solo ocurre si la confirmas en Trading. Comisión simulada: 0,10%.";
    if (q.includes("saldo") || q.includes("patrimonio")) {
      return "El patrimonio demo sale del estado central: spot, fondos y earn. No está conectado a una cuenta real.";
    }
    return "Puedo explicar precios públicos, comisiones simuladas, margen, APR/APY y cómo leer una gráfica. No ejecuto operaciones financieras.";
  }

  root.NovaxAI = { answer };
})(window);
