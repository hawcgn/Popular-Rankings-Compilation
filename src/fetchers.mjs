import crypto from 'node:crypto';
import { BOARD_DEFS, normalizeCode } from '../public/scoring.js';

const USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const REQUEST_TIMEOUT_MS = 10_000;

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

function toFiniteNumber(val) {
  if (val == null || val === '' || val === '-') return null;
  const n = Number(val);
  return Number.isFinite(n) ? n : null;
}

function clsSign(paramsStr) {
  const sha1 = crypto.createHash('sha1').update(paramsStr).digest('hex');
  return crypto.createHash('md5').update(sha1).digest('hex');
}

async function fetchJson(url, options = {}) {
  const res = await fetch(url, {
    ...options,
    headers: {
      'User-Agent': USER_AGENT,
      ...(options.headers || {}),
    },
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} ${res.statusText}`);
  }
  return res.json();
}

export async function fetchThsStocks(type = 'day', listType = 'normal') {
  const url = `https://dq.10jqka.com.cn/fuyao/hot_list_data/out/hot_list/v1/stock?stock_type=a&type=${encodeURIComponent(type)}&list_type=${encodeURIComponent(listType)}`;
  const json = await fetchJson(url, {
    headers: { Referer: 'https://eq.10jqka.com.cn/' },
  });
  const list = json?.data?.stock_list;
  if (!Array.isArray(list)) {
    throw new Error('同花顺接口返回结构异常');
  }
  const seen = new Set();
  const out = [];
  list.forEach((item, idx) => {
    const code = normalizeCode(item?.code, item?.market);
    if (!code || seen.has(code)) return;
    seen.add(code);
    const concepts = Array.isArray(item?.tag?.concept_tag)
      ? item.tag.concept_tag.map((c) => String(c || '').trim()).filter(Boolean)
      : [];
    out.push({
      code,
      name: String(item?.name || '').trim(),
      rank: Number(item?.order) || idx + 1,
      rankChange: toFiniteNumber(item?.hot_rank_chg) ?? 0,
      pctChange: toFiniteNumber(item?.rise_and_fall),
      price: null,
      heat: toFiniteNumber(item?.rate),
      popularityTag: String(item?.tag?.popularity_tag || '').trim(),
      reason: '',
      riseDay: '',
      lhb: '',
      concepts,
      industry: '',
    });
  });
  out.sort((a, b) => a.rank - b.rank);
  return out;
}

export async function fetchThsConcepts() {
  const url = 'https://dq.10jqka.com.cn/fuyao/hot_list_data/out/hot_list/v1/plate?type=concept';
  const json = await fetchJson(url, {
    headers: { Referer: 'https://eq.10jqka.com.cn/' },
  });
  const list = json?.data?.plate_list;
  if (!Array.isArray(list)) {
    throw new Error('同花顺概念接口返回结构异常');
  }
  const out = list.map((item, idx) => ({
    order: Number(item?.order) || idx + 1,
    code: String(item?.code || '').trim(),
    name: String(item?.name || '').trim(),
    pctChange: toFiniteNumber(item?.rise_and_fall),
    hotTag: String(item?.hot_tag || '').trim(),
    limitTag: String(item?.tag || '').trim(),
    rate: toFiniteNumber(item?.rate),
    etfName: String(item?.etf_name || '').trim(),
    etfCode: String(item?.etf_product_id || '').trim(),
    etfPct: toFiniteNumber(item?.etf_rise_and_fall),
  })).filter((item) => item.name);

  out.sort((a, b) => a.order - b.order);
  return out;
}

export async function fetchEastmoneyHot() {
  const url = 'https://emappdata.eastmoney.com/stockrank/getAllCurrentList';
  const json = await fetchJson(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Referer: 'https://guba.eastmoney.com/rank/',
    },
    body: JSON.stringify({
      appId: 'appId01',
      globalId: '786e4c21-70dc-435a-93bb-38',
      marketType: '',
      pageNo: 1,
      pageSize: 100,
    }),
  });
  const list = json?.data;
  if (!Array.isArray(list)) {
    throw new Error('东方财富人气榜返回结构异常');
  }
  const seen = new Set();
  const out = [];
  list.forEach((item, idx) => {
    const code = normalizeCode(item?.sc);
    if (!code || seen.has(code)) return;
    seen.add(code);
    out.push({
      code,
      name: '',
      rank: Number(item?.rk) || idx + 1,
      rankChange: toFiniteNumber(item?.hisRc ?? item?.rc) ?? 0,
      pctChange: null,
      price: null,
      heat: null,
      popularityTag: '',
      reason: '',
      riseDay: '',
      lhb: '',
      concepts: [],
      industry: '',
    });
  });
  out.sort((a, b) => a.rank - b.rank);
  return out;
}

