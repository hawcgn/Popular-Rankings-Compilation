/**
 * Shared scoring, normalization, aggregation, and export engine
 * Used by both Node.js backend/tests and browser frontend.
 */

export const BOARD_DEFS = [
  {
    id: 'ths_day',
    name: '同花顺人气·24小时',
    shortName: '同花顺24h',
    platform: '同花顺',
    color: '#f97316',
    defaultWeight: 25,
    defaultEnabled: true,
    officialRankUrl: 'https://q.10jqka.com.cn/',
    desc: '同花顺24小时A股人气热榜（100只），反映全天持续关注度',
  },
  {
    id: 'em_hot',
    name: '东方财富人气榜',
    shortName: '东方财富',
    platform: '东方财富',
    color: '#ef4444',
    defaultWeight: 25,
    defaultEnabled: true,
    officialRankUrl: 'https://guba.eastmoney.com/rank/',
    desc: '东方财富股吧人气榜（100只），散户与短线情绪风向标',
  },
  {
    id: 'kpl_hot',
    name: '开盘啦人气榜',
    shortName: '开盘啦',
    platform: '开盘啦',
    color: '#ec4899',
    defaultWeight: 15,
    defaultEnabled: true,
    officialRankUrl: 'https://www.kaipanla.com/',
    desc: '开盘啦人气排行榜（50只），短线打板与游资情绪核心参考',
  },
  {
    id: 'tdx_hot',
    name: '通达信人气榜',
    shortName: '通达信',
    platform: '通达信',
    color: '#2563eb',
    defaultWeight: 10,
    defaultEnabled: true,
    officialRankUrl: 'https://pul.tdx.com.cn/site/app/gzhbd/tdx-topsearch/page-main.html',
    desc: '通达信热股人气榜（100只），覆盖活跃盯盘客户端资金',
  },
  {
    id: 'tgb_hot',
    name: '淘股吧人气榜',
    shortName: '淘股吧',
    platform: '淘股吧',
    color: '#14b8a6',
    defaultWeight: 10,
    defaultEnabled: true,
    officialRankUrl: 'https://www.tgb.cn/new/nrnt/toPopularityBoard',
    desc: '淘股吧24小时人气热股榜（50只），社区短线讨论与题材连板风向标',
  },
  {
    id: 'ths_hour',
    name: '同花顺人气·1小时',
    shortName: '同花顺1h',
    platform: '同花顺',
    color: '#f59e0b',
    defaultWeight: 5,
    defaultEnabled: true,
    officialRankUrl: 'https://q.10jqka.com.cn/',
    desc: '同花顺1小时实时人气榜（100只），对盘中短时脉冲更敏感',
  },
  {
    id: 'cls_hot',
    name: '财联社热股榜',
    shortName: '财联社',
    platform: '财联社',
    color: '#e11d48',
    defaultWeight: 5,
    defaultEnabled: true,
    officialRankUrl: 'https://www.cls.cn/',
    desc: '财联社电报与题材催化热股榜（30只），侧重消息面驱动',
  },
  {
    id: 'xq_hot',
    name: '雪球热股榜',
    shortName: '雪球热股',
    platform: '雪球',
    color: '#0284c7',
    defaultWeight: 5,
    defaultEnabled: true,
    officialRankUrl: 'https://xueqiu.com/hq',
    desc: '雪球免登录A股热股样本（前8只），偏社区讨论度参考',
  },
  {
    id: 'ths_skyrocket',
    name: '同花顺飙升榜',
    shortName: '同花顺飙升',
    platform: '同花顺',
    color: '#8b5cf6',
    defaultWeight: 0,
    defaultEnabled: false,
    officialRankUrl: 'https://q.10jqka.com.cn/',
    desc: '同花顺1小时人气飙升榜（100只），默认权重0，按需开启捕捉急拉异动',
  },
];

export const BOARD_MAP = Object.fromEntries(BOARD_DEFS.map((b) => [b.id, b]));

