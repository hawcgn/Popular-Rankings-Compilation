/**
 * Technical indicator calculations for K-line & volume charts.
 * Pure ES module shared by browser Canvas chart engine and Node.js unit tests.
 */

export function calcMA(bars, period) {
  const n = Math.max(1, Number(period) || 1);
  const out = new Array(bars.length).fill(null);
  let sum = 0;
  for (let i = 0; i < bars.length; i += 1) {
    const val = Number(bars[i]?.close ?? bars[i] ?? 0);
    sum += val;
    if (i >= n) {
      const old = Number(bars[i - n]?.close ?? bars[i - n] ?? 0);
      sum -= old;
    }
    if (i >= n - 1) {
      out[i] = sum / n;
    }
  }
  return out;
}

export function calcVolumeMA(bars, period) {
  const n = Math.max(1, Number(period) || 1);
  const out = new Array(bars.length).fill(null);
  let sum = 0;
  for (let i = 0; i < bars.length; i += 1) {
    const val = Number(bars[i]?.volume ?? 0);
    sum += val;
    if (i >= n) {
      sum -= Number(bars[i - n]?.volume ?? 0);
    }
    if (i >= n - 1) {
      out[i] = sum / n;
    }
  }
  return out;
}

export function calcBOLL(bars, period = 20, mult = 2) {
  const len = bars.length;
  const mid = new Array(len).fill(null);
  const upper = new Array(len).fill(null);
  const lower = new Array(len).fill(null);
  const n = Math.max(1, Number(period) || 20);

  for (let i = n - 1; i < len; i += 1) {
    let sum = 0;
    for (let j = i - n + 1; j <= i; j += 1) {
      sum += Number(bars[j]?.close ?? 0);
    }
    const mean = sum / n;
    let sq = 0;
    for (let j = i - n + 1; j <= i; j += 1) {
      const diff = Number(bars[j]?.close ?? 0) - mean;
      sq += diff * diff;
    }
    const std = Math.sqrt(sq / n);
    mid[i] = mean;
    upper[i] = mean + mult * std;
    lower[i] = mean - mult * std;
  }

  return { mid, upper, lower };
}

export function calcMACD(bars, shortP = 12, longP = 26, sigP = 9) {
  const len = bars.length;
  const dif = new Array(len).fill(null);
  const dea = new Array(len).fill(null);
  const hist = new Array(len).fill(null);
  if (len === 0) return { dif, dea, hist };

  const kShort = 2 / (shortP + 1);
  const kLong = 2 / (longP + 1);
  const kSig = 2 / (sigP + 1);

  let emaShort = Number(bars[0]?.close ?? 0);
  let emaLong = emaShort;
  let deaVal = 0;

  for (let i = 0; i < len; i += 1) {
    const close = Number(bars[i]?.close ?? 0);
    if (i > 0) {
      emaShort = close * kShort + emaShort * (1 - kShort);
      emaLong = close * kLong + emaLong * (1 - kLong);
    }
    const d = emaShort - emaLong;
    deaVal = i === 0 ? d : d * kSig + deaVal * (1 - kSig);
    dif[i] = d;
    dea[i] = deaVal;
    hist[i] = 2 * (d - deaVal);
  }

  return { dif, dea, hist };
}

export function calcKDJ(bars, period = 9, kSmooth = 3, dSmooth = 3) {
  const len = bars.length;
  const k = new Array(len).fill(null);
  const d = new Array(len).fill(null);
  const j = new Array(len).fill(null);
  if (len === 0) return { k, d, j };

  const n = Math.max(1, Number(period) || 9);
  let prevK = 50;
  let prevD = 50;

  for (let i = 0; i < len; i += 1) {
    const start = Math.max(0, i - n + 1);
    let lowN = Infinity;
    let highN = -Infinity;
    for (let idx = start; idx <= i; idx += 1) {
      const h = Number(bars[idx]?.high ?? bars[idx]?.close ?? 0);
      const l = Number(bars[idx]?.low ?? bars[idx]?.close ?? 0);
      if (h > highN) highN = h;
      if (l < lowN) lowN = l;
    }
    const close = Number(bars[i]?.close ?? 0);
    const span = highN - lowN;
    const rsv = span > 0 ? ((close - lowN) / span) * 100 : 50;
    const curK = ((kSmooth - 1) / kSmooth) * prevK + (1 / kSmooth) * rsv;
    const curD = ((dSmooth - 1) / dSmooth) * prevD + (1 / dSmooth) * curK;
    const curJ = 3 * curK - 2 * curD;
    k[i] = curK;
    d[i] = curD;
    j[i] = curJ;
    prevK = curK;
    prevD = curD;
  }

  return { k, d, j };
}
