import { calcBOLL, calcKDJ, calcMA, calcMACD, calcVolumeMA } from './indicators.js';

const THEMES = {
  obsidian: {
    bg: '#0d111a',
    grid: '#1e2638',
    gridStrong: '#2a354d',
    axisText: '#7c8ba5',
    up: '#f43f5e',
    down: '#10b981',
    flat: '#94a3b8',
    priceLine: '#38bdf8',
    areaTop: 'rgba(56, 189, 248, 0.22)',
    areaBot: 'rgba(56, 189, 248, 0.0)',
    avgLine: '#f59e0b',
    crosshair: 'rgba(226, 232, 240, 0.42)',
    badgeBg: '#1e293b',
    badgeBorder: '#475569',
    badgeText: '#f8fafc',
    maColors: ['#f59e0b', '#38bdf8', '#a78bfa', '#2dd4bf'],
    bollUpper: '#f59e0b',
    bollMid: '#38bdf8',
    bollLower: '#a78bfa',
    dif: '#f8fafc',
    dea: '#f59e0b',
    kdjK: '#f8fafc',
    kdjD: '#f59e0b',
    kdjJ: '#a78bfa',
    calloutBg: 'rgba(13, 17, 26, 0.85)',
  },
  light: {
    bg: '#ffffff',
    grid: '#e2e8f0',
    gridStrong: '#cbd5e1',
    axisText: '#64748b',
    up: '#dc2626',
    down: '#059669',
    flat: '#64748b',
    priceLine: '#2563eb',
    areaTop: 'rgba(37, 99, 235, 0.14)',
    areaBot: 'rgba(37, 99, 235, 0.0)',
    avgLine: '#d97706',
    crosshair: 'rgba(15, 23, 42, 0.35)',
    badgeBg: '#0f172a',
    badgeBorder: '#334155',
    badgeText: '#ffffff',
    maColors: ['#d97706', '#2563eb', '#7c3aed', '#0d9488'],
    bollUpper: '#d97706',
    bollMid: '#2563eb',
    bollLower: '#7c3aed',
    dif: '#0f172a',
    dea: '#d97706',
    kdjK: '#0f172a',
    kdjD: '#d97706',
    kdjJ: '#7c3aed',
    calloutBg: 'rgba(255, 255, 255, 0.9)',
  },
};

function fmtVol(lots) {
  if (lots == null || !Number.isFinite(lots)) return '0';
  if (lots >= 1e6) return `${(lots / 1e4).toFixed(0)}万`;
  if (lots >= 1e4) return `${(lots / 1e4).toFixed(1)}万`;
  return String(Math.round(lots));
}

function fmtPrice(v, dec = 2) {
  return v != null && Number.isFinite(v) ? v.toFixed(dec) : '--';
}

export class StockChartController {
  constructor(canvas, options = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.themeName = options.theme === 'light' ? 'light' : 'obsidian';
    this.mainOverlay = options.mainOverlay || 'MA'; // 'MA' | 'BOLL' | 'NONE'
    this.subIndicator = options.subIndicator || 'VOL'; // 'VOL' | 'MACD' | 'KDJ'
    this.onHover = typeof options.onHover === 'function' ? options.onHover : null;

    this.chartData = null;
    this.indicators = null;
    this.hoverIdx = null;
    this.hoverY = null;

    // K-line zoom & pan viewport
    this.visibleCount = 80;
    this.endOffset = 0; // 0 = latest bar on right edge
    this.isDragging = false;
    this.dragStartX = 0;
    this.dragStartOffset = 0;

    this.width = 0;
    this.height = 0;
    this.lastLayout = null;

    this._onPointerMove = this._handlePointerMove.bind(this);
    this._onPointerLeave = this._handlePointerLeave.bind(this);
    this._onPointerDown = this._handlePointerDown.bind(this);
    this._onPointerUp = this._handlePointerUp.bind(this);
    this._onWheel = this._handleWheel.bind(this);

    canvas.addEventListener('pointermove', this._onPointerMove);
    canvas.addEventListener('pointerleave', this._onPointerLeave);
    canvas.addEventListener('pointerdown', this._onPointerDown);
    window.addEventListener('pointerup', this._onPointerUp);
    canvas.addEventListener('wheel', this._onWheel, { passive: false });

    this._resizeObserver = new ResizeObserver(() => this.resize());
    if (canvas.parentElement) {
      this._resizeObserver.observe(canvas.parentElement);
    }
    this.resize();
  }

