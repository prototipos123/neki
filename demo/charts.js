(function (root) {
  const charts = new Map();

  function theme() {
    const light = document.documentElement.dataset.theme === "light";
    return {
      bg: light ? "#f4f7fb" : "#101722",
      text: light ? "#334155" : "#cbd5e1",
      grid: light ? "#e2e8f0" : "#1e293b",
      up: getComputedStyle(document.documentElement).getPropertyValue("--up").trim() || "#10b981",
      down: getComputedStyle(document.documentElement).getPropertyValue("--down").trim() || "#f43f5e"
    };
  }

  function destroy(id) {
    const item = charts.get(id);
    if (!item) return;
    item.chart.remove();
    charts.delete(id);
  }

  function mount(id, el, candles, mode) {
    if (!root.LightweightCharts || !el) return null;
    destroy(id);
    const t = theme();
    const chart = root.LightweightCharts.createChart(el, {
      layout: { background: { color: t.bg }, textColor: t.text },
      grid: { vertLines: { color: t.grid }, horzLines: { color: t.grid } },
      rightPriceScale: { borderColor: t.grid },
      timeScale: { borderColor: t.grid, timeVisible: true },
      crosshair: { mode: 0 },
      handleScroll: true,
      handleScale: true
    });
    let series;
    const baseClose = candles[0] ? candles[0].close : 1;
    if (mode === "line" || mode === "pct") {
      series = chart.addLineSeries({ color: "#38bdf8", lineWidth: 2 });
      series.setData(candles.map((c) => ({
        time: c.time,
        value: mode === "pct" ? ((c.close - baseClose) / (baseClose || 1)) * 100 : c.close
      })));
    } else {
      series = chart.addCandlestickSeries({
        upColor: t.up, downColor: t.down, borderVisible: false, wickUpColor: t.up, wickDownColor: t.down
      });
      series.setData(candles);
    }
    const volume = chart.addHistogramSeries({
      priceFormat: { type: "volume" },
      priceScaleId: "vol",
      color: "#334155"
    });
    chart.priceScale("vol").applyOptions({ scaleMargins: { top: 0.8, bottom: 0 } });
    volume.setData(candles.map((c) => ({
      time: c.time,
      value: c.volume,
      color: c.close >= c.open ? "rgba(16,185,129,.45)" : "rgba(244,63,94,.45)"
    })));
    const tip = el.parentElement && el.parentElement.querySelector("[data-chart-tip]");
    chart.subscribeCrosshairMove((param) => {
      if (!tip) return;
      if (!param.time || !param.seriesData) { tip.textContent = ""; return; }
      const point = param.seriesData.get(series);
      if (!point) { tip.textContent = ""; return; }
      const candle = candles.find((c) => c.time === param.time);
      const price = point.close ?? point.value;
      if (candle && mode !== "pct") {
        tip.textContent = "A " + candle.open + " · Máx " + candle.high + " · Mín " + candle.low + " · C " + candle.close + " · Vol " + candle.volume;
      } else {
        tip.textContent = (mode === "pct" ? "Rendimiento " : "Precio ") + Number(price).toLocaleString("en-US") + (mode === "pct" ? "%" : "");
      }
    });
    const last = candles[candles.length - 1];
    let priceLine = null;
    if (last && series.createPriceLine) {
      priceLine = series.createPriceLine({
        price: mode === "pct" ? ((last.close - baseClose) / (baseClose || 1)) * 100 : last.close,
        color: "#38bdf8",
        lineWidth: 1,
        title: "Último"
      });
    }
    chart.timeScale().fitContent();
    const resize = () => chart.applyOptions({ width: el.clientWidth, height: el.clientHeight });
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(el);
    charts.set(id, { chart, series, volume, mode, ro, priceLine, baseClose });
    return charts.get(id);
  }

  function updateLast(id, candle) {
    const item = charts.get(id);
    if (!item || !candle) return;
    if (item.mode === "line") item.series.update({ time: candle.time, value: candle.close });
    else if (item.mode === "pct") {
      const base = item.baseClose || candle.close || 1;
      item.series.update({ time: candle.time, value: ((candle.close - base) / base) * 100 });
    } else item.series.update(candle);
    if (item.priceLine) {
      const base = item.baseClose || candle.close || 1;
      item.priceLine.applyOptions({
        price: item.mode === "pct" ? ((candle.close - base) / base) * 100 : candle.close
      });
    }
    item.volume.update({
      time: candle.time,
      value: candle.volume,
      color: candle.close >= candle.open ? "rgba(16,185,129,.45)" : "rgba(244,63,94,.45)"
    });
  }

  function spark(canvas, values, up) {
    if (!canvas || !values.length) return;
    const ctx = canvas.getContext("2d");
    const w = canvas.width = canvas.clientWidth * 2;
    const h = canvas.height = canvas.clientHeight * 2;
    ctx.clearRect(0, 0, w, h);
    const min = Math.min(...values);
    const max = Math.max(...values);
    const span = max - min || 1;
    ctx.beginPath();
    values.forEach((v, i) => {
      const x = (i / (values.length - 1 || 1)) * w;
      const y = h - ((v - min) / span) * (h - 4) - 2;
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    });
    ctx.strokeStyle = up ? getComputedStyle(document.documentElement).getPropertyValue("--up") : getComputedStyle(document.documentElement).getPropertyValue("--down");
    ctx.lineWidth = 3;
    ctx.stroke();
  }

  root.NovaxCharts = { mount, updateLast, destroy, spark };
})(window);
