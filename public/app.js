import {
  BOARD_DEFS,
  BOARD_MAP,
  WEIGHT_PRESETS,
  aggregateSnapshot,
  buildCsvContent,
  buildStockExternalLinks,
  createDefaultWeightConfig,
  matchPresetId,
  normalizeCode,
  sanitizeWeightConfig,
} from './scoring.js';
import { StockChartController } from './stock-chart.js';

const STORAGE_WEIGHT_KEY = 'ashare_hot_weights_v2';
const STORAGE_THEME_KEY = 'ashare_hot_theme_v1';
const AUTO_REFRESH_INTERVAL_SEC = 300;

const state = {
  snapshot: null,
  weightConfig: loadWeightConfig(),
  aggregated: null,
  activeTab: 'composite',
  activeSubBoard: BOARD_DEFS[0].id,
  searchQuery: '',
  quickFilter: 'all',
  conceptFilter: '',
  resonanceMin: null, // null means auto (kpis.resonanceThreshold)
  sortByTab: {
    composite: { key: 'heatScore', dir: 'desc' },
    resonance: { key: 'listedCount', dir: 'desc' },
    divergence: { key: 'consensus', dir: 'asc' },
    concepts: { key: 'order', dir: 'asc' },
    subboards: { key: 'rank', dir: 'asc' },
  },
  expandedCode: null,
  highlightCode: null,
  highlightTimer: null,
  weightPanelOpen: false,
  autoRefreshEnabled: true,
  countdownSec: AUTO_REFRESH_INTERVAL_SEC,
  loading: false,
  theme: document.documentElement.dataset.theme === 'light' ? 'light' : 'obsidian',
  modal: {
    open: false,
    code: null,
    period: '1d',
    mainOverlay: 'MA',
    subIndicator: 'VOL',
    sideTab: 'orderbook',
    detail: null,
    chart: null,
    reqSeq: 0,
    detailLoading: false,
    chartLoading: false,
    error: '',
  },
};

let popoverHideTimer = null;
let toastTimer = null;
let currentPopoverCode = null;
let chartCtrl = null;

// DOM references
const el = {
  weightToggleBtn: document.getElementById('weightToggleBtn'),
  weightPresetBadge: document.getElementById('weightPresetBadge'),
  weightPanel: document.getElementById('weightPanel'),
  presetList: document.getElementById('presetList'),
  weightSumHint: document.getElementById('weightSumHint'),
  weightFallbackNotice: document.getElementById('weightFallbackNotice'),
  weightGrid: document.getElementById('weightGrid'),
  normalizeWeightsBtn: document.getElementById('normalizeWeightsBtn'),
  resetWeightsBtn: document.getElementById('resetWeightsBtn'),
  closeWeightsBtn: document.getElementById('closeWeightsBtn'),
  refreshBtn: document.getElementById('refreshBtn'),
  refreshIcon: document.getElementById('refreshIcon'),
  autoBtn: document.getElementById('autoBtn'),
  autoText: document.getElementById('autoText'),
  snapText: document.getElementById('snapText'),
  snapMeta: document.getElementById('snapMeta'),
  sourceHealthTip: document.getElementById('sourceHealthTip'),
  kpiStrip: document.getElementById('kpiStrip'),
  kpiTotal: document.getElementById('kpiTotal'),
  kpiTotalSub: document.getElementById('kpiTotalSub'),
  kpiLimitUp: document.getElementById('kpiLimitUp'),
  kpiLimitDown: document.getElementById('kpiLimitDown'),
  kpiBreadth: document.getElementById('kpiBreadth'),
  kpiFlat: document.getElementById('kpiFlat'),
  kpiAvgPct: document.getElementById('kpiAvgPct'),
  kpiFullCov: document.getElementById('kpiFullCov'),
  kpiFullCovSub: document.getElementById('kpiFullCovSub'),
  kpiResonance: document.getElementById('kpiResonance'),
  kpiResonanceSub: document.getElementById('kpiResonanceSub'),
  toolbar: document.getElementById('toolbar'),
  searchInput: document.getElementById('searchInput'),
  searchClearBtn: document.getElementById('searchClearBtn'),
  quickFilterGroup: document.getElementById('quickFilterGroup'),
  exportCsvBtn: document.getElementById('exportCsvBtn'),
  conceptFilterChip: document.getElementById('conceptFilterChip'),
  viewCaption: document.getElementById('viewCaption'),
  resonanceControls: document.getElementById('resonanceControls'),
  subBoardControls: document.getElementById('subBoardControls'),
  mainContent: document.getElementById('mainContent'),
  stockPopover: document.getElementById('stockPopover'),
  toast: document.getElementById('toast'),
  themeToggleBtn: document.getElementById('themeToggleBtn'),
  themeIcon: document.getElementById('themeIcon'),
  themeLabel: document.getElementById('themeLabel'),
  stockModal: document.getElementById('stockModal'),
  smStockName: document.getElementById('smStockName'),
  smStockCode: document.getElementById('smStockCode'),
  smRankBadge: document.getElementById('smRankBadge'),
  smIndustryBadge: document.getElementById('smIndustryBadge'),
  smPrice: document.getElementById('smPrice'),
  smChange: document.getElementById('smChange'),
  smPct: document.getElementById('smPct'),
  smQuoteTime: document.getElementById('smQuoteTime'),
  smStatsGrid: document.getElementById('smStatsGrid'),
  smRefreshBtn: document.getElementById('smRefreshBtn'),
  smThsLink: document.getElementById('smThsLink'),
  smPeriodTabs: document.getElementById('smPeriodTabs'),
  smIndicatorBar: document.getElementById('smIndicatorBar'),
  chartReadout: document.getElementById('chartReadout'),
  stockChartCanvas: document.getElementById('stockChartCanvas'),
  smChartLoading: document.getElementById('smChartLoading'),
  smChartHint: document.getElementById('smChartHint'),
  smExtLinks: document.getElementById('smExtLinks'),
  smSideContent: document.getElementById('smSideContent'),
};