  destroy() {
    this._resizeObserver.disconnect();
    this.canvas.removeEventListener('pointermove', this._onPointerMove);
    this.canvas.removeEventListener('pointerleave', this._onPointerLeave);
    this.canvas.removeEventListener('pointerdown', this._onPointerDown);
    window.removeEventListener('pointerup', this._onPointerUp);
    this.canvas.removeEventListener('wheel', this._onWheel);
  }

  setTheme(theme) {
    this.themeName = theme === 'light' ? 'light' : 'obsidian';
    this.render();
  }

  setIndicators({ mainOverlay, subIndicator }) {
    if (mainOverlay != null) this.mainOverlay = mainOverlay;
    if (subIndicator != null) this.subIndicator = subIndicator;
    this.render();
    this._emitHover(this.hoverIdx);
  }

  setData(chartData) {
    this.chartData = chartData;
    this.hoverIdx = null;
    this.hoverY = null;
    this.endOffset = 0;
    if (chartData?.type === 'kline') {
      const bars = chartData.bars || [];
      this.visibleCount = Math.min(Math.max(bars.length, 20), 80);
      this.indicators = {
        ma5: calcMA(bars, 5),
        ma10: calcMA(bars, 10),
        ma20: calcMA(bars, 20),
        ma60: calcMA(bars, 60),
        volMa5: calcVolumeMA(bars, 5),
        volMa10: calcVolumeMA(bars, 10),
        boll: calcBOLL(bars, 20, 2),
        macd: calcMACD(bars, 12, 26, 9),
        kdj: calcKDJ(bars, 9, 3, 3),
      };
    } else {
      this.indicators = null;
    }
    this.render();
    this._emitHover(null);
  }

  resize() {
    const parent = this.canvas.parentElement;
    if (!parent) return;
    const rect = parent.getBoundingClientRect();
    const w = Math.max(240, Math.floor(rect.width));
    const h = Math.max(240, Math.floor(rect.height));
    if (w === this.width && h === this.height) return;
    this.width = w;
    this.height = h;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = Math.floor(w * dpr);
    this.canvas.height = Math.floor(h * dpr);
    this.canvas.style.width = `${w}px`;
    this.canvas.style.height = `${h}px`;
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.render();
  }

  _palette() {
    return THEMES[this.themeName] || THEMES.obsidian;
  }

  _getKlineSlice() {
    const bars = this.chartData?.bars || [];
    const total = bars.length;
    if (total === 0) return { start: 0, end: 0, slice: [] };
    const vis = Math.min(total, Math.max(20, this.visibleCount));
    const maxOffset = Math.max(0, total - vis);
    this.endOffset = Math.max(0, Math.min(maxOffset, this.endOffset));
    const end = total - this.endOffset;
    const start = Math.max(0, end - vis);
    return { start, end, slice: bars.slice(start, end) };
  }

  _handlePointerDown(e) {
    if (this.chartData?.type !== 'kline') return;
    this.isDragging = true;
    this.dragStartX = e.clientX;
    this.dragStartOffset = this.endOffset;
  }

  _handlePointerUp() {
    this.isDragging = false;
  }

  _handleWheel(e) {
    if (this.chartData?.type !== 'kline') return;
    const bars = this.chartData.bars || [];
    if (bars.length <= 20) return;
    e.preventDefault();
    const delta = e.deltaY > 0 ? 12 : -12;
    this.visibleCount = Math.max(20, Math.min(Math.min(bars.length, 240), this.visibleCount + delta));
    this.render();
  }

  _handlePointerMove(e) {
    if (!this.lastLayout || !this.chartData) return;
    const rect = this.canvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;

    if (this.isDragging && this.chartData.type === 'kline') {
      const dx = e.clientX - this.dragStartX;
      const barsShift = Math.round(dx / Math.max(4, this.lastLayout.stepX));
      this.endOffset = this.dragStartOffset + barsShift;
      this.render();
      return;
    }

    const { padL, plotW, count, startIdx } = this.lastLayout;
    if (count <= 0 || x < padL || x > padL + plotW) {
      if (this.hoverIdx != null) {
        this.hoverIdx = null;
        this.hoverY = null;
        this.render();
        this._emitHover(null);
      }
      return;
    }
    const rel = Math.max(0, Math.min(count - 1, Math.floor(((x - padL) / plotW) * count)));
    const absIdx = startIdx + rel;
    this.hoverIdx = absIdx;
    this.hoverY = y;
    this.render();
    this._emitHover(absIdx);
  }

