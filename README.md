# A 股复盘归因工作台

还原抖音视频《用 workbuddy 做一个复盘工作台》的全栈项目。

**GitHub 仓库**：https://github.com/lee724130-maker/review-workbench

**项目全景与后续开发计划**：见 [PROJECT.md](./PROJECT.md)（含"能否 7×24 不间断运行"的解答与 P0～P4 五阶段计划）。

**7×24 部署**：P0 的 Docker 编排、Nginx 配置、部署脚本已备好于 [deploy/](./deploy/README.md)，含下次上线时需提供的资料清单。

**同类项目调研与应用建议**：见 [RESEARCH.md](./RESEARCH.md)（GitHub 与市面同类项目对标、可借鉴优点、分四批落地方案）。

## 技术栈

React 18 + Vite + TypeScript · NestJS 10 + TypeORM · 本地 MySQL 8.4

## 环境

- Node 22 / npm 10
- 本地 MySQL 8.4（解压版，位于 `C:/Program Files/MySQL/MySQL Server 8.4`）
- 数据目录：`.mysql/data`（已初始化）

## 启动

### 1. 启动 MySQL（若未运行）

```bash
"C:/Program Files/MySQL/MySQL Server 8.4/bin/mysqld.exe" \
  --basedir="C:/Program Files/MySQL/MySQL Server 8.4" \
  --datadir="<项目根>/.mysql/data" --port=3306 --bind-address=127.0.0.1
```

库 `review_workbench` 与用户 `review/review_pwd_2026` 已建好。

### 2. 安装依赖

```bash
npm install
```

### 3. 启动前后端

```bash
# 后端（自动建表 + 灌种子数据 + 监听 3001）
npm run start:api

# 前端（监听 5173）
npm run start:web
```

浏览器打开 `http://127.0.0.1:5173`。

## 生产域名配置

顶部地址栏链接与「分享」复制的链接都读取同一个域名配置，本地开发自动显示 `127.0.0.1:5173`，
上线时在构建前设置环境变量即可换成你的域名（详见 `apps/web/.env.example`）：

```bash
cd apps/web
cp .env.example .env.local      # 然后编辑 VITE_SITE_URL 为你的域名
VITE_SITE_URL=https://你的域名 npm run build
```

配置值会同时用于：顶部地址栏显示文字、地址栏点击跳转、分享按钮复制的链接。
未带 `https://` 前缀时会自动补上。

## 数据库表

`agents` / `trade_days` / `stocks` / `attributions` / `topics` / `topic_timeline` /
`news_items` / `overseas_indices` / `sectors` / `risk_items` / `factor_records` / `ledger_runs` /
`news_feed` / `watchlist` / `alerts` / `source_health`

> `news_feed` 新增 `data_kind`（real/demo/inferred 三态标注）与 `fingerprint`（去重指纹）；
> `source_health` 记录每个平台的抓取时间、成功率与条目数。

启动后端时 TypeORM `synchronize` 自动建表，`seed` 灌入演示数据（首次）。

## API

- `GET /api/overview` · `/agents` · `/attributions` · `/topics` · `/timeline` ·
  `/attention` · `/overseas` · `/risk` · `/factors` · `/ledger`
- `POST /api/run` — 触发一次复盘，写账本
- `GET /api/intel/feed?limit=&category=&source=` — 资讯流（支持分类与来源筛选）
- `GET /api/intel/sources` — 平台清单与启停状态
- `POST /api/intel/source/:id/toggle` — 启用/暂停某个资讯平台
- `POST /api/intel/fetch` — 立即抓取全部启用平台
- `GET /api/intel/watchlist` · `POST /api/intel/watch` — 关注词管理
- `GET /api/intel/alerts` · `GET /api/intel/alerts/unread` · `POST /api/intel/alerts/read-all` — 命中提醒

## 多源资讯平台

情报工作台已接入 24 个平台（18 个直连 + 6 个 RSSHub），分三类：

