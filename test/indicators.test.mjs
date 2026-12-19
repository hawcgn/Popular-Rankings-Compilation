import test from 'node:test';
import assert from 'node:assert/strict';
import { calcBOLL, calcKDJ, calcMA, calcMACD, calcVolumeMA } from '../public/indicators.js';
import {
  parseCapitalFlowResponse,
  parseKlineResponse,
  parseTencentOrderBook,
  parseTrendsResponse,
  toEastmoneySecid,
} from '../src/stock-detail.mjs';

function makeBars(closes) {
  return closes.map((c, i) => ({
    date: `2026-12-${String(i + 1).padStart(2, '0')}`,
    open: c - 0.1,
    close: c,
    high: c + 0.3,
    low: c - 0.3,
    volume: 1000 + i * 100,
    amount: 100000,
  }));
}

test('calcMA and calcVolumeMA compute exact rolling averages and warmup nulls', () => {
  const bars = makeBars([10, 12, 14, 16, 18]);
  const ma3 = calcMA(bars, 3);
  assert.deepEqual(ma3, [null, null, 12, 14, 16]);
  const vma2 = calcVolumeMA(bars, 2);
  assert.deepEqual(vma2, [null, 1050, 1150, 1250, 1350]);
});

test('calcBOLL computes mid/upper/lower bands accurately', () => {
  const bars = makeBars([10, 10, 10, 10, 10]);
  const boll = calcBOLL(bars, 5, 2);
  assert.equal(boll.mid[3], null);
  assert.equal(boll.mid[4], 10);
  assert.equal(boll.upper[4], 10);
  assert.equal(boll.lower[4], 10);

  const varying = makeBars([1, 2, 3, 4, 5]);
  const b2 = calcBOLL(varying, 5, 2);
  assert.equal(b2.mid[4], 3);
  assert.ok(Math.abs(b2.upper[4] - (3 + 2 * Math.sqrt(2))) < 1e-9);
  assert.ok(Math.abs(b2.lower[4] - (3 - 2 * Math.sqrt(2))) < 1e-9);
});

test('calcMACD and calcKDJ handle normal and single-bar datasets safely', () => {
  const bars = makeBars(Array.from({ length: 30 }, (_, i) => 10 + i * 0.5));
  const macd = calcMACD(bars, 12, 26, 9);
  assert.equal(macd.dif.length, 30);
  assert.ok(macd.dif[29] > 0);
  assert.ok(Math.abs(macd.hist[29] - 2 * (macd.dif[29] - macd.dea[29])) < 1e-9);

  const kdj = calcKDJ(bars, 9, 3, 3);
  assert.equal(kdj.k.length, 30);
  assert.ok(kdj.k[29] > 50 && kdj.k[29] <= 100);

  const oneBar = makeBars([16.49]);
  assert.equal(calcMACD(oneBar).dif[0], 0);
  assert.ok(Number.isFinite(calcKDJ(oneBar).k[0]));
});

test('toEastmoneySecid maps SH/SZ/BJ (including 920097) correctly', () => {
  assert.equal(toEastmoneySecid('SH600519'), '1.600519');
  assert.equal(toEastmoneySecid('SZ002467'), '0.002467');
  assert.equal(toEastmoneySecid('BJ920097'), '0.920097');
  assert.equal(toEastmoneySecid('920097'), '0.920097');
  assert.equal(toEastmoneySecid('INVALID'), null);
});

test('parseTencentOrderBook parses 5 bids/asks and fallback quote', () => {
  const fields = new Array(55).fill('');
  fields[1] = '二六三';
  fields[3] = '7.73';
  fields[4] = '7.45';
  fields[5] = '7.31';
  fields[6] = '5797485';
  fields[9] = '7.73'; fields[10] = '100';
  fields[11] = '7.72'; fields[12] = '200';
  fields[19] = '7.74'; fields[20] = '150';
  fields[27] = '7.78'; fields[28] = '500';
  fields[31] = '0.28'; fields[32] = '3.76';
  const raw = `v_sz002467="${fields.join('~')}";`;
  const parsed = parseTencentOrderBook(raw);
  assert.ok(parsed);
  assert.equal(parsed.bids[0].level, 1);
  assert.equal(parsed.bids[0].price, 7.73);
  assert.equal(parsed.bids[0].volume, 100);
  assert.equal(parsed.asks[0].level, 5);
  assert.equal(parsed.asks[0].price, 7.78);
  assert.equal(parsed.asks[4].level, 1);
  assert.equal(parsed.asks[4].price, 7.74);
  assert.equal(parsed.fallbackQuote.name, '二六三');
  assert.equal(parseTencentOrderBook('bad payload'), null);
});

test('parseTrendsResponse filters pre-market points and keeps fallback when only pre-market exists', () => {
  const mixed = parseTrendsResponse({
    data: {
      code: '002467',
      name: '二六三',
      preClose: 7.45,
      decimal: 2,
      trends: [
        '2026-12-18 09:15,7.45,7.45,7.45,7.45,0,0,7.45',
        '2026-12-18 09:30,7.31,7.35,7.40,7.30,1000,735000,7.35',
        '2026-12-18 09:31,7.35,7.50,7.52,7.35,2000,1500000,7.45',
      ],
    },
  }, 1);
  assert.equal(mixed.points.length, 2);
  assert.equal(mixed.points[0].time, '2026-12-18 09:30');

  const preOnly = parseTrendsResponse({
    data: {
      code: '002467',
      preClose: 7.45,
      trends: ['2026-12-18 09:20,7.50,7.50,7.50,7.50,0,0,7.50'],
    },
  }, 1);
  assert.equal(preOnly.points.length, 1);
});

test('parseKlineResponse and parseCapitalFlowResponse parse valid arrays', () => {
  const kline = parseKlineResponse({
    data: {
      code: '920097',
      name: 'N泓毅',
      decimal: 2,
      preKPrice: 13.49,
      klines: ['2026-12-18,15.11,16.49,18.53,15.11,427923,722105352.86,25.35,22.24,3.00,93.49'],
    },
  });
  assert.equal(kline.bars.length, 1);
  assert.equal(kline.bars[0].close, 16.49);
  assert.equal(kline.bars[0].turnover, 93.49);

  const flow = parseCapitalFlowResponse({
    data: {
      klines: ['2026-12-18,-19669873.0,-5797739.0,25686736.0,-3875318.0,-15794555.0,-2.72,-0.80,3.56,-0.54,-2.19,16.49,22.24,0,0'],
    },
  });
  assert.equal(flow.length, 1);
  assert.equal(flow[0].mainNet, -19669873);
  assert.equal(flow[0].pctChange, 22.24);
});