  _handlePointerLeave() {
    if (this.hoverIdx != null) {
      this.hoverIdx = null;
      this.hoverY = null;
      this.render();
      this._emitHover(null);
    }
  }

  _emitHover(absIdx) {
    if (!this.onHover || !this.chartData) return;
    if (this.chartData.type === 'trends') {
      const pts = this.chartData.points || [];
      if (pts.length === 0) return this.onHover(null);
      const idx = absIdx != null ? Math.min(pts.length - 1, Math.max(0, absIdx)) : pts.length - 1;
      const pt = pts[idx];
      const pre = this.chartData.preClose || pt.price || 1;
      const chg = pt.price - pre;
      const pct = pre > 0 ? (chg / pre) * 100 : 0;
      this.onHover({
        type: 'trends',
        isHover: absIdx != null,
        time: pt.time,
        price: pt.price,
        avgPrice: pt.avgPrice,
        change: chg,
        pctChange: pct,
        volume: pt.volume,
        amount: pt.amount,
        decimal: this.chartData.decimal || 2,
      });
      return;
    }

    const bars = this.chartData.bars || [];
    if (bars.length === 0) return this.onHover(null);
    const idx = absIdx != null ? Math.min(bars.length - 1, Math.max(0, absIdx)) : bars.length - 1;
    const bar = bars[idx];
    const ind = this.indicators;
    this.onHover({
      type: 'kline',
      isHover: absIdx != null,
      bar,
      decimal: this.chartData.decimal || 2,
      mainOverlay: this.mainOverlay,
      subIndicator: this.subIndicator,
      ma: ind ? { ma5: ind.ma5[idx], ma10: ind.ma10[idx], ma20: ind.ma20[idx], ma60: ind.ma60[idx] } : null,
      boll: ind ? { upper: ind.boll.upper[idx], mid: ind.boll.mid[idx], lower: ind.boll.lower[idx] } : null,
      macd: ind ? { dif: ind.macd.dif[idx], dea: ind.macd.dea[idx], hist: ind.macd.hist[idx] } : null,
      kdj: ind ? { k: ind.kdj.k[idx], d: ind.kdj.d[idx], j: ind.kdj.j[idx] } : null,
    });
  }

  render() {
    if (!this.ctx || this.width <= 0 || this.height <= 0) return;
    const c = this._palette();
    const ctx = this.ctx;
    ctx.clearRect(0, 0, this.width, this.height);
    ctx.fillStyle = c.bg;
    ctx.fillRect(0, 0, this.width, this.height);

    if (!this.chartData) {
      ctx.fillStyle = c.axisText;
      ctx.font = '13px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('正在加载图表数据…', this.width / 2, this.height / 2);
      return;
    }

    if (this.chartData.type === 'trends') {
      this._renderTrends(ctx, c);
    } else {
      this._renderKline(ctx, c);
    }
  }