- 国内财经：新浪财经、新浪·A股公司、新浪·市场动态、新浪科技、华尔街见闻、**东方财富·7×24**、**新浪财经·7×24**
- 海外：CNBC、MarketWatch、Seeking Alpha、The Verge、Ars Technica、WIRED
- 自媒体：少数派、InfoQ 中文、掘金、**微博热搜**、**B站热门**
- RSSHub（本地实例）：财联社·电报、金十数据、36氪·快讯、第一财经、财新、雪球·热股

新增平台只需在 `apps/api/src/modules/intelligence/sources.ts` 的 `SOURCES` 数组加一条配置
（`sina` / `wallstreetcn` / `em724` / `sina724` / `weibo` / `bili` / `rss` / `atom` / `rsshub` 适配器）；前端会自动读取平台清单。
左栏「来源平台」可逐个启停，资讯流顶部可按来源筛选；`?sources=1` 可直达展开平台面板。

### RSSHub 扩源（本地实例已启用）

已内置 `rsshub` 适配器与 6 条常用路由（财联社电报 / 金十数据 / 36氪快讯 / 第一财经 / 财新 / 雪球热股）。
本地开发已在 `.tools/rsshub-src` 用便携版 Node 26 部署 RSSHub 实例（`:1200`，内存缓存），根 `.env` 已配置 `RSSHUB_BASE=http://127.0.0.1:1200`，6 条路由全部抓取成功并入库。
启动方式见 `DEVELOPMENT_PLAN.md` 第 27 节；生产环境可改为自建实例地址。
未配置 `RSSHUB_BASE` 时不加入源列表，不影响现有抓取。`GET /api/intel/rsshub` 查看配置状态与预置路由，前端「来源平台」面板显示实例状态条。

## 说明

数据为视频演示数据，资讯来自公开接口与公开 RSS，仅用于辅助复盘与记录，不构成投资建议。详见 `DEVELOPMENT_PLAN.md`。

## 资金流向（情绪天气页 · 按钮触发）

「今日情绪天气数据」页底部新增「资金流向 · 钱往哪去」面板：由 `apps/api/scripts/akshare_capital.py` 按需调用 akshare 稳定接口（同花顺行业/概念资金净额 + 东方财富龙虎榜净买额），与「题材热度榜」对照可验证资讯热度是否有真金白银承接。后端 `GET /api/market/capital-flow`（内存缓存 5 分钟）与 `/refresh`，通过 Python 子进程按需执行、无常驻进程、不调用 LLM、零 token；前端**默认不自动加载**，点「✦ 加载资金流向」才拉取，有数据后按钮变为「刷新资金数据」。需 Python 环境已装 `akshare`（可用 `PYTHON_BIN` 指定解释器）；后端路径解析与启动目录无关（从仓库根或 `apps/api` 启动均可），根 `.env` 也会被显式加载。注意 `deploy/Dockerfile.api` 默认未安装 Python/akshare，容器内该接口不可用。

## 资讯深挖

`http://127.0.0.1:5173/#/mining` 是资讯 Value-Add 引擎，把全平台原始资讯加工成三层洞察：

- **聚合**：题材热度榜、风险雷达、平台口径分歧
- **关联**：五档归因证据链、盘前自动简报、题材溯源
- **挖掘**：关键词频次突变因子、跨日事件演化、海外领先滞后

这些结论同时注入复盘归因组、盘前态势组、今日注意力、一键风险扫描、因子挖掘组、海外观察员六个页面，每条结论都能点开看到原始资讯。分析 API 前缀为 `/api/insights/`（见 DEVELOPMENT_PLAN.md 第 11 节）。

**分析深度升级（第二批）**：

- **四因子热度 · 动态权重**：题材热度由覆盖度 / 爆发速度 / 持续时长 / 媒体覆盖四因子合成，各因子窗口内对数归一；某因子全体取值相同（无区分度）时权重自动让渡给方差更大的因子。热度榜每条展开四因子分解，顶部展示当前动态权重。
- **无 K 值事件聚类**：标题分词 → 倒排索引召回 → Jaccard 相似度建边 → 并查集连通合并，簇数由数据决定，能发现词库外的新兴事件；每簇自动归纳主体 / 动作 / 影响标的与跨日时间线；过滤基金季报、电商导购等 RSS 噪音，相似度不足时降级到关键词事件链。
- **自然语言晨报 + 独立引用清单**：盘前简报升级为可读晨报段落，引用清单由检索层独立产出、与晨报并排展示（编号 `[n]` 一一对应），不依赖 LLM 自觉标注出处；默认规则生成，预留 LLM 接口（见 DEVELOPMENT_PLAN.md 第 15 节）。