function escapeHtml(val) {
  return String(val == null ? '' : val)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function loadWeightConfig() {
  try {
    const raw = localStorage.getItem(STORAGE_WEIGHT_KEY);
    if (!raw) return createDefaultWeightConfig();
    return sanitizeWeightConfig(JSON.parse(raw));
  } catch {
    return createDefaultWeightConfig();
  }
}

function saveWeightConfig() {
  try {
    localStorage.setItem(STORAGE_WEIGHT_KEY, JSON.stringify(state.weightConfig));
  } catch {
    // Ignore storage quota errors
  }
}

function showToast(msg, duration = 2600) {
  clearTimeout(toastTimer);
  el.toast.textContent = msg;
  el.toast.classList.remove('hidden');
  toastTimer = setTimeout(() => {
    el.toast.classList.add('hidden');
  }, duration);
}

function formatPct(pct) {
  if (pct == null || !Number.isFinite(pct)) return '—';
  const sign = pct > 0 ? '+' : '';
  return `${sign}${pct.toFixed(2)}%`;
}

function pctClass(pct) {
  if (pct == null || !Number.isFinite(pct) || pct === 0) return 'color-flat';
  return pct > 0 ? 'color-up' : 'color-down';
}

function formatCountdown(sec) {
  const s = Math.max(0, Math.floor(sec));
  const mm = String(Math.floor(s / 60)).padStart(2, '0');
  const ss = String(s % 60).padStart(2, '0');
  return `${mm}:${ss}`;
}

function formatRankChange(chg) {
  const n = Number(chg) || 0;
  if (n > 0) return `<span class="chg-badge chg-up">↑${n}</span>`;
  if (n < 0) return `<span class="chg-badge chg-down">↓${Math.abs(n)}</span>`;
  return '<span class="chg-badge chg-flat">—</span>';
}

function formatHeatValue(val) {
  if (val == null || !Number.isFinite(val)) return '';
  if (val >= 10000) return `${(val / 10000).toFixed(1)}万`;
  return String(Math.round(val));
}

function getEffectiveResonanceMin() {
  const kpis = state.aggregated?.kpis;
  if (!kpis) return 3;
  const maxB = Math.max(1, kpis.activeBoardCount);
  if (state.resonanceMin != null) {
    return Math.min(maxB, Math.max(1, state.resonanceMin));
  }
  return kpis.resonanceThreshold;
}

function recomputeAndRender() {
  if (!state.snapshot) return;
  state.aggregated = aggregateSnapshot(state.snapshot, state.weightConfig);
  updatePresetBadge();
  renderHeaderMeta();
  renderWeightPanel();
  renderKpis();
  renderCurrentView();
}

function updatePresetBadge() {
  const presetId = matchPresetId(state.weightConfig);
  const preset = WEIGHT_PRESETS.find((p) => p.id === presetId);
  el.weightPresetBadge.textContent = preset ? preset.label : '自定义';
}

function renderHeaderMeta() {
  const snap = state.snapshot;
  const agg = state.aggregated;
  if (!snap || !agg) return;

  const okCount = BOARD_DEFS.filter((b) => snap.sources?.[b.id]?.status === 'ok').length;
  const cachedCount = BOARD_DEFS.filter((b) => snap.sources?.[b.id]?.status === 'cached').length;
  const onlineTotal = okCount + cachedCount;

  el.snapText.textContent = `数据更新 ${snap.generatedAtText || '--'}`;
  el.snapMeta.textContent = `${onlineTotal}/${BOARD_DEFS.length} 榜在线 · 池内 ${agg.kpis.totalStocks} 只`;

  const rows = BOARD_DEFS.map((b) => {
    const s = snap.sources?.[b.id] || { status: 'error', count: 0, latencyMs: 0, error: '无数据' };
    const statusText = s.status === 'ok' ? '实时' : s.status === 'cached' ? '缓存' : '异常';
    const wPct = ((agg.normalizedWeights[b.id] || 0) * 100).toFixed(0);
    return `
      <div class="health-row">
        <span><span class="health-dot ${escapeHtml(s.status)}"></span>${escapeHtml(b.shortName)} (${statusText})</span>
        <span>${s.count}只 · ${s.latencyMs}ms · 权重${wPct}%</span>
      </div>
    `;
  }).join('');

  const cs = snap.conceptStatus;
  const cRow = cs ? `
    <div class="health-row" style="border-top:1px solid rgba(255,255,255,0.12);margin-top:4px;padding-top:5px;">
      <span><span class="health-dot ${escapeHtml(cs.status)}"></span>同花顺概念热度</span>
      <span>${cs.count}个 · ${cs.latencyMs}ms</span>
    </div>
  ` : '';
  el.sourceHealthTip.innerHTML = `<div style="font-weight:700;margin-bottom:4px;">数据源实时状态</div>${rows}${cRow}`;
}

function renderWeightPanel() {
  const agg = state.aggregated;
  const cfg = state.weightConfig;
  const presetId = matchPresetId(cfg);

  el.presetList.innerHTML = WEIGHT_PRESETS.map(
    (p) =>
      `<button type="button" class="preset-btn ${p.id === presetId ? 'active' : ''}" data-preset="${escapeHtml(p.id)}" title="${escapeHtml(p.fullLabel)}">${escapeHtml(p.label)}</button>`
  ).join('');

  const enabledSum = BOARD_DEFS.reduce(
    (sum, b) => sum + (cfg[b.id]?.enabled ? cfg[b.id].weight : 0),
    0
  );
  el.weightSumHint.textContent = `启用项权重和：${enabledSum}（自动归一化计算）`;
  el.weightFallbackNotice.classList.toggle('hidden', !agg?.fallbackEqual);

  el.weightGrid.innerHTML = BOARD_DEFS.map((b) => {
    const entry = cfg[b.id] || { enabled: false, weight: 0 };
    const share = agg ? (agg.normalizedWeights[b.id] || 0) * 100 : 0;
    const count = state.snapshot?.sources?.[b.id]?.count ?? 0;
    return `
      <div class="weight-card ${entry.enabled ? 'enabled' : 'disabled'}" data-board-card="${escapeHtml(b.id)}">
        <div class="wc-head">
          <div class="wc-title">
            <span class="board-dot" style="background:${escapeHtml(b.color)};"></span>
            <span>${escapeHtml(b.name)}</span>
            <span class="wc-count">${count}只</span>
          </div>
          <label class="wc-switch">
            <input type="checkbox" data-weight-enable="${escapeHtml(b.id)}" ${entry.enabled ? 'checked' : ''} />
            <span>启用</span>
          </label>
        </div>
        <div class="wc-controls">
          <input class="wc-slider" type="range" min="0" max="100" step="5" value="${entry.weight}" data-weight-slider="${escapeHtml(b.id)}" ${entry.enabled ? '' : 'disabled'} />
          <input class="wc-num" type="number" min="0" max="100" step="1" value="${entry.weight}" data-weight-num="${escapeHtml(b.id)}" ${entry.enabled ? '' : 'disabled'} />
          <span class="wc-share">占比 ${share.toFixed(1)}%</span>
        </div>
        <div class="wc-foot">
          <button class="wc-link" type="button" data-jump-subboard="${escapeHtml(b.id)}">查看分榜 →</button>
          <a class="wc-link wc-link-muted" href="${escapeHtml(b.officialRankUrl)}" target="_blank" rel="noopener noreferrer">官方原榜 ↗</a>
        </div>
      </div>
    `;
  }).join('');
}

function renderKpis() {
  const kpis = state.aggregated?.kpis;
  if (!kpis) return;

  el.kpiTotal.textContent = String(kpis.totalStocks);
  el.kpiTotalSub.textContent = `${kpis.activeBoardCount} 个有效榜单去重`;
  el.kpiLimitUp.textContent = String(kpis.limitUpCount);
  el.kpiLimitDown.textContent = String(kpis.limitDownCount);
  el.kpiBreadth.textContent = `${kpis.upCount} / ${kpis.downCount}`;
  el.kpiFlat.textContent = `平盘 ${kpis.flatCount} 只`;

  el.kpiAvgPct.textContent = formatPct(kpis.avgPctChange);
  el.kpiAvgPct.className = `kpi-value ${pctClass(kpis.avgPctChange)}`;

  el.kpiFullCov.textContent = String(kpis.fullCoverageCount);
  el.kpiFullCovSub.textContent = `${kpis.activeBoardCount} 个有效榜全上榜`;

  el.kpiResonance.textContent = String(kpis.resonanceCount);
  el.kpiResonanceSub.textContent = `≥${kpis.resonanceThreshold} 个有效榜单`;
}

function matchesCommonFilters(stock) {
  const q = state.searchQuery.trim().toLowerCase();
  if (q) {
    const hay = `${stock.code} ${stock.code6} ${stock.name} ${(stock.concepts || []).join(' ')}`.toLowerCase();
    if (!hay.includes(q)) return false;
  }

  if (state.conceptFilter) {
    const hasConcept = (stock.concepts || []).some(
      (c) => c === state.conceptFilter || c.includes(state.conceptFilter)
    );
    if (!hasConcept) return false;
  }

  const resThreshold = state.aggregated?.kpis?.resonanceThreshold ?? 3;
  switch (state.quickFilter) {
    case 'limitUp':
      return stock.limitState === 'up';
    case 'up':
      return stock.pctChange != null && stock.pctChange > 0;
    case 'down':
      return stock.pctChange != null && stock.pctChange < 0;
    case 'resonance':
      return stock.listedCount >= resThreshold;
    case 'soloHot':
      return stock.listedCount === 1 && stock.pctChange != null && stock.pctChange >= 5;
    default:
      return true;
  }
}

function compareValues(aVal, bVal, dir) {
  const mult = dir === 'asc' ? 1 : -1;
  const aMissing = aVal == null || Number.isNaN(aVal);
  const bMissing = bVal == null || Number.isNaN(bVal);
  if (aMissing && bMissing) return 0;
  if (aMissing) return 1;
  if (bMissing) return -1;
  if (typeof aVal === 'string' && typeof bVal === 'string') {
    return aVal.localeCompare(bVal, 'zh-CN') * mult;
  }
  return (aVal - bVal) * mult;
}

function sortStocks(list, sortCfg) {
  const sorted = list.slice();
  sorted.sort((a, b) => {
    let cmp = 0;
    switch (sortCfg.key) {
      case 'code':
        cmp = compareValues(a.code, b.code, sortCfg.dir);
        break;
      case 'heatScore':
        cmp = compareValues(a.heatScore, b.heatScore, sortCfg.dir);
        break;
      case 'listedCount':
        cmp = compareValues(a.listedCount, b.listedCount, sortCfg.dir);
        break;
      case 'bestRank':
        cmp = compareValues(a.bestRank, b.bestRank, sortCfg.dir);
        break;
      case 'avgRank':
        cmp = compareValues(a.avgRank, b.avgRank, sortCfg.dir);
        break;
      case 'consensus':
        cmp = compareValues(a.consensus, b.consensus, sortCfg.dir);
        break;
      case 'pctChange':
        cmp = compareValues(a.pctChange, b.pctChange, sortCfg.dir);
        break;
      case 'concept':
        cmp = compareValues(a.concepts?.[0] || '', b.concepts?.[0] || '', sortCfg.dir);
        break;
      default:
        cmp = compareValues(a.heatScore, b.heatScore, 'desc');
    }
    if (cmp !== 0) return cmp;
    return compareValues(a.heatScore, b.heatScore, 'desc') || compareValues(a.avgRank, b.avgRank, 'asc');
  });
  return sorted;
}

function renderCoverageDots(stock) {
  const activeBoards = state.aggregated?.activeBoards || [];
  const dots = activeBoards.map((b) => {
    const rec = stock.boardsMap[b.id];
    if (rec) {
      return `<button type="button" class="cov-dot on" style="background:${escapeHtml(b.color)};" data-jump-board="${escapeHtml(b.id)}" data-jump-code="${escapeHtml(stock.code)}" title="${escapeHtml(b.name)}：第 ${rec.rank} 名（点击跳转分榜）" aria-label="${escapeHtml(b.name)}第${rec.rank}名"></button>`;
    }
    return `<span class="cov-dot off" title="${escapeHtml(b.name)}：未上榜"></span>`;
  }).join('');

  return `
    <div class="cov-cell" data-pop-trigger="${escapeHtml(stock.code)}">
      <span class="cov-dots">${dots}</span>
      <span class="cov-count">${stock.listedCount}</span>
    </div>
  `;
}

function renderConceptInline(stock) {
  const top = (stock.concepts || []).slice(0, 2);
  if (top.length === 0) return '<span class="color-flat">—</span>';
  return top
    .map(
      (c) =>
        `<button type="button" class="concept-inline-link" data-filter-concept="${escapeHtml(c)}" title="筛选「${escapeHtml(c)}」相关个股">${escapeHtml(c)}</button>`
    )
    .join(' · ');
}

function renderExpandedDetail(stock, colSpan) {
  const activeBoards = state.aggregated?.activeBoards || [];
  const activeIdSet = new Set(activeBoards.map((b) => b.id));
  const links = buildStockExternalLinks(stock.code);

  const cards = BOARD_DEFS.map((b) => {
    const rec = stock.boardsMap[b.id];
    const wPct = ((state.aggregated.normalizedWeights[b.id] || 0) * 100).toFixed(0);
    const isActive = activeIdSet.has(b.id);
    if (!rec) {
      return `
        <div class="detail-card unlisted">
          <div class="dc-top">
            <span class="dc-name">${escapeHtml(b.shortName)}</span>
            <span class="dc-weight">${isActive ? `权重 ${wPct}%` : '未计权'}</span>
          </div>
          <div class="dc-rank-row"><span class="dc-rank" style="color:#94a3b8;font-size:15px;">未上榜</span></div>
          <button type="button" class="dc-jump-btn" data-jump-board="${escapeHtml(b.id)}">看该分榜 →</button>
        </div>
      `;
    }
    const tags = [];
    if (rec.popularityTag) tags.push(rec.popularityTag);
    if (rec.riseDay) tags.push(rec.riseDay);
    if (rec.lhb === '1' || rec.lhb === '龙虎榜') tags.push('龙虎榜');

    return `
      <div class="detail-card" style="border-top-color:${escapeHtml(b.color)};">
        <div class="dc-top">
          <span class="dc-name">${escapeHtml(b.shortName)}</span>
          <span class="dc-weight">${isActive ? `权重 ${wPct}%` : '未计权'}</span>
        </div>
        <div class="dc-rank-row">
          <span class="dc-rank">第 ${rec.rank} 名</span>
          ${formatRankChange(rec.rankChange)}
        </div>
        <div class="dc-meta">
          <span class="${pctClass(rec.pctChange)}">${formatPct(rec.pctChange)}</span>
          ${rec.heat != null ? `<span>热度 ${escapeHtml(formatHeatValue(rec.heat))}</span>` : ''}
          ${tags.map((t) => `<span class="dc-tag">${escapeHtml(t)}</span>`).join('')}
        </div>
        ${rec.reason ? `<div style="font-size:11px;color:#475569;line-height:1.35;">${escapeHtml(rec.reason.slice(0, 48))}</div>` : ''}
        <button type="button" class="dc-jump-btn" data-jump-board="${escapeHtml(b.id)}" data-jump-code="${escapeHtml(stock.code)}">去分榜定位 →</button>
      </div>
    `;
  }).join('');

  const conceptPills = (stock.concepts || [])
    .map(
      (c) =>
        `<button type="button" class="concept-pill" data-filter-concept="${escapeHtml(c)}">${escapeHtml(c)}</button>`
    )
    .join('');

  return `
    <tr class="detail-row">
      <td colspan="${colSpan}">
        <div class="detail-head">
          <div class="detail-title">
            <span class="detail-name">${escapeHtml(stock.name)}</span>
            <span class="stock-code">${escapeHtml(stock.code)}</span>
            ${stock.price != null ? `<span class="pct-val ${pctClass(stock.pctChange)}">¥${stock.price.toFixed(2)} (${formatPct(stock.pctChange)})</span>` : ''}
            ${stock.limitLabel ? `<span class="limit-badge limit-${stock.limitState}">${escapeHtml(stock.limitLabel)}</span>` : ''}
          </div>
          <div class="detail-stats">
            <span>上榜 <strong>${stock.listedCount}/${activeBoards.length}</strong></span>
            <span>最佳 <strong>第 ${stock.bestRank ?? '—'} 名</strong></span>
            <span>均位 <strong>${stock.avgRank ?? '—'}</strong></span>
            <span>名次标准差 <strong>${stock.rankStd ?? '—'}</strong></span>
            <span>共识度 <strong>${stock.consensus ?? '—'}</strong></span>
            <span>热度分 <strong>${stock.heatScore.toFixed(1)}</strong></span>
            <button type="button" class="detail-close" data-close-detail="1">收起</button>
          </div>
        </div>
        <div class="detail-grid">${cards}</div>
        <div class="detail-foot">
          <div class="concept-pills">
            <span style="font-size:11.5px;color:#64748b;">概念标签：</span>
            ${conceptPills || '<span style="font-size:11.5px;color:#94a3b8;">暂无概念标签</span>'}
          </div>
          <div class="ext-links">
            <span style="font-size:11.5px;color:var(--text-muted);">直达：</span>
            <button type="button" class="wc-link" data-open-stock="${escapeHtml(stock.code)}" style="font-weight:700;">打开分时K线弹窗</button>
            <a class="ext-link" href="${escapeHtml(links.ths)}" target="_blank" rel="noopener noreferrer">同花顺 ↗</a>
            <a class="ext-link" href="${escapeHtml(links.em)}" target="_blank" rel="noopener noreferrer">东方财富 ↗</a>
            <a class="ext-link" href="${escapeHtml(links.tgb)}" target="_blank" rel="noopener noreferrer">淘股吧 ↗</a>
            <a class="ext-link" href="${escapeHtml(links.xq)}" target="_blank" rel="noopener noreferrer">雪球 ↗</a>
            <a class="ext-link" href="${escapeHtml(links.cls)}" target="_blank" rel="noopener noreferrer">财联社 ↗</a>
          </div>
        </div>
      </td>
    </tr>
  `;
}

function renderSortTh(tabKey, colKey, label, extraClass = '', title = '') {
  const sortCfg = state.sortByTab[tabKey];
  const isSorted = sortCfg && sortCfg.key === colKey;
  const arrow = isSorted ? (sortCfg.dir === 'asc' ? '▲' : '▼') : '↕';
  return `<th class="sortable ${isSorted ? 'sorted' : ''} ${extraClass}" data-sort-tab="${tabKey}" data-sort-key="${colKey}" ${title ? `title="${escapeHtml(title)}"` : ''}>${escapeHtml(label)}<span class="sort-indicator">${arrow}</span></th>`;
}

function renderCompositeLikeTable(tabKey, stocks) {
  if (stocks.length === 0) {
    const directCode = normalizeCode(state.searchQuery.trim());
    const directBtn = directCode
      ? `<button type="button" class="pill-btn active" data-open-stock="${escapeHtml(directCode)}">直查 ${escapeHtml(directCode)} 分时/K线 →</button>`
      : '';
    return `<div class="empty-state">当前筛选条件下没有匹配的标的<div class="empty-state-actions">${directBtn}<button type="button" class="pill-btn" data-reset-filters="1">重置筛选条件</button></div></div>`;
  }

  const head = `
    <thead>
      <tr>
        <th class="center" style="width:48px;">#</th>
        ${renderSortTh(tabKey, 'code', '代码 / 名称')}
        ${renderSortTh(tabKey, 'heatScore', '热度分', 'num', '按当前自定义权重与名次曲线加权求和后归一化到 0–100')}
        ${renderSortTh(tabKey, 'listedCount', '上榜数', 'center', '在已启用且权重>0的有效榜单中出现的次数，点击圆点可跳转对应分榜')}
        ${renderSortTh(tabKey, 'bestRank', '最佳', 'center', '在有效榜单中的最高名次')}
        ${renderSortTh(tabKey, 'avgRank', '均位', 'center', '在有效榜单中的平均名次')}
        ${renderSortTh(tabKey, 'consensus', '共识度', 'center', '100 / (1 + 名次标准差/7)，越高表示各平台排名越一致')}
        ${renderSortTh(tabKey, 'pctChange', '涨跌幅', 'num', '各源涨跌幅中位数')}
        ${renderSortTh(tabKey, 'concept', '概念', '', '点击概念标签可直接筛选该方向个股')}
      </tr>
    </thead>
  `;

  const bodyRows = stocks.map((s, idx) => {
    const rankNum = idx + 1;
    const rankCls = rankNum <= 3 ? `rank-top-${rankNum}` : '';
    const isExpanded = state.expandedCode === s.code;
    const isHighlighted = state.highlightCode === s.code;
    const consCls = s.consensus == null ? 'color-flat' : s.consensus >= 70 ? 'cons-high' : s.consensus >= 45 ? 'cons-mid' : 'cons-low';

    const mainRow = `
      <tr class="stock-row ${isExpanded ? 'expanded' : ''} ${isHighlighted ? 'row-highlight' : ''}" data-row-code="${escapeHtml(s.code)}">
        <td class="center"><span class="rank-num ${rankCls}">${rankNum}</span></td>
        <td>
          <div class="stock-cell">
            <span class="stock-code">${escapeHtml(s.code)}</span>
            <button type="button" class="stock-name-btn" data-open-stock="${escapeHtml(s.code)}" data-pop-trigger="${escapeHtml(s.code)}" title="点击查看分时、K线、五档盘口与资金流">${escapeHtml(s.name)}</button>
            <button type="button" class="expand-row-btn ${isExpanded ? 'open' : ''}" data-toggle-detail="${escapeHtml(s.code)}" title="${isExpanded ? '收起多榜明细' : '行内展开多榜明细'}" aria-label="展开多榜明细">${isExpanded ? '▴' : '▾'}</button>
            ${s.limitLabel ? `<span class="limit-badge limit-${s.limitState}">${escapeHtml(s.limitLabel)}</span>` : ''}
          </div>
        </td>
        <td class="num">
          <div class="heat-cell">
            <div class="heat-track"><div class="heat-fill" style="width:${Math.max(4, Math.min(100, s.heatScore))}%;"></div></div>
            <span class="heat-score-val">${s.heatScore.toFixed(1)}</span>
          </div>
        </td>
        <td class="center">${renderCoverageDots(s)}</td>
        <td class="center">${s.bestRank ?? '—'}</td>
        <td class="center">${s.avgRank != null ? s.avgRank.toFixed(1) : '—'}</td>
        <td class="center"><span class="consensus-val ${consCls}">${s.consensus ?? '—'}</span></td>
        <td class="num"><span class="pct-val ${pctClass(s.pctChange)}">${formatPct(s.pctChange)}</span></td>
        <td class="concept-cell">${renderConceptInline(s)}</td>
      </tr>
    `;
    return isExpanded ? mainRow + renderExpandedDetail(s, 9) : mainRow;
  }).join('');

  return `<div class="table-scroll"><table class="data-table">${head}<tbody>${bodyRows}</tbody></table></div>`;
}

function getFilteredStocksForActiveTab() {
  const agg = state.aggregated;
  if (!agg) return [];

  if (state.activeTab === 'composite') {
    const filtered = agg.stocks.filter(matchesCommonFilters);
    return sortStocks(filtered, state.sortByTab.composite);
  }
  if (state.activeTab === 'resonance') {
    const min = getEffectiveResonanceMin();
    const filtered = agg.stocks.filter((s) => s.listedCount >= min && matchesCommonFilters(s));
    return sortStocks(filtered, state.sortByTab.resonance);
  }
  if (state.activeTab === 'divergence') {
    const min = agg.kpis.activeBoardCount >= 2 ? 2 : 1;
    const filtered = agg.stocks.filter((s) => s.listedCount >= min && matchesCommonFilters(s));
    return sortStocks(filtered, state.sortByTab.divergence);
  }
  return [];
}

function renderConceptsView() {
  const rawConcepts = state.aggregated?.concepts || [];
  if (rawConcepts.length === 0) {
    return `<div class="empty-state">暂未获取到概念板块热度数据，请点击右上角「刷新」重试</div>`;
  }

  // Rank by pctChange for strength bar
  const pctSorted = rawConcepts
    .slice()
    .sort((a, b) => (b.pctChange ?? -999) - (a.pctChange ?? -999));
  const pctRankMap = new Map(pctSorted.map((c, i) => [c.name, i + 1]));

  const q = state.searchQuery.trim().toLowerCase();
  let list = rawConcepts.map((c) => ({
    ...c,
    pctRank: pctRankMap.get(c.name) || rawConcepts.length,
  }));
  if (q) {
    list = list.filter((c) => `${c.name} ${c.hotTag} ${c.limitTag} ${c.etfName}`.toLowerCase().includes(q));
  }

  const sortCfg = state.sortByTab.concepts;
  list.sort((a, b) => compareValues(a[sortCfg.key], b[sortCfg.key], sortCfg.dir));

  el.viewCaption.textContent = `同花顺概念热度 ${list.length} 个（点击概念可筛选对应热股）`;

  if (list.length === 0) {
    return `<div class="empty-state">未找到匹配「${escapeHtml(state.searchQuery)}」的概念板块</div>`;
  }

  const total = rawConcepts.length;
  const rows = list.map((c) => {
    const strengthPct = total > 1 ? Math.round(((total - c.pctRank) / (total - 1)) * 100) : 100;
    const tags = [
      c.hotTag ? `<span class="tag-hot">${escapeHtml(c.hotTag)}</span>` : '',
      c.limitTag ? `<span class="tag-limit">${escapeHtml(c.limitTag)}</span>` : '',
    ].filter(Boolean).join('');

    return `
      <tr class="stock-row">
        <td class="center"><span class="rank-num ${c.order <= 3 ? `rank-top-${c.order}` : ''}">${c.order}</span></td>
        <td><button type="button" class="concept-name-btn" data-filter-concept="${escapeHtml(c.name)}">${escapeHtml(c.name)}</button></td>
        <td class="num"><span class="pct-val ${pctClass(c.pctChange)}">${formatPct(c.pctChange)}</span></td>
        <td>${tags || '<span class="color-flat">—</span>'}</td>
        <td>
          <div class="heat-cell" style="justify-content:flex-start;">
            <div class="heat-track"><div class="heat-fill" style="width:${Math.max(6, strengthPct)}%;"></div></div>
            <span style="font-size:12px;color:#475569;font-variant-numeric:tabular-nums;">涨幅第 ${c.pctRank}</span>
          </div>
        </td>
        <td style="font-size:12.5px;color:#475569;">
          ${c.etfName ? `${escapeHtml(c.etfName)} <span class="${pctClass(c.etfPct)}">${formatPct(c.etfPct)}</span>` : '<span class="color-flat">—</span>'}
        </td>
      </tr>
    `;
  }).join('');

  return `
    <div class="table-scroll">
      <table class="data-table">
        <thead>
          <tr>
            ${renderSortTh('concepts', 'order', '热榜名次', 'center')}
            ${renderSortTh('concepts', 'name', '概念板块')}
            ${renderSortTh('concepts', 'pctChange', '板块涨幅', 'num')}
            ${renderSortTh('concepts', 'hotTag', '热度 / 涨停标记')}
            ${renderSortTh('concepts', 'pctRank', '涨幅强度')}
            <th>关联 ETF</th>
          </tr>
        </thead>
        <tbody>${rows}</tbody>
      </table>
    </div>
  `;
}

function renderSubBoardView() {
  const board = BOARD_MAP[state.activeSubBoard] || BOARD_DEFS[0];
  const rawList = state.aggregated?.boardLists?.[board.id] || [];
  const filtered = rawList.filter((item) => matchesCommonFilters(item.stock));

  const sortCfg = state.sortByTab.subboards;
  filtered.sort((a, b) => {
    switch (sortCfg.key) {
      case 'rank':
        return compareValues(a.rank, b.rank, sortCfg.dir);
      case 'rankChange':
        return compareValues(a.rankChange, b.rankChange, sortCfg.dir);
      case 'code':
        return compareValues(a.stock.code, b.stock.code, sortCfg.dir);
      case 'pctChange':
        return compareValues(a.pctChange, b.pctChange, sortCfg.dir);
      case 'listedCount':
        return compareValues(a.stock.listedCount, b.stock.listedCount, sortCfg.dir);
      case 'bestRank':
        return compareValues(a.stock.bestRank, b.stock.bestRank, sortCfg.dir);
      case 'avgRank':
        return compareValues(a.stock.avgRank, b.stock.avgRank, sortCfg.dir);
      case 'heatScore':
        return compareValues(a.stock.heatScore, b.stock.heatScore, sortCfg.dir);
      default:
        return compareValues(a.rank, b.rank, 'asc');
    }
  });

  el.viewCaption.textContent = `${board.name} · 共 ${filtered.length} / ${rawList.length} 只`;

  if (filtered.length === 0) {
    const directCode = normalizeCode(state.searchQuery.trim());
    const directBtn = directCode
      ? `<button type="button" class="pill-btn active" data-open-stock="${escapeHtml(directCode)}">直查 ${escapeHtml(directCode)} 分时/K线 →</button>`
      : '';
    return `<div class="empty-state">该分榜在当前筛选条件下没有匹配标的<div class="empty-state-actions">${directBtn}<button type="button" class="pill-btn" data-reset-filters="1">重置筛选条件</button></div></div>`;
  }

  const head = `
    <thead>
      <tr>
        ${renderSortTh('subboards', 'rank', '名次', 'center')}
        ${renderSortTh('subboards', 'rankChange', '变动', 'center')}
        ${renderSortTh('subboards', 'code', '代码 / 名称')}
        ${renderSortTh('subboards', 'pctChange', '涨跌幅', 'num')}
        ${renderSortTh('subboards', 'listedCount', '多榜覆盖', 'center')}
        ${renderSortTh('subboards', 'bestRank', '最佳', 'center')}
        ${renderSortTh('subboards', 'avgRank', '均位', 'center')}
        ${renderSortTh('subboards', 'heatScore', '综合热度', 'num')}
        <th>概念</th>
      </tr>
    </thead>
  `;

  const rows = filtered.map((entry) => {
    const s = entry.stock;
    const isExpanded = state.expandedCode === s.code;
    const isHighlighted = state.highlightCode === s.code;
    const rankCls = entry.rank <= 3 ? `rank-top-${entry.rank}` : '';

    const mainRow = `
      <tr class="stock-row ${isExpanded ? 'expanded' : ''} ${isHighlighted ? 'row-highlight' : ''}" data-row-code="${escapeHtml(s.code)}">
        <td class="center"><span class="rank-num ${rankCls}">${entry.rank}</span></td>
        <td class="center">${formatRankChange(entry.rankChange)}</td>
        <td>
          <div class="stock-cell">
            <span class="stock-code">${escapeHtml(s.code)}</span>
            <button type="button" class="stock-name-btn" data-open-stock="${escapeHtml(s.code)}" data-pop-trigger="${escapeHtml(s.code)}" title="点击查看分时、K线、五档盘口与资金流">${escapeHtml(s.name)}</button>
            <button type="button" class="expand-row-btn ${isExpanded ? 'open' : ''}" data-toggle-detail="${escapeHtml(s.code)}" title="${isExpanded ? '收起多榜明细' : '行内展开多榜明细'}" aria-label="展开多榜明细">${isExpanded ? '▴' : '▾'}</button>
            ${s.limitLabel ? `<span class="limit-badge limit-${s.limitState}">${escapeHtml(s.limitLabel)}</span>` : ''}
            ${entry.popularityTag ? `<span class="dc-tag">${escapeHtml(entry.popularityTag)}</span>` : ''}
          </div>
        </td>
        <td class="num"><span class="pct-val ${pctClass(entry.pctChange)}">${formatPct(entry.pctChange)}</span></td>
        <td class="center">${renderCoverageDots(s)}</td>
        <td class="center">${s.bestRank ?? '—'}</td>
        <td class="center">${s.avgRank != null ? s.avgRank.toFixed(1) : '—'}</td>
        <td class="num"><span class="heat-score-val">${s.listedCount > 0 ? s.heatScore.toFixed(1) : '未计权'}</span></td>
        <td class="concept-cell">${renderConceptInline(s)}</td>
      </tr>
    `;
    return isExpanded ? mainRow + renderExpandedDetail(s, 9) : mainRow;
  }).join('');

  return `<div class="table-scroll"><table class="data-table">${head}<tbody>${rows}</tbody></table></div>`;
}

function renderGuideView() {
  const agg = state.aggregated;
  const activeWeightLines = BOARD_DEFS.map((b) => {
    const share = agg ? (agg.normalizedWeights[b.id] || 0) * 100 : 0;
    const enabled = state.weightConfig[b.id]?.enabled;
    const cnt = state.snapshot?.sources?.[b.id]?.count ?? 0;
    const st = state.snapshot?.sources?.[b.id]?.status || 'error';
    const stLabel = st === 'ok' ? '实时' : st === 'cached' ? '缓存' : '异常';
    return `
      <tr>
        <td><span class="board-dot" style="display:inline-block;margin-right:6px;background:${escapeHtml(b.color)};"></span>${escapeHtml(b.name)}</td>
        <td>${cnt} 只 (${stLabel})</td>
        <td>${enabled ? `${share.toFixed(1)}%` : '已停用'}</td>
        <td><a class="ext-link" href="${escapeHtml(b.officialRankUrl)}" target="_blank" rel="noopener noreferrer">原榜 ↗</a></td>
      </tr>
    `;
  }).join('');

  return `
    <div class="guide-grid">
      <div class="guide-card">
        <h2>数据来源与当前权重</h2>
        <p>本服务通过本地 Node.js 后端并发聚合 7 大平台共 9 个实时人气榜 + 同花顺概念热度榜（含开盘啦人气榜 50 只、淘股吧人气榜 50 只），避免浏览器跨域限制。</p>
        <table class="guide-source-table">
          <thead>
            <tr><th>榜单</th><th>当前状态</th><th>生效占比</th><th>官方入口</th></tr>
          </thead>
          <tbody>${activeWeightLines}</tbody>
        </table>
      </div>

      <div class="guide-card">
        <h2>评分与共识度口径</h2>
        <p>点击顶部 <strong>「⚖ 榜单权重」</strong> 可随时调整各榜单权重、开关单个榜单或切换预设，全站指标会立即实时重算并保存到浏览器本地。</p>
        <div class="guide-formula">位置分(r) = 1 / (1 + (r - 1) / 15)</div>
        <div class="guide-formula">热度分 = Σ(归一化权重 × 位置分) / 全池最高 × 100</div>
        <div class="guide-formula">共识度 = round(100 / (1 + 名次标准差 / 7))</div>
        <ul>
          <li><strong>上榜数</strong>：在已启用且权重 &gt; 0 的有效榜单中出现的数量，点阵图每个圆点可点击跳转分榜定位。</li>
          <li><strong>涨停 / 跌停判定</strong>：主板 ±9.8%、创业板/科创板 ±19.6%、北交所 ±29.5%、ST 主板 ±4.8%，任一源触及即标记。</li>
          <li><strong>涨跌幅</strong>：取多源中位数，避免单一站点延迟影响判断。</li>
        </ul>
      </div>

      <div class="guide-card">
        <h2>悬停跳转与快捷操作</h2>
        <ul>
          <li><strong>悬停看细分</strong>：将鼠标移至任意股票名称或上榜圆点，会弹出暗色细分排名卡片，展示该股在所有榜单的名次、涨跌和当前权重。</li>
          <li><strong>一键转分榜</strong>：直接在悬停弹窗中点击任意榜单行（或点击覆盖圆点），即可跳转到「分榜明细」并自动滚动高亮该股票。</li>
          <li><strong>展开详情 &amp; 外链</strong>：点击股票名称可在表格内展开各榜卡片（含人气标签、龙虎榜、上榜原因），并可直达同花顺/东财/雪球/财联社个股页。</li>
          <li><strong>概念联动</strong>：点击「概念板块」中的任意概念名或行内概念标签，可快速过滤出对应题材热股。</li>
        </ul>
      </div>

      <div class="guide-card">
        <h2>短线盘面观察思路</h2>
        <ul>
          <li><strong>多榜共振</strong>：上榜数接近满格且共识度高，代表全市场资金与散户情绪形成合力，辨识度最强。</li>
          <li><strong>榜单分歧</strong>：上榜多但共识度低（名次标准差大），往往出现在消息刺激或切换期，博弈空间大但波动剧烈。</li>
          <li><strong>冷榜异动</strong>：点筛选栏「冷榜异动」查看仅上 1 榜却涨幅 ≥ 5% 的标的，适合观察刚启动、情绪尚未扩散的票。</li>
          <li><strong>自动刷新</strong>：后端带 60 秒内存缓存并自动落盘 <code>data/latest.json</code>；前端每 5 分钟自动拉取，点「刷新」可强制实时重抓。</li>
        </ul>
      </div>
    </div>
  `;
}

function renderSubControls() {
  // Resonance threshold selector
  if (state.activeTab === 'resonance' && state.aggregated) {
    const maxB = Math.max(1, state.aggregated.kpis.activeBoardCount);
    const activeMin = getEffectiveResonanceMin();
    const choices = [];
    for (let k = 2; k <= maxB; k += 1) {
      choices.push({ val: k, label: k === maxB ? `全榜 (${k})` : `≥${k} 榜` });
    }
    if (choices.length === 0) choices.push({ val: 1, label: '≥1 榜' });

    el.resonanceControls.classList.remove('hidden');
    el.resonanceControls.innerHTML = `
      <div class="sub-pill-list">
        <span style="font-size:12.5px;color:#475569;font-weight:600;">共振门槛：</span>
        ${choices.map((c) => {
          const cnt = state.aggregated.stocks.filter((s) => s.listedCount >= c.val).length;
          return `<button type="button" class="sub-pill ${activeMin === c.val ? 'active' : ''}" data-res-min="${c.val}">${escapeHtml(c.label)} (${cnt})</button>`;
        }).join('')}
      </div>
    `;
  } else {
    el.resonanceControls.classList.add('hidden');
  }

  // Sub-board pill switcher
  if (state.activeTab === 'subboards' && state.aggregated) {
    const activeBoard = BOARD_MAP[state.activeSubBoard] || BOARD_DEFS[0];
    const wPct = ((state.aggregated.normalizedWeights[activeBoard.id] || 0) * 100).toFixed(1);
    const isEnabled = state.weightConfig[activeBoard.id]?.enabled && Number(wPct) > 0;

    el.subBoardControls.classList.remove('hidden');
    el.subBoardControls.innerHTML = `
      <div class="sub-pill-list">
        ${BOARD_DEFS.map((b) => {
          const cnt = state.aggregated.boardLists[b.id]?.length ?? 0;
          const bActive = state.weightConfig[b.id]?.enabled && (state.aggregated.normalizedWeights[b.id] || 0) > 0;
          return `
            <button type="button" class="sub-pill ${b.id === activeBoard.id ? 'active' : ''}" data-sub-board="${escapeHtml(b.id)}">
              <span class="board-dot" style="background:${escapeHtml(b.color)};"></span>
              <span>${escapeHtml(b.name)} (${cnt})</span>
              ${bActive ? '' : '<span class="sub-unweighted">未计权</span>'}
            </button>
          `;
        }).join('')}
      </div>
      <div class="sub-meta-actions">
        <button type="button" class="weight-tag-btn" data-open-weights="1">
          当前权重：${isEnabled ? `${wPct}%` : '未计权'}（调整）
        </button>
        <a class="official-btn" href="${escapeHtml(activeBoard.officialRankUrl)}" target="_blank" rel="noopener noreferrer">
          打开官方原榜 ↗
        </a>
      </div>
    `;
  } else {
    el.subBoardControls.classList.add('hidden');
  }
}

function renderCurrentView() {
  if (!state.aggregated) return;

  // Update active nav tab
  document.querySelectorAll('.tab-btn').forEach((btn) => {
    const isActive = btn.dataset.tab === state.activeTab;
    btn.classList.toggle('active', isActive);
    btn.setAttribute('aria-selected', String(isActive));
  });

  // Concept filter chip
  if (state.conceptFilter) {
    el.conceptFilterChip.classList.remove('hidden');
    el.conceptFilterChip.innerHTML = `概念：${escapeHtml(state.conceptFilter)} <button type="button" data-clear-concept="1" aria-label="清除概念筛选">×</button>`;
  } else {
    el.conceptFilterChip.classList.add('hidden');
  }

  // Hide search toolbar only on guide tab
  el.toolbar.classList.toggle('hidden', state.activeTab === 'guide');
  el.searchClearBtn.classList.toggle('hidden', !state.searchQuery);

  // Sync quick filter pill state
  document.querySelectorAll('#quickFilterGroup .pill-btn').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.filter === state.quickFilter);
  });

  renderSubControls();

  if (state.activeTab === 'guide') {
    el.mainContent.innerHTML = renderGuideView();
    return;
  }

  if (state.activeTab === 'concepts') {
    el.mainContent.innerHTML = renderConceptsView();
    return;
  }

  if (state.activeTab === 'subboards') {
    el.mainContent.innerHTML = renderSubBoardView();
    scrollToHighlightedRow();
    return;
  }

  const stocks = getFilteredStocksForActiveTab();
  if (state.activeTab === 'composite') {
    el.viewCaption.textContent = `共 ${stocks.length} 只`;
  } else if (state.activeTab === 'resonance') {
    el.viewCaption.textContent = `≥${getEffectiveResonanceMin()} 榜共振 ${stocks.length} 只`;
  } else if (state.activeTab === 'divergence') {
    el.viewCaption.textContent = `≥2 榜 · 按分歧度排序 ${stocks.length} 只`;
  }
  el.mainContent.innerHTML = renderCompositeLikeTable(state.activeTab, stocks);
  scrollToHighlightedRow();
}

