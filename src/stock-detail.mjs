import { normalizeCode } from '../public/scoring.js';

const USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const REQUEST_TIMEOUT_MS = 10_000;

export const PERIOD_MAP = {
  '1d': { kind: 'trends', ndays: 1, label: '分时' },
  '5d': { kind: 'trends', ndays: 5, label: '五日' },
  day: { kind: 'kline', klt: 101, label: '日K' },
  week: { kind: 'kline', klt: 102, label: '周K' },
  month: { kind: 'kline', klt: 103, label: '月K' },
  '60m': { kind: 'kline', klt: 60, label: '60分' },
  '30m': { kind: 'kline', klt: 30, label: '30分' },
  '15m': { kind: 'kline', klt: 15, label: '15分' },
  '5m': { kind: 'kline', klt: 5, label: '5分' },
};

function toNum(val) {
  if (val == null || val === '' || val === '-') return null;
  const n = Number(val);
  return Number.isFinite(n) ? n : null;
}

export function toEastmoneySecid(canonicalCode) {
  const code = normalizeCode(canonicalCode);
  if (!code) return null;
  const market = code.slice(0, 2);
  const code6 = code.slice(2);
  return `${market === 'SH' ? '1' : '0'}.${code6}`;
}

export function parseTencentOrderBook(rawText) {
  if (!rawText || typeof rawText !== 'string') return null;
  const match = rawText.match(/="([^"]+)"/);
  if (!match) return null;
  const parts = match[1].split('~');
  if (parts.length < 36) return null;

  const bids = [];
  for (let i = 0; i < 5; i += 1) {
    bids.push({
      level: i + 1,
      price: toNum(parts[9 + i * 2]),
      volume: toNum(parts[10 + i * 2]),
    });
  }

  const asks = [];
  for (let i = 4; i >= 0; i -= 1) {
    asks.push({
      level: i + 1,
      price: toNum(parts[19 + i * 2]),
      volume: toNum(parts[20 + i * 2]),
    });
  }

  return {
    bids,
    asks,
    fallbackQuote: {
      name: String(parts[1] || '').trim(),
      price: toNum(parts[3]),
      preClose: toNum(parts[4]),
      open: toNum(parts[5]),
      volume: toNum(parts[6]),
      outerVol: toNum(parts[7]),
      innerVol: toNum(parts[8]),
      high: toNum(parts[33]),
      low: toNum(parts[34]),
      change: toNum(parts[31]),
      pctChange: toNum(parts[32]),
      turnover: toNum(parts[38]),
      peTtm: toNum(parts[39]),
      amplitude: toNum(parts[43]),
      floatCap: toNum(parts[44]) != null ? Number(parts[44]) * 1e8 : null,
      totalCap: toNum(parts[45]) != null ? Number(parts[45]) * 1e8 : null,
      pb: toNum(parts[46]),
      limitUp: toNum(parts[47]),
      limitDown: toNum(parts[48]),
      volRatio: toNum(parts[49]),
      avgPrice: toNum(parts[51]),
      quoteTime: String(parts[30] || '').trim(),
    },
  };
}

export function parseTrendsResponse(json, ndays = 1) {
  const data = json?.data;
  if (!data || !Array.isArray(data.trends)) {
    throw new Error('分时接口返回结构异常');
  }
  const preClose = toNum(data.preClose) ?? toNum(data.prePrice) ?? 0;
  const parsed = [];
  for (const row of data.trends) {
    const parts = String(row || '').split(',');
    if (parts.length < 8) continue;
    const time = parts[0].trim();
    const price = toNum(parts[2]);
    if (price == null) continue;
    parsed.push({
      time,
      open: toNum(parts[1]) ?? price,
      price,
      high: toNum(parts[3]) ?? price,
      low: toNum(parts[4]) ?? price,
      volume: toNum(parts[5]) ?? 0,
      amount: toNum(parts[6]) ?? 0,
      avgPrice: toNum(parts[7]) ?? price,
    });
  }

  // Filter out pre-market call auction points (< 09:30), keeping unfiltered as fallback during pre-open
  const regular = parsed.filter((pt) => {
    const hm = pt.time.slice(11, 16);
    return !hm || hm >= '09:30';
  });
  const points = regular.length > 0 ? regular : parsed;

  return {
    type: 'trends',
    ndays,
    code: String(data.code || '').trim(),
    name: String(data.name || '').trim(),
    preClose,
    decimal: Number(data.decimal) || 2,
    points,
  };
}