## 数据质量

`http://127.0.0.1:5173/#/quality` 是数据质量看板，展示三层去重的落地效果：

- **三层去重**：L1 标题归一化哈希 → L2 SimHash（保留数字并加倍计权，汉明距≤3）→ L3 语义相似度兜底；
  跨批次与批次内同时去重，实测单次抓取 375 条拦截 373 条（去重率 99.5%）。
- **源健康度**：14 个平台的最近抓取时间、成功/失败次数、累计条目数，异常源标红；采集量低于 200 条时告警。
- **数据三态**：`real`（真实抓取）/ `demo`（演示种子）/ `inferred`（推断结论）明确区分，杜绝把演示数字当真。
- **算法自检**：5 组固定样例验证边界行为，关键一组验证"净卖出30亿 vs 50亿"不会被误判为同一条（5/5 通过）。

API：`GET /api/intel/quality`、`GET /api/intel/dedup-test`；`POST /api/intel/fetch` 返回值新增 `dedup` 漏斗与 `warnings` 告警。

## 命中即时推送

情报工作台顶栏「推送设置」或左栏「推送渠道」面板可配置群机器人，命中关注词时即时推送，**不必开着页面**（见 DEVELOPMENT_PLAN.md 第 16 节）。

- **支持渠道**：企业微信 / 钉钉 / 飞书群机器人，填入各自群的 Webhook 地址即可；可给渠道设关键词，只推特定命中（留空则推全部命中）。
- **配置方式**：在对应群「添加群机器人」拿到 Webhook → 情报页「推送渠道 → 添加渠道」→ 可点「试」发测试消息验证 → 启停开关控制。
- **安全**：Webhook 在前端列表脱敏显示（仅保留主机与末尾 6 位），完整值只存后端；推送失败记录到「最近推送」日志，不影响抓取主流程。
- 抓取命中关注词后异步分发到所有已启用渠道，推送成功/失败均落日志。

API：`GET /api/notify/channels`、`POST /api/notify/channel`、`POST /api/notify/channel/:id/{toggle,remove,test}`、`GET /api/notify/logs`。

## 数字溯源研报

`http://127.0.0.1:5173/#/report` 是数字溯源研报（见 DEVELOPMENT_PLAN.md 第 17 节），深挖页热度榜每条题材旁的「研报」按钮可直接生成：

- **数字可溯源**：研报里每个数字（命中数/平台数/持续天数/近24h/风险信号）都带 `[n]` 角标，点开即看支撑它的原始资讯（来源 / URL / 时间 / 数据三态）；无证据支撑的数字标 `unverified`，不编造。
- **完整内容**：核心结论 + 四因子 + 事件时间线 + 五档归因证据 + 风险信号 + 引用清单。
- **一键导出**：导出自包含 HTML 研报，浏览器打开可打印为 PDF，导出件同样保留 `[n]` 溯源与引用清单。
- **词匹配修正**：为保证研报可信度，把题材匹配从子串改为词边界（英文短词不再误命中，如 `ai` 不再命中 `air`），并移除 AI 词库歧义词 `agent`。

API：`GET /api/insights/report?topic=题材名`。

## 市场状态八宫格（今日注意力）

把「今日注意力」页升级为真实行情的市场状态仪表盘（`#/attention`）：上证指数、沪深300、涨跌广度、两市成交额、涨停封板率、跌停家数、最高连板、两融余额，中心格为由真实数据合成的**情绪温度**（0~100，分冰点/偏冷/中性/偏暖/过热）与一句话研判。