function scrollToHighlightedRow() {
  if (!state.highlightCode) return;
  const row = el.mainContent.querySelector(`tr[data-row-code="${CSS.escape(state.highlightCode)}"]`);
  if (row) {
    requestAnimationFrame(() => {
      row.scrollIntoView({ behavior: 'smooth', block: 'center' });
    });
  }
}

function setHighlight(code) {
  clearTimeout(state.highlightTimer);
  state.highlightCode = code;
  state.highlightTimer = setTimeout(() => {
    state.highlightCode = null;
    el.mainContent.querySelectorAll('.row-highlight').forEach((r) => r.classList.remove('row-highlight'));
  }, 3500);
}

function jumpToSubBoard(boardId, stockCode = null) {
  hidePopoverNow();
  state.activeSubBoard = boardId;
  state.activeTab = 'subboards';
  if (stockCode) {
    // Ensure the target stock is visible even if a restrictive filter was active
    state.quickFilter = 'all';
    state.conceptFilter = '';
    setHighlight(stockCode);
    const boardName = BOARD_MAP[boardId]?.shortName || boardId;
    const stockName = state.aggregated?.stocksByCode?.[stockCode]?.name || stockCode;
    showToast(`已跳转至「${boardName}」并定位 ${stockName}`);
  }
  renderCurrentView();
}

