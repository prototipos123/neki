(function (root) {
  const charts = new Map();

  function css(name, fallback) {
    return getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback;
  }
  function alpha(hex, a) {
    const m = /^#([0-9a-f]{6})$/i.exec(hex);
    if (!m) return hex;
    const n = parseInt(m[1], 16);
    return "rgba(" + (n >> 16) + "," + ((n >> 8) & 255) + "," + (n & 255) + "," + a + ")";
  }

  function theme() {
    return {
      bg: css("--bg", "#0e0f14"),
      text: css("--muted", "#8b90a3"),
      grid: css("--line", "#22252f"),
      accent: css("--accent", "#8f8cff"),
      up: css("--up", "#22c58b"),
      down: css("--down", "#f2556b")
    };
  }

  function destroy(id) {
    const item = charts.get(id);
    if (!item) return;
    item.ro.disconnect();
    item.chart.remove();
    charts.delete(id);
  }

  function has(id, el) {
    const item = charts.get(id);
    return !!item && item.el === el;
  }

  function mount(id, el, candles, mode, opts) {
    if (!root.LightweightCharts || !el) return null;
    destroy(id);
    opts = opts || {};
    const t = theme();
    const decimals = opts.decimals == null ? 2 : opts.decimals;
    const num = (v, d) => Number(v).toLocaleString(opts.locale || "en-US", { minimumFractionDigits: d, maximumFractionDigits: d });
    const priceFormat = mode === "pct"
      ? { type: "custom", minMove: 0.01, formatter: (v) => (v >= 0 ? "+" : "") + v.toFixed(2) + "%" }
      : { type: "price", precision: decimals, minMove: 1 / 10 ** decimals };
    el.innerHTML = "";
    const chart = root.LightweightCharts.createChart(el, {
      width: el.clientWidth,
      height: el.clientHeight,
      layout: { background: { type: "solid", color: t.bg }, textColor: t.text, fontSize: 10, fontFamily: "Manrope, system-ui, sans-serif" },
      grid: { vertLines: { color: alpha(t.grid, 0.55) }, horzLines: { color: alpha(t.grid, 0.55) } },
      rightPriceScale: { borderVisible: false, scaleMargins: { top: 0.1, bottom: 0.24 } },
      timeScale: { borderVisible: false, timeVisible: true, secondsVisible: false, rightOffset: 2 },
      crosshair: {
        mode: 0,
        vertLine: { color: t.text, width: 1, style: 2, labelBackgroundColor: "#5b55e6" },
        horzLine: { color: t.text, width: 1, style: 2, labelBackgroundColor: "#5b55e6" }
      },
      handleScroll: { mouseWheel: true, pressedMouseMove: true, horzTouchDrag: true, vertTouchDrag: false },
      handleScale: { axisPressedMouseMove: true, mouseWheel: true, pinch: true }
    });
    let series;
    const baseClose = candles[0] ? candles[0].close : 1;
    const val = (c) => (mode === "pct" ? ((c.close - baseClose) / (baseClose || 1)) * 100 : c.close);
    const last = candles[candles.length - 1];
    if (mode === "line" || mode === "pct") {
      const color = mode === "pct" && last ? (last.close >= baseClose ? t.up : t.down) : t.accent;
      series = chart.addAreaSeries({ lineColor: color, topColor: alpha(color, 0.28), bottomColor: alpha(color, 0), lineWidth: 2, priceFormat, priceLineVisible: false });
      series.setData(candles.map((c) => ({ time: c.time, value: val(c) })));
    } else {
      series = chart.addCandlestickSeries({
        upColor: t.up, downColor: t.down, borderVisible: false, wickUpColor: t.up, wickDownColor: t.down, priceFormat, priceLineVisible: false
      });
      series.setData(candles);
    }
    const volColor = (c) => alpha(c.close >= c.open ? t.up : t.down, 0.35);
    const volume = chart.addHistogramSeries({ priceFormat: { type: "volume" }, priceScaleId: "vol", lastValueVisible: false, priceLineVisible: false });
    chart.priceScale("vol").applyOptions({ scaleMargins: { top: 0.82, bottom: 0 } });
    volume.setData(candles.map((c) => ({ time: c.time, value: c.volume, color: volColor(c) })));

    const tip = el.parentElement && el.parentElement.querySelector("[data-chart-tip]");
    const byTime = new Map(candles.map((c) => [c.time, c]));
    const item = { chart, series, volume, mode, priceLine: null, baseClose, el, volColor, val, tip, idle: null, hover: false };
    const describe = (c) => {
      if (!c) return "";
      if (mode === "pct") {
        const v = val(c);
        return '<span>Rendimiento <b class="' + (v >= 0 ? "up" : "down") + '">' + (v >= 0 ? "+" : "") + num(v, 2) + "%</b></span>";
      }
      const cell = (k, v) => "<span>" + k + " <b>" + v + "</b></span>";
      const vol = Number(c.volume).toLocaleString(opts.locale || "en-US", { notation: "compact", maximumFractionDigits: 1 });
      return cell("A", num(c.open, decimals)) + cell("Máx", num(c.high, decimals)) + cell("Mín", num(c.low, decimals)) + cell("C", num(c.close, decimals)) + cell("Vol", vol);
    };
    item.idle = () => { if (tip && !item.hover) tip.innerHTML = describe(candles[candles.length - 1]); };
    item.idle();
    chart.subscribeCrosshairMove((param) => {
      if (!tip) return;
      const c = param.time && byTime.get(param.time);
      item.hover = !!c;
      if (c) tip.innerHTML = describe(c); else item.idle();
    });
    if (last && series.createPriceLine) {
      item.priceLine = series.createPriceLine({ price: val(last), color: t.accent, lineWidth: 1, lineStyle: 2, axisLabelVisible: false, title: "" });
    }
    const visible = Math.max(40, Math.floor(el.clientWidth / 6));
    if (candles.length > visible) chart.timeScale().setVisibleLogicalRange({ from: candles.length - visible, to: candles.length + 1 });
    else chart.timeScale().fitContent();
    let w = el.clientWidth, h = el.clientHeight;
    item.ro = new ResizeObserver(() => {
      if (!el.clientWidth || !el.clientHeight || (w === el.clientWidth && h === el.clientHeight)) return;
      w = el.clientWidth; h = el.clientHeight;
      chart.applyOptions({ width: w, height: h });
    });
    item.ro.observe(el);
    charts.set(id, item);
    return item;
  }

  function updateLast(id, candle) {
    const item = charts.get(id);
    if (!item || !candle) return;
    if (item.mode === "line" || item.mode === "pct") item.series.update({ time: candle.time, value: item.val(candle) });
    else item.series.update(candle);
    if (item.priceLine) item.priceLine.applyOptions({ price: item.val(candle) });
    item.volume.update({ time: candle.time, value: candle.volume, color: item.volColor(candle) });
    item.idle();
  }

  function geometry(w, h, values, pad) {
    const min = Math.min(...values);
    const max = Math.max(...values);
    const span = max - min;
    return values.map((v, i) => [
      (i / (values.length - 1 || 1)) * w,
      span ? h - pad - ((v - min) / span) * (h - pad * 2) : h / 2
    ]);
  }

  function spark(canvas, values, up, opts) {
    if (!canvas || !values.length) return;
    opts = opts || {};
    const cw = canvas.clientWidth, ch = canvas.clientHeight;
    if (!cw || !ch) return;
    const color = opts.color ? css(opts.color, "#8f8cff") : (up ? css("--up", "#22c58b") : css("--down", "#f2556b"));
    const key = cw + "x" + ch + color + values.join(",");
    if (canvas._key === key) return;
    canvas._key = key;
    const dpr = Math.min(3, root.devicePixelRatio || 2);
    const w = Math.round(cw * dpr), h = Math.round(ch * dpr);
    if (canvas.width !== w) canvas.width = w;
    if (canvas.height !== h) canvas.height = h;
    const ctx = canvas.getContext("2d");
    ctx.clearRect(0, 0, w, h);
    const data = values.length === 1 ? [values[0], values[0]] : values;
    const pts = geometry(w, h, data, (opts.pad || 2) * dpr);
    canvas._pts = pts.map((p) => [p[0] / dpr, p[1] / dpr]);
    const path = () => {
      ctx.moveTo(pts[0][0], pts[0][1]);
      for (let i = 1; i < pts.length; i++) {
        const [x0, y0] = pts[i - 1], [x1, y1] = pts[i];
        const mx = (x0 + x1) / 2;
        ctx.bezierCurveTo(mx, y0, mx, y1, x1, y1);
      }
    };
    ctx.beginPath();
    path();
    ctx.lineTo(w, h); ctx.lineTo(0, h); ctx.closePath();
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, alpha(color, 0.26));
    g.addColorStop(1, alpha(color, 0));
    ctx.fillStyle = g;
    ctx.fill();
    ctx.beginPath();
    path();
    ctx.strokeStyle = color;
    ctx.lineWidth = (opts.width || 1.5) * dpr;
    ctx.lineJoin = "round";
    ctx.stroke();
  }

  root.NovaxCharts = { mount, updateLast, destroy, spark, has };
})(window);