- 数据源：腾讯行情 `qt.gtimg.cn`（指数/成交额）、东方财富 `push2ex`（涨跌分布、涨停/炸板/跌停池）、东方财富 `datacenter-web`（两融余额，T+1）、蛋卷基金指数估值（沪深300 PE/PB 及历史分位、ROE、股息率）。全部公开免密钥，后端 60 秒内存缓存。
- 每格标注数据三态（`真实` / `合成` / `缺口`）与来源、时间；单源失败只标缺口不编造，非交易日自动回退最近交易日。
- 八宫格下方新增**沪深300 估值条**：PE / PE 历史分位 / PB / PB 分位 / ROE / 股息率与「低估 / 合理 / 高估」标签（返回字段 `valuation`，缺失记 `gap`）。
- 页面下方保留真实「今日焦点资讯」与「实时题材热度榜」，可一键跳到情报工作台 / 资讯深挖 / 溯源研报。

API：`GET /api/market/state`（缓存）、`GET /api/market/state/refresh`（强制刷新）。

## 自定义信号

用「指标 + 比较符 + 阈值」组合自己的交易信号（`#/signals`），如：某题材 24h 提及量 ≥ 5 且海外领先 ≥ 6 小时。系统用现有资讯与行情实时求值，并对同一规则做**近 7 日逐日滚动验证**（每天只看当日时点之前的数据，不使用未来信息）。

- 指标：题材指标（24h 提及量 / 前 24h 提及量 / 24h 增速 / 近 7 天提及量 / 覆盖平台数 / 海外信源占比 / 海外领先时长 / 24h 高风险信号）与大盘指标（情绪温度 / 涨跌广度 / 涨停封板率 / 上证涨跌幅 / 沪深300 PE 分位 / 沪深300 股息率）。
- 条件间为「且」；缺失值不当作 0，直接判不命中；只有大盘条件时命中记「全市场」。
- 每个命中给出各条件指标值与证据资讯外链；回测输出近 7 日命中天数与每日命中题材。
- 首次启动空表自动预置 3 个示例信号（海外领先+持续发酵 / 情绪冰点+风险升温 / 提及量突增）。

API：`GET /api/signals`、`GET /api/signals/evaluate`、`POST /api/signals/test`、`POST /api/signals`、`POST /api/signals/:id/toggle`、`POST /api/signals/:id/remove`。

## 晨报接入 LLM（Agnes 国际站，OpenAI 兼容）

`GET /api/insights/daily-brief` 默认调用 OpenAI 兼容接口（当前为 Agnes 国际站模型 `agnes-3.0-flash`，显示名 Agnes 3.0 Flash）生成盘前晨报，未配置或调用失败时自动降级为规则版。

- 环境变量（根 `.env`，已 gitignore，不入库）：`LLM_BASE_URL=https://apihub.agnes-ai.com/v1`、`LLM_API_KEY`、`LLM_MODEL=agnes-3.0-flash`；可选 `LLM_PROXY`（如 `http://127.0.0.1:7890`，国际站在部分网络环境需代理，后端用 undici `ProxyAgent` 走代理；服务器可直连时留空即可）。
- 引用清单仍由检索层独立产出；模型正文中的 `[n]` 会校验，引用清单里不存在的编号会被剔除，避免编造出处。
- 返回字段：`generator`（`llm` / `rule`）、`model`、`llm:{model,latencyMs,usage,fallbackReason?}`、`cached`；LLM 版缓存 10 分钟，`?refresh=1` 强制重新生成。
- 页面：资讯深挖 → ⑤ 盘前简报，头部显示 LLM 标识与耗时，`[n]` 角标可点击查看引用原文，支持「重新生成」。

## MCP Server（AI 客户端接入）

`apps/mcp/` 是一个 stdio 协议的 MCP Server，把工作台已算好的真实数据封装成 9 个只读工具，供 WorkBuddy / Claude Desktop / Cursor 等 AI 客户端直接调用：

| 工具 | 作用 |
| --- | --- |
| `get_market_state` | 市场状态八宫格 + 情绪温度 + 沪深300 估值 |
| `get_daily_brief` | 每日晨报（LLM 生成 + 引用清单 + 分类要点） |
| `list_news` | 实时资讯流，支持分类 / 来源 / 关键词过滤 |
| `get_topic_heat` | 题材热度榜（四因子热度 + 代表资讯） |
| `get_topic_report` | 题材溯源研报（数字带 `[n]` 引用） |
| `evaluate_signals` | 自定义信号命中 + 指标值 + 证据 + 7 日回测 |
| `get_risk_radar` | 风险雷达（高/中/低风险资讯） |
| `get_overview` | 资讯总览指标 |
| `list_sources` | 资讯源列表与 RSSHub 配置状态 |