/* Interactive dark hover popover */
function positionPopover(anchorEl) {
  const pop = el.stockPopover;
  const rect = anchorEl.getBoundingClientRect();
  const popW = pop.offsetWidth || 312;
  const popH = pop.offsetHeight || 260;

  let left = rect.right + 10;
  if (left + popW > window.innerWidth - 12) {
    left = rect.left - popW - 10;
  }
  if (left < 10) {
    left = Math.max(10, Math.min(rect.left, window.innerWidth - popW - 10));
  }

  let top = rect.top - 10;
  if (top + popH > window.innerHeight - 12) {
    top = window.innerHeight - popH - 12;
  }
  if (top < 10) top = 10;

  pop.style.left = `${left}px`;
  pop.style.top = `${top}px`;
}

function showPopover(code, anchorEl) {
  clearTimeout(popoverHideTimer);
  const stock = state.aggregated?.stocksByCode?.[code];
  if (!stock) return;
  currentPopoverCode = code;

  const activeBoards = state.aggregated.activeBoards;
  const activeSet = new Set(activeBoards.map((b) => b.id));
  const links = buildStockExternalLinks(code);

  const listedRows = [];
  const unlistedRows = [];
  for (const b of BOARD_DEFS) {
    const rec = stock.boardsMap[b.id];
    const wPct = ((state.aggregated.normalizedWeights[b.id] || 0) * 100).toFixed(0);
    const wBadge = activeSet.has(b.id) ? `${wPct}%` : '未计权';
    if (rec) {
      listedRows.push(`
        <button type="button" class="pop-board-btn" data-jump-board="${escapeHtml(b.id)}" data-jump-code="${escapeHtml(code)}">
          <span class="pop-board-left">
            <span class="board-dot" style="background:${escapeHtml(b.color)};"></span>
            <span>${escapeHtml(b.shortName)}</span>
            <span class="pop-w-tag">${wBadge}</span>
          </span>
          <span class="pop-board-right">
            <span class="pop-rank">第 ${rec.rank} 名</span>
            <span class="${pctClass(rec.pctChange)}">${formatPct(rec.pctChange)}</span>
            <span class="pop-arrow">→</span>
          </span>
        </button>
      `);
    } else if (activeSet.has(b.id)) {
      unlistedRows.push(`
        <button type="button" class="pop-board-btn unlisted" data-jump-board="${escapeHtml(b.id)}">
          <span class="pop-board-left">
            <span class="board-dot" style="background:#475569;"></span>
            <span>${escapeHtml(b.shortName)}</span>
            <span class="pop-w-tag">${wBadge}</span>
          </span>
          <span class="pop-board-right">
            <span>未上榜</span>
            <span class="pop-arrow">→</span>
          </span>
        </button>
      `);
    }
  }

  el.stockPopover.innerHTML = `
    <div class="pop-head">
      <div class="pop-title">
        <span class="pop-name">${escapeHtml(stock.name)}</span>
        <span class="pop-code">${escapeHtml(stock.code)}</span>
      </div>
      <span class="pct-val ${pctClass(stock.pctChange)}">${formatPct(stock.pctChange)}</span>
    </div>
    <div class="pop-summary">
      上榜 ${stock.listedCount}/${activeBoards.length} · 共识度 ${stock.consensus ?? '—'} · 热度分 ${stock.heatScore.toFixed(1)}
    </div>
    <div class="pop-list">${listedRows.join('')}${unlistedRows.join('')}</div>
    <div class="pop-foot">
      <div class="pop-concepts">${escapeHtml((stock.concepts || []).slice(0, 4).join(' / ') || '暂无概念标签')}</div>
      <div class="pop-ext">
        <span class="pop-hint">点击任意榜单直达分榜</span>
        <div class="pop-ext-links">
          <a href="${escapeHtml(links.ths)}" target="_blank" rel="noopener noreferrer">同花顺↗</a>
          <a href="${escapeHtml(links.em)}" target="_blank" rel="noopener noreferrer">东财↗</a>
          <a href="${escapeHtml(links.tgb)}" target="_blank" rel="noopener noreferrer">淘股吧↗</a>
          <a href="${escapeHtml(links.xq)}" target="_blank" rel="noopener noreferrer">雪球↗</a>
          <a href="${escapeHtml(links.cls)}" target="_blank" rel="noopener noreferrer">财联社↗</a>
        </div>
      </div>
    </div>
  `;

  el.stockPopover.classList.remove('hidden');
  positionPopover(anchorEl);
}

