import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BOARD_DEFS,
  aggregateSnapshot,
  buildCsvContent,
  buildStockExternalLinks,
  createDefaultWeightConfig,
  getLimitThreshold,
  normalizeCode,
} from '../public/scoring.js';
import { parseKaipanlaHot, parseTaogubaHot } from '../src/fetchers.mjs';

test('normalizeCode normalizes SH/SZ/BJ codes and rejects indices/non-A-shares', () => {
  assert.equal(normalizeCode('sh600418'), 'SH600418');
  assert.equal(normalizeCode('SZ002119'), 'SZ002119');
  assert.equal(normalizeCode('000158', 33), 'SZ000158');
  assert.equal(normalizeCode('600519', '1'), 'SH600519');
  assert.equal(normalizeCode('300308'), 'SZ300308');
  assert.equal(normalizeCode('688981'), 'SH688981');
  assert.equal(normalizeCode('920001'), 'BJ920001');
  assert.equal(normalizeCode('000158.SZ'), 'SZ000158');

  // Reject indices & non-A-share tickers
  assert.equal(normalizeCode('SH000001'), null);
  assert.equal(normalizeCode('SZ399001'), null);
  assert.equal(normalizeCode('00700'), null);
  assert.equal(normalizeCode('AAPL'), null);
  assert.equal(normalizeCode(''), null);
});

test('getLimitThreshold respects main board, ChiNext/STAR, BSE, and ST rules', () => {
  assert.equal(getLimitThreshold('SH600519', '贵州茅台'), 9.8);
  assert.equal(getLimitThreshold('SZ000158', '常山北明'), 9.8);
  assert.equal(getLimitThreshold('SZ002001', '*ST某股'), 4.8);
  assert.equal(getLimitThreshold('SZ300308', '中际旭创'), 19.6);
  assert.equal(getLimitThreshold('SH688981', '中芯国际'), 19.6);
  assert.equal(getLimitThreshold('BJ920001', '北证样例'), 29.5);
});

test('aggregateSnapshot responds dynamically to custom weights and disabled boards', () => {
  const snapshot = {
    generatedAtText: '2026-12-19 15:00:00',
    boards: {
      ths_day: [
        { code: 'SZ000158', name: '常山北明', rank: 1, pctChange: 10.01, concepts: ['华为昇腾'] },
        { code: 'SH600519', name: '贵州茅台', rank: 20, pctChange: 1.2, concepts: ['白酒'] },
      ],
      em_hot: [
        { code: 'SZ000158', name: '常山北明', rank: 2, pctChange: 10.01 },
        { code: 'SZ300308', name: '中际旭创', rank: 1, pctChange: 12.5 },
      ],
      xq_hot: [
        { code: 'SH600519', name: '贵州茅台', rank: 1, pctChange: 1.2 },
      ],
    },
    concepts: [],
  };

  // Case 1: Heavy THS 24h weight -> SZ000158 should rank #1
  const heavyThs = createDefaultWeightConfig();
  for (const b of BOARD_DEFS) heavyThs[b.id] = { enabled: false, weight: 0 };
  heavyThs.ths_day = { enabled: true, weight: 80 };
  heavyThs.xq_hot = { enabled: true, weight: 20 };
  const agg1 = aggregateSnapshot(snapshot, heavyThs);
  assert.equal(agg1.stocks[0].code, 'SZ000158');
  assert.equal(agg1.stocks[0].heatScore, 100);
  assert.equal(agg1.stocks[0].listedCount, 1);
  assert.equal(agg1.stocks[0].limitState, 'up');
  assert.equal(agg1.stocks[0].limitLabel, '涨停');
  // Disabling em_hot means SZ300308 is excluded from composite pool
  assert.equal(agg1.stocks.find((s) => s.code === 'SZ300308'), undefined);

  // Case 2: Heavy XQ weight -> SH600519 should rank #1
  const heavyXq = createDefaultWeightConfig();
  for (const b of BOARD_DEFS) heavyXq[b.id] = { enabled: false, weight: 0 };
  heavyXq.ths_day = { enabled: true, weight: 10 };
  heavyXq.xq_hot = { enabled: true, weight: 90 };
  const agg2 = aggregateSnapshot(snapshot, heavyXq);
  assert.equal(agg2.stocks[0].code, 'SH600519');
  assert.equal(agg2.stocks[0].listedCount, 2);
  assert.ok(agg2.stocks[0].consensus != null && agg2.stocks[0].consensus < 100);
});

test('consensus is 100 for identical ranks, lower for divergent ranks, and null for single board', () => {
  const snapshot = {
    boards: {
      ths_day: [
        { code: 'SZ000001', name: '一致股', rank: 5, pctChange: 2 },
        { code: 'SZ000002', name: '分歧股', rank: 1, pctChange: 3 },
        { code: 'SZ000003', name: '单榜股', rank: 1, pctChange: 5 },
      ],
      em_hot: [
        { code: 'SZ000001', name: '一致股', rank: 5, pctChange: 2 },
        { code: 'SZ000002', name: '分歧股', rank: 51, pctChange: 3 },
      ],
    },
    concepts: [],
  };
  const cfg = createDefaultWeightConfig();
  for (const b of BOARD_DEFS) cfg[b.id] = { enabled: false, weight: 0 };
  cfg.ths_day = { enabled: true, weight: 50 };
  cfg.em_hot = { enabled: true, weight: 50 };

  const agg = aggregateSnapshot(snapshot, cfg);
  assert.equal(agg.stocksByCode.SZ000001.consensus, 100);
  assert.equal(agg.stocksByCode.SZ000002.rankStd, 25);
  assert.ok(agg.stocksByCode.SZ000002.consensus < 30);
  assert.equal(agg.stocksByCode.SZ000003.consensus, null);
});