启动与接入：

```bash
npm install                 # 根目录安装（workspaces 已包含 apps/mcp）
node apps/mcp/server.mjs    # 或 npm start -w apps/mcp
node apps/mcp/smoke-test.mjs # 冒烟测试（需后端已启动）
```

- 依赖后端 `http://127.0.0.1:3001`，可用环境变量 `WORKBENCH_API_BASE` 覆盖（部署后指向线上 API 即可）；`WORKBENCH_API_TIMEOUT_MS` 可调超时（默认 60s）。
- AI 客户端配置示例（stdio）：`command: node`，`args: ["<项目绝对路径>/apps/mcp/server.mjs"]`，`env: { "WORKBENCH_API_BASE": "http://127.0.0.1:3001" }`。
- 工具全部只读；后端不可达时返回明确的错误文本而非崩溃；stdout 仅输出 MCP 协议消息，日志走 stderr。

## AI 对话（工作台投研助手）

`http://127.0.0.1:5174/`（即 `#/chat`）是站点**首页**，也是内置的 AI 对话页（DeepSeek 风格）：左侧历史会话，右侧居中问候 + 大输入框；提问时可以「引用资料」，让模型基于工作台里的真实数据回答并按你要求的格式整理。左侧边栏第一项为「AI 对话」，其余页面从侧栏切换。点击浏览器风格顶栏左上角的三横线按钮可折叠侧栏：折叠后不是完全隐藏，而是收为一条 60px 的图标窄栏，每个导航项只保留放大后的图标（悬停有名称提示，点击红色 logo 可展开），收起与图标放大均带过渡动画。

- **引用资料**（输入框左下角「引用资料」）：单条资讯（可搜索）、题材（近 30 天命中资讯与来源）、工作台页面/快照（市场状态八宫格、每日晨报、题材热度榜、风险雷达、自定义信号、情报工作台最新资讯、指定题材的溯源研报）。
- **流式回答**：SSE 逐字输出；模型返回 `reasoning_content` 时，思考过程单独展示为可折叠的「已深度思考（用时 x 秒）」块，正文输出后自动收起，可手动展开。页面显示的模型名从 `GET /api/llm/status` 动态读取，换模型无需改前端。
- **引用可溯源**：引用清单由后端检索层统一编号 `[1..N]`，模型正文中的 `[n]` 可点击跳转原文；不在清单内的编号会被剔除；每条回答下方附参考资料列表。
- **会话持久化**：会话与消息（含思考过程、引用清单）落库 `chat_sessions` / `chat_messages`，刷新或换设备可回看；支持新建、切换、删除会话。
- **其他页面入口**：今日注意力「问 AI 解读 →」、溯源研报「就这份研报追问 AI →」、风险雷达「就风险追问 AI →」、自定义信号「就信号追问 AI →」，会带着对应资料跳到对话页；也支持 `#/chat?ref=market&q=问题` 直接预填并提问。
- 回答使用 Markdown 渲染（标题、列表、表格、代码块、引用），适合让模型输出表格/模板等指定格式。

API：`POST /api/chat/stream`（SSE：`meta` / `reasoning` / `content` / `done` / `error`）、`GET /api/chat/sessions`、`GET /api/chat/sessions/:id`、`POST /api/chat/sessions/:id/{rename,remove}`、`GET /api/chat/ref-options`。

## LLM 增强（研报研判 / 风险解读 / 信号点评）

除盘前晨报与 AI 对话外，大模型还覆盖以下三处，均为「真实数据由规则先算好 → 模型只基于已核验数据与引用编号做归纳」；**全部改为按钮触发**：进入页面或切换标签绝不自动调用模型，只有点击面板右上角的「✦ 生成 AI 解读」按钮才会请求，生成后按钮变为「重新生成」（`refresh=1` 才强制重算）；结果持久化缓存，失败自动降级为不展示并给出原因：

