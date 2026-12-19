import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { BOARD_DEFS } from '../public/scoring.js';
import { fetchAllSources } from './fetchers.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.resolve(__dirname, '..', 'data');
const LATEST_FILE = path.join(DATA_DIR, 'latest.json');

async function readPrevious() {
  try {
    const raw = await fs.readFile(LATEST_FILE, 'utf8');
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

async function main() {
  const prev = await readPrevious();
  console.log('开始抓取多源 A 股人气榜数据...');
  const snapshot = await fetchAllSources(prev);

  await fs.mkdir(DATA_DIR, { recursive: true });
  await fs.writeFile(LATEST_FILE, JSON.stringify(snapshot, null, 2), 'utf8');

  console.log(`\n快照已写入: ${LATEST_FILE}`);
  console.log(`生成时间: ${snapshot.generatedAtText}\n`);

  for (const b of BOARD_DEFS) {
    const s = snapshot.sources[b.id];
    const items = snapshot.boards[b.id] || [];
    const top3 = items.slice(0, 3).map((x) => `${x.rank}.${x.name || x.code}`).join(' / ');
    const errSuffix = s.error ? ` [err: ${s.error}]` : '';
    console.log(
      `${b.name.padEnd(14, ' ')} | ${s.status.padEnd(6, ' ')} | ${String(s.count).padStart(3, ' ')} 只 | ${String(s.latencyMs).padStart(4, ' ')}ms | ${top3}${errSuffix}`
    );
  }
  const cs = snapshot.conceptStatus;
  console.log(
    `${'同花顺概念热度'.padEnd(14, ' ')} | ${cs.status.padEnd(6, ' ')} | ${String(cs.count).padStart(3, ' ')} 个 | ${String(cs.latencyMs).padStart(4, ' ')}ms | ${snapshot.concepts.slice(0, 3).map((c) => `${c.order}.${c.name}`).join(' / ')}${cs.error ? ` [err: ${cs.error}]` : ''}`
  );
}

main().catch((err) => {
  console.error('抓取失败:', err);
  process.exitCode = 1;
});