export const WEIGHT_PRESETS = [
  {
    id: 'balanced',
    label: '短线均衡',
    fullLabel: '短线均衡（推荐）',
    weights: {
      ths_day: { enabled: true, weight: 25 },
      em_hot: { enabled: true, weight: 25 },
      kpl_hot: { enabled: true, weight: 15 },
      tdx_hot: { enabled: true, weight: 10 },
      tgb_hot: { enabled: true, weight: 10 },
      ths_hour: { enabled: true, weight: 5 },
      cls_hot: { enabled: true, weight: 5 },
      xq_hot: { enabled: true, weight: 5 },
      ths_skyrocket: { enabled: false, weight: 0 },
    },
  },
  {
    id: 'core',
    label: '龙头情绪',
    fullLabel: '龙头情绪（重东财+24h+开盘啦+淘股吧）',
    weights: {
      ths_day: { enabled: true, weight: 30 },
      em_hot: { enabled: true, weight: 30 },
      kpl_hot: { enabled: true, weight: 20 },
      tdx_hot: { enabled: true, weight: 5 },
      tgb_hot: { enabled: true, weight: 15 },
      ths_hour: { enabled: false, weight: 0 },
      cls_hot: { enabled: false, weight: 0 },
      xq_hot: { enabled: false, weight: 0 },
      ths_skyrocket: { enabled: false, weight: 0 },
    },
  },
  {
    id: 'intraday',
    label: '盘中异动',
    fullLabel: '盘中异动（重1h+飙升+财联社+开盘啦）',
    weights: {
      ths_day: { enabled: false, weight: 0 },
      em_hot: { enabled: true, weight: 15 },
      kpl_hot: { enabled: true, weight: 15 },
      tdx_hot: { enabled: true, weight: 10 },
      tgb_hot: { enabled: false, weight: 0 },
      ths_hour: { enabled: true, weight: 20 },
      cls_hot: { enabled: true, weight: 20 },
      xq_hot: { enabled: false, weight: 0 },
      ths_skyrocket: { enabled: true, weight: 20 },
    },
  },
  {
    id: 'classic4',
    label: '经典四榜',
    fullLabel: '经典四榜（参考页口径）',
    weights: {
      ths_day: { enabled: true, weight: 40 },
      em_hot: { enabled: true, weight: 40 },
      kpl_hot: { enabled: false, weight: 0 },
      tdx_hot: { enabled: false, weight: 0 },
      tgb_hot: { enabled: false, weight: 0 },
      ths_hour: { enabled: true, weight: 10 },
      cls_hot: { enabled: false, weight: 0 },
      xq_hot: { enabled: true, weight: 10 },
      ths_skyrocket: { enabled: false, weight: 0 },
    },
  },
  {
    id: 'equal',
    label: '八榜等权',
    fullLabel: '八榜等权',
    weights: {
      ths_day: { enabled: true, weight: 13 },
      em_hot: { enabled: true, weight: 13 },
      kpl_hot: { enabled: true, weight: 13 },
      tdx_hot: { enabled: true, weight: 13 },
      tgb_hot: { enabled: true, weight: 12 },
      ths_hour: { enabled: true, weight: 12 },
      cls_hot: { enabled: true, weight: 12 },
      xq_hot: { enabled: true, weight: 12 },
      ths_skyrocket: { enabled: false, weight: 0 },
    },
  },
];

export function createDefaultWeightConfig() {
  const cfg = {};
  for (const b of BOARD_DEFS) {
    cfg[b.id] = { enabled: b.defaultEnabled, weight: b.defaultWeight };
  }
  return cfg;
}

export function sanitizeWeightConfig(raw) {
  const cfg = createDefaultWeightConfig();
  if (!raw || typeof raw !== 'object') return cfg;
  for (const b of BOARD_DEFS) {
    const entry = raw[b.id];
    if (entry && typeof entry === 'object') {
      const enabled = typeof entry.enabled === 'boolean' ? entry.enabled : cfg[b.id].enabled;
      const num = Number(entry.weight);
      const weight = Number.isFinite(num) ? Math.max(0, Math.min(100, Math.round(num))) : cfg[b.id].weight;
      cfg[b.id] = { enabled, weight };
    }
  }
  return cfg;
}

export function matchPresetId(weightConfig) {
  for (const preset of WEIGHT_PRESETS) {
    let exact = true;
    for (const b of BOARD_DEFS) {
      const a = weightConfig[b.id] || { enabled: false, weight: 0 };
      const p = preset.weights[b.id] || { enabled: false, weight: 0 };
      if (Boolean(a.enabled) !== Boolean(p.enabled) || Math.round(a.weight) !== Math.round(p.weight)) {
        exact = false;
        break;
      }
    }
    if (exact) return preset.id;
  }
  return null;
}