- **AI 综合研判**（数字溯源研报页）：基于研报已核验的指标、四因子与风险信号生成 3 段研判（驱动逻辑 / 持续性与市场含义 / 验证点与风险），引用编号校验；导出 HTML 研报时一并带上。`GET /api/insights/topic-ai?topic=题材名&refresh=1`
- **AI 风险解读**（资讯深挖 → ⑦ 风险雷达）：基于高/中/低风险真实资讯生成风险面概述、重点信号与应对提示。`GET /api/insights/risk-ai?refresh=1`
- **AI 信号点评**（自定义信号页）：基于信号规则、命中题材、指标值与 7 日回测生成点评与跟踪建议。`GET /api/signals/ai-summary?refresh=1`

## LLM 额度 / 429 监控

全站 LLM 调用（晨报、AI 对话、研报研判、风险解读、信号点评）统一记录成功/失败与 token 消耗到 `output/llm-status.json`（不入库）。OpenAI 兼容接口不暴露账户余额，因此以 HTTP 429 或额度耗尽类错误码（`insufficient_quota`、`InsufficientBalance`、`AllocationQuota` 等）作为额度不足的硬信号；一旦触发，`quotaExhausted` 置为 `true` 并记录错误码与时间，此时应更换模型或充值。

状态查询：`GET /api/llm/status`（返回 `calls` / `totalTokens` / `quotaErrors` / `quotaExhausted` / `lastQuotaError`，以及当前 `model` / `baseUrl`）。不设定时轮询任务，在触发 429 时人工检查并提醒即可。

**站内即时 429 提示条**：前端 `components/QuotaBanner.tsx` 每 8 秒只读一次 `/api/llm/status`（仅读本地状态文件，零模型调用、零 token），一旦 `quotaExhausted` 变为 `true` 即在页面顶部弹出醒目提醒条，显示错误码、时间与累计用量，提示更换模型/充值；支持「重新检测」「本次关闭」「今日不再提示」，新发生 429 时会再次提醒。对话流式结束也会立即触发一次状态刷新。

**AI 结果持久化缓存 + 零自动调用**：晨报、风险解读、题材研判、信号点评四处的生成结果落库 `ai_cache` 表（无 TTL，进程重启不丢失）。全站所有 LLM 入口（含资讯深挖 ⑤ 盘前简报 / ⑦ 风险雷达、盘前态势组、数字溯源研报、自定义信号）均已改为「按钮触发」：未点击「✦ 生成 AI 解读」绝不会调用模型、不扣 token；点击后优先命中持久化缓存，只有再点「重新生成」（`refresh=1`）才会真正请求模型并扣 token。AI 对话页仅在用户主动发送消息（或点其它页面的「问 AI 解读 →」预填提问）时调用模型。

## 质量检查脚本（下次开工前置检查）

改动项目之前先跑这两套检查，问题修完再动工（均为纯本地计算，默认不消耗 LLM token）：

- **全量回归**：`npm run regress`（`node scripts/regress.mjs`）——检查 MySQL 3306 / RSSHub 1200 / API 3001 / Web 5174 在线、39 个只读接口全部 200 且为 JSON、MCP 冒烟 9 项、关键数据表可读、LLM 额度状态；默认跳过所有 AI 入口，加 `--with-llm` 才会实测 4 个 AI 入口（消耗 token）。
- **样式巡检**：`npm run audit:ui`（`node scripts/ui-audit.mjs`）——按《前端样式合作巡检方案》用 playwright-core + 系统 Chrome 无头渲染 20 个页面 × 1440/1024/430 三档宽度，检查横向溢出、元素越界、文字截断、侧栏遮挡、可点击区域、WCAG AA 对比度（渐变背景跳过）、运行时报错、空视图，产出 `ui-audit/ui-audit-report.md`（问题清单 + 截图表）与 `ui-audit/shots/*.png`；修完问题后跑 `node scripts/ui-audit.mjs --baseline` 存基线，之后巡检会自动标记 `new / same / changed`。产物目录 `ui-audit/` 已 gitignore。
- 巡检前需保证后端 3001 在线（否则页面无数据），脚本会自动拉起前端；只读巡检不点击任何 AI 按钮，不会触发模型调用。