function scheduleHidePopover() {
  clearTimeout(popoverHideTimer);
  popoverHideTimer = setTimeout(() => {
    hidePopoverNow();
  }, 180);
}

function hidePopoverNow() {
  clearTimeout(popoverHideTimer);
  currentPopoverCode = null;
  el.stockPopover.classList.add('hidden');
}

function toggleWeightPanel(forceOpen = null) {
  state.weightPanelOpen = forceOpen != null ? Boolean(forceOpen) : !state.weightPanelOpen;
  el.weightPanel.classList.toggle('hidden', !state.weightPanelOpen);
  el.weightToggleBtn.setAttribute('aria-expanded', String(state.weightPanelOpen));
}

function updateBoardWeight(boardId, partial) {
  const cur = state.weightConfig[boardId] || { enabled: false, weight: 0 };
  const nextEnabled = typeof partial.enabled === 'boolean' ? partial.enabled : cur.enabled;
  let nextWeight = cur.weight;
  if (partial.weight != null) {
    const n = Number(partial.weight);
    nextWeight = Number.isFinite(n) ? Math.max(0, Math.min(100, Math.round(n))) : cur.weight;
  }
  state.weightConfig = {
    ...state.weightConfig,
    [boardId]: { enabled: nextEnabled, weight: nextWeight },
  };
  saveWeightConfig();
  if (state.snapshot) {
    state.aggregated = aggregateSnapshot(state.snapshot, state.weightConfig);
    updatePresetBadge();
    renderHeaderMeta();
    syncWeightCardValues();
    renderKpis();
    renderCurrentView();
  }
}

function syncWeightCardValues() {
  const agg = state.aggregated;
  const cfg = state.weightConfig;
  const presetId = matchPresetId(cfg);

  el.presetList.querySelectorAll('.preset-btn').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.preset === presetId);
  });

  const enabledSum = BOARD_DEFS.reduce(
    (sum, b) => sum + (cfg[b.id]?.enabled ? cfg[b.id].weight : 0),
    0
  );
  el.weightSumHint.textContent = `启用项权重和：${enabledSum}（自动归一化计算）`;
  el.weightFallbackNotice.classList.toggle('hidden', !agg?.fallbackEqual);

  for (const b of BOARD_DEFS) {
    const card = el.weightGrid.querySelector(`[data-board-card="${CSS.escape(b.id)}"]`);
    if (!card) continue;
    const entry = cfg[b.id];
    const share = agg ? (agg.normalizedWeights[b.id] || 0) * 100 : 0;
    card.classList.toggle('enabled', entry.enabled);
    card.classList.toggle('disabled', !entry.enabled);
    const chk = card.querySelector(`[data-weight-enable="${CSS.escape(b.id)}"]`);
    const slider = card.querySelector(`[data-weight-slider="${CSS.escape(b.id)}"]`);
    const num = card.querySelector(`[data-weight-num="${CSS.escape(b.id)}"]`);
    const shareEl = card.querySelector('.wc-share');
    if (chk && chk.checked !== entry.enabled) chk.checked = entry.enabled;
    if (slider) {
      slider.disabled = !entry.enabled;
      if (Number(slider.value) !== entry.weight) slider.value = String(entry.weight);
    }
    if (num) {
      num.disabled = !entry.enabled;
      if (document.activeElement !== num) num.value = String(entry.weight);
    }
    if (shareEl) shareEl.textContent = `占比 ${share.toFixed(1)}%`;
  }
}

function normalizeWeightsTo100() {
  const active = BOARD_DEFS.filter((b) => state.weightConfig[b.id]?.enabled && state.weightConfig[b.id].weight > 0);
  if (active.length === 0) {
    showToast('没有权重 > 0 的已启用榜单可归一化');
    return;
  }
  const total = active.reduce((sum, b) => sum + state.weightConfig[b.id].weight, 0);
  let assigned = 0;
  const next = { ...state.weightConfig };
  active.forEach((b, idx) => {
    if (idx === active.length - 1) {
      next[b.id] = { ...next[b.id], weight: Math.max(0, 100 - assigned) };
    } else {
      const val = Math.round((next[b.id].weight / total) * 100);
      next[b.id] = { ...next[b.id], weight: val };
      assigned += val;
    }
  });
  state.weightConfig = next;
  saveWeightConfig();
  recomputeAndRender();
  showToast('已将启用榜单权重归一化为 100');
}