export function parseKlineResponse(json) {
  const data = json?.data;
  if (!data || !Array.isArray(data.klines)) {
    throw new Error('K线接口返回结构异常');
  }
  const bars = [];
  for (const row of data.klines) {
    const parts = String(row || '').split(',');
    if (parts.length < 11) continue;
    const open = toNum(parts[1]);
    const close = toNum(parts[2]);
    const high = toNum(parts[3]);
    const low = toNum(parts[4]);
    if (open == null || close == null || high == null || low == null) continue;
    bars.push({
      date: parts[0].trim(),
      open,
      close,
      high,
      low,
      volume: toNum(parts[5]) ?? 0,
      amount: toNum(parts[6]) ?? 0,
      amplitude: toNum(parts[7]),
      pctChange: toNum(parts[8]),
      change: toNum(parts[9]),
      turnover: toNum(parts[10]),
    });
  }

  return {
    type: 'kline',
    code: String(data.code || '').trim(),
    name: String(data.name || '').trim(),
    preClose: toNum(data.preKPrice),
    decimal: Number(data.decimal) || 2,
    bars,
  };
}

export function parseCapitalFlowResponse(json) {
  const klines = json?.data?.klines;
  if (!Array.isArray(klines)) return [];
  const out = [];
  for (const row of klines) {
    const parts = String(row || '').split(',');
    if (parts.length < 13) continue;
    out.push({
      date: parts[0].trim(),
      mainNet: toNum(parts[1]),
      smallNet: toNum(parts[2]),
      midNet: toNum(parts[3]),
      bigNet: toNum(parts[4]),
      superNet: toNum(parts[5]),
      mainPct: toNum(parts[6]),
      smallPct: toNum(parts[7]),
      midPct: toNum(parts[8]),
      bigPct: toNum(parts[9]),
      superPct: toNum(parts[10]),
      close: toNum(parts[11]),
      pctChange: toNum(parts[12]),
    });
  }
  return out;
}

function formatBeijingTime(date = new Date()) {
  const parts = new Intl.DateTimeFormat('zh-CN', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).formatToParts(date);
  const map = Object.fromEntries(parts.map((p) => [p.type, p.value]));
  return `${map.year}-${map.month}-${map.day} ${map.hour}:${map.minute}:${map.second}`;
}

