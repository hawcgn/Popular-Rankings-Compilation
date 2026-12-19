import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { fetchAllSources } from './src/fetchers.mjs';
import { fetchStockChart, fetchStockDetail } from './src/stock-detail.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.join(__dirname, 'public');
const DATA_DIR = path.join(__dirname, 'data');
const LATEST_FILE = path.join(DATA_DIR, 'latest.json');

const PORT = Number(process.env.PORT) || 3456;
const HOST = process.env.HOST || '127.0.0.1';
const CACHE_TTL_MS = 60_000;
const STOCK_CACHE_MAX = 200;

const stockCache = new Map();

function getStockCached(key, ttlMs, force, loader) {
  const now = Date.now();
  const hit = stockCache.get(key);
  if (!force && hit && hit.data && now - hit.atMs < ttlMs) {
    return Promise.resolve(hit.data);
  }
  if (!force && hit && hit.inFlight) {
    return hit.inFlight;
  }
  const inFlight = loader()
    .then((data) => {
      if (stockCache.size >= STOCK_CACHE_MAX) {
        const oldestKey = stockCache.keys().next().value;
        if (oldestKey) stockCache.delete(oldestKey);
      }
      stockCache.set(key, { data, atMs: Date.now(), inFlight: null });
      return data;
    })
    .catch((err) => {
      if (hit && hit.data) {
        stockCache.set(key, { ...hit, inFlight: null });
      } else {
        stockCache.delete(key);
      }
      throw err;
    });
  stockCache.set(key, { data: hit?.data || null, atMs: hit?.atMs || 0, inFlight });
  return inFlight;
}

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
};

let cachedSnapshot = null;
let cachedAtMs = 0;
let inFlightPromise = null;

async function loadDiskSnapshot() {
  try {
    const raw = await fs.readFile(LATEST_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    if (parsed && parsed.boards && parsed.generatedAt) {
      cachedSnapshot = parsed;
      const t = Date.parse(parsed.generatedAt);
      cachedAtMs = Number.isFinite(t) ? t : 0;
    }
  } catch {
    // No prior cache on disk
  }
}

async function persistSnapshot(snapshot) {
  try {
    await fs.mkdir(DATA_DIR, { recursive: true });
    await fs.writeFile(LATEST_FILE, JSON.stringify(snapshot, null, 2), 'utf8');
  } catch (err) {
    console.warn('缓存写入失败:', err?.message || err);
  }
}

async function getSnapshot(force = false) {
  const age = Date.now() - cachedAtMs;
  if (!force && cachedSnapshot && age >= 0 && age < CACHE_TTL_MS) {
    return cachedSnapshot;
  }

  if (inFlightPromise) {
    return inFlightPromise;
  }

  inFlightPromise = fetchAllSources(cachedSnapshot)
    .then((snap) => {
      cachedSnapshot = snap;
      cachedAtMs = Date.now();
      persistSnapshot(snap);
      return snap;
    })
    .finally(() => {
      inFlightPromise = null;
    });

  return inFlightPromise;
}

function sendJson(res, statusCode, data) {
  const body = JSON.stringify(data);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

async function serveStatic(res, pathname) {
  const decoded = decodeURIComponent(pathname === '/' ? '/index.html' : pathname);
  const resolved = path.resolve(PUBLIC_DIR, `.${decoded}`);
  if (!resolved.startsWith(PUBLIC_DIR + path.sep) && resolved !== path.join(PUBLIC_DIR, 'index.html')) {
    res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Forbidden');
    return;
  }

  try {
    const stat = await fs.stat(resolved);
    if (!stat.isFile()) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not Found');
      return;
    }
    const ext = path.extname(resolved).toLowerCase();
    const mime = MIME_TYPES[ext] || 'application/octet-stream';
    const content = await fs.readFile(resolved);
    res.writeHead(200, {
      'Content-Type': mime,
      'Cache-Control': 'no-cache',
    });
    res.end(content);
  } catch {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Not Found');
  }
}

const server = http.createServer(async (req, res) => {
  try {
    const reqUrl = new URL(req.url || '/', `http://${HOST}:${PORT}`);
    const pathname = reqUrl.pathname;

    if (pathname === '/api/hots' && req.method === 'GET') {
      const force = reqUrl.searchParams.get('force') === '1';
      const snap = await getSnapshot(force);
      sendJson(res, 200, snap);
      return;
    }

    if (pathname === '/api/health' && req.method === 'GET') {
      sendJson(res, 200, {
        ok: true,
        generatedAt: cachedSnapshot?.generatedAt || null,
        generatedAtText: cachedSnapshot?.generatedAtText || null,
        sources: cachedSnapshot?.sources || {},
      });
      return;
    }

    const detailMatch = pathname.match(/^\/api\/stock\/([^/]+)\/detail$/);
    if (detailMatch && req.method === 'GET') {
      const code = decodeURIComponent(detailMatch[1]);
      const force = reqUrl.searchParams.get('force') === '1';
      try {
        const data = await getStockCached(`detail:${code.toUpperCase()}`, 15_000, force, () =>
          fetchStockDetail(code)
        );
        sendJson(res, 200, data);
      } catch (err) {
        const status = err?.statusCode || 502;
        sendJson(res, status, { error: err instanceof Error ? err.message : String(err) });
      }
      return;
    }

    const chartMatch = pathname.match(/^\/api\/stock\/([^/]+)\/chart$/);
    if (chartMatch && req.method === 'GET') {
      const code = decodeURIComponent(chartMatch[1]);
      const period = reqUrl.searchParams.get('period') || '1d';
      const force = reqUrl.searchParams.get('force') === '1';
      const ttl = period === '1d' || period === '5d' ? 15_000 : 60_000;
      try {
        const data = await getStockCached(
          `chart:${code.toUpperCase()}:${period}`,
          ttl,
          force,
          () => fetchStockChart(code, period)
        );
        sendJson(res, 200, data);
      } catch (err) {
        const status = err?.statusCode || 502;
        sendJson(res, status, { error: err instanceof Error ? err.message : String(err) });
      }
      return;
    }

    if (req.method === 'GET' || req.method === 'HEAD') {
      await serveStatic(res, pathname);
      return;
    }

    res.writeHead(405, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Method Not Allowed');
  } catch (err) {
    console.error('请求处理异常:', err);
    sendJson(res, 500, { error: err instanceof Error ? err.message : 'Internal Server Error' });
  }
});

loadDiskSnapshot().then(() => {
  server.listen(PORT, HOST, () => {
    console.log(`A股人气榜多源汇总服务已启动: http://${HOST}:${PORT}`);
  });
});