function exportCurrentCsv() {
  if (!state.aggregated) return;
  let stocks = [];
  if (state.activeTab === 'subboards') {
    const rawList = state.aggregated.boardLists[state.activeSubBoard] || [];
    stocks = rawList.map((x) => x.stock).filter(matchesCommonFilters);
  } else if (state.activeTab === 'concepts') {
    stocks = state.aggregated.stocks.filter(matchesCommonFilters);
  } else {
    stocks = getFilteredStocksForActiveTab();
  }
  const csv = buildCsvContent(stocks, state.aggregated.activeBoards);
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const dateStr = (state.snapshot?.generatedAtText || new Date().toISOString()).slice(0, 10);
  a.href = url;
  a.download = `ashare_hot_${state.activeTab}_${dateStr}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
  showToast(`已导出 ${stocks.length} 条记录到 CSV`);
}

async function fetchSnapshot(force = false) {
  if (state.loading) return;
  state.loading = true;
  el.refreshIcon.classList.add('spinning');
  el.refreshBtn.disabled = true;

  try {
    const endpoint = force ? '/api/hots?force=1' : '/api/hots';
    const res = await fetch(endpoint, { cache: 'no-store' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    state.snapshot = data;
    state.countdownSec = AUTO_REFRESH_INTERVAL_SEC;
    recomputeAndRender();
    if (force) {
      const okCnt = BOARD_DEFS.filter((b) => data.sources?.[b.id]?.status === 'ok').length;
      showToast(`已刷新实时数据：${okCnt}/${BOARD_DEFS.length} 榜成功更新`);
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    showToast(`数据拉取失败：${msg}`, 3600);
    if (!state.snapshot) {
      el.mainContent.innerHTML = `<div class="empty-state">无法连接到本地数据接口（${escapeHtml(msg)}）<br/><button type="button" class="pill-btn" id="retryLoadBtn">重试</button></div>`;
      const retry = document.getElementById('retryLoadBtn');
      if (retry) retry.addEventListener('click', () => fetchSnapshot(true));
    }
  } finally {
    state.loading = false;
    el.refreshIcon.classList.remove('spinning');
    el.refreshBtn.disabled = false;
  }
}

function startAutoRefreshTimer() {
  setInterval(() => {
    if (!state.autoRefreshEnabled) return;
    state.countdownSec -= 1;
    if (state.countdownSec <= 0) {
      state.countdownSec = AUTO_REFRESH_INTERVAL_SEC;
      fetchSnapshot(true);
    }
    el.autoText.textContent = `自动刷新 · ${formatCountdown(state.countdownSec)}`;
  }, 1000);
}

const THEME_ICONS = {
  obsidian: `
    <svg viewBox="0 0 20 20" fill="none" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <linearGradient id="obsBody" x1="3" y1="2" x2="17" y2="18" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stop-color="#e9d5ff"/>
          <stop offset="45%" stop-color="#9333ea"/>
          <stop offset="100%" stop-color="#2e1065"/>
        </linearGradient>
        <linearGradient id="obsHighlight" x1="10" y1="1.5" x2="6" y2="11" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stop-color="#ffffff" stop-opacity="0.72"/>
          <stop offset="100%" stop-color="#c084fc" stop-opacity="0.1"/>
        </linearGradient>
      </defs>
      <polygon points="10,1.5 16.5,5.5 17.5,12.5 10,18.5 2.5,12.5 3.5,5.5" fill="url(#obsBody)" stroke="#c084fc" stroke-width="1" stroke-linejoin="round"/>
      <polygon points="10,1.5 10,10 3.5,5.5" fill="url(#obsHighlight)"/>
      <polygon points="10,1.5 16.5,5.5 13,10 10,10" fill="#a855f7" fill-opacity="0.45"/>
      <polygon points="10,10 17.5,12.5 10,18.5" fill="#1e1b4b" fill-opacity="0.48"/>
      <path d="M10 1.5V18.5M3.5 5.5L10 10L16.5 5.5M2.5 12.5L10 10L17.5 12.5" stroke="#e9d5ff" stroke-opacity="0.45" stroke-width="0.75" stroke-linejoin="round"/>
    </svg>
  `,
  light: `
    <svg viewBox="0 0 20 20" fill="none" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <radialGradient id="moonOrb" cx="35%" cy="32%" r="68%">
          <stop offset="0%" stop-color="#ffffff"/>
          <stop offset="42%" stop-color="#dbeafe"/>
          <stop offset="78%" stop-color="#a5b4fc"/>
          <stop offset="100%" stop-color="#6366f1"/>
        </radialGradient>
      </defs>
      <circle cx="9.6" cy="10.2" r="7.2" fill="url(#moonOrb)" stroke="#818cf8" stroke-width="1"/>
      <path d="M11.6 5.2C8.9 5.5 6.8 7.7 6.8 10.4C6.8 13.1 8.9 15.2 11.6 15.5C9.6 16.1 7.2 15.3 5.9 13.4C4.6 11.5 4.8 8.9 6.4 7.2C7.8 5.6 9.9 4.9 11.6 5.2Z" fill="#ffffff" fill-opacity="0.88"/>
      <path d="M15.4 3.1L16.05 4.85L17.8 5.5L16.05 6.15L15.4 7.9L14.75 6.15L13 5.5L14.75 4.85L15.4 3.1Z" fill="#6366f1"/>
      <circle cx="7.4" cy="7.6" r="1" fill="#ffffff" fill-opacity="0.9"/>
    </svg>
  `,
};

/* Theme management */
function applyTheme(theme) {
  const next = theme === 'light' ? 'light' : 'obsidian';
  state.theme = next;
  document.documentElement.dataset.theme = next;
  try {
    localStorage.setItem(STORAGE_THEME_KEY, next);
  } catch {
    // Ignore storage quota errors
  }
  el.themeIcon.innerHTML = next === 'obsidian' ? THEME_ICONS.obsidian : THEME_ICONS.light;
  el.themeLabel.textContent = next === 'obsidian' ? '黑曜石' : '月光石';
  if (chartCtrl) chartCtrl.setTheme(next);
}

/* Format helpers for stock terminal modal */
function fmtMoneyYi(val) {
  if (val == null || !Number.isFinite(val)) return '—';
  const abs = Math.abs(val);
  if (abs >= 1e8) return `${(val / 1e8).toFixed(2)}亿`;
  if (abs >= 1e4) return `${(val / 1e4).toFixed(0)}万`;
  return val.toFixed(0);
}

function fmtLots(lots) {
  if (lots == null || !Number.isFinite(lots)) return '—';
  if (Math.abs(lots) >= 1e4) return `${(lots / 1e4).toFixed(2)}万`;
  return String(Math.round(lots));
}

function fmtFixed(val, digits = 2, suffix = '') {
  if (val == null || !Number.isFinite(val)) return '—';
  return `${val.toFixed(digits)}${suffix}`;
}

function ensureChartController() {
  if (chartCtrl) return chartCtrl;
  chartCtrl = new StockChartController(el.stockChartCanvas, {
    theme: state.theme,
    mainOverlay: state.modal.mainOverlay,
    subIndicator: state.modal.subIndicator,
    onHover: renderChartReadout,
  });
  return chartCtrl;
}

function renderChartReadout(info) {
  if (!info) {
    el.chartReadout.textContent = '暂无图表数据';
    return;
  }
  const d = info.decimal || 2;
  if (info.type === 'trends') {
    const chgSign = info.change > 0 ? '+' : '';
    const pctSign = info.pctChange > 0 ? '+' : '';
    const cls = pctClass(info.change);
    el.chartReadout.innerHTML = `
      <span>${escapeHtml(info.time)}</span>
      <span>价 <strong class="${cls}">${fmtFixed(info.price, d)}</strong></span>
      <span>均 <strong style="color:#f59e0b;">${fmtFixed(info.avgPrice, d)}</strong></span>
      <span class="${cls}">${chgSign}${fmtFixed(info.change, d)} (${pctSign}${fmtFixed(info.pctChange, 2)}%)</span>
      <span>量 <strong>${fmtLots(info.volume)}</strong></span>
      <span>额 <strong>${fmtMoneyYi(info.amount)}</strong></span>
    `;
    return;
  }

  const b = info.bar;
  const barCls = pctClass(b.pctChange ?? b.close - b.open);
  const parts = [
    `<span>${escapeHtml(b.date)}</span>`,
    `<span>开 <strong>${fmtFixed(b.open, d)}</strong></span>`,
    `<span>高 <strong class="color-up">${fmtFixed(b.high, d)}</strong></span>`,
    `<span>低 <strong class="color-down">${fmtFixed(b.low, d)}</strong></span>`,
    `<span>收 <strong class="${barCls}">${fmtFixed(b.close, d)}</strong></span>`,
    `<span class="${barCls}">${formatPct(b.pctChange)}</span>`,
    `<span>量 <strong>${fmtLots(b.volume)}</strong></span>`,
    `<span>换 <strong>${fmtFixed(b.turnover, 2, '%')}</strong></span>`,
  ];
  if (info.mainOverlay === 'MA' && info.ma) {
    if (info.ma.ma5 != null) parts.push(`<span style="color:#f59e0b;">MA5 ${info.ma.ma5.toFixed(d)}</span>`);
    if (info.ma.ma10 != null) parts.push(`<span style="color:#38bdf8;">MA10 ${info.ma.ma10.toFixed(d)}</span>`);
    if (info.ma.ma20 != null) parts.push(`<span style="color:#a78bfa;">MA20 ${info.ma.ma20.toFixed(d)}</span>`);
  } else if (info.mainOverlay === 'BOLL' && info.boll) {
    if (info.boll.upper != null) parts.push(`<span style="color:#f59e0b;">UP ${info.boll.upper.toFixed(d)}</span>`);
    if (info.boll.mid != null) parts.push(`<span style="color:#38bdf8;">MID ${info.boll.mid.toFixed(d)}</span>`);
    if (info.boll.lower != null) parts.push(`<span style="color:#a78bfa;">DN ${info.boll.lower.toFixed(d)}</span>`);
  }
  if (info.subIndicator === 'MACD' && info.macd && info.macd.dif != null) {
    parts.push(`<span>DIF ${info.macd.dif.toFixed(2)}</span>`);
    parts.push(`<span style="color:#f59e0b;">DEA ${info.macd.dea.toFixed(2)}</span>`);
    parts.push(`<span class="${pctClass(info.macd.hist)}">MACD ${info.macd.hist.toFixed(2)}</span>`);
  } else if (info.subIndicator === 'KDJ' && info.kdj && info.kdj.k != null) {
    parts.push(`<span>K ${info.kdj.k.toFixed(1)}</span>`);
    parts.push(`<span style="color:#f59e0b;">D ${info.kdj.d.toFixed(1)}</span>`);
    parts.push(`<span style="color:#a78bfa;">J ${info.kdj.j.toFixed(1)}</span>`);
  }
  el.chartReadout.innerHTML = parts.join('');
}

function renderModalHeader() {
  const code = state.modal.code;
  const stock = state.aggregated?.stocksByCode?.[code];
  const detail = state.modal.detail;
  const q = detail?.quote || {};
  const name = q.name || stock?.name || code;
  const price = q.price ?? stock?.price;
  const chg = q.change;
  const pct = q.pctChange ?? stock?.pctChange;
  const pCls = pctClass(pct ?? chg);
  const links = buildStockExternalLinks(code);

  el.smStockName.textContent = name;
  el.smStockCode.textContent = code;
  el.smThsLink.href = links.ths;

  if (stock && stock.listedCount > 0) {
    el.smRankBadge.textContent = `上榜 ${stock.listedCount}/${state.aggregated.activeBoards.length} · 热度 ${stock.heatScore.toFixed(1)}`;
    el.smRankBadge.classList.remove('hidden');
  } else {
    el.smRankBadge.classList.add('hidden');
  }

  if (q.industry) {
    el.smIndustryBadge.textContent = q.industry;
    el.smIndustryBadge.classList.remove('hidden');
  } else {
    el.smIndustryBadge.classList.add('hidden');
  }

  el.smPrice.textContent = price != null ? price.toFixed(2) : '--';
  el.smPrice.className = `sm-price ${pCls}`;
  el.smChange.textContent = chg != null ? `${chg > 0 ? '+' : ''}${chg.toFixed(2)}` : '--';
  el.smChange.className = `sm-change ${pCls}`;
  el.smPct.textContent = formatPct(pct);
  el.smPct.className = `sm-pct ${pCls}`;
  el.smQuoteTime.textContent = detail?.updatedAt ? `更新 ${detail.updatedAt.slice(11)}` : '';

  const stats = [
    { k: '高', v: fmtFixed(q.high, 2), cls: q.high != null && q.preClose != null ? pctClass(q.high - q.preClose) : '' },
    { k: '总市值', v: fmtMoneyYi(q.totalCap), cls: '' },
    { k: '量比', v: fmtFixed(q.volRatio, 2), cls: '' },
    { k: '成交量', v: `${fmtLots(q.volume)}手`, cls: '' },
    { k: '低', v: fmtFixed(q.low, 2), cls: q.low != null && q.preClose != null ? pctClass(q.low - q.preClose) : '' },
    { k: '流通值', v: fmtMoneyYi(q.floatCap), cls: '' },
    { k: '换手率', v: fmtFixed(q.turnover, 2, '%'), cls: '' },
    { k: '成交额', v: fmtMoneyYi(q.amount), cls: '' },
    { k: '开', v: fmtFixed(q.open, 2), cls: q.open != null && q.preClose != null ? pctClass(q.open - q.preClose) : '' },
    { k: '市盈TTM', v: fmtFixed(q.peTtm, 2), cls: '' },
    { k: '振幅', v: fmtFixed(q.amplitude, 2, '%'), cls: '' },
    { k: '昨收', v: fmtFixed(q.preClose, 2), cls: '' },
  ];

  el.smStatsGrid.innerHTML = stats
    .map(
      (s) => `<div class="sm-stat-item"><span class="sm-stat-label">${s.k}</span><span class="sm-stat-val ${s.cls}">${escapeHtml(s.v)}</span></div>`
    )
    .join('');

  el.smExtLinks.innerHTML = `
    <a href="${escapeHtml(links.ths)}" target="_blank" rel="noopener noreferrer">同花顺 ↗</a>
    <a href="https://basic.10jqka.com.cn/${escapeHtml(code.slice(2))}/" target="_blank" rel="noopener noreferrer">F10简况 ↗</a>
    <a href="${escapeHtml(links.em)}" target="_blank" rel="noopener noreferrer">东财 ↗</a>
    <a href="${escapeHtml(links.tgb)}" target="_blank" rel="noopener noreferrer">淘股吧 ↗</a>
    <a href="${escapeHtml(links.xq)}" target="_blank" rel="noopener noreferrer">雪球 ↗</a>
    <a href="${escapeHtml(links.cls)}" target="_blank" rel="noopener noreferrer">财联社 ↗</a>
  `;
}

function renderModalSide() {
  const { sideTab, detail, code } = state.modal;
  el.stockModal.querySelectorAll('.sm-side-tab').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.sideTab === sideTab);
  });

  if (sideTab === 'boards') {
    const stock = state.aggregated?.stocksByCode?.[code];
    if (!stock) {
      el.smSideContent.innerHTML = `<div class="side-section"><div class="empty-state" style="padding:24px 10px;">该股票暂不在当前 ${BOARD_DEFS.length} 个热门榜单内<br/><span style="font-size:12px;">已为您直接调取实时行情、分时与K线。</span></div></div>`;
      return;
    }
    const activeSet = new Set(state.aggregated.activeBoards.map((b) => b.id));
    const rows = BOARD_DEFS.map((b) => {
      const rec = stock.boardsMap[b.id];
      const wPct = ((state.aggregated.normalizedWeights[b.id] || 0) * 100).toFixed(0);
      if (!rec) {
        return `
          <div class="sm-board-row unlisted">
            <span><span class="board-dot" style="display:inline-block;margin-right:6px;background:${escapeHtml(b.color)};"></span>${escapeHtml(b.shortName)}</span>
            <span>未上榜</span>
          </div>
        `;
      }
      return `
        <div class="sm-board-row" style="border-left:3px solid ${escapeHtml(b.color)};">
          <div>
            <div style="font-weight:700;">${escapeHtml(b.shortName)} <span class="pop-w-tag">${activeSet.has(b.id) ? `${wPct}%` : '未计权'}</span></div>
            <div style="font-size:11px;color:var(--text-muted);">${rec.popularityTag ? escapeHtml(rec.popularityTag) : ''}${rec.riseDay ? ` ${escapeHtml(rec.riseDay)}` : ''}</div>
          </div>
          <div style="text-align:right;">
            <div style="font-weight:800;color:var(--accent-amber);">第 ${rec.rank} 名</div>
            <button type="button" class="wc-link" data-modal-jump-board="${escapeHtml(b.id)}">定位 →</button>
          </div>
        </div>
      `;
    }).join('');
    const conceptsHtml = (stock.concepts || [])
      .map((c) => `<button type="button" class="concept-pill" data-modal-concept="${escapeHtml(c)}">${escapeHtml(c)}</button>`)
      .join('');
    el.smSideContent.innerHTML = `
      <div class="side-section">
        <div class="side-section-title"><span>多榜细分排名</span><span>热度 ${stock.heatScore.toFixed(1)} · 共识 ${stock.consensus ?? '—'}</span></div>
        ${rows}
      </div>
      <div class="side-section">
        <div class="side-section-title"><span>涉及概念</span></div>
        <div class="concept-pills">${conceptsHtml || '<span class="color-flat" style="font-size:12px;">暂无概念标签</span>'}</div>
      </div>
    `;
    return;
  }

  if (state.modal.detailLoading && !detail) {
    el.smSideContent.innerHTML = `<div class="side-section"><div class="empty-state" style="padding:28px 10px;">正在拉取盘口与资金数据…</div></div>`;
    return;
  }

  if (!detail) {
    el.smSideContent.innerHTML = `<div class="side-section"><div class="empty-state" style="padding:28px 10px;">${escapeHtml(state.modal.error || '暂无盘口数据')}</div></div>`;
    return;
  }

  const q = detail.quote || {};
  if (sideTab === 'flow') {
    const flowList = detail.capitalFlow || [];
    const latest = flowList.length > 0 ? flowList[flowList.length - 1] : null;
    if (!latest) {
      el.smSideContent.innerHTML = `<div class="side-section"><div class="empty-state" style="padding:28px 10px;">暂无资金流向明细（新股或次新股可能尚未生成统计）</div></div>`;
      return;
    }
    const items = [
      { label: '主力净额', val: latest.mainNet },
      { label: '超大单', val: latest.superNet },
      { label: '大单', val: latest.bigNet },
      { label: '中单', val: latest.midNet },
      { label: '小单', val: latest.smallNet },
    ];
    const maxAbs = Math.max(1, ...items.map((x) => Math.abs(x.val || 0)));
    const barsHtml = items.map((x) => {
      const w = Math.min(100, Math.round((Math.abs(x.val || 0) / maxAbs) * 100));
      const isUp = (x.val || 0) >= 0;
      return `
        <div class="flow-row">
          <span style="color:var(--text-muted);">${x.label}</span>
          <div class="flow-track"><div class="${isUp ? 'flow-fill-up' : 'flow-fill-down'}" style="width:${Math.max(2, w)}%;"></div></div>
          <span class="${pctClass(x.val)}" style="text-align:right;font-weight:700;">${x.val > 0 ? '+' : ''}${fmtMoneyYi(x.val)}</span>
        </div>
      `;
    }).join('');
    const histRows = flowList.slice().reverse().map((r) => `
      <tr>
        <td>${escapeHtml(r.date.slice(5))}</td>
        <td class="${pctClass(r.mainNet)}" style="font-weight:700;">${r.mainNet > 0 ? '+' : ''}${fmtMoneyYi(r.mainNet)}</td>
        <td class="${pctClass(r.mainPct)}">${formatPct(r.mainPct)}</td>
        <td class="${pctClass(r.pctChange)}">${formatPct(r.pctChange)}</td>
      </tr>
    `).join('');

    el.smSideContent.innerHTML = `
      <div class="side-section">
        <div class="side-section-title"><span>资金流向分布</span><span style="color:var(--text-muted);font-weight:500;">${escapeHtml(latest.date)}</span></div>
        <div class="flow-bars">${barsHtml}</div>
      </div>
      <div class="side-section">
        <div class="side-section-title"><span>近 ${flowList.length} 日主力净额</span></div>
        <table class="flow-table">
          <thead><tr><th>日期</th><th>主力净额</th><th>占比</th><th>涨幅</th></tr></thead>
          <tbody>${histRows}</tbody>
        </table>
      </div>
    `;
    return;
  }

  // Default: Order Book (盘口) + Extended Quote Metrics
  const ob = detail.orderBook;
  let obHtml = `<div style="font-size:12px;color:var(--text-muted);padding:6px 0;">暂无五档盘口数据</div>`;
  if (ob && (ob.asks.length > 0 || ob.bids.length > 0)) {
    const allVols = [...ob.asks, ...ob.bids].map((x) => x.volume || 0);
    const maxV = Math.max(1, ...allVols);
    const pre = q.preClose;
    const askRows = ob.asks.map((a) => {
      const w = Math.round(((a.volume || 0) / maxV) * 100);
      const cls = a.price != null && pre != null && a.price > 0 ? pctClass(a.price - pre) : '';
      return `
        <div class="ob-row">
          <div class="ob-bar ob-bar-ask" style="width:${w}%;"></div>
          <span class="ob-lvl">卖${a.level}</span>
          <span class="ob-price ${cls}">${a.price > 0 ? a.price.toFixed(2) : '—'}</span>
          <span class="ob-vol">${a.volume > 0 ? fmtLots(a.volume) : '—'}</span>
        </div>
      `;
    }).join('');
    const bidRows = ob.bids.map((b) => {
      const w = Math.round(((b.volume || 0) / maxV) * 100);
      const cls = b.price != null && pre != null && b.price > 0 ? pctClass(b.price - pre) : '';
      return `
        <div class="ob-row">
          <div class="ob-bar ob-bar-bid" style="width:${w}%;"></div>
          <span class="ob-lvl">买${b.level}</span>
          <span class="ob-price ${cls}">${b.price > 0 ? b.price.toFixed(2) : '—'}</span>
          <span class="ob-vol">${b.volume > 0 ? fmtLots(b.volume) : '—'}</span>
        </div>
      `;
    }).join('');
    obHtml = `<div class="ob-list">${askRows}<div class="ob-divider"></div>${bidRows}</div>`;
  }

  const extFields = [
    { k: '涨停价', v: fmtFixed(q.limitUp, 2), cls: 'color-up' },
    { k: '跌停价', v: fmtFixed(q.limitDown, 2), cls: 'color-down' },
    { k: '均价', v: fmtFixed(q.avgPrice, 2) },
    { k: '委比', v: fmtFixed(q.bidRatio, 2, '%'), cls: pctClass(q.bidRatio) },
    { k: '外盘', v: `${fmtLots(q.outerVol)}手`, cls: 'color-up' },
    { k: '内盘', v: `${fmtLots(q.innerVol)}手`, cls: 'color-down' },
    { k: '市净率', v: fmtFixed(q.pb, 2) },
    { k: '市盈(动)', v: fmtFixed(q.peDyn, 2) },
    { k: '市盈(静)', v: fmtFixed(q.peStatic, 2) },
    { k: '主力净流', v: fmtMoneyYi(q.mainNetInflow), cls: pctClass(q.mainNetInflow) },
    { k: '总股本', v: q.totalShares != null ? `${(q.totalShares / 1e8).toFixed(2)}亿` : '—' },
    { k: '流通股', v: q.floatShares != null ? `${(q.floatShares / 1e8).toFixed(2)}亿` : '—' },
  ];

  el.smSideContent.innerHTML = `
    <div class="side-section">
      <div class="side-section-title">
        <span>五档盘口</span>
        <span style="font-weight:500;color:var(--text-muted);">委差 ${q.bidDiff != null ? `${q.bidDiff > 0 ? '+' : ''}${Math.round(q.bidDiff)}` : '—'}</span>
      </div>
      ${obHtml}
    </div>
    <div class="side-section">
      <div class="side-section-title"><span>扩展行情数据</span></div>
      <div class="kv-grid">
        ${extFields.map((f) => `<div class="kv-item"><span class="kv-k">${f.k}</span><span class="kv-v ${f.cls || ''}">${escapeHtml(f.v)}</span></div>`).join('')}
      </div>
    </div>
  `;
}

function syncModalChartToolbar() {
  const isKline = state.modal.period !== '1d' && state.modal.period !== '5d';
  el.smPeriodTabs.querySelectorAll('.sm-period-btn').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.period === state.modal.period);
  });
  el.smIndicatorBar.classList.toggle('hidden', !isKline);
  el.smIndicatorBar.querySelectorAll('[data-main-ind]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.mainInd === state.modal.mainOverlay);
  });
  el.smIndicatorBar.querySelectorAll('[data-sub-ind]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.subInd === state.modal.subIndicator);
  });
  el.smChartHint.textContent = isKline
    ? '滚轮缩放 · 拖拽平移 · 悬停查看十字光标与指标'
    : '悬停查看十字光标与分时均价明细';
}

async function loadModalChart(force = false) {
  const seq = state.modal.reqSeq;
  const { code, period } = state.modal;
  state.modal.chartLoading = true;
  el.smChartLoading.classList.remove('hidden');

  try {
    const url = `/api/stock/${encodeURIComponent(code)}/chart?period=${encodeURIComponent(period)}${force ? '&force=1' : ''}`;
    const res = await fetch(url, { cache: 'no-store' });
    const data = await res.json();
    if (!res.ok) throw new Error(data?.error || `HTTP ${res.status}`);
    if (seq !== state.modal.reqSeq || !state.modal.open || state.modal.period !== period) return;
    state.modal.chart = data;
    const ctrl = ensureChartController();
    ctrl.setData(data);
    ctrl.resize();
  } catch (err) {
    if (seq !== state.modal.reqSeq || !state.modal.open) return;
    el.chartReadout.textContent = `图表加载失败：${err instanceof Error ? err.message : String(err)}`;
  } finally {
    if (seq === state.modal.reqSeq) {
      state.modal.chartLoading = false;
      el.smChartLoading.classList.add('hidden');
    }
  }
}

async function loadModalDetail(force = false) {
  const seq = state.modal.reqSeq;
  const { code } = state.modal;
  state.modal.detailLoading = true;
  renderModalSide();

  try {
    const url = `/api/stock/${encodeURIComponent(code)}/detail${force ? '?force=1' : ''}`;
    const res = await fetch(url, { cache: 'no-store' });
    const data = await res.json();
    if (!res.ok) throw new Error(data?.error || `HTTP ${res.status}`);
    if (seq !== state.modal.reqSeq || !state.modal.open) return;
    state.modal.detail = data;
    state.modal.error = '';
    renderModalHeader();
    renderModalSide();
  } catch (err) {
    if (seq !== state.modal.reqSeq || !state.modal.open) return;
    state.modal.error = err instanceof Error ? err.message : String(err);
    renderModalSide();
  } finally {
    if (seq === state.modal.reqSeq) {
      state.modal.detailLoading = false;
    }
  }
}

function openStockModal(rawCode) {
  const code = normalizeCode(rawCode);
  if (!code) {
    showToast(`无效的 A 股代码：${rawCode}`);
    return;
  }
  hidePopoverNow();
  state.modal.open = true;
  state.modal.code = code;
  state.modal.period = '1d';
  state.modal.sideTab = 'orderbook';
  state.modal.detail = null;
  state.modal.chart = null;
  state.modal.error = '';
  state.modal.reqSeq += 1;

  document.body.classList.add('modal-open');
  el.stockModal.classList.remove('hidden');
  syncModalChartToolbar();
  renderModalHeader();
  renderModalSide();
  const ctrl = ensureChartController();
  ctrl.setTheme(state.theme);
  ctrl.setData(null);
  requestAnimationFrame(() => ctrl.resize());

  loadModalDetail(false);
  loadModalChart(false);
}

function closeStockModal() {
  state.modal.open = false;
  state.modal.reqSeq += 1;
  document.body.classList.remove('modal-open');
  el.stockModal.classList.add('hidden');
}

function bindEvents() {
  // Theme toggle
  el.themeToggleBtn.addEventListener('click', () => {
    const next = state.theme === 'obsidian' ? 'light' : 'obsidian';
    applyTheme(next);
    showToast(next === 'obsidian' ? '已切换至黑曜石主题' : '已切换至月光石主题');
  });

  // Tabs
  document.querySelectorAll('.tab-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.activeTab = btn.dataset.tab;
      hidePopoverNow();
      renderCurrentView();
    });
  });

  // Header buttons
  el.weightToggleBtn.addEventListener('click', () => toggleWeightPanel());
  el.closeWeightsBtn.addEventListener('click', () => toggleWeightPanel(false));
  el.refreshBtn.addEventListener('click', () => fetchSnapshot(true));
  el.autoBtn.addEventListener('click', () => {
    state.autoRefreshEnabled = !state.autoRefreshEnabled;
    el.autoBtn.classList.toggle('active', state.autoRefreshEnabled);
    el.autoText.textContent = state.autoRefreshEnabled
      ? `自动刷新 · ${formatCountdown(state.countdownSec)}`
      : '自动刷新 · 已暂停';
    showToast(state.autoRefreshEnabled ? '已开启自动刷新：每 5 分钟' : '已暂停自动刷新');
  });

  // Weight panel events
  el.presetList.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-preset]');
    if (!btn) return;
    const preset = WEIGHT_PRESETS.find((p) => p.id === btn.dataset.preset);
    if (!preset) return;
    state.weightConfig = sanitizeWeightConfig(preset.weights);
    saveWeightConfig();
    recomputeAndRender();
    showToast(`已切换权重方案：${preset.fullLabel}`);
  });

  el.weightGrid.addEventListener('input', (e) => {
    const slider = e.target.closest('[data-weight-slider]');
    if (slider) {
      updateBoardWeight(slider.dataset.weightSlider, { weight: slider.value });
      return;
    }
    const num = e.target.closest('[data-weight-num]');
    if (num) {
      updateBoardWeight(num.dataset.weightNum, { weight: num.value });
    }
  });

  el.weightGrid.addEventListener('change', (e) => {
    const chk = e.target.closest('[data-weight-enable]');
    if (chk) {
      updateBoardWeight(chk.dataset.weightEnable, { enabled: chk.checked });
    }
  });

  el.weightGrid.addEventListener('click', (e) => {
    const jump = e.target.closest('[data-jump-subboard]');
    if (jump) {
      jumpToSubBoard(jump.dataset.jumpSubboard);
    }
  });

  el.normalizeWeightsBtn.addEventListener('click', normalizeWeightsTo100);
  el.resetWeightsBtn.addEventListener('click', () => {
    state.weightConfig = createDefaultWeightConfig();
    saveWeightConfig();
    recomputeAndRender();
    showToast('已恢复默认权重（短线均衡）');
  });

  // Search & quick filters
  el.searchInput.addEventListener('input', () => {
    state.searchQuery = el.searchInput.value;
    renderCurrentView();
  });
  el.searchInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      const code = normalizeCode(el.searchInput.value.trim());
      if (code) {
        e.preventDefault();
        openStockModal(code);
      }
    }
  });
  el.searchClearBtn.addEventListener('click', () => {
    state.searchQuery = '';
    el.searchInput.value = '';
    renderCurrentView();
  });

  el.quickFilterGroup.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-filter]');
    if (!btn) return;
    state.quickFilter = btn.dataset.filter;
    renderCurrentView();
  });

  el.conceptFilterChip.addEventListener('click', (e) => {
    if (e.target.closest('[data-clear-concept]')) {
      state.conceptFilter = '';
      renderCurrentView();
    }
  });

  el.exportCsvBtn.addEventListener('click', exportCurrentCsv);

  // Sub-controls delegation
  el.resonanceControls.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-res-min]');
    if (!btn) return;
    state.resonanceMin = Number(btn.dataset.resMin);
    renderCurrentView();
  });

  el.subBoardControls.addEventListener('click', (e) => {
    const subBtn = e.target.closest('[data-sub-board]');
    if (subBtn) {
      state.activeSubBoard = subBtn.dataset.subBoard;
      state.highlightCode = null;
      renderCurrentView();
      return;
    }
    if (e.target.closest('[data-open-weights]')) {
      toggleWeightPanel(true);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  });

  // Main content delegation (sort, expand, concept filter, dot jump, reset filters)
  el.mainContent.addEventListener('click', (e) => {
    const sortTh = e.target.closest('[data-sort-key]');
    if (sortTh) {
      const tab = sortTh.dataset.sortTab;
      const key = sortTh.dataset.sortKey;
      const cur = state.sortByTab[tab];
      if (cur.key === key) {
        cur.dir = cur.dir === 'asc' ? 'desc' : 'asc';
      } else {
        const ascDefault = ['code', 'bestRank', 'avgRank', 'rank', 'order', 'consensus', 'pctRank', 'concept'].includes(key);
        cur.key = key;
        cur.dir = ascDefault ? 'asc' : 'desc';
      }
      renderCurrentView();
      return;
    }

    const jumpEl = e.target.closest('[data-jump-board]');
    if (jumpEl) {
      e.stopPropagation();
      jumpToSubBoard(jumpEl.dataset.jumpBoard, jumpEl.dataset.jumpCode || null);
      return;
    }

    const conceptEl = e.target.closest('[data-filter-concept]');
    if (conceptEl) {
      state.conceptFilter = conceptEl.dataset.filterConcept;
      state.activeTab = 'composite';
      state.quickFilter = 'all';
      renderCurrentView();
      showToast(`已筛选概念：${state.conceptFilter}`);
      return;
    }

    const openStockEl = e.target.closest('[data-open-stock]');
    if (openStockEl) {
      openStockModal(openStockEl.dataset.openStock);
      return;
    }

    const toggleEl = e.target.closest('[data-toggle-detail]');
    if (toggleEl) {
      const code = toggleEl.dataset.toggleDetail;
      state.expandedCode = state.expandedCode === code ? null : code;
      hidePopoverNow();
      renderCurrentView();
      return;
    }

    if (e.target.closest('[data-close-detail]')) {
      state.expandedCode = null;
      renderCurrentView();
      return;
    }

    if (e.target.closest('[data-reset-filters]')) {
      state.searchQuery = '';
      el.searchInput.value = '';
      state.quickFilter = 'all';
      state.conceptFilter = '';
      renderCurrentView();
    }
  });

  // Hover popover triggers on table
  el.mainContent.addEventListener('mouseover', (e) => {
    const trigger = e.target.closest('[data-pop-trigger]');
    if (!trigger) return;
    const code = trigger.dataset.popTrigger;
    if (code && (code !== currentPopoverCode || el.stockPopover.classList.contains('hidden'))) {
      showPopover(code, trigger);
    } else {
      clearTimeout(popoverHideTimer);
    }
  });

  el.mainContent.addEventListener('mouseout', (e) => {
    const trigger = e.target.closest('[data-pop-trigger]');
    if (!trigger) return;
    if (trigger.contains(e.relatedTarget)) return;
    scheduleHidePopover();
  });

  // Keep popover open while mouse is inside popover, allow click-to-jump
  el.stockPopover.addEventListener('mouseenter', () => clearTimeout(popoverHideTimer));
  el.stockPopover.addEventListener('mouseleave', () => scheduleHidePopover());
  el.stockPopover.addEventListener('click', (e) => {
    const jump = e.target.closest('[data-jump-board]');
    if (jump) {
      jumpToSubBoard(jump.dataset.jumpBoard, jump.dataset.jumpCode || null);
    }
  });

  // Modal interactions
  el.stockModal.addEventListener('click', (e) => {
    if (e.target.closest('[data-close-modal]')) {
      closeStockModal();
      return;
    }
    const periodBtn = e.target.closest('[data-period]');
    if (periodBtn) {
      const p = periodBtn.dataset.period;
      if (p !== state.modal.period) {
        state.modal.period = p;
        state.modal.reqSeq += 1;
        syncModalChartToolbar();
        loadModalChart(false);
      }
      return;
    }
    const mainInd = e.target.closest('[data-main-ind]');
    if (mainInd) {
      state.modal.mainOverlay = mainInd.dataset.mainInd;
      syncModalChartToolbar();
      chartCtrl?.setIndicators({ mainOverlay: state.modal.mainOverlay });
      return;
    }
    const subInd = e.target.closest('[data-sub-ind]');
    if (subInd) {
      state.modal.subIndicator = subInd.dataset.subInd;
      syncModalChartToolbar();
      chartCtrl?.setIndicators({ subIndicator: state.modal.subIndicator });
      return;
    }
    const sideBtn = e.target.closest('[data-side-tab]');
    if (sideBtn) {
      state.modal.sideTab = sideBtn.dataset.sideTab;
      renderModalSide();
      return;
    }
    const jumpBoard = e.target.closest('[data-modal-jump-board]');
    if (jumpBoard) {
      const targetCode = state.modal.code;
      closeStockModal();
      jumpToSubBoard(jumpBoard.dataset.modalJumpBoard, targetCode);
      return;
    }
    const modalConcept = e.target.closest('[data-modal-concept]');
    if (modalConcept) {
      const c = modalConcept.dataset.modalConcept;
      closeStockModal();
      state.conceptFilter = c;
      state.activeTab = 'composite';
      state.quickFilter = 'all';
      renderCurrentView();
      showToast(`已筛选概念：${c}`);
    }
  });

  el.smRefreshBtn.addEventListener('click', () => {
    if (!state.modal.open || !state.modal.code) return;
    state.modal.reqSeq += 1;
    loadModalDetail(true);
    loadModalChart(true);
    showToast(`正在刷新 ${state.modal.code} 实时行情`);
  });

  // Keyboard shortcuts
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (state.modal.open) {
        closeStockModal();
        return;
      }
      hidePopoverNow();
      if (state.weightPanelOpen) toggleWeightPanel(false);
    }
  });

  window.addEventListener('scroll', () => {
    if (!el.stockPopover.classList.contains('hidden')) {
      hidePopoverNow();
    }
  }, { passive: true });
}

applyTheme(state.theme);
bindEvents();
startAutoRefreshTimer();
fetchSnapshot(false);