async function fetchJson(url, headers = {}) {
  const res = await fetch(url, {
    headers: { 'User-Agent': USER_AGENT, Referer: 'https://quote.eastmoney.com/', ...headers },
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status} ${res.statusText}`);
  return res.json();
}

export async function fetchStockDetail(rawCode) {
  const canonical = normalizeCode(rawCode);
  if (!canonical) {
    const err = new Error(`无效的A股代码: ${rawCode}`);
    err.statusCode = 400;
    throw err;
  }
  const secid = toEastmoneySecid(canonical);
  const fields =
    'f43,f44,f45,f46,f47,f48,f49,f50,f51,f52,f57,f58,f60,f71,f84,f85,f116,f117,f127,f128,f137,f161,f162,f163,f164,f167,f168,f169,f170,f171,f191,f192,f193';

  const quoteUrl = `https://push2.eastmoney.com/api/qt/stock/get?fltt=2&invt=2&secid=${encodeURIComponent(secid)}&fields=${fields}`;
  const tencentUrl = `https://qt.gtimg.cn/q=${canonical.toLowerCase()}`;
  const fflowUrl = `https://push2his.eastmoney.com/api/qt/stock/fflow/daykline/get?secid=${encodeURIComponent(secid)}&fields1=f1,f2,f3,f7&fields2=f51,f52,f53,f54,f55,f56,f57,f58,f59,f60,f61,f62,f63,f64,f65&lmt=10`;

  const [emRes, qtRes, ffRes] = await Promise.allSettled([
    fetchJson(quoteUrl),
    fetch(tencentUrl, {
      headers: { 'User-Agent': USER_AGENT },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    }).then(async (r) => {
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const buf = Buffer.from(await r.arrayBuffer());
      return new TextDecoder('gbk').decode(buf);
    }),
    fetchJson(fflowUrl),
  ]);

  const emData = emRes.status === 'fulfilled' ? emRes.value?.data : null;
  const parsedQt = qtRes.status === 'fulfilled' ? parseTencentOrderBook(qtRes.value) : null;
  const fb = parsedQt?.fallbackQuote || {};
  const capitalFlow = ffRes.status === 'fulfilled' ? parseCapitalFlowResponse(ffRes.value) : [];

  if (!emData && !parsedQt) {
    throw new Error('个股实时行情与五档盘口接口均请求失败');
  }

  const pick = (emVal, fbVal = null) => {
    const n = toNum(emVal);
    return n != null ? n : toNum(fbVal);
  };
  const pickPositive = (emVal, fbVal = null) => {
    const n = pick(emVal, fbVal);
    return n != null && n > 0 ? n : null;
  };

  const quote = {
    name: String(emData?.f58 || fb.name || canonical).trim(),
    code: canonical,
    code6: canonical.slice(2),
    price: pick(emData?.f43, fb.price),
    high: pick(emData?.f44, fb.high),
    low: pick(emData?.f45, fb.low),
    open: pick(emData?.f46, fb.open),
    volume: pick(emData?.f47, fb.volume),
    amount: toNum(emData?.f48),
    outerVol: pick(emData?.f49, fb.outerVol),
    volRatio: pick(emData?.f50, fb.volRatio),
    limitUp: pickPositive(emData?.f51, fb.limitUp),
    limitDown: pickPositive(emData?.f52, fb.limitDown),
    preClose: pick(emData?.f60, fb.preClose),
    avgPrice: pick(emData?.f71, fb.avgPrice),
    totalShares: toNum(emData?.f84),
    floatShares: toNum(emData?.f85),
    totalCap: pick(emData?.f116, fb.totalCap),
    floatCap: pick(emData?.f117, fb.floatCap),
    industry: String(emData?.f127 || '').trim(),
    region: String(emData?.f128 || '').trim(),
    mainNetInflow: toNum(emData?.f137),
    innerVol: pick(emData?.f161, fb.innerVol),
    peDyn: toNum(emData?.f162),
    peStatic: toNum(emData?.f163),
    peTtm: pick(emData?.f164, fb.peTtm),
    pb: pick(emData?.f167, fb.pb),
    turnover: pick(emData?.f168, fb.turnover),
    change: pick(emData?.f169, fb.change),
    pctChange: pick(emData?.f170, fb.pctChange),
    amplitude: pick(emData?.f171, fb.amplitude),
    bidRatio: toNum(emData?.f191),
    bidDiff: toNum(emData?.f192),
    mainNetRatio: toNum(emData?.f193),
    quoteTime: fb.quoteTime || '',
  };

  // Fallback amount if Eastmoney missed it
  if (quote.amount == null && quote.volume != null && quote.avgPrice != null) {
    quote.amount = quote.volume * 100 * quote.avgPrice;
  }

  return {
    code: canonical,
    code6: canonical.slice(2),
    market: canonical.slice(0, 2),
    quote,
    orderBook: parsedQt ? { bids: parsedQt.bids, asks: parsedQt.asks } : null,
    capitalFlow,
    updatedAt: formatBeijingTime(),
  };
}

export async function fetchStockChart(rawCode, period = '1d') {
  const canonical = normalizeCode(rawCode);
  if (!canonical) {
    const err = new Error(`无效的A股代码: ${rawCode}`);
    err.statusCode = 400;
    throw err;
  }
  const spec = PERIOD_MAP[period];
  if (!spec) {
    const err = new Error(`不支持的周期: ${period}`);
    err.statusCode = 400;
    throw err;
  }
  const secid = toEastmoneySecid(canonical);

  if (spec.kind === 'trends') {
    const url = `https://push2his.eastmoney.com/api/qt/stock/trends2/get?secid=${encodeURIComponent(secid)}&fields1=f1,f2,f3,f4,f5,f6,f7,f8,f9,f10,f11,f12,f13&fields2=f51,f52,f53,f54,f55,f56,f57,f58&ndays=${spec.ndays}`;
    const json = await fetchJson(url);
    return {
      period,
      label: spec.label,
      canonical,
      ...parseTrendsResponse(json, spec.ndays),
    };
  }

  const url = `https://push2his.eastmoney.com/api/qt/stock/kline/get?secid=${encodeURIComponent(secid)}&fields1=f1,f2,f3,f4,f5,f6&fields2=f51,f52,f53,f54,f55,f56,f57,f58,f59,f60,f61&klt=${spec.klt}&fqt=1&end=20500101&lmt=240`;
  const json = await fetchJson(url);
  return {
    period,
    label: spec.label,
    canonical,
    ...parseKlineResponse(json),
  };
}