test('fallbackEqual triggers safely when enabled weights are all 0', () => {
  const snapshot = {
    boards: {
      ths_day: [{ code: 'SZ000158', name: '常山北明', rank: 1, pctChange: 3 }],
      em_hot: [{ code: 'SH600519', name: '贵州茅台', rank: 1, pctChange: 1 }],
    },
  };
  const cfg = createDefaultWeightConfig();
  for (const b of BOARD_DEFS) cfg[b.id] = { enabled: true, weight: 0 };
  const agg = aggregateSnapshot(snapshot, cfg);
  assert.equal(agg.fallbackEqual, true);
  assert.equal(agg.stocks.length, 2);
});

test('buildCsvContent includes UTF-8 BOM, headers, and escapes commas/quotes', () => {
  const csv = buildCsvContent(
    [
      {
        code: 'SZ000158',
        name: '常山,北明',
        heatScore: 100,
        listedCount: 2,
        bestRank: 1,
        avgRank: 1.5,
        consensus: 93,
        pctChange: 1.09,
        limitLabel: '',
        concepts: ['华为"昇腾"', 'IT服务'],
        boardsMap: { ths_day: { rank: 1 }, em_hot: { rank: 2 } },
      },
    ],
    [BOARD_DEFS[0], BOARD_DEFS[1]]
  );
  assert.ok(csv.startsWith('\uFEFF排名,代码,名称,'));
  assert.ok(csv.includes('"常山,北明"'));
  assert.ok(csv.includes('"华为""昇腾"" / IT服务"'));
  assert.ok(csv.includes('1,2'));
});

test('buildStockExternalLinks produces valid official URLs', () => {
  const links = buildStockExternalLinks('SH600519');
  assert.equal(links.ths, 'https://stockpage.10jqka.com.cn/600519/');
  assert.equal(links.em, 'https://quote.eastmoney.com/unify/r/1.600519');
  assert.equal(links.xq, 'https://xueqiu.com/S/SH600519');
  assert.equal(links.cls, 'https://www.cls.cn/stock?code=sh600519');
  assert.equal(links.tgb, 'https://www.tgb.cn/quotes/sh600519/');
});

test('BOARD_DEFS includes kpl_hot and tgb_hot with default enabled weights summing to 100', () => {
  const ids = BOARD_DEFS.map((b) => b.id);
  assert.ok(ids.includes('kpl_hot'));
  assert.ok(ids.includes('tgb_hot'));
  const enabledSum = BOARD_DEFS.filter((b) => b.defaultEnabled).reduce((s, b) => s + b.defaultWeight, 0);
  assert.equal(enabledSum, 100);
});

test('parseKaipanlaHot parses codes, ranks, rankChange, pctChange and deduplicates', () => {
  const parsed = parseKaipanlaHot({
    Day: '2026-12-18',
    List: [
      ['002467', '二六三', 3.76, 2, 1, 0, 0],
      ['600376', '首开股份', 6.59, -1, 3, 0, 0],
      ['002467', '二六三', 3.76, 0, 4, 0, 0],
      ['000158', '常山北明', 1.09, 4, 2, 0, 0],
    ],
  });
  assert.equal(parsed.length, 3);
  assert.equal(parsed[0].code, 'SZ002467');
  assert.equal(parsed[0].rank, 1);
  assert.equal(parsed[0].rankChange, 2);
  assert.equal(parsed[0].pctChange, 3.76);
  assert.equal(parsed[1].code, 'SZ000158');
  assert.equal(parsed[2].code, 'SH600376');
});

test('parseTaogubaHot parses fullCode, concepts, linkingBoard, continuenum and reason', () => {
  const parsed = parseTaogubaHot({
    status: true,
    dto: [
      {
        fullCode: 'sz000721',
        stockName: '西安饮食',
        ranking: 1,
        continuenum: 12,
        popularValue: 22,
        linkingBoard: '13天8板',
        reason: '关联交易议案',
        gnList: [{ gnName: '旅游' }, { gnName: '预制菜' }],
      },
      {
        fullCode: 'sh600376',
        stockName: '首开股份',
        ranking: 2,
        continuenum: 1,
        popularValue: 13,
        linkingBoard: '',
        reason: '',
        gnList: [],
      },
    ],
  });
  assert.equal(parsed.length, 2);
  assert.equal(parsed[0].code, 'SZ000721');
  assert.equal(parsed[0].heat, 22);
  assert.equal(parsed[0].riseDay, '13天8板');
  assert.equal(parsed[0].popularityTag, '连续12次上榜');
  assert.equal(parsed[0].reason, '关联交易议案');
  assert.deepEqual(parsed[0].concepts, ['旅游', '预制菜']);
  assert.equal(parsed[1].popularityTag, '');
});