/**
 * Normalize an A-share stock code to canonical 8-char uppercase format: SH600519 / SZ000158 / BJ920001.
 * Returns null for indices, HK/US tickers, ETFs/funds, or invalid codes.
 */
export function normalizeCode(rawCode, marketHint) {
  if (rawCode == null) return null;
  let str = String(rawCode).trim().toUpperCase();
  if (!str) return null;

  let prefix = '';
  let digits = '';

  const prefixed = str.match(/^(SH|SZ|BJ)\.?(\d{6})$/);
  const suffixed = str.match(/^(\d{6})\.(SH|SZ|BJ)$/);
  const pureDigits = str.match(/^(\d{6})$/);

  if (prefixed) {
    prefix = prefixed[1];
    digits = prefixed[2];
  } else if (suffixed) {
    digits = suffixed[1];
    prefix = suffixed[2];
  } else if (pureDigits) {
    digits = pureDigits[1];
    if (marketHint != null && marketHint !== '') {
      const hint = String(marketHint).trim().toUpperCase();
      if (hint === '17' || hint === '1' || hint === 'SH') prefix = 'SH';
      else if (hint === '33' || hint === '0' || hint === 'SZ') prefix = 'SZ';
      else if (hint === '151' || hint === '2' || hint === 'BJ') prefix = 'BJ';
    }
    if (!prefix) {
      if (digits.startsWith('6')) prefix = 'SH';
      else if (digits.startsWith('0') || digits.startsWith('3')) prefix = 'SZ';
      else if (digits.startsWith('4') || digits.startsWith('8') || digits.startsWith('9')) prefix = 'BJ';
    }
  } else {
    return null;
  }

  const canonical = `${prefix}${digits}`;
  if (/^SH6[08]\d{4}$/.test(canonical)) return canonical;
  if (/^SZ(?:00|30)\d{4}$/.test(canonical)) return canonical;
  if (/^BJ[489]\d{5}$/.test(canonical)) return canonical;
  return null;
}

export function getLimitThreshold(canonicalCode, name) {
  const code = String(canonicalCode || '').toUpperCase();
  const isSt = /ST/i.test(String(name || ''));
  if (code.startsWith('BJ')) return 29.5;
  if (code.startsWith('SZ30') || code.startsWith('SH68')) return 19.6;
  if (isSt) return 4.8;
  return 9.8;
}

export function getLimitLabel(canonicalCode, name, direction) {
  if (direction !== 'up' && direction !== 'down') return '';
  const code = String(canonicalCode || '').toUpperCase();
  const isUp = direction === 'up';
  if (code.startsWith('BJ')) return isUp ? '30cm涨停' : '30cm跌停';
  if (code.startsWith('SZ30') || code.startsWith('SH68')) return isUp ? '20cm涨停' : '20cm跌停';
  return isUp ? '涨停' : '跌停';
}

export function computeRankScore(rank) {
  const r = Math.max(1, Number(rank) || 1);
  return 1 / (1 + (r - 1) / 15);
}

export function median(values) {
  const nums = values.filter((v) => typeof v === 'number' && Number.isFinite(v)).sort((a, b) => a - b);
  if (nums.length === 0) return null;
  const mid = Math.floor(nums.length / 2);
  return nums.length % 2 === 1 ? nums[mid] : (nums[mid - 1] + nums[mid]) / 2;
}

function dedupeStrings(list, maxLen = 8) {
  const seen = new Set();
  const out = [];
  for (const raw of list) {
    const s = String(raw || '').trim();
    if (!s || seen.has(s)) continue;
    seen.add(s);
    out.push(s);
    if (out.length >= maxLen) break;
  }
  return out;
}

function isLikelyGenericName(name, canonicalCode) {
  if (!name) return true;
  const s = String(name).trim();
  if (!s) return true;
  if (s === canonicalCode || s === canonicalCode.slice(2)) return true;
  return false;
}