function toEastmoneySecid(canonicalCode) {
  const market = canonicalCode.slice(0, 2);
  const code6 = canonicalCode.slice(2);
  return `${market === 'SH' ? '1' : '0'}.${code6}`;
}

export async function fetchEastmoneyQuotes(canonicalCodes) {
  const uniqueCodes = [...new Set(canonicalCodes.map((c) => normalizeCode(c)).filter(Boolean))];
  const quoteMap = new Map();
  if (uniqueCodes.length === 0) return quoteMap;

  const chunkSize = 80;
  const tasks = [];
  for (let i = 0; i < uniqueCodes.length; i += chunkSize) {
    const chunk = uniqueCodes.slice(i, i + chunkSize);
    const secids = chunk.map(toEastmoneySecid).join(',');
    const url = `https://push2.eastmoney.com/api/qt/ulist.np/get?fltt=2&fields=f2,f3,f12,f13,f14,f100&secids=${encodeURIComponent(secids)}`;
    tasks.push(
      fetchJson(url, { headers: { Referer: 'https://quote.eastmoney.com/' } })
        .then((json) => {
          const diff = json?.data?.diff;
          if (!Array.isArray(diff)) return;
          for (const row of diff) {
            const marketHint = row?.f13 === 1 ? 'SH' : undefined;
            const code = normalizeCode(row?.f12, marketHint);
            if (!code) continue;
            quoteMap.set(code, {
              name: String(row?.f14 || '').trim(),
              price: toFiniteNumber(row?.f2),
              pctChange: toFiniteNumber(row?.f3),
              industry: String(row?.f100 || '').trim(),
            });
          }
        })
        .catch(() => {
          // Non-fatal: keep partial quotes
        })
    );
  }
  await Promise.all(tasks);
  return quoteMap;
}

export async function fetchTdxHot() {
  const url = 'https://pul.tdx.com.cn/TQLEX?Entry=JNLPSE.hotStockList';
  const json = await fetchJson(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify([{ listType: '0', cycle: '0' }]),
  });
  if (!Array.isArray(json) || json.length < 4 || !Array.isArray(json[1])) {
    throw new Error('通达信接口返回结构异常');
  }
  const cols = json[1];
  const colIdx = Object.fromEntries(cols.map((name, i) => [name, i]));
  const rows = json.slice(3);
  const seen = new Set();
  const out = [];

  rows.forEach((row, idx) => {
    if (!Array.isArray(row)) return;
    const secCode = row[colIdx.sec_code];
    const market = row[colIdx.market];
    const code = normalizeCode(secCode, market);
    if (!code || seen.has(code)) return;
    seen.add(code);

    let concepts = [];
    const gnbkRaw = row[colIdx.gnbk];
    if (typeof gnbkRaw === 'string' && gnbkRaw.trim().startsWith('[')) {
      try {
        const parsed = JSON.parse(gnbkRaw);
        if (Array.isArray(parsed)) {
          concepts = parsed.map((x) => String(x?.name || '').trim()).filter(Boolean);
        }
      } catch {
        concepts = [];
      }
    }

    const rankVal = Number(row[colIdx.ranking]);
    out.push({
      code,
      name: String(row[colIdx.stock_name] || '').trim(),
      rank: Number.isFinite(rankVal) && rankVal > 0 ? rankVal : idx + 1,
      rankChange: 0,
      pctChange: toFiniteNumber(row[colIdx.chg]),
      price: toFiniteNumber(row[colIdx.now_price]),
      heat: toFiniteNumber(row[colIdx.totalCount]),
      popularityTag: '',
      reason: String(row[colIdx.reason] || '').trim(),
      riseDay: String(row[colIdx.riseDay] || '').trim(),
      lhb: String(row[colIdx.lhb] || '').trim(),
      concepts,
      industry: '',
    });
  });

  // Ensure strictly sequential ranks if ranking column is missing or duplicated
  const hasValidRank = out.some((x) => x.rank !== 1) || out.length <= 1;
  if (!hasValidRank) {
    out.forEach((x, idx) => {
      x.rank = idx + 1;
    });
  } else {
    out.sort((a, b) => a.rank - b.rank);
  }
  return out;
}

