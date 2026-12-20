# A股人气榜多源汇总（自定义权重版）

参考多源人气榜汇总看板实现，并强化了实时直抓、自定义榜单权重实时重算、悬停细分排名卡片与一键跳转分榜/原站体验。零外部 npm 依赖，直接使用 Node.js 内置能力运行。

## 功能截图

- 功能概览

  <img width="3750" height="1984" alt="PixPin_2026-12-19_19-42-15" src="https://github.com/user-attachments/assets/e6c8ad67-ca0c-4588-9e8f-8b592bce7555" />

- 个股详情

  <img width="3764" height="1986" alt="PixPin_2026-12-19_19-54-21" src="https://github.com/user-attachments/assets/49f889c7-8733-4a11-84cc-453cddacef7f" />

- 自定义权重

  <img width="2800" height="1047" alt="PixPin_2026-12-19_19-50-47" src="https://github.com/user-attachments/assets/a9d83f05-bdd0-4cdd-8bf0-116a38e27f6f" />


## 功能亮点

- **七大平台实时聚合（9 大人气榜 + 同花顺概念热度榜）**：
  - 同花顺人气·24小时（100 只）
  - 东方财富人气榜（100 只，自动补全东财批量行情与行业）
  - 开盘啦人气榜（50 只，短线打板与游资情绪参考）
  - 通达信人气榜（100 只，含概念标签与龙虎榜/连板字段）
  - 淘股吧人气榜（50 只，含概念、连板、人气值与上榜原因）
  - 同花顺人气·1小时（100 只）
  - 财联社热股榜（30 只）
  - 雪球热股榜（免登录前 8 只情绪样本）
  - 同花顺飙升榜（100 只，默认权重 0，按需启用）
  - 同花顺概念板块热度榜（20 个，点击概念可过滤个股）
- **自定义榜单权重 & 一键预设**：
  - 顶部「⚖ 榜单权重」可随时展开/收起，支持滑块、输入框、单榜启用开关、归一化为 100、恢复默认。
  - 内置 5 套预设：`短线均衡`、`龙头情绪`、`盘中异动`、`经典四榜`、`八榜等权`。
  - 权重修改即时重算热度分、上榜数、共识度与 KPI，自动持久化到 `localStorage`。
- **黑曜石暗色主题（默认开启，一键切换月光石）**：
  - 顶栏「黑曜石 / 月光石」宝石图标按钮切换并持久化到 `localStorage`，全站面板、表格、弹窗与 `<canvas>` K 线图同步切换配色。
- **同花顺风格个股分时 / K 线终端弹窗**：
  - 点击任意股票名称（或在顶部搜索框输入 6 位 A 股代码如 `920097` 按回车 / 点「直查」按钮）即可打开弹窗。
  - 支持 **分时、五日、日K、周K、月K、60分、30分、15分、5分**（沪深及北交所均可查看），主图叠加 `MA` / `BOLL`，副图切换 `VOL` / `MACD` / `KDJ`，支持滚轮缩放、拖拽平移与实时十字光标读数。
  - 右侧面板提供 **盘口**（五档买卖深度条 + 12 项扩展行情）、**资金**（当日主力/超大/大/中/小单净额 + 近 10 日明细）与 **多榜**（7 榜细分定位 + 概念筛选 + 同花顺 F10 外链）。
- **悬停细分排名 & 一键跳转分榜**：
  - 悬停任意股票名或上榜圆点弹出暗色细分卡片，展示该股在各榜单的名次、涨跌和当前权重。
  - 点击弹窗内任意榜单行（或点击覆盖圆点），立即跳转到「分榜明细」并自动滚动高亮该股。
  - 弹窗与展开详情均附带同花顺、东方财富、雪球、财联社个股页外链及官方原榜链接。
- **完整 6 视图**：`综合热度榜`、`多榜共振`（支持共振门槛切换）、`榜单分歧`、`概念板块`、`分榜明细`、`说明`，支持搜索、快捷筛选（含「冷榜异动」）、列排序与 UTF-8 BOM CSV 导出。

## 快速开始

需要 Node.js `>= 20`（当前环境已验证 Node v26）。

```bash
# 1. 启动本地实时看板服务（默认 http://127.0.0.1:3456）
npm start

# 2. 手动抓取一份快照写入 data/latest.json
npm run fetch

# 3. 运行评分与归一化单元测试
npm test
```

可通过环境变量自定义端口：

```powershell
$env:PORT=8080; npm start
```

## 致谢

感谢 [LINUX DO](https://linux.do) 社区，本项目已在社区开源推广板块分享，欢迎佬友反馈与建议。

## Star History

<a href="https://www.star-history.com/?repos=hawcgn%2Fpopular-rankings-compilation&type=date&legend=top-left">
 <picture>
   <source media="(prefers-color-scheme: dark)" srcset="https://api.star-history.com/chart?repos=hawcgn/popular-rankings-compilation&type=date&theme=dark&legend=top-left" />
   <source media="(prefers-color-scheme: light)" srcset="https://api.star-history.com/chart?repos=hawcgn/popular-rankings-compilation&type=date&legend=top-left" />
   <img alt="Star History Chart" src="https://api.star-history.com/chart?repos=hawcgn/popular-rankings-compilation&type=date&legend=top-left" />
 </picture>
</a>

## License

MIT