export function getEffectiveWeights(weightConfig) {
  const cfg = sanitizeWeightConfig(weightConfig);
  const explicitActive = BOARD_DEFS.filter((b) => cfg[b.id].enabled && cfg[b.id].weight > 0);

  let activeBoards = explicitActive;
  let fallbackEqual = false;
  const normalizedWeights = {};
  for (const b of BOARD_DEFS) normalizedWeights[b.id] = 0;

  if (activeBoards.length === 0) {
    fallbackEqual = true;
    const enabledOnly = BOARD_DEFS.filter((b) => cfg[b.id].enabled);
    activeBoards = enabledOnly.length > 0 ? enabledOnly : BOARD_DEFS.slice();
    const w = 1 / activeBoards.length;
    for (const b of activeBoards) normalizedWeights[b.id] = w;
    return {
      cfg,
      activeBoards,
      normalizedWeights,
      totalRawWeight: 0,
      fallbackEqual,
    };
  }

  const totalRawWeight = activeBoards.reduce((sum, b) => sum + cfg[b.id].weight, 0);
  for (const b of activeBoards) {
    normalizedWeights[b.id] = cfg[b.id].weight / totalRawWeight;
  }
  return {
    cfg,
    activeBoards,
    normalizedWeights,
    totalRawWeight,
    fallbackEqual,
  };
}

/**
 * Aggregate raw multi-board snapshot according to user weightConfig.
 */