export async function fetchClsHot() {
  const qs = 'app=CailianpressWeb&os=web&sv=8.4.6';
  const sign = clsSign(qs);
  const url = `https://www.cls.cn/v1/hot_stock?${qs}&sign=${sign}`;
  const json = await fetchJson(url, {
    headers: { Referer: 'https://www.cls.cn/' },
  });
  const list = json?.data;
  if (!Array.isArray(list)) {
    throw new Error('财联社接口返回结构异常');
  }
  const seen = new Set();
  const out = [];
  for (const item of list) {
    const stk = item?.stock;
    const code = normalizeCode(stk?.StockID);
    if (!code || seen.has(code)) continue;
    seen.add(code);
    out.push({
      code,
      name: String(stk?.name || '').trim(),
      rank: out.length + 1,
      rankChange: toFiniteNumber(item?.ranking_change) ?? 0,
      pctChange: toFiniteNumber(stk?.RiseRange),
      price: toFiniteNumber(stk?.last),
      heat: null,
      popularityTag: '',
      reason: '',
      riseDay: '',
      lhb: '',
      concepts: [],
      industry: '',
    });
  }
  return out;
}

export async function fetchXueqiuHot() {
  const cookieRes = await fetch('https://xueqiu.com/hq', {
    headers: { 'User-Agent': USER_AGENT },
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  if (!cookieRes.ok) {
    throw new Error(`雪球Cookie获取失败 HTTP ${cookieRes.status}`);
  }
  const rawCookies =
    typeof cookieRes.headers.getSetCookie === 'function'
      ? cookieRes.headers.getSetCookie()
      : [];
  const cookieHeader = rawCookies.map((c) => c.split(';')[0]).filter(Boolean).join('; ');
  if (!cookieHeader) {
    throw new Error('雪球未返回有效会话Cookie');
  }

  const url = 'https://stock.xueqiu.com/v5/stock/hot_stock/list.json?size=100&_type=12&type=12';
  const json = await fetchJson(url, {
    headers: {
      Referer: 'https://xueqiu.com/',
      Cookie: cookieHeader,
    },
  });
  const items = json?.data?.items;
  if (!Array.isArray(items)) {
    throw new Error('雪球热股接口返回结构异常');
  }
  const seen = new Set();
  const out = [];
  for (const item of items) {
    const code = normalizeCode(item?.symbol || item?.code);
    if (!code || seen.has(code)) continue;
    seen.add(code);
    out.push({
      code,
      name: String(item?.name || '').trim(),
      rank: out.length + 1,
      rankChange: toFiniteNumber(item?.rank_change) ?? 0,
      pctChange: toFiniteNumber(item?.percent),
      price: toFiniteNumber(item?.current),
      heat: toFiniteNumber(item?.value),
      popularityTag: '',
      reason: '',
      riseDay: '',
      lhb: '',
      concepts: [],
      industry: '',
    });
  }
  return out;
}

export function parseKaipanlaHot(json) {
  const list = json?.List;
  if (!Array.isArray(list)) {
    throw new Error('开盘啦接口返回结构异常');
  }
  const seen = new Set();
  const out = [];
  list.forEach((item, idx) => {
    if (!Array.isArray(item)) return;
    const code = normalizeCode(item[0]);
    if (!code || seen.has(code)) return;
    seen.add(code);
    const rankNum = Number(item[4]);
    out.push({
      code,
      name: String(item[1] || '').trim(),
      rank: Number.isFinite(rankNum) && rankNum > 0 ? rankNum : idx + 1,
      rankChange: toFiniteNumber(item[3]) ?? 0,
      pctChange: toFiniteNumber(item[2]),
      price: null,
      heat: null,
      popularityTag: '',
      reason: '',
      riseDay: '',
      lhb: '',
      concepts: [],
      industry: '',
    });
  });
  out.sort((a, b) => a.rank - b.rank);
  return out;
}

export async function fetchKaipanlaHot() {
  const url = 'http://wzslinker.top/companys/api-proxy.php?type=longhuvip&endpoint=get_hot_phb';
  const json = await fetchJson(url);
  return parseKaipanlaHot(json);
}

export function parseTaogubaHot(json) {
  const list = json?.dto;
  if (!Array.isArray(list)) {
    throw new Error('淘股吧接口返回结构异常');
  }
  const seen = new Set();
  const out = [];
  list.forEach((item, idx) => {
    const code = normalizeCode(item?.fullCode);
    if (!code || seen.has(code)) return;
    seen.add(code);
    const concepts = Array.isArray(item?.gnList)
      ? item.gnList.map((g) => String(g?.gnName || '').trim()).filter(Boolean)
      : [];
    const continueNum = Number(item?.continuenum);
    const rankNum = Number(item?.ranking);
    out.push({
      code,
      name: String(item?.stockName || '').trim(),
      rank: Number.isFinite(rankNum) && rankNum > 0 ? rankNum : idx + 1,
      rankChange: 0,
      pctChange: null,
      price: null,
      heat: toFiniteNumber(item?.popularValue),
      popularityTag: Number.isFinite(continueNum) && continueNum > 1 ? `连续${continueNum}次上榜` : '',
      reason: String(item?.reason || '').trim(),
      riseDay: String(item?.linkingBoard || '').trim(),
      lhb: '',
      concepts,
      industry: '',
    });
  });
  out.sort((a, b) => a.rank - b.rank);
  return out;
}

export async function fetchTaogubaHot() {
  const url = 'https://www.tgb.cn/new/nrnt/getNoticeStock?type=H';
  const json = await fetchJson(url, {
    headers: {
      Referer: 'https://www.tgb.cn/new/nrnt/toPopularityBoard',
      'X-Requested-With': 'XMLHttpRequest',
    },
  });
  return parseTaogubaHot(json);
}

const FETCHER_MAP = {
  ths_day: () => fetchThsStocks('day', 'normal'),
  ths_hour: () => fetchThsStocks('hour', 'normal'),
  ths_skyrocket: () => fetchThsStocks('hour', 'skyrocket'),
  em_hot: () => fetchEastmoneyHot(),
  kpl_hot: () => fetchKaipanlaHot(),
  tdx_hot: () => fetchTdxHot(),
  tgb_hot: () => fetchTaogubaHot(),
  cls_hot: () => fetchClsHot(),
  xq_hot: () => fetchXueqiuHot(),
};

async function runTimed(fn) {
  const started = Date.now();
  try {
    const data = await fn();
    return { ok: true, data, latencyMs: Date.now() - started, error: '' };
  } catch (err) {
    return {
      ok: false,
      data: null,
      latencyMs: Date.now() - started,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

export async function fetchAllSources(previousSnapshot = null) {
  const now = new Date();
  const nowIso = now.toISOString();
  const nowText = formatBeijingTime(now);

  const boardTasks = BOARD_DEFS.map(async (b) => {
    const res = await runTimed(FETCHER_MAP[b.id]);
    return { id: b.id, res };
  });
  const conceptTask = runTimed(() => fetchThsConcepts());

  const [boardResults, conceptRes] = await Promise.all([
    Promise.all(boardTasks),
    conceptTask,
  ]);

  const boards = {};
  const sources = {};

  for (const { id, res } of boardResults) {
    const prevItems = Array.isArray(previousSnapshot?.boards?.[id]) ? previousSnapshot.boards[id] : [];
    const prevUpdated = previousSnapshot?.sources?.[id]?.updatedAt || previousSnapshot?.generatedAtText || '';
    if (res.ok && Array.isArray(res.data) && res.data.length > 0) {
      boards[id] = res.data;
      sources[id] = {
        status: 'ok',
        count: res.data.length,
        latencyMs: res.latencyMs,
        error: '',
        updatedAt: nowText,
      };
    } else if (prevItems.length > 0) {
      boards[id] = prevItems;
      sources[id] = {
        status: 'cached',
        count: prevItems.length,
        latencyMs: res.latencyMs,
        error: res.error || '返回为空，已保留上次快照',
        updatedAt: prevUpdated,
      };
    } else {
      boards[id] = [];
      sources[id] = {
        status: 'error',
        count: 0,
        latencyMs: res.latencyMs,
        error: res.error || '未获取到数据',
        updatedAt: '',
      };
    }
  }

  let concepts = [];
  let conceptStatus;
  if (conceptRes.ok && Array.isArray(conceptRes.data) && conceptRes.data.length > 0) {
    concepts = conceptRes.data;
    conceptStatus = {
      status: 'ok',
      count: concepts.length,
      latencyMs: conceptRes.latencyMs,
      error: '',
      updatedAt: nowText,
    };
  } else if (Array.isArray(previousSnapshot?.concepts) && previousSnapshot.concepts.length > 0) {
    concepts = previousSnapshot.concepts;
    conceptStatus = {
      status: 'cached',
      count: concepts.length,
      latencyMs: conceptRes.latencyMs,
      error: conceptRes.error || '返回为空，已保留上次概念快照',
      updatedAt: previousSnapshot?.conceptStatus?.updatedAt || previousSnapshot?.generatedAtText || '',
    };
  } else {
    conceptStatus = {
      status: 'error',
      count: 0,
      latencyMs: conceptRes.latencyMs,
      error: conceptRes.error || '未获取到概念数据',
      updatedAt: '',
    };
  }

  // Enrich Eastmoney hot list & any missing stock name/price/pctChange/industry via Eastmoney quote batch API
  const codesNeedingQuote = [];
  for (const id of Object.keys(boards)) {
    for (const item of boards[id]) {
      if (!item.name || item.price == null || item.pctChange == null || !item.industry) {
        codesNeedingQuote.push(item.code);
      }
    }
  }
  const quoteMap = await fetchEastmoneyQuotes(codesNeedingQuote);
  for (const id of Object.keys(boards)) {
    for (const item of boards[id]) {
      const q = quoteMap.get(item.code);
      if (!q) continue;
      if (!item.name && q.name) item.name = q.name;
      if (item.price == null && q.price != null) item.price = q.price;
      if (item.pctChange == null && q.pctChange != null) item.pctChange = q.pctChange;
      if (!item.industry && q.industry) item.industry = q.industry;
    }
  }

  return {
    generatedAt: nowIso,
    generatedAtText: nowText,
    sources,
    boards,
    concepts,
    conceptStatus,
  };
}