  _renderTrends(ctx, c) {
    const pts = this.chartData.points || [];
    const dec = this.chartData.decimal || 2;
    const padL = 56;
    const padR = 54;
    const padT = 16;
    const padB = 24;
    const gap = 20;
    const plotW = this.width - padL - padR;
    const usableH = this.height - padT - padB - gap;
    const mainH = Math.floor(usableH * 0.72);
    const subT = padT + mainH + gap;
    const subH = usableH - mainH;

    if (pts.length === 0) {
      ctx.fillStyle = c.axisText;
      ctx.font = '13px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('暂无分时数据', this.width / 2, this.height / 2);
      this.lastLayout = null;
      return;
    }

    const pre = this.chartData.preClose > 0 ? this.chartData.preClose : pts[0].price;
    let maxDev = 0;
    let maxVol = 0;
    let minVal = Infinity;
    let maxVal = -Infinity;
    let minIdx = 0;
    let maxIdx = 0;

    pts.forEach((p, i) => {
      const devP = Math.abs(p.price - pre);
      const devA = Math.abs((p.avgPrice ?? p.price) - pre);
      if (devP > maxDev) maxDev = devP;
      if (devA > maxDev) maxDev = devA;
      if (p.volume > maxVol) maxVol = p.volume;
      if (p.price < minVal) { minVal = p.price; minIdx = i; }
      if (p.price > maxVal) { maxVal = p.price; maxIdx = i; }
    });

    const minSpan = Math.max(pre * 0.01, 0.02);
    const halfSpan = Math.max(maxDev * 1.1, minSpan);
    const yMax = pre + halfSpan;
    const yMin = pre - halfSpan;
    const toY = (v) => padT + ((yMax - v) / (yMax - yMin)) * mainH;
    const totalSlots = this.chartData.ndays === 1 ? Math.max(241, pts.length) : pts.length;
    const stepX = plotW / Math.max(1, totalSlots - 1);
    const toX = (i) => padL + i * stepX;

    // Grid & Y axes (5 horizontal lines centered on preClose)
    ctx.font = '11px ui-monospace, SFMono-Regular, monospace';
    for (let k = 0; k <= 4; k += 1) {
      const frac = k / 4;
      const y = padT + frac * mainH;
      const val = yMax - frac * (yMax - yMin);
      const pct = pre > 0 ? ((val - pre) / pre) * 100 : 0;

      ctx.strokeStyle = k === 2 ? c.gridStrong : c.grid;
      ctx.lineWidth = 1;
      ctx.setLineDash(k === 2 ? [4, 4] : []);
      ctx.beginPath();
      ctx.moveTo(padL, Math.round(y) + 0.5);
      ctx.lineTo(padL + plotW, Math.round(y) + 0.5);
      ctx.stroke();

      ctx.fillStyle = k < 2 ? c.up : k > 2 ? c.down : c.axisText;
      ctx.textAlign = 'right';
      ctx.fillText(fmtPrice(val, dec), padL - 6, y + 4);
      ctx.textAlign = 'left';
      ctx.fillText(`${pct > 0 ? '+' : ''}${pct.toFixed(2)}%`, padL + plotW + 6, y + 4);
    }
    ctx.setLineDash([]);

    // Vertical grid & X axis ticks
    ctx.fillStyle = c.axisText;
    ctx.textAlign = 'center';
    if (this.chartData.ndays === 1) {
      const marks = [
        { i: 0, label: '09:30' },
        { i: Math.round(totalSlots * 0.25), label: '10:30' },
        { i: Math.round(totalSlots * 0.5), label: '11:30/13:00' },
        { i: Math.round(totalSlots * 0.75), label: '14:00' },
        { i: totalSlots - 1, label: '15:00' },
      ];
      marks.forEach((m) => {
        const x = toX(m.i);
        ctx.strokeStyle = c.grid;
        ctx.beginPath();
        ctx.moveTo(Math.round(x) + 0.5, padT);
        ctx.lineTo(Math.round(x) + 0.5, padT + mainH);
        ctx.stroke();
        ctx.fillText(m.label, Math.max(padL + 18, Math.min(padL + plotW - 18, x)), subT + subH + 15);
      });
    } else {
      let lastDay = '';
      pts.forEach((p, i) => {
        const day = p.time.slice(5, 10);
        if (day && day !== lastDay) {
          lastDay = day;
          const x = toX(i);
          if (i > 0) {
            ctx.strokeStyle = c.grid;
            ctx.beginPath();
            ctx.moveTo(Math.round(x) + 0.5, padT);
            ctx.lineTo(Math.round(x) + 0.5, subT + subH);
            ctx.stroke();
          }
          ctx.fillText(day, Math.max(padL + 18, Math.min(padL + plotW - 18, x + 22)), subT + subH + 15);
        }
      });
    }

    // Area gradient + price polyline
    const grad = ctx.createLinearGradient(0, padT, 0, padT + mainH);
    grad.addColorStop(0, c.areaTop);
    grad.addColorStop(1, c.areaBot);
    ctx.beginPath();
    pts.forEach((p, i) => {
      const x = toX(i);
      const y = toY(p.price);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.strokeStyle = c.priceLine;
    ctx.lineWidth = 1.7;
    ctx.stroke();

    ctx.lineTo(toX(pts.length - 1), padT + mainH);
    ctx.lineTo(toX(0), padT + mainH);
    ctx.closePath();
    ctx.fillStyle = grad;
    ctx.fill();

    // Average VWAP line
    ctx.beginPath();
    pts.forEach((p, i) => {
      const x = toX(i);
      const y = toY(p.avgPrice ?? p.price);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.strokeStyle = c.avgLine;
    ctx.lineWidth = 1.25;
    ctx.stroke();

    // Intraday high/low tags
    this._drawCallout(ctx, c, toX(maxIdx), toY(maxVal), `高 ${fmtPrice(maxVal, dec)}`, padL, padL + plotW, -12, c.up);
    if (minIdx !== maxIdx || minVal !== maxVal) {
      this._drawCallout(ctx, c, toX(minIdx), toY(minVal), `低 ${fmtPrice(minVal, dec)}`, padL, padL + plotW, 14, c.down);
    }

    // Volume sub-chart
    ctx.strokeStyle = c.grid;
    ctx.strokeRect(padL + 0.5, subT + 0.5, plotW, subH);
    ctx.fillStyle = c.axisText;
    ctx.textAlign = 'right';
    ctx.fillText(fmtVol(maxVol), padL - 6, subT + 10);
    ctx.textAlign = 'left';
    ctx.fillText('VOL', padL + 2, subT - 6);

    const barW = Math.max(1, Math.min(4, stepX * 0.72));
    const safeMaxVol = maxVol > 0 ? maxVol : 1;
    pts.forEach((p, i) => {
      const prev = i > 0 ? pts[i - 1].price : pre;
      const bh = (p.volume / safeMaxVol) * (subH - 4);
      const x = toX(i) - barW / 2;
      ctx.fillStyle = p.price >= prev ? c.up : c.down;
      ctx.fillRect(x, subT + subH - bh, barW, Math.max(1, bh));
    });

    this.lastLayout = { padL, padT, plotW, mainH, subT, subH, count: pts.length, startIdx: 0, stepX };

    // Crosshair
    if (this.hoverIdx != null && this.hoverIdx >= 0 && this.hoverIdx < pts.length) {
      const pt = pts[this.hoverIdx];
      const cx = toX(this.hoverIdx);
      const cy = toY(pt.price);
      this._drawCrosshair(ctx, c, cx, cy, padL, padT, plotW, mainH, subT + subH, fmtPrice(pt.price, dec), pt.time.slice(this.chartData.ndays === 1 ? 11 : 5, 16));
    }
  }

  _renderKline(ctx, c) {
    const { start, slice } = this._getKlineSlice();
    const dec = this.chartData.decimal || 2;
    const padL = 58;
    const padR = 14;
    const padT = 16;
    const padB = 24;
    const gap = 22;
    const plotW = this.width - padL - padR;
    const usableH = this.height - padT - padB - gap;
    const mainH = Math.floor(usableH * 0.68);
    const subT = padT + mainH + gap;
    const subH = usableH - mainH;

    if (slice.length === 0) {
      ctx.fillStyle = c.axisText;
      ctx.font = '13px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('暂无K线数据', this.width / 2, this.height / 2);
      this.lastLayout = null;
      return;
    }

    const ind = this.indicators;
    let yMin = Infinity;
    let yMax = -Infinity;
    let maxBarH = -Infinity;
    let minBarL = Infinity;
    let maxBarIdx = 0;
    let minBarIdx = 0;

    slice.forEach((b, rel) => {
      const abs = start + rel;
      if (b.low < yMin) yMin = b.low;
      if (b.high > yMax) yMax = b.high;
      if (b.high > maxBarH) { maxBarH = b.high; maxBarIdx = rel; }
      if (b.low < minBarL) { minBarL = b.low; minBarIdx = rel; }
      if (this.mainOverlay === 'MA' && ind) {
        [ind.ma5[abs], ind.ma10[abs], ind.ma20[abs], ind.ma60[abs]].forEach((v) => {
          if (v != null && Number.isFinite(v)) {
            if (v < yMin) yMin = v;
            if (v > yMax) yMax = v;
          }
        });
      } else if (this.mainOverlay === 'BOLL' && ind) {
        [ind.boll.upper[abs], ind.boll.lower[abs]].forEach((v) => {
          if (v != null && Number.isFinite(v)) {
            if (v < yMin) yMin = v;
            if (v > yMax) yMax = v;
          }
        });
      }
    });

    const span = Math.max(yMax - yMin, yMin * 0.02, 0.05);
    yMax += span * 0.08;
    yMin -= span * 0.08;
    const toY = (v) => padT + ((yMax - v) / (yMax - yMin)) * mainH;

    // Handle very few candles cleanly (e.g., newly listed BJ920097)
    const count = slice.length;
    const stepX = plotW / Math.max(1, count);
    const bodyW = Math.max(2, Math.min(18, stepX * 0.68));
    const centerX = (rel) => padL + (rel + 0.5) * stepX;

    // Horizontal grid & Y axis labels
    ctx.font = '11px ui-monospace, SFMono-Regular, monospace';
    for (let k = 0; k <= 4; k += 1) {
      const frac = k / 4;
      const y = padT + frac * mainH;
      const val = yMax - frac * (yMax - yMin);
      ctx.strokeStyle = c.grid;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(padL, Math.round(y) + 0.5);
      ctx.lineTo(padL + plotW, Math.round(y) + 0.5);
      ctx.stroke();

      ctx.fillStyle = c.axisText;
      ctx.textAlign = 'right';
      ctx.fillText(fmtPrice(val, dec), padL - 6, y + 4);
    }

    // X axis date ticks
    const tickCount = Math.min(5, count);
    ctx.fillStyle = c.axisText;
    ctx.textAlign = 'center';
    for (let t = 0; t < tickCount; t += 1) {
      const rel = tickCount === 1 ? 0 : Math.round((t / (tickCount - 1)) * (count - 1));
      const x = centerX(rel);
      const label = slice[rel].date.length > 10 ? slice[rel].date.slice(5, 16) : slice[rel].date.slice(2);
      ctx.fillText(label, Math.max(padL + 22, Math.min(padL + plotW - 22, x)), subT + subH + 15);
    }

    // Candles
    slice.forEach((b, rel) => {
      const cx = centerX(rel);
      const isUp = b.close >= b.open;
      const color = isUp ? c.up : c.down;
      const yHigh = toY(b.high);
      const yLow = toY(b.low);
      const yOpen = toY(b.open);
      const yClose = toY(b.close);

      ctx.strokeStyle = color;
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(Math.round(cx) + 0.5, yHigh);
      ctx.lineTo(Math.round(cx) + 0.5, yLow);
      ctx.stroke();

      const rectTop = Math.min(yOpen, yClose);
      const rectH = Math.max(1.5, Math.abs(yClose - yOpen));
      ctx.fillStyle = color;
      ctx.fillRect(cx - bodyW / 2, rectTop, bodyW, rectH);
    });

    // Main overlays
    if (this.mainOverlay === 'MA' && ind) {
      this._drawLine(ctx, ind.ma5, start, count, centerX, toY, c.maColors[0]);
      this._drawLine(ctx, ind.ma10, start, count, centerX, toY, c.maColors[1]);
      this._drawLine(ctx, ind.ma20, start, count, centerX, toY, c.maColors[2]);
      this._drawLine(ctx, ind.ma60, start, count, centerX, toY, c.maColors[3]);
    } else if (this.mainOverlay === 'BOLL' && ind) {
      this._drawLine(ctx, ind.boll.upper, start, count, centerX, toY, c.bollUpper);
      this._drawLine(ctx, ind.boll.mid, start, count, centerX, toY, c.bollMid);
      this._drawLine(ctx, ind.boll.lower, start, count, centerX, toY, c.bollLower);
    }

    // Visible high/low callouts
    this._drawCallout(ctx, c, centerX(maxBarIdx), toY(maxBarH), fmtPrice(maxBarH, dec), padL, padL + plotW, -10, c.up);
    if (minBarIdx !== maxBarIdx || minBarL !== maxBarH) {
      this._drawCallout(ctx, c, centerX(minBarIdx), toY(minBarL), fmtPrice(minBarL, dec), padL, padL + plotW, 13, c.down);
    }

    // Sub chart border
    ctx.strokeStyle = c.grid;
    ctx.strokeRect(padL + 0.5, subT + 0.5, plotW, subH);

    if (this.subIndicator === 'VOL') {
      this._renderVolSub(ctx, c, slice, start, ind, padL, subT, subH, centerX, bodyW);
    } else if (this.subIndicator === 'MACD') {
      this._renderMacdSub(ctx, c, start, count, ind, padL, plotW, subT, subH, centerX, bodyW);
    } else if (this.subIndicator === 'KDJ') {
      this._renderKdjSub(ctx, c, start, count, ind, padL, plotW, subT, subH, centerX);
    }

    this.lastLayout = { padL, padT, plotW, mainH, subT, subH, count, startIdx: start, stepX };

    // Crosshair
    if (this.hoverIdx != null && this.hoverIdx >= start && this.hoverIdx < start + count) {
      const rel = this.hoverIdx - start;
      const bar = slice[rel];
      const cx = centerX(rel);
      const cy = this.hoverY != null && this.hoverY >= padT && this.hoverY <= padT + mainH
        ? this.hoverY
        : toY(bar.close);
      const priceAtY = yMax - ((cy - padT) / mainH) * (yMax - yMin);
      const timeLbl = bar.date.length > 10 ? bar.date.slice(5, 16) : bar.date;
      this._drawCrosshair(ctx, c, cx, cy, padL, padT, plotW, mainH, subT + subH, fmtPrice(priceAtY, dec), timeLbl);
    }
  }

  _renderVolSub(ctx, c, slice, start, ind, padL, subT, subH, centerX, bodyW) {
    let maxVol = 0;
    slice.forEach((b) => { if (b.volume > maxVol) maxVol = b.volume; });
    const safeMax = maxVol > 0 ? maxVol : 1;
    const toY = (v) => subT + subH - (v / safeMax) * (subH - 6);

    slice.forEach((b, rel) => {
      const bh = (b.volume / safeMax) * (subH - 6);
      ctx.fillStyle = b.close >= b.open ? c.up : c.down;
      ctx.fillRect(centerX(rel) - bodyW / 2, subT + subH - bh, bodyW, Math.max(1, bh));
    });

    if (ind) {
      this._drawLine(ctx, ind.volMa5, start, slice.length, centerX, toY, c.maColors[0]);
      this._drawLine(ctx, ind.volMa10, start, slice.length, centerX, toY, c.maColors[1]);
    }
    ctx.fillStyle = c.axisText;
    ctx.textAlign = 'right';
    ctx.fillText(fmtVol(maxVol), padL - 6, subT + 10);
    ctx.textAlign = 'left';
    ctx.fillText('VOL', padL + 2, subT - 6);
  }

  _renderMacdSub(ctx, c, start, count, ind, padL, plotW, subT, subH, centerX, bodyW) {
    if (!ind) return;
    let absMax = 0.01;
    for (let rel = 0; rel < count; rel += 1) {
      const i = start + rel;
      [ind.macd.dif[i], ind.macd.dea[i], ind.macd.hist[i]].forEach((v) => {
        if (v != null && Number.isFinite(v) && Math.abs(v) > absMax) absMax = Math.abs(v);
      });
    }
    absMax *= 1.15;
    const midY = subT + subH / 2;
    const toY = (v) => midY - (v / absMax) * (subH / 2 - 4);

    ctx.strokeStyle = c.gridStrong;
    ctx.beginPath();
    ctx.moveTo(padL, Math.round(midY) + 0.5);
    ctx.lineTo(padL + plotW, Math.round(midY) + 0.5);
    ctx.stroke();

    const barW = Math.max(1.5, Math.min(8, bodyW * 0.6));
    for (let rel = 0; rel < count; rel += 1) {
      const h = ind.macd.hist[start + rel];
      if (h == null) continue;
      const y = toY(h);
      ctx.fillStyle = h >= 0 ? c.up : c.down;
      ctx.fillRect(centerX(rel) - barW / 2, Math.min(y, midY), barW, Math.max(1, Math.abs(y - midY)));
    }
    this._drawLine(ctx, ind.macd.dif, start, count, centerX, toY, c.dif);
    this._drawLine(ctx, ind.macd.dea, start, count, centerX, toY, c.dea);

    ctx.fillStyle = c.axisText;
    ctx.textAlign = 'right';
    ctx.fillText(absMax.toFixed(2), padL - 6, subT + 10);
    ctx.fillText(`-${absMax.toFixed(2)}`, padL - 6, subT + subH - 2);
    ctx.textAlign = 'left';
    ctx.fillText('MACD(12,26,9)', padL + 2, subT - 6);
  }

  _renderKdjSub(ctx, c, start, count, ind, padL, plotW, subT, subH, centerX) {
    if (!ind) return;
    let yMin = 0;
    let yMax = 100;
    for (let rel = 0; rel < count; rel += 1) {
      const i = start + rel;
      [ind.kdj.k[i], ind.kdj.d[i], ind.kdj.j[i]].forEach((v) => {
        if (v != null && Number.isFinite(v)) {
          if (v < yMin) yMin = v;
          if (v > yMax) yMax = v;
        }
      });
    }
    const pad = (yMax - yMin) * 0.06;
    yMin -= pad;
    yMax += pad;
    const toY = (v) => subT + ((yMax - v) / (yMax - yMin)) * subH;

    ctx.strokeStyle = c.grid;
    ctx.setLineDash([3, 3]);
    [20, 50, 80].forEach((ref) => {
      const y = toY(ref);
      if (y > subT && y < subT + subH) {
        ctx.beginPath();
        ctx.moveTo(padL, Math.round(y) + 0.5);
        ctx.lineTo(padL + plotW, Math.round(y) + 0.5);
        ctx.stroke();
      }
    });
    ctx.setLineDash([]);

    this._drawLine(ctx, ind.kdj.k, start, count, centerX, toY, c.kdjK);
    this._drawLine(ctx, ind.kdj.d, start, count, centerX, toY, c.kdjD);
    this._drawLine(ctx, ind.kdj.j, start, count, centerX, toY, c.kdjJ);

    ctx.fillStyle = c.axisText;
    ctx.textAlign = 'right';
    ctx.fillText('80', padL - 6, toY(80) + 4);
    ctx.fillText('20', padL - 6, toY(20) + 4);
    ctx.textAlign = 'left';
    ctx.fillText('KDJ(9,3,3)', padL + 2, subT - 6);
  }

  _drawLine(ctx, arr, start, count, xFn, yFn, color) {
    ctx.beginPath();
    let started = false;
    for (let rel = 0; rel < count; rel += 1) {
      const val = arr[start + rel];
      if (val == null || !Number.isFinite(val)) {
        started = false;
        continue;
      }
      const x = xFn(rel);
      const y = yFn(val);
      if (!started) {
        ctx.moveTo(x, y);
        started = true;
      } else {
        ctx.lineTo(x, y);
      }
    }
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.15;
    ctx.stroke();
  }

  _drawCallout(ctx, c, x, y, text, minX, maxX, offsetY, color) {
    ctx.font = '10.5px ui-monospace, SFMono-Regular, monospace';
    const w = ctx.measureText(text).width + 8;
    let tx = x - w / 2;
    tx = Math.max(minX + 2, Math.min(maxX - w - 2, tx));
    const ty = y + offsetY;
    ctx.fillStyle = c.calloutBg;
    ctx.fillRect(tx, ty - 9, w, 14);
    ctx.fillStyle = color;
    ctx.textAlign = 'left';
    ctx.fillText(text, tx + 4, ty + 2);
  }

  _drawCrosshair(ctx, c, cx, cy, padL, padT, plotW, mainH, botY, priceLabel, timeLabel) {
    ctx.save();
    ctx.strokeStyle = c.crosshair;
    ctx.lineWidth = 1;
    ctx.setLineDash([4, 3]);
    ctx.beginPath();
    ctx.moveTo(Math.round(cx) + 0.5, padT);
    ctx.lineTo(Math.round(cx) + 0.5, botY);
    ctx.moveTo(padL, Math.round(cy) + 0.5);
    ctx.lineTo(padL + plotW, Math.round(cy) + 0.5);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.font = '10.5px ui-monospace, SFMono-Regular, monospace';
    // Price badge on left axis
    const pw = Math.max(46, ctx.measureText(priceLabel).width + 10);
    const px = Math.max(2, padL - pw - 2);
    ctx.fillStyle = c.badgeBg;
    ctx.strokeStyle = c.badgeBorder;
    ctx.fillRect(px, cy - 9, pw, 18);
    ctx.strokeRect(px, cy - 9, pw, 18);
    ctx.fillStyle = c.badgeText;
    ctx.textAlign = 'center';
    ctx.fillText(priceLabel, px + pw / 2, cy + 4);

    // Time badge on bottom axis
    const tw = Math.max(48, ctx.measureText(timeLabel).width + 10);
    let tx = cx - tw / 2;
    tx = Math.max(padL, Math.min(padL + plotW - tw, tx));
    ctx.fillStyle = c.badgeBg;
    ctx.fillRect(tx, botY + 3, tw, 17);
    ctx.strokeRect(tx, botY + 3, tw, 17);
    ctx.fillStyle = c.badgeText;
    ctx.fillText(timeLabel, tx + tw / 2, botY + 15);
    ctx.restore();
  }
}