export function aggregateSnapshot(snapshot, weightConfig) {
  const { cfg, activeBoards, normalizedWeights, totalRawWeight, fallbackEqual } =
    getEffectiveWeights(weightConfig);
  const boardsData = (snapshot && snapshot.boards) || {};
  const stockMap = new Map();

  for (const board of BOARD_DEFS) {
    const items = Array.isArray(boardsData[board.id]) ? boardsData[board.id] : [];
    for (const item of items) {
      const code = normalizeCode(item.code);
      if (!code) continue;

      let entry = stockMap.get(code);
      if (!entry) {
        entry = {
          code,
          code6: code.slice(2),
          market: code.slice(0, 2),
          name: '',
          price: null,
          boardsMap: {},
          allPcts: [],
          allConcepts: [],
          allIndustries: [],
          allPopTags: [],
          reasons: [],
        };
        stockMap.set(code, entry);
      }

      const itemName = item.name ? String(item.name).trim() : '';
      if (isLikelyGenericName(entry.name, code) && !isLikelyGenericName(itemName, code)) {
        entry.name = itemName;
      }
      if (entry.price == null && typeof item.price === 'number' && Number.isFinite(item.price) && item.price > 0) {
        entry.price = item.price;
      }

      const rank = Number(item.rank) || 0;
      const prev = entry.boardsMap[board.id];
      if (!prev || (rank > 0 && rank < prev.rank)) {
        const pct = typeof item.pctChange === 'number' && Number.isFinite(item.pctChange)
          ? Number(item.pctChange.toFixed(2))
          : null;
        entry.boardsMap[board.id] = {
          boardId: board.id,
          rank: rank > 0 ? rank : 1,
          rankChange: Number.isFinite(Number(item.rankChange)) ? Number(item.rankChange) : 0,
          pctChange: pct,
          price: typeof item.price === 'number' && Number.isFinite(item.price) && item.price > 0 ? item.price : null,
          heat: typeof item.heat === 'number' && Number.isFinite(item.heat) ? item.heat : null,
          popularityTag: item.popularityTag ? String(item.popularityTag).trim() : '',
          reason: item.reason ? String(item.reason).trim() : '',
          riseDay: item.riseDay ? String(item.riseDay).trim() : '',
          lhb: item.lhb ? String(item.lhb).trim() : '',
          concepts: Array.isArray(item.concepts) ? item.concepts.filter(Boolean) : [],
          industry: item.industry ? String(item.industry).trim() : '',
        };
      }

      if (typeof item.pctChange === 'number' && Number.isFinite(item.pctChange)) {
        entry.allPcts.push(item.pctChange);
      }
      if (Array.isArray(item.concepts)) {
        for (const c of item.concepts) {
          if (c) entry.allConcepts.push(c);
        }
      }
      if (item.industry) entry.allIndustries.push(item.industry);
      if (item.popularityTag) entry.allPopTags.push(item.popularityTag);
      if (item.riseDay) entry.allPopTags.push(item.riseDay);
      if (item.lhb === '1' || item.lhb === '龙虎榜') entry.allPopTags.push('龙虎榜');
      if (item.reason) entry.reasons.push(item.reason);
    }
  }

  const allStocks = [];
  const compositeStocks = [];
  let maxRawHeat = 0;

  for (const entry of stockMap.values()) {
    if (!entry.name) entry.name = entry.code6;

    const activeRanks = [];
    let rawHeat = 0;

    for (const board of activeBoards) {
      const rec = entry.boardsMap[board.id];
      if (!rec) continue;
      activeRanks.push(rec.rank);
      rawHeat += normalizedWeights[board.id] * computeRankScore(rec.rank);
    }

    const totalListedCount = Object.keys(entry.boardsMap).length;
    const listedCount = activeRanks.length;
    const bestRank = listedCount > 0 ? Math.min(...activeRanks) : null;
    const avgRank = listedCount > 0
      ? Number((activeRanks.reduce((s, r) => s + r, 0) / listedCount).toFixed(1))
      : null;

    let rankStd = null;
    let consensus = null;
    if (listedCount >= 2) {
      const mean = activeRanks.reduce((s, r) => s + r, 0) / listedCount;
      const variance = activeRanks.reduce((s, r) => s + (r - mean) ** 2, 0) / listedCount;
      rankStd = Number(Math.sqrt(variance).toFixed(1));
      consensus = Math.round(100 / (1 + rankStd / 7));
    }

    const medPct = median(entry.allPcts);
    const pctChange = medPct != null ? Number(medPct.toFixed(2)) : null;
    const pctMin = entry.allPcts.length > 0 ? Number(Math.min(...entry.allPcts).toFixed(2)) : null;
    const pctMax = entry.allPcts.length > 0 ? Number(Math.max(...entry.allPcts).toFixed(2)) : null;

    const threshold = getLimitThreshold(entry.code, entry.name);
    let limitState = 'normal';
    if (entry.allPcts.some((p) => p >= threshold)) {
      limitState = 'up';
    } else if (entry.allPcts.some((p) => p <= -threshold)) {
      limitState = 'down';
    }
    const limitLabel = getLimitLabel(entry.code, entry.name, limitState);

    const concepts = dedupeStrings(
      entry.allConcepts.length > 0 ? entry.allConcepts : entry.allIndustries,
      6
    );
    const popularityTags = dedupeStrings(entry.allPopTags, 5);
    const reason = entry.reasons[0] || '';

    const stock = {
      code: entry.code,
      code6: entry.code6,
      market: entry.market,
      name: entry.name,
      price: entry.price != null ? Number(entry.price.toFixed(2)) : null,
      boardsMap: entry.boardsMap,
      listedCount,
      totalListedCount,
      bestRank,
      avgRank,
      rankStd,
      consensus,
      rawHeat,
      heatScore: 0,
      pctChange,
      pctMin,
      pctMax,
      limitThreshold: threshold,
      limitState,
      limitLabel,
      concepts,
      popularityTags,
      reason,
    };

    allStocks.push(stock);
    if (listedCount > 0) {
      if (rawHeat > maxRawHeat) maxRawHeat = rawHeat;
      compositeStocks.push(stock);
    }
  }

  for (const s of compositeStocks) {
    s.heatScore = maxRawHeat > 0 ? Number(((s.rawHeat / maxRawHeat) * 100).toFixed(1)) : 0;
  }

  compositeStocks.sort((a, b) => {
    if (b.heatScore !== a.heatScore) return b.heatScore - a.heatScore;
    if (b.listedCount !== a.listedCount) return b.listedCount - a.listedCount;
    return (a.avgRank ?? 999) - (b.avgRank ?? 999);
  });

  const stocksByCode = Object.fromEntries(allStocks.map((s) => [s.code, s]));

  // Build enriched sub-board lists (preserving each board's full original list even if disabled)
  const boardLists = {};
  for (const board of BOARD_DEFS) {
    const rawItems = Array.isArray(boardsData[board.id]) ? boardsData[board.id] : [];
    const seen = new Set();
    const list = [];
    for (const item of rawItems) {
      const code = normalizeCode(item.code);
      if (!code || seen.has(code)) continue;
      seen.add(code);
      const stock = stocksByCode[code];
      const rec = stock ? stock.boardsMap[board.id] : null;
      if (!stock || !rec) continue;
      list.push({
        rank: rec.rank,
        rankChange: rec.rankChange,
        heat: rec.heat,
        pctChange: rec.pctChange ?? stock.pctChange,
        price: rec.price ?? stock.price,
        popularityTag: rec.popularityTag,
        reason: rec.reason,
        riseDay: rec.riseDay,
        lhb: rec.lhb,
        stock,
      });
    }
    list.sort((a, b) => a.rank - b.rank);
    boardLists[board.id] = list;
  }

  // KPI calculations strictly over composite pool
  const activeBoardCount = activeBoards.length;
  const resonanceThreshold = activeBoardCount <= 1 ? 1 : Math.min(3, activeBoardCount);
  let limitUpCount = 0;
  let limitDownCount = 0;
  let upCount = 0;
  let downCount = 0;
  let flatCount = 0;
  let pctSum = 0;
  let pctCnt = 0;
  let fullCoverageCount = 0;
  let resonanceCount = 0;

  for (const s of compositeStocks) {
    if (s.limitState === 'up') limitUpCount += 1;
    if (s.limitState === 'down') limitDownCount += 1;
    if (s.pctChange != null) {
      pctSum += s.pctChange;
      pctCnt += 1;
      if (s.pctChange > 0) upCount += 1;
      else if (s.pctChange < 0) downCount += 1;
      else flatCount += 1;
    } else {
      flatCount += 1;
    }
    if (s.listedCount === activeBoardCount) fullCoverageCount += 1;
    if (s.listedCount >= resonanceThreshold) resonanceCount += 1;
  }

  const kpis = {
    totalStocks: compositeStocks.length,
    activeBoardCount,
    limitUpCount,
    limitDownCount,
    upCount,
    downCount,
    flatCount,
    avgPctChange: pctCnt > 0 ? Number((pctSum / pctCnt).toFixed(2)) : 0,
    fullCoverageCount,
    resonanceThreshold,
    resonanceCount,
  };

  return {
    weightConfig: cfg,
    activeBoards,
    normalizedWeights,
    totalRawWeight,
    fallbackEqual,
    stocks: compositeStocks,
    stocksByCode,
    boardLists,
    kpis,
    concepts: Array.isArray(snapshot?.concepts) ? snapshot.concepts : [],
  };
}

export function buildStockExternalLinks(canonicalCode) {
  const code = normalizeCode(canonicalCode) || String(canonicalCode || '').toUpperCase();
  const market = code.slice(0, 2);
  const code6 = code.slice(2);
  const emMarket = market === 'SH' ? '1' : market === 'BJ' ? '0' : '0';
  return {
    ths: `https://stockpage.10jqka.com.cn/${code6}/`,
    em: `https://quote.eastmoney.com/unify/r/${emMarket}.${code6}`,
    xq: `https://xueqiu.com/S/${code}`,
    cls: `https://www.cls.cn/stock?code=${code.toLowerCase()}`,
    tgb: `https://www.tgb.cn/quotes/${code.toLowerCase()}/`,
    tdx: 'https://pul.tdx.com.cn/site/app/gzhbd/tdx-topsearch/page-main.html',
  };
}

function escapeCsvCell(value) {
  const s = value == null ? '' : String(value);
  if (/[",\r\n]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function buildCsvContent(stocks, activeBoards) {
  const boards = Array.isArray(activeBoards) ? activeBoards : [];
  const header = [
    '排名',
    '代码',
    '名称',
    '热度分',
    '上榜数',
    '最佳名次',
    '均位',
    '共识度',
    '涨跌幅(%)',
    '状态',
    '概念',
    ...boards.map((b) => `${b.shortName}名次`),
  ];

  const rows = [header.map(escapeCsvCell).join(',')];
  stocks.forEach((s, idx) => {
    const line = [
      idx + 1,
      s.code,
      s.name,
      s.heatScore != null ? s.heatScore.toFixed(1) : '',
      s.listedCount,
      s.bestRank ?? '',
      s.avgRank != null ? s.avgRank.toFixed(1) : '',
      s.consensus ?? '',
      s.pctChange != null ? s.pctChange.toFixed(2) : '',
      s.limitLabel || '正常',
      (s.concepts || []).join(' / '),
      ...boards.map((b) => (s.boardsMap?.[b.id]?.rank ?? '')),
    ];
    rows.push(line.map(escapeCsvCell).join(','));
  });

  return `\uFEFF${rows.join('\r\n')}`;
}
