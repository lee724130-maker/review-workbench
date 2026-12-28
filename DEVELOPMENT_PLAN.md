# A 股复盘归因工作台 — 开发规划（唯一执行依据）

> 版本：v1.0　创建：2026-12-18
> 来源：还原抖音视频《用 workbuddy 做一个复盘工作台》（modal_id=7720273960160795283，作者 红章鱼阿法）
> 说明：本文件确定技术栈、仓库结构、数据库表与分阶段任务。后续开发**严格按本文件推进，不再逐步汇报**，阶段末统一产出可运行结果。
>
> **执行状态（2026-12-18）：阶段 0~4 全部完成。** MySQL 已初始化并建好 12 张表 + 种子数据；NestJS 后端 API 全部可用（含 POST /api/run 写账本）；React 前端 12 个页面还原视频、连后端真实数据、截图验证通过；已 git 提交。启动方式见 README.md。

---

## 0. 产品目标

把 A 股短线复盘流程做成一套**多 Agent 驱动、可回看的复盘账本系统**：

- 数据层每天自动抓取行情 / 资讯 / 外盘，落库为唯一事实来源；
- 一组专职 Agent（信源、审美、海外、传导、归因、情绪、因子）顺序分析，结论入库；
- 结果汇总成"五档归因占比、题材族卡、时序地位图、今日注意力、海外盯盘"等页面；
- 每天的结论写进账本，昨日结果回流给今日，实现"规律是攒出来的"。

核心理念（视频原话）：**整个流程约三四十分钟自动跑完，人只看结论；涨跌不再是感觉，而是一份可以回看的账。**

---

## 1. 技术栈（已定，不再变更）

| 层 | 技术 | 说明 |
|---|---|---|
| 前端 | React 18 + Vite + TypeScript | 还原原 HTML 原型的所有页面与交互 |
| UI | Ant Design 5 + ECharts | 组件与图表；表格/筛选/图表直接用组件库 |
| 后端 | NestJS 10 + TypeScript | 模块化、依赖注入、REST API |
| ORM | TypeORM + mysql2 | 实体映射与迁移，启动时 synchronize 建表 |
| 数据库 | 本地 MySQL 8.4 | 数据库名 `review_workbench`，见下 |
| 任务调度 | @nestjs/schedule (cron) | 盘前/盘后定时触发复盘流水线 |
| 数据库工具 | mysql2（程序内执行 DDL） | 应用启动时自动同步表结构 |
| 版本管理 | Git 仓库（本项目根目录） | 首次提交初始化 |

> 前端不再使用单文件 HTML；原 `output/复盘工作台.html` 仅作为视觉参考保留。

## 2. 数据库与连接

- 数据库名：`review_workbench`
- 字符编码：`utf8mb4_general_ci`
- 账号：`review` / `review_pwd_2026`（仅本地开发）
- 端口：`3306`，host：`127.0.0.1`
- 本地 MySQL 数据目录：项目内 `.mysql/data`（解压版无服务，手动启动）
- 连接串：`mysql://review:review_pwd_2026@127.0.0.1:3306/review_workbench`

**表清单（建表由后端启动时自动完成，TypeORM synchronize，见 entities/）：**

| 表 | 用途 | 关键字段 |
|---|---|---|
| `agents` | Agent 注册表 | id, code, name, group_name, enabled, sort |
| `trade_days` | 交易日 | id, date, sentiment_score, note |
| `stocks` | 股票池 | id, code, name, board, sector |
| `attributions` | 五档归因 | id, trade_day_id, bucket, count, pct, rank |
| `topics` | 题材/族卡 | id, trade_day_id, name, stock_count, chain, source, reasoning |
| `topic_timeline` | 时序地位 | id, topic_id, time_point, position, strength, kind |
| `news_items` | 今日注意力 | id, trade_day_id, title, content, source, published_at, heat |
| `overseas_indices` | 海外指数 | id, trade_day_id, name, pct, value, series_json |
| `sectors` | 板块明细 | id, trade_day_id, name, code, pct, up |
| `risk_items` | 风险扫描 | id, trade_day_id, level, title, detail |
| `factor_records` | 因子账本 | id, trade_day_id, factor, behavior, strength, last_time |
| `ledger_runs` | 复盘运行记录 | id, trade_day_id, started_at, finished_at, status, summary_json |

种子数据：插入上述演示数据（110 只样本、五档占比、12.17 新闻 6 条等），保证前端首屏有内容。

## 3. 仓库结构（monorepo）

```
review-workbench/                 ← git 仓库根目录（即本项目根）
├── DEVELOPMENT_PLAN.md           ← 本文件
├── README.md                     ← 启动说明
├── docker-compose.yml            ← 可选：MySQL 容器化兜底（本机已装则用本机）
├── .mysql/data/                  ← 本地 MySQL 数据目录（gitignore）
├── apps/
│   ├── api/                      ← NestJS 后端
│   │   ├── src/
│   │   │   ├── main.ts
│   │   │   ├── app.module.ts
│   │   │   ├── data-source.ts    ← TypeORM 配置（连 MySQL，synchronize）
│   │   │   ├── entities/         ← 全部实体 = 全部表
│   │   │   ├── modules/
│   │   │   │   ├── agents/       ← Agent 注册表
│   │   │   │   ├── review/       ← 复盘流水线、归因、题材、时序
│   │   │   │   ├── attention/    ← 今日注意力
│   │   │   │   ├── overseas/     ← 海外指数、板块
│   │   │   │   ├── risk/         ← 风险扫描
│   │   │   │   └── ledger/       ← 账本运行记录
│   │   │   └── seed/             ← 种子数据
│   │   └── package.json
│   └── web/                      ← React 前端（Vite + TS）
│       ├── src/
│       │   ├── main.tsx
│       │   ├── App.tsx           ← 布局：浏览器外框 + 侧栏 + 路由
│       │   ├── api/              ← 请求封装（fetch 后端）
│       │   ├── pages/            ← 各功能页（对应视频页面）
│       │   └── components/       ← 卡片、图表、chips、进度条
│       └── package.json
└── package.json                  ← npm workspaces 根脚本
```

## 4. 分阶段开发计划

**阶段 0 · 环境与仓库（先做）**
1. 初始化本地 MySQL 数据目录并启动 mysqld，创建 `review` 用户与 `review_workbench` 库。
2. `git init`，写 `.gitignore`，首次提交。

**阶段 1 · 后端骨架与建表**
3. 搭建 NestJS + TypeORM，写全部 entities，启动时自动建表。
4. 写种子数据脚本，灌入视频里的演示数据。
5. 实现各模块 REST API（`GET /api/...`），返回种子数据。

**阶段 2 · 前端骨架与页面还原**
6. 搭建 React + Vite + TS，路由与布局（还原浏览器外框、左侧菜单）。
7. 逐页实现：复盘归因组、五档归因占比、题材卡、时序地位图、今日注意力、海外观察员、风险扫描、调研、产业链、agent 接入。数据全部走后端 API。
8. 图表用 SVG/CSS 自绘（不引入外部 CDN），保证离线可用。

**阶段 3 · 交互与联调**
9. 筛选 chips、卡片展开、hash/路由跳转、一键复盘动画。
10. 前端连后端真实 API 联调，修复问题。

**阶段 4 · 收尾**
11. README 启动说明、构建验证、git 提交。

## 5. 技术约束与原则

- **数据合法合规**：演示数据来自视频内容，真实行情需接合法数据源；界面固定标注"仅辅助复盘，不构成投资建议"。
- **不依赖外网 CDN**：前端图表自绘，npm 依赖本地安装。
- **配置外置**：数据库账号密码放 `.env`，不写死在代码里。
- **建表方式**：TypeORM `synchronize: true`（开发期），表结构以 entities 为准。
- **命名**：代码/标识用英文，界面文案用中文。

## 6. 验收标准

- [x] MySQL 启动，`review_workbench` 库及全部 12 张表存在，种子数据可查。
- [x] 后端 `npm run start:api` 启动，各 API 返回数据，POST /api/run 写账本成功。
- [x] 前端 `npm run start:web` 启动，12 个页面可访问、布局还原视频、交互可用（截图验证）。
- [x] 前后端联调通过，无控制台错误。
- [x] Git 有初始提交，README 可复现启动。

## 7. 已完成的实现备注

- `.env` 集中数据库配置；data-source 加 `allowPublicKeyRetrieval: true` 解决 MySQL 8 caching_sha2_password 认证。
- Vite `server.host` 绑定 `127.0.0.1`（否则只听 IPv6 localhost，无头浏览器/本机 API 访问失败）。
- 实体 `sort` 字段用于有序展示；TypeORM synchronize 自动建表，seed 首次灌入视频演示数据。
- 前端图表为手写 SVG（Charts.tsx），零外部 CDN 依赖，离线可用。

## 8. 后续迭代（用户授权自主添加）

- 顶栏六按钮功能化：侧栏折叠、前后退路由、刷新重拉数据、会话录制（写 ledger_runs status=session）、分享复制链接。
- 复盘账本页 Ledger：回看一键复盘与会话录制历史，按 status 过滤、展开详情/操作轨迹。
- 多交易日：seed 生成 12-15/12-16/12-17 三天差异化数据；ReviewService 所有 GET 支持 `?date=`，前端 api.ts 用全局 `setApiDate` 自动拼 date 参数，顶栏下拉选交易日并触发 refreshKey 重拉。
- 全局搜索 SearchBox：聚合页面/Agent/题材/资讯，关键词过滤点击跳转。
- 迭代提交：0c391c6（顶栏）、ec8366c（账本+日期+搜索）、26dd306（域名链接）。

## 9. 情报工作台（让资讯为我所用，用户核心诉求）

用户反馈：原工作台只是还原视频的静态壳子，资讯不是实时的、无 24h 刷新、拿到资讯也没有使用路径。据此新增完整闭环：

- **真实数据源**：后端接新浪财经滚动新闻（3 个频道 lid=2516/2517/2518），抓取标题/链接/来源/时间/摘要，按 URL 去重。`@Interval(5min)` 24 小时自动抓取 + 前端每 60 秒轮询 + 手动「立即抓取」。`onModuleInit` 首抓。
- **自动分类打标**：按关键词规则分为 政策/海外/科技/公司/新能源/综合。
- **关注清单 watchlist**：用户添加题材/个股/关键词；加关注时 `backfillForWatch` 回填匹配已有资讯并生成提醒（解决"加了关注看不到东西"的体验缺陷）。
- **命中提醒 alerts**：资讯命中关注词自动生成提醒，未读计数、全部已读、单条已读。
- **新表**：news_feed / watchlist / alerts。
- **前端情报工作台（导航首位，也是默认首页）**：三栏布局——左关注词管理、中实时资讯流（分类筛选/命中高亮/相对时间）、右命中提醒；点击资讯弹详情（原文链接、一键加入关注）。
- 验证：真实抓取 62 条资讯（真实标题/链接/来源），加"美国"关注词回填命中 5 条，页面截图三栏正常、无报错。提交 4c9aa52。

## 10. 多源资讯平台扩展（用户要求：海外 + 自媒体）

用户反馈原情报工作台来源太少，要求植入海外资讯平台和互联网自媒体。本轮完成：

- **实测筛选**：批量探测 20+ 候选接口，剔除不可用源（Bloomberg / Yahoo / FT / Reddit / 虎嗅 / 澎湃 / 极客公园 / 36氪 feed 等返回 403/000/HTML），保留实测可达的 14 个平台。
- **源适配器** `apps/api/src/modules/intelligence/sources.ts`：统一 `RawItem`，支持 `sina` / `wallstreetcn` / `rss` / `atom` 四种格式（Atom 新增 `<entry>` + `<link href>` 解析）。
- **平台清单 14 个**：
  - 国内财经：新浪财经、新浪·A股公司、新浪·市场动态、新浪科技、华尔街见闻
  - 海外：CNBC、MarketWatch、Seeking Alpha、The Verge、Ars Technica、WIRED
  - 自媒体：少数派、InfoQ 中文、掘金
- **后端**：`fetchOnce()` 改为 `Promise.all` 并发抓取所有启用源，返回 `bySource` 统计；新增 `GET /api/intel/sources`、`POST /api/intel/source/:id/toggle`；`GET /api/intel/feed` 增加 `source` 参数。修复 controller 重复的 Service import。
- **前端**：情报页新增「在线资讯平台 14/14」统计、按平台筛选下拉、左栏可展开的来源管理面板（按国内财经/海外/自媒体分组，逐个启停），抓取后展示各平台条数；新增 `?sources=1` 深链。
- **验证**：`npm run build` 通过；14 个源全部返回数据（单次 375 条原始资讯，落库 338 条），按源筛选与启停 API 实测通过；无头浏览器截图确认三栏布局与平台面板无错位。

## 11. 资讯深挖：让情报为我所用（三层提炼引擎）

用户痛点：抓了 14 个平台 370+ 条资讯，但资讯与其他页面各说各话，没有"深挖出有用信息"的路径。本轮把扁平资讯加工成结构化洞察，并注入各复盘页面。

- **L1 聚合**：`topicHeat()` 题材热度榜（条数+来源广度+近24h新鲜度合成热度分）、`riskRadar()` 风险雷达（高/中/低负面词雷达）、`platformDiff()` 平台口径分歧。
- **L2 关联**：`attributionEvidence()` 五档归因每档挂真实资讯证据、`dailyBrief()` 近24h资讯按分类自动成稿、`topicEvidence()` 题材溯源。
- **L3 挖掘**：`newsFactors()` 关键词按日频次环比（骤增/退潮）、`eventThreads()` 跨日事件演化链、`leadLag()` 海外vs国内首发时差（验证海外映射领先性）。
- **词库** `dictionary.ts`：11 个题材词库、五档归因规则、三级风险词表、海外源识别，与复盘页题材名/归因档位对齐。
- **新增模块** `modules/insights/`：纯计算层，直接读 news_feed，不新增表；10 个 REST API；注册进 AppModule。
- **数据质量修复**：过滤 RSS 误带的 2018 年旧闻（近30天窗口），否则跨日因子与领先滞后出现 -72130h 荒谬值。
- **前端**：新页 Mining.tsx（六标签：热度/因子/事件/证据/简报/分歧），侧栏"资讯深挖"入口，情报页"深挖分析→"按钮形成闭环；归因组、盘前态势、今日注意力、风险扫描、因子挖掘、海外观察员六个页面各自接入对应分析结果，结论均可点开看原始资讯。
- **验证**：build 通过；实测 AI与大模型 91条/15源热度第一、美股与美联储环比+500%、AI题材海外领先33h；CDP 逐标签切换验证六视图数据齐全；截图 mining-heat.png / mining-tab-3.png 布局正常。

## 12. P0 部署代码就绪（未实际部署）

用户确认：已有国内服务器、有域名、今天不急着上线，先把代码脚本备好推 GitHub，下次给资料再正式上线。本轮完成：

- **前端 API 地址改造**：`apps/web/src/api/index.ts` 的 BASE 从写死 `http://127.0.0.1:3001` 改为——环境有 `VITE_API_BASE` 用之；否则生产走同域 `/api`（Nginx 反代），开发直连 3001。`vite-env.d.ts` 补类型。
- **`deploy/docker-compose.yml`**：mysql:8.4 + api + web 三服务；MySQL 健康检查和命名卷；api 依赖 mysql healthy；web 挂载两种 Nginx 配置之一；全部 `restart: unless-stopped`；内部网络 review-net。
- **`deploy/Dockerfile.api` / `Dockerfile.web`**：multi-stage，web 构建时注入 VITE_SITE_URL / VITE_API_BASE。
- **`deploy/nginx/nginx-http.conf`**（备案前 IP+HTTP）与 **`nginx-https.conf`**（备案后域名+HTTPS，含 HSTS）：均含 `/api` 反代到 api:3001、静态资源缓存、SPA 兜底。
- **`deploy/.env.example`**：密码、域名、Nginx 配置选择模板；真实 `.env` 被 gitignore。
- **脚本**：`deploy.sh`（首次部署）、`update.sh`（滚动更新）、`backup.sh`（每日备份保留 7 天），`bash -n` 语法校验通过。
- **`deploy/README.md`**：下次开工需用户提供的 9 项资料清单、架构图、7 步部署流程、日常运维表、数据迁移命令、验收标准、安全提醒。
- **校验**：本机无 Docker，用 Python 静态校验 compose/Dockerfile/Nginx 结构与变量引用全部通过；前端 build 通过。
- 状态：**代码就绪，未实际部署**。下次拿到服务器 IP、SSH 凭证、域名、备案状态后按 deploy/README.md 执行。

## 13. 同类项目调研与应用规划（2026-12-21）

用户要求：调研市面与 GitHub 上相似/相同项目，提炼优点并记录如何应用到本项目。产出 `RESEARCH.md`。

- **调研范围**：GitHub 开源（TrendRadar 64.6k、market-signal-radar、Vibe-Research 4.3k、Prism、daily_stock_analysis、BettaFish、akshare、RSSHub、OpenBB 等）+ 市面产品（同花顺问财/短线精灵、东方财富事件引擎、财联社、华尔街见闻）。
- **四个重点剖析**：market-signal-radar（三层去重+无K值聚类+四因子热度+RRF混合检索+可溯源架构，与本项目深挖引擎同源）、TrendRadar（8渠道推送+MCP+源配置化）、Vibe-Research（216端点+证据标注+数字溯源）、Prism（事实与推断严格分离+降级提示）。
- **差距诊断**：去重（仅URL vs 三层）、聚类（固定词库 vs 无K值）、热度（简单合成 vs 四因子动态归一）、推送（页面内 vs 即时多渠道）、溯源（可点开 vs 独立产出）、治理（30天窗 vs 采集体检+保留策略）。
- **四批落地方案**：①数据质量（三层去重+采集体检+事实/推断/演示三态标注）→ ②分析深度（无K值聚类+四因子热度+LLM晨报）→ ③触达（命中推送+akshare/RSSHub源扩展）→ ④产品化（数字溯源研报+八宫格+自定义信号回测）。均标注到具体文件。
- **优先级**：三层去重与三态标注最高（★★★，上层分析依赖数据质量）；推送与四因子热度次之；无K值聚类/LLM/RSSHub 视基础与维护成本。
- 状态：仅调研与规划，未改动业务代码。

## 14. 第一批落地：数据质量（去重 + 健康度 + 三态标注）

用户确认"按方案实现，先看效果"，执行 RESEARCH.md 优先级最高的第一批。本轮完成：

- **三层去重引擎** `modules/intelligence/dedup.ts`：
  - L1 标题归一化哈希（去栏目名/标点/空格）；L2 64 位 SimHash（中文 bigram + 连续英数串，**数字加倍计权**，汉明距≤3，4×16 位分块索引鸽巢召回）；L3 token 集合 Jaccard（≥0.82 语义兜底）。
  - 关键坑规避：通用处理剥数字会把"净卖出30亿/50亿"误判同一条，此处保留数字并加倍计权，实测两句汉明距 25 正确保留。
  - `buildExistingIndex` 跨批次 + 批次内同时去重；`fingerprint()` 落库供幂等。
- **采集体检**：单次采集低于 200 条写入 warnings 告警，不再静默成功。
- **源健康度** `source_health` 表：每平台最近抓取时间/成功失败次数/累计条目数/最后错误；异常源 status=fail 标红。
- **数据三态**：`news_feed.data_kind`（real/demo/inferred），抓取写入 real；quality API 按类型聚合。
- **API**：`GET /api/intel/quality`（去重漏斗+源健康+三态分布）、`GET /api/intel/dedup-test`（5 组自检）；`POST /api/intel/fetch` 返回新增 `dedup` 与 `warnings`。
- **前端数据质量页** `Quality.tsx`：侧栏入口 + 情报页跳转按钮；四个统计卡、三层去重漏斗、三态 SVG 环形图、源健康度表、算法自检表。
- **验证**：build 通过；实测第二次抓取 375 条拦截 373 条（URL 334 + L1 39，去重率 99.5%），14 源全健康，自检 5/5 通过；截图 quality-dashboard.png / quality-full.png 布局正常无报错。
- 状态：完成，L2/L3 在真实数据中计数为 0（因同稿重复已被 URL/L1 先行拦截，属正常），能力由自检表证明。

## 15. 第二批落地：分析深度升级（四因子热度 / 无K值聚类 / 自然语言晨报）

用户确认"继续"，按 RESEARCH.md 四批方案推进第二批（对应 P2 分析深度升级）。本轮完成：

- **四因子热度 + 动态权重**（改 `insights.service.ts` 的 `topicHeat()`，借鉴 market-signal-radar）：
  - 四因子 = 覆盖度（命中条数）+ 爆发速度（近 24h 命中）+ 持续时长（跨天跨度）+ 媒体覆盖（来源数），各自 `log1p` 归一到 0~100（cap 为参考值非硬上限，展示时 clamp 防止溢出）。
  - 动态权重：按各因子在题材间的标准差分配权重，常数因子（无区分度）权重趋零、方差大的因子权重升高；实测权重 coverage 28% / burst 29% / persistence 19% / breadth 23%。
  - 返回新增 `weights` 与每条 `factors`；前端 `Mining.tsx` 热度榜顶部展示动态权重条，每条展开「覆/爆/续/媒」四因子分解条。
- **无 K 值事件聚类**（新增 `eventCluster()`，保留 `eventThreads()` 作降级）：
  - 流程：标题分词（英数串 + 中文 bigram，纯数字/qN token 剔除）→ 倒排索引召回候选对（跳过出现 >80 次的通用词）→ token Jaccard 相似度（阈值 0.34）建边 → 并查集连通合并；簇数由数据决定而非预设 K，能发现词库外新兴事件。
  - 每簇结构化摘要：主体（题材名 > 中文词 > 英文词，跳过纯数字）、动作（动作词库）、影响标的（命中题材）、跨日演化时间线（首次出现/持续发酵/最新进展）、最多 5 条证据资讯。
  - 噪音治理：过滤基金季报（Q3 2026 Commentary）、电商导购（Promo Codes/Best Gifts/×% Off）等 RSS 模板化外链；修正核聚变词库 `best`→`tokamak/iter` 误伤。实测 813 条中产出 12 个有效簇（英国投资/Anthropic 薪酬/美股夜盘/欧元区产出/港股收评等），数字簇与促销簇清除。
  - 相似度不足无簇时降级到关键词事件链，返回 `mode: keyword-fallback` + `fallbackThreads`。
  - 新增 `GET /api/insights/event-cluster`；前端事件演化页优先展示语义簇，关键词链作对照。
- **自然语言晨报 + 独立引用清单**（升级 `dailyBrief()`，借鉴 market-signal-radar 的引用踩坑结论）：
  - 晨报正文 rule 版自然语言生成：资讯总量/主题覆盖 → 密集主题 → 海外信源占比 → 风险信号 → 开盘首看一条，按句切分展示。
  - 引用清单由检索层独立产出（每分类取最新 2 条，全局编号 `[n]`），与晨报并排展示，晨报正文显式引用 `[1]`，不依赖 LLM 自觉加引用。
  - 返回新增 `narrative` / `citations` / `generator` / `llmReady` 字段；预留 LLM 接口（`generator` 可切 `llm`，当前 `rule` + `llmReady:false`）。
  - 前端 `Mining.tsx` 简报页改两栏：左晨报段落 + 分类速览，右引用清单（编号可点开原文）。
- **词库** `dictionary.ts`：新增 `ACTION_DICT` 动作词表与 `matchAction()`，供簇摘要使用。
- **API/前端**：`insights.eventCluster()` 加入 `api/index.ts`；controller 注册 `event-cluster` 路由。
- **验证**：`npm run build` 通过（api + web）；后端重启加载新路由，实测 topic-heat 返回四因子权重、event-cluster 产出 12 簇无噪音、daily-brief 生成 389 条晨报 + 11 条引用；Chrome headless 截图 mining-heat-v2 / mining-cluster-v2 / mining-brief-v2.png 三页布局正常无错位溢出。
- 状态：完成。第二批四项中「无 K 值聚类 / 四因子热度 / 自然语言晨报」已落地；LLM 版晨报留接口待接模型，第三批推送与第四批产品化未开始。

## 16. 第三批落地：命中即时推送（群机器人）

用户确认"继续下一步"，按 RESEARCH.md 推进第三批（对应 P3 触达）。本轮完成：

- **需求**：提醒此前困在页面内，关掉浏览器就失效；命中关注词时即时推送到群，不必开着页面。优先做配置最简单、无需装 App 的群机器人渠道。
- **新模块** `modules/notify/`：
  - 实体 `notify_channels`（渠道：name/type/webhook/enabled/keywords JSON）与 `notify_logs`（推送记录：channel/keyword/title/status/error），`synchronize:true` 自动建表，注册进 ENTITIES。
  - `NotifyService`：`listChannels`（webhook 脱敏返回，仅保留协议+主机+末尾6位）、`addChannel`（校验类型 wecom/dingtalk/feishu 与 http(s) 地址）、toggle/remove/test、`dispatch`（按渠道 keywords 过滤后批量推送）、`send`（原生 fetch + 8s 超时，成功/失败都落日志，绝不抛错中断抓取）。
  - 三种消息体：企微/钉钉 `{msgtype:'text',text:{content}}`，飞书 `{msg_type:'text',content:{text}}`；以响应 errcode/code 判定成败。
  - controller 6 个 API：`GET /api/notify/channels`、`POST /api/notify/channel`、`POST /api/notify/channel/:id/{toggle,remove,test}`、`GET /api/notify/logs`。
- **挂钩抓取链路**（`IntelligenceService.fetchOnce()`）：alert 生成时收集 `pendingAlerts`，抓取完成后 `setImmediate` 异步 `notify.dispatch()`，不阻塞主流程；`IntelligenceModule` 导入 `NotifyModule` 注入服务。
- **前端**：情报页顶栏加「推送设置」按钮；左栏加可展开「推送渠道」面板（渠道列表：类型色标/名称/脱敏 webhook/关键词过滤、启停、测试、删除、添加表单、最近推送日志）；`?notify=1` 深链展开；顺带修正 hash 路由下 `?sources=1` 深链失效（改用 `useSearchParams`）。`api/index.ts` 加 `notify.*` 接口。
- **安全**：webhook 不明文回显（列表脱敏），测试/发送用库内完整值；关键词可限定渠道只推特定命中。
- **验证**：build 通过；本地 mock webhook 服务器实测——三渠道测试推送均 ok，mock 收到的 payload 格式正确（企微/钉钉 msgtype、飞书 msg_type）；触发真实抓取命中「黄金」后异步推送到 3 渠道全部成功、日志正确；webhook 脱敏正确；截图 intel-notify-panel.png 面板布局正常无错位。测试后已清理所有测试渠道与 mock 进程，交付环境渠道为空。
- 状态：完成。第三批中「命中即时推送」已落地；「akshare/RSSHub 扩源」未做（视维护成本另议）。三步群机器人（企微/钉钉/飞书）已可用，用户填入自己群的 webhook 即可。

## 17. 第四批落地：数字溯源研报（可溯源 + 导出的完整报告）

用户"请继续完成未完成的任务"，按 RESEARCH.md 推进第四批第 9 项（数字溯源研报导出）。本轮完成：

- **需求**：研报里每个数字要能追溯到来源，无法核实的标 unverified 而非编造；一键导出某题材完整研报（时间线 + 证据 + 因子 + 结论）。借鉴 Vibe-Research 的可溯源原则，与第一批三态标注、第二批独立引用一脉相承。
- **后端** `GET /api/insights/report?topic=`（`insights.service.ts` 新增 `report()`）：
  - 聚合某题材的：核心数字（命中数/平台数/持续天数/近24h/高风险）、四因子、事件时间线、五档归因证据、风险信号、引用清单。
  - **引用层独立产出**：每条数字结论 `claim(value,label,evidence)` 绑定支撑它的资讯 `refs`（来源/URL/时间/dataKind），verified=是否有证据；无证据标 unverified。结论段用 `[n]` 显式指向引用，不依赖数字"看起来对"。
  - `Row` 补 `dataKind`，研报可展示每条引用的三态（real/demo/inferred）。
- **修复词匹配误命中**（重要数据质量修复，直接影响研报可信度）：
  - `dictionary.ts` 新增 `hitWord()`：中文按子串、英文/数字按词边界，避免 `ai` 命中 "air"/"chair"、`fed` 误伤。统一替换 `matchTopic`/`matchBucket`/`matchRisk`/`matchAction`、`newsFactors().countOn`、`IntelligenceService.categorize()`。
  - 移除 AI 词库裸词 `agent`（英文 agent 多为"特工/代理人"，误命中 "Border Patrol Agent Charged With Murder"），改由 `ai`/`智能体`/`ai agent` 覆盖。
  - 效果：AI 题材命中 208→159 条，时间线从混入谋杀/化学新闻变为全是 AI 相关事件；核聚变词库早前已修正 best→tokamak/iter。
- **前端** `Report.tsx`（新页）：题材选择器（来自 topic-heat）、核心结论段（数字 `[n]` 角标可点击弹原文）、关键数字卡 + 四因子卡（每卡带溯源角标与来源数）、事件时间线、归因证据、风险信号、引用清单（三态角标）；**一键导出自包含 HTML 研报**（可打印为 PDF，导出件同样带 `[n]` 溯源与引用清单）。
  - App.tsx 导航/路由/深链 `?topic=` 接入；深挖页热度榜每条题材加「研报」快捷按钮，形成"深挖→研报"闭环。
- **验证**：build 通过；实测 3 个题材研报（AI 159 条/人形机器人 10 条/美股 24 条/核聚变 1 条）均 verified；引用完整性自检——verdict 编号、所有 claim/时间线 refs 全部有效，30 条引用全 real；截图 report-ai.png（结论/数字卡/四因子/时间线/归因/风险/引用清单布局正常无错位）、mining-heat-report-link.png（研报入口按钮正常）。
- 状态：完成。第四批第 9 项数字溯源研报已落地；第 10 项八宫格与第 11 项自定义信号回测未做（需真实行情数据/长期积累，另议）。

## 18. 当日收尾与明日计划（2026-12-22）

### 今日完成（4 批主体功能全部落地）
1. **第一批 · 数据质量**：三层去重（L1 标题哈希 / L2 SimHash / L3 Jaccard）、采集体检、源健康度、数据三态、质量看板。
2. **第二批 · 分析深度**：四因子热度 + 动态权重、无 K 值事件聚类、自然语言晨报 + 独立引用清单。
3. **第三批 · 触达**：企业微信 / 钉钉 / 飞书群机器人命中即时推送（异步分发、Webhook 脱敏、关键词过滤、推送日志）。
4. **第四批 · 可信度**：数字溯源研报（每个数字 `[n]` 可溯源、unverified 标注、一键导出 HTML 可打印 PDF）；并修复词匹配误命中（词边界 `hitWord()`、移除歧义词 `agent`）。

- 今日 4 个提交：`5368266`（第一批）、`0f7b0f6`（第二批）、`b4a6d40`（第三批）、`7adca69`（第四批），均已推送 GitHub（`lee724130-maker/review-workbench`）。
- 构建与验证：前后端 build 全通过；各 API 实测 + 截图验证；无残留临时文件（mock webhook / 测试渠道已清理）。
- 收尾状态：本地前端 `5173`、后端 `3001` 运行中；版本库干净（仅工作区记忆日志为本地改动，不入库）。

### 明日可开展工作（按优先级，均需用户确认或外部条件）

**A. 无需外部依赖、可立即开工（推荐）**
1. **八宫格市场状态仪表盘**（第四批第 10 项）：把「今日注意力」页升级为结构化仪表盘——广度 / 成交量 / 涨停封板率 / 两融余额 / 估值等。当前这些用种子数据，需先确认是否接真实行情（见 B1）。
2. **自定义信号配置 + 规则版验证**（第四批第 11 项的轻量版）：支持"当某题材 24h 提及量 > N 且海外领先 > 6h"这类信号配置，用现有资讯数据做规则命中验证；回测需积累数据后再做。
3. **晨报接入 LLM**（第二批遗留）：替换 `dailyBrief()` 的 rule 生成器为 LLM 版（`generator` 字段已预留、`llmReady:false`），需提供模型凭证或用云端免密钥大模型。

**B. 需用户提供资料 / 外部条件**
4. **P0 实际部署**：`deploy/` 代码脚本已就绪，需用户提供服务器 IP、SSH 凭证、域名、备案状态，按 `deploy/README.md` 执行（完成后才真正 7×24，关掉本地电脑仍抓取）。
5. **akshare 真实行情接入**（第三批剩余）：补 A 股行情 / 资金流 / 龙虎榜，让复盘归因挂真实行情而非种子数据；需 Python 环境或改用公开行情 API。
6. **RSSHub 扩源**（第三批剩余）：把源从 14 个扩展到上百个（微博 / 微信 / B站 / 知乎等），需自建或公共 RSSHub 实例，评估维护成本后再定。
7. **MCP Server**（P4）：把工作台能力暴露给其他工具，等核心稳定后再做。

### 明日开工建议
优先 A1（八宫格）或 A2（自定义信号）——两者都能用现有数据立刻看到效果、巩固已落地的四批成果；若用户提供了服务器资料则优先 B4（P0 部署），因为部署是"7×24 不间断"的硬前提。每次开工仍按"实现 → build → 实测 → 截图 → 更新本文档与 README → 提交推送"流程。

## 19. 第五批落地：市场状态八宫格（真实行情，重做今日注意力页）

新一天（2026-12-23）按第 18 节明日清单 A1 开工，把原型化的「今日注意力」页升级为真实数据的市场状态仪表盘（对应 RESEARCH 第四批第 10 项）。

- **为什么先做 A1**：原「今日注意力」页仍是原型态（写死的 `12.17`/`afaafa`、种子新闻、无行情）；八宫格能用公开行情接口直接落地，且与项目"三态标注、缺失记为缺口而非 0"的原则一致。
- **后端新模块** `modules/market/market.service.ts`（`GET /api/market/state`、`GET /api/market/state/refresh`）：
  - 数据源全部为公开免密钥接口：腾讯行情 `qt.gtimg.cn`（指数点位/涨跌幅/成交额，GBK 解码）、东方财富 `push2ex` 涨跌分布（涨跌家数）、涨停池/炸板池/跌停池（涨停家数/封板率/最高连板/跌停家数）、`datacenter-web` 融资融券（两融余额、融资净买入，T+1）。
  - 并行拉取 + 单源独立 try/catch + 60s 内存缓存；非交易日/盘前涨停池与涨跌分布自动向前回退到最近交易日；单源失败只把对应格子标 `gap` 并写原因（不编造数字）。
  - **八宫格**：上证指数、沪深300、涨跌广度、两市成交额、涨停封板率、跌停家数、最高连板、两融余额；**中心格**为情绪温度（`kind=inferred`，由涨跌广度 35% + 封板率 25% + 涨跌停比 20% + 指数涨跌 20% 合成 0~100）并给出分档研判（冰点/偏冷/中性/偏暖/过热）与四因子拆解。
  - 每格带 `kind`（real/inferred/gap）、`source`、`asOf`、`tone`（涨红跌绿），顶层返回 `session`（交易中/已收盘/休市）、`tradeDate`、一句话 `summary`、`sources`。
- **踩坑记录**：本机环境有 HTTP 代理，curl 走代理可访问 `push2.eastmoney.com`，但 Node fetch 不走代理会 `other side closed`；改为 Node 可直连的腾讯行情 + push2ex 涨跌分布（`qt.gtimg.cn` 需 GBK 解码；`getTopicZTPool` 等返回数据在 `data` 下、`qdate` 为数字需转字符串）。
- **前端** 重写 `Attention.tsx`：3×3 八宫格（中心温度卡带色环边、分档研判、四因子）、顶栏交易时段徽标/交易日/更新时间/刷新行情/资讯深挖入口、一句话总结、来源与口径说明；下方「今日焦点资讯」（真实 14 源最新 6 条，点击跳原文）与「实时题材热度榜」（四因子热度，点题材名直达溯源研报）。去掉原型硬编码与 `afaafa` 占位文案。`api/index.ts` 新增 `market.state/refresh`，`App.tsx` 给 Attention 传 `go`。
- **未纳入**：沪深300 PE/股息率暂无稳定免密钥源，未编造，留待接 akshare 或付费源（对应第 18 节 B5）。
- **验证**：`npm run build` 通过；实测 `/api/market/state` 返回 8 格全 real + 中心合成温度（示例：上证 3578.63 -0.68%、涨跌广度 12.9% 极弱、两市成交 1.25 万亿、封板率 62.0%、跌停 22 家、最高连板 5 板、两融 2.22 万亿、温度 39° 偏冷）；refresh 端点重新拉取并更新 `asOf`，缓存命中 2.6ms；Chrome 截图 `output/attention-8grid.png` 布局正常无溢出。
- 状态：完成。第 18 节 A 清单剩 A2（自定义信号配置 + 规则验证）、A3（晨报接 LLM）；B 清单（P0 部署 / akshare / RSSHub / MCP）仍待外部条件。

## 20. 第六批落地：自定义信号配置 + 规则版验证（第 18 节 A2）

用户确认先做 A2，并提供阿里云百炼 LLM 凭证用于后续 A3。本轮完成 A2（对应 RESEARCH 第四批第 11 项的轻量版）：

- **实体** `signals`（entities/index.ts 新增 `Signal` 并注册 ENTITIES）：name / description / enabled / conditionsJson（JSON 数组 `[{metric,op,value}]`）/ createdAt / updatedAt / lastHitAt；`synchronize:true` 自动建表。
- **新模块** `modules/signals/signals.service.ts`：
  - **指标目录（12 个）**：题材指标 8 个——`mentions_24h`、`mentions_prev_24h`、`growth_24h`、`mentions_7d`、`sources`、`overseas_ratio`、`overseas_lead`、`risk_high_24h`；大盘指标 4 个——`market_temp`、`market_breadth`、`market_seal`、`index_pct`（取自 market 八宫格）。
  - **规则求值**：条件间为 AND；题材指标逐题材求值，大盘指标全局求值一次后与题材指标组合；只有大盘条件时命中记「全市场」。**缺失值（如海外领先无法计算、行情缺口）不当作 0，直接判不命中**；资讯只取近 30 天。
  - **7 日滚动回测**：对同一规则在过去 7 天逐日（0=今天…6=6 天前）以 `asOf` 时点求值，每天只使用 `asOf` 之前的数据（`mentions_24h` 用 `[asOf-24h, asOf]`，`mentions_7d` 用 `[asOf-7d, asOf]`），避免未来函数；输出 `hitDays/7`、`totalHits` 与每日命中题材；含大盘条件时历史日期以当前大盘值近似并在结果里标注 `globalApproximated`。
  - **预置示例**：首次空表自动种 3 个信号——「海外领先 + 持续发酵」（overseas_lead≥6 且 mentions_7d≥3）、「情绪冰点 + 风险升温」（market_temp≤45 且 risk_high_24h≥1）、「提及量突增」（growth_24h≥100 且 mentions_24h≥3）。
  - **API**：`GET /api/signals`（列表+指标目录+示例）、`GET /api/signals/evaluate`（全量评估：命中题材/指标值/证据资讯/7 日回测/大盘值/汇总）、`POST /api/signals/test`（试算不落库）、`POST /api/signals`（新建，校验名称/条件数≤6/指标存在/比较符/阈值为数字，非法返回 400）、`POST /api/signals/:id/toggle`、`POST /api/signals/:id/remove`。
- **前端** 新增 `Signals.tsx`：顶部统计条（启用信号/今日命中信号/命中题材次数/参与评估资讯/大盘指标/刷新评估）、新建信号表单（名称+说明+多条件行：指标下拉按[题材]/[大盘]分组、比较符、阈值、单位、指标说明、删除；最多 6 条）、试算预览（命中题材 chips + 指标值 + 7 日命中天数）、信号卡片（规则可读文本、命中题材与各条件指标值、证据资讯外链、近 7 日命中日期格可 hover 看当日命中题材）、可用指标说明。`App.tsx` 导航/路由/页面名接入（`#/signals`），`api/index.ts` 加 `signals.*`。
- **验证**：`npm run build`（api+web）通过；实测预置 3 信号全部命中（9 个题材次），大盘值 温度 38° / 广度 13% / 封板 64% / 上证 -0.68%；试算「mentions_24h≥10 且 sources≥8」命中 2 个题材、7 日命中 4/7；新建/启停/删除/非法参数 400 均通过；截图 `output/signals-page.png` 布局正常无溢出。测试信号已删除，交付保留 3 个预置示例。
- **A3 准备**：阿里云百炼 OpenAI 兼容接口凭证已写入根 `.env`（`LLM_BASE_URL` / `LLM_API_KEY` / `LLM_MODEL=qwen4-max`，`.env` 已 gitignore 不入库），供下一步晨报接入 LLM 使用。
- 状态：A2 完成。第 18 节 A 清单剩 A3（晨报接 LLM）；B 清单（P0 部署 / akshare / RSSHub / MCP）仍待外部条件。

## 21. 第七批落地：晨报接入 LLM（第 18 节 A3，阿里云百炼 qwen4-max）

用户提供阿里云百炼 OpenAI 兼容接口凭证后，完成 A3——把 `dailyBrief()` 从规则版升级为 LLM 生成晨报，规则版保留为降级：

- **LLM 封装** `modules/insights/llm.ts`：
  - `getLlmConfig()` 读环境变量 `LLM_BASE_URL` / `LLM_API_KEY` / `LLM_MODEL`（根 `.env`，已 gitignore，不入库），任一缺失返回 null。
  - `chatCompletion()` 调 OpenAI 兼容 `/chat/completions`（Bearer 鉴权、45s 超时、temperature 0.3、max_tokens 1800），只取 `choices[0].message.content`，忽略推理模型的 `reasoning_content`。
  - `sanitizeLlmNarrative()`：去代码块/Markdown 标题/加粗/列表符号；**校验 `[n]` 引用编号，引用清单中不存在的编号直接剔除**（防编造出处）；规整空行。
- **晨报升级** `dailyBrief(refresh)`：
  - 引用清单仍由检索层独立产出（每分类取最新 2 条，编号 `[1..K]`），与 LLM 无关。
  - 输入给模型 = 「统计概览」（条数/主题分布/海外信源/风险数）+「可引用材料」（`[n] 标题（来源、分类）`）；系统提示约束：只用材料、不编造、每条事实句末标 `[n]`、4 段 350~550 字（隔夜外盘 / 核心主题 / 风险 / 开盘关注并注明不构成投资建议）、不输出 Markdown 与思考过程。
  - 失败/超时/空正文/未配置凭证 → 自动降级规则版，返回 `generator:'rule'` 与 `llm.fallbackReason`。
  - 返回新增 `model`、`llm:{model,latencyMs,usage,fallbackReason?}`、`cached`；缓存 LLM 版 10 分钟、规则版 60 秒；`GET /api/insights/daily-brief?refresh=1` 强制重新生成。
  - 控制器 `daily-brief` 支持 `?refresh=` 参数。
- **前端** `Mining.tsx` 晨报页：头部 LLM 标识徽章（`LLM 生成 · qwen4-max · 耗时 · 缓存` 或 `规则版降级 · 原因`）、「重新生成」按钮（转圈提示）、正文按段落渲染（保留 4 段结构）、**`[n]` 角标可点击直达引用详情**；`api/index.ts` 的 `dailyBrief(refresh)` 支持强制刷新。
- **踩坑**：qwen4-max 是推理模型，首次测试 `max_tokens=64` 时 token 全被 `reasoning_tokens` 占用导致 `content` 为空（`finish_reason: length`）；正式调用用 `max_tokens=1800` 并只取 `content`。
- **验证**：实测 `generator=llm`、`model=qwen4-max`、耗时 16.2s、usage prompt 780 / completion 1432（其中 reasoning 1033）；晨报 4 段正文引用 `[1]`~`[10]` 全部命中引用清单（11 条引用中被引 10 条）；缓存命中 12ms；`sanitizeLlmNarrative` 自测正确剔除 `[99]`/`[88]` 与 Markdown 标记；截图 `output/mining-brief-llm.png` 布局正常无溢出。
- 状态：第 18 节 A 清单（A1 八宫格 / A2 自定义信号 / A3 LLM 晨报）全部完成。B 清单（P0 部署 / akshare 行情 / RSSHub 扩源 / MCP Server）仍待用户提供服务器资料或外部条件。

## 22. 第八批落地：MCP Server + 直连公开接口扩源 + 沪深300 估值 + RSSHub 适配预留（第 18 节 B5/B6/B7）

用户确认「先做吧，后续准备好上线再部署」，按 ① MCP Server → ② 直连扩源 + 沪深300 估值 → ③ RSSHub 适配预留 的顺序完成：

### ① MCP Server（`apps/mcp/`，stdio）
- 新增 workspace `apps/mcp`（根 `package.json` workspaces 加入 `apps/mcp`；依赖 `@modelcontextprotocol/sdk@1.32.3` + `zod@3.25.76`）。
- `server.mjs`：`McpServer` + `StdioServerTransport`，`registerTool` 注册 9 个只读工具，全部调用后端 `WORKBENCH_API_BASE`（默认 `http://127.0.0.1:3001`），60s 超时；stdout 只走协议、日志走 stderr。
  - 工具：`get_market_state`（八宫格+温度+估值，支持 refresh）、`get_daily_brief`（晨报+引用+分类要点）、`list_news`（分类/来源/关键词过滤，关键词本地匹配）、`get_topic_heat`、`get_topic_report`（溯源研报）、`evaluate_signals`（信号命中+回测）、`get_risk_radar`、`get_overview`、`list_sources`（含 RSSHub 状态）。
  - 输出为紧凑 Markdown 文本（表格/列表），适合 LLM 直接阅读；后端不可达时返回 `isError` 文本并提示启动后端或设置 `WORKBENCH_API_BASE`。
- `smoke-test.mjs`：真实 MCP 客户端（`Client` + `StdioClientTransport`）连接，校验 listTools 与 7 个 callTool + 不存在题材不崩溃。实测 9 项全部 PASS；错误路径（指向 39999 端口）返回明确中文错误提示。
- 状态：完成。

### ② 直连公开接口扩源（14 → 18 源）+ 沪深300 估值
- `sources.ts`：`SourceDef.kind` 扩展 `em724 | sina724 | weibo | bili | rsshub`，新增 4 个真实源并默认启用：
  - 东方财富·7×24（`np-listapi.eastmoney.com` fastNewsList，`showTime` 按 +08:00 解析，url 带 `code` 保证唯一）
  - 新浪财经·7×24（`zhibo.sina.com.cn` feed.list，`【标题】正文` 拆分，无 `docurl` 时用 `id` 生成唯一 url）
  - 微博热搜（`weibo.com/ajax/side/hotSearch`，需 `Referer: https://weibo.com/`，否则 403；过滤广告；`note` 与词条重复时不重复写入摘要）
  - B站热门（`api.bilibili.com/x/web-interface/popular`，标题/分区/UP主/播放量/`short_link_v2`）
- `intelligence.service.ts`：源列表改为 `getSources()` 动态读取（RSSHub 配置后可自动追加），`sourceEnabled` 默认值同步动态化。
- `market.service.ts`：新增 `fetchValuation()`（蛋卷基金 `danjuanfunds.com/djapi/index_eva/detail/SH000300`）→ 返回 `valuation:{index,code,pe,pb,pePercentile,pbPercentile,roe,dividendYield,zone,tone,kind,source,asOf}`；失败记 `gap` 不编造。八宫格主体仍 8 格 + 中心温度，估值作为独立信息条返回。
- `signals.service.ts`：新增 2 个大盘指标 `hs300_pe_pct`（PE 历史分位）、`hs300_dy`（股息率），`globalMetrics()` 从八宫格 valuation 取值，缺失为 null（不命中）。
- 前端 `Attention.tsx`：八宫格下方新增「沪深300 估值」条（PE/分位、PB/分位、ROE、股息率、低估/合理/高估标签、来源与日期）；`App.tsx` 侧栏源数量改为动态读取 `/api/intel/sources`。
- 实测：`POST /api/intel/fetch` 18 源全部成功、0 警告、新增 350 条（总 1369）；估值 PE 13.14（分位 57.8%）/ PB 1.36（分位 28.5%）/ ROE 10.4% / 股息率 2.81% / 合理；截图 `output/attention-valuation.png` 布局正常。
- 状态：完成（akshare 未安装、无 Docker，改用 Node 直连公开接口达成同等效果，无需额外 Python 依赖）。

### ③ RSSHub 适配预留
- `sources.ts`：`RSSHUB_BASE` 环境变量 + `RSSHUB_ROUTES` 6 条预置路由（财联社电报 / 金十 / 36氪快讯 / 第一财经 / 财新 / 雪球热股）；未配置时 `getSources()` 不追加；配置后自动加入为 `kind:'rsshub'`，抓取时拼 `RSSHUB_BASE + route`，按内容自动识别 RSS / Atom 解析。
- `GET /api/intel/rsshub` 返回 `{configured, base, hint, routes}`；`list_sources` MCP 工具同步展示。
- 验证：本机无可用 RSSHub 实例（rsshub.app 超时、无 Docker），用本地桩 HTTP 服务模拟 RSS 与 Atom 两条路由实测：`configured:true`、总源 24 个、两种格式均正确解析；未配置时总源 18 个、接口返回 `configured:false`。
- 状态：完成（配置 `RSSHUB_BASE` 即可启用，代码零改动）。

### 文档与提交
- README 新增「RSSHub 扩源（适配预留）」「MCP Server（AI 客户端接入）」章节，更新多源平台（18 源）、八宫格估值条、信号指标说明。
- 遗留：P0 实际部署（等用户提供服务器 IP/SSH/域名/备案）。

## 23. 第九批落地：AI 对话页 + LLM 覆盖更多页面（研报研判 / 风险解读 / 信号点评）

用户要求「让 LLM 覆盖更多的地方」并设计一个类似 DeepSeek 的对话页面，能够引用工作台里的资讯/页面与模型沟通、按指定格式整理输出。已完成：

### ① LLM 流式与清洗能力（`modules/insights/llm.ts`）
- 新增 `streamChatCompletion()`：OpenAI 兼容 `stream:true` + `stream_options.include_usage`，SSE 解析 `delta.reasoning_content` 与 `delta.content`，通过 `onDelta` 回调分别转发；支持外部 `AbortSignal`（前端停止生成/断开连接即中止上游），120s 超时，返回 `{content, reasoning, model, latencyMs, usage, aborted}`。
- 新增 `stripInvalidRefs()`：仅剔除引用清单外的 `[n]`，保留 Markdown 结构（用于对话）；既有 `sanitizeLlmNarrative()` 继续用于纯文本叙述场景。

### ② AI 对话后端（`modules/chat/chat.service.ts`）
- 新实体 `ChatSession`（chat_sessions）、`ChatMessage`（chat_messages：role/content/reasoning/refsJson/citationsJson/model/latencyMs）并注册 ENTITIES，自动建表。
- **引用资料解析** `resolveRefs()`：支持 `news`（按 id）、`topic`（近 30 天命中与来源）、`market`（八宫格+温度+估值）、`brief`（晨报）、`heat`（热度榜）、`risk`（风险雷达）、`signals`（信号命中）、`report`（溯源研报）、`page`（attention/intelligence/mining/signals 页面快照）；每类解析为「事实块」+「资讯条目」，统一去重编号 `[1..N]`（上限 40），作为引用清单注入提示词；单条解析失败只记录失败原因不影响其它。
- **流式接口** `POST /api/chat/stream`（SSE）：校验输入 → 自动建/续会话 → 落库用户消息 → 组装 system（只依据参考资料、用 [n] 引用、支持 Markdown 与用户指定格式、分析"对我有什么用"的固定框架）+ 近 16 条历史（旧用户消息带引用标签前缀）+ 本次带参考资料的问题 → 推 `meta`（sessionId/citations/refLabels/model）→ 流式推 `reasoning`/`content` → 结束后校验引用、落库助手消息（含 reasoning 与 citations）并推 `done`；客户端断开时保存已生成的部分。
- 会话管理：`GET /api/chat/sessions`、`GET /api/chat/sessions/:id`、`POST /api/chat/sessions/:id/rename`、`/remove`；`GET /api/chat/ref-options`（题材/最新 40 条资讯/页面清单）。
- 实测：引用「市场八宫格+1 条资讯」提问，SSE 370 个事件，reasoning 254 字、content 1485 字，模型输出 Markdown 三段并正确引用 [1]；会话与消息落库可回看。

### ③ LLM 覆盖更多页面（后端 + 前端面板）
- `InsightsService.topicAi(topic, refresh)` + `GET /api/insights/topic-ai`：基于 `report(topic)` 的已核验指标/四因子/风险与引用清单（前 24 条），3 段 180~300 字研判，`sanitizeLlmNarrative` 校验引用；10 分钟缓存（仅缓存成功结果）。
- `InsightsService.riskAi(refresh)` + `GET /api/insights/risk-ai`：基于风险雷达高/中/低真实资讯（最多 14 条引用），3 段 160~280 字风险解读。
- `SignalsService.aiSummary(refresh)` + `GET /api/signals/ai-summary`：基于启用信号的规则、命中题材指标值、7 日回测与命中证据（最多 20 条引用），3 段 150~260 字点评。
- 前端新增通用 `components/AiPanel.tsx`：星标 + 标题/副标题 + AI 徽章（模型/耗时/缓存或降级原因）+ 重新生成 + 追问按钮 + 段落渲染与可点击 `[n]` 引用弹窗 + 生成中 loading/失败降级提示。
  - 溯源研报页：核心结论下方「AI 综合研判」，异步加载不阻塞研报；导出 HTML 时把 AI 研判一并写入。
  - 资讯深挖 → ⑦ 风险雷达：进入标签时懒加载「AI 风险解读」，与风险雷达两栏并列。
  - 自定义信号页：统计条下方「AI 信号点评」，随评估异步刷新。
- 实测：topic-ai 13.8s/22 条引用、risk-ai 7.9s/14 条引用、signals-ai 10.9s/17 条引用，均 `generator=llm`，正文引用全部在清单内。

### ④ AI 对话页前端（`pages/Chat.tsx`，`#/chat`）
- 布局：左侧历史会话栏（新建对话/历史列表/删除/空状态）+ 右侧主区；空状态为居中问候 + 大输入框（圆角 18px、聚焦光晕）+ 4 个建议问题（自动带上对应引用资料）+ 底部说明；对话态为顶栏（标题/模型/新对话）+ 消息流 + 底部固定输入区。
- 输入区：引用 chips 可移除、「引用资料」弹窗（资讯搜索 / 题材 / 页面与研报三标签，多选、已引用标记）、「深度思考」标识、Enter 发送 / Shift+Enter 换行、发送按钮渐变圆形、生成中变停止按钮（AbortController 中断）。
- 消息渲染：用户气泡右对齐并显示引用标签；助手左侧头像，思考过程折叠块（流式思考中展开、正文出现后自动收起、可手动展开），正文用 `react-markdown + remark-gfm` 渲染（标题/列表/表格/代码块/引用，表格横向滚动），有效 `[n]` 渲染为可点击角标跳转原文，流式输出带闪烁光标，完成后显示复制按钮、模型与耗时；下方展示参考资料列表（点击跳转原文）。
- URL 预填：`#/chat?ref=market&q=...` 自动带上引用并发起提问（用于其他页面入口按钮）；支持 `ref=risk/signals/heat/brief/report:题材/topic:题材/news:id`。
- 入口接入：侧栏新增「AI 对话」；今日注意力「问 AI 解读 →」；溯源研报/风险雷达/自定义信号面板的「追问 AI →」。
- 新增依赖：`react-markdown`、`remark-gfm`（前端）。截图：`output/chat-empty.png`、`output/chat-signals-answer.png`（表格渲染+引用）、`output/chat-ref-picker.png`、`output/report-ai-panel.png`、`output/signals-ai-panel.png`、`output/mining-risk-ai.png`，均布局正常。
- 构建：api、web 均 `build` 通过；状态：完成。

### 补充（首页调整）
- 按用户要求把「AI 对话」设为站点首页：访问根路径（`/`）直接进入对话页，未知路由也回落到对话页；左侧边栏「AI 对话」移到第一位。截图 `output/home-chat.png`。

### 补充（侧栏折叠改为图标窄栏）
- 按用户要求：收起侧栏不再完全消失，而是收缩为 60px 只显示图标的窄栏；每个导航项只保留图标、文字/计数/副标题/提示/agent 文案平滑收起，图标由 18px 弹性放大到 26px（圆角 5→8px，字号 11→14px），并带宽度、透明度、缩放的统一过渡动画（cubic-bezier(.4,0,.2,1) + 图标弹性 .34,1.4,.64,1）。
- `App.tsx`：NAV 每项新增唯一单字 `icon`（✦/情/挖/质/研/信/盘/归/因/注/险/司/链/账，避免「数」「复」重复），`.nav-item` 加 `title={n.name}` 悬停提示，logo 折叠态点击可展开，`.agent-entry` 拆出 `.agent-txt`、note 用 `<div className="note">` 包裹。
- `styles.css`：`.sidebar.collapsed` 宽 60px 保留右边框；新增 `.brand-text`、`.nav-item .txt`、`.cnt`、`.nav-hint`、`.agent-txt` 的 `max-width/max-height + opacity` 收起规则；`.brand` 加 `flex:0 0 auto` 防 logo 被压缩裁切，折叠态 `.txt` 加 `max-height:0` 防内部 note 逐字换行撑高导航项（此坑曾导致图标间距异常拉大）。
- 实测：折叠后侧栏 60px、图标 26–28px（active 微微 scale 1.08）、`.txt` 宽高归 0、14 项间距均匀 46px，动画中间态过渡自然；截图 `output/sidebar-expanded.png`、`output/sidebar-collapsing.png`、`output/sidebar-collapsed.png`。

### 补充（对话页体验修复）
- **参考资料折叠**：`Chat.tsx` 新增 `CitationsBlock`，原来 `onMeta` 阶段就把最多 40 条 citations 一次性平铺、深度思考时占满对话框；现改为默认只显示一行「📎 参考资料 · N 条 展开查看」，点击展开后列表限高 210px 内部滚动；正文中的 `[n]` 角标仍可直接点击跳转原文。
- **流式生成时可自由滚动**：原自动滚动 effect 的 `if (nearBottom || streaming)` 导致流式期间每个 token 都强制 `scrollTop = scrollHeight`，用户无法向上回看；改为 `stickBottom` ref 跟踪用户是否贴底，仅在贴底时自动跟随，向上滚动（距底 > 80px）即停止拉回并显示「↓ 回到底部」悬浮按钮，点击恢复跟随；发送消息时重置贴底。
- 实测：26 条参考资料默认折叠成一行、展开限高 210px（scrollHeight 406 内部滚动）；流式提问中向上滚动至 top=0 后，3 秒内保持 0 未被拉回、按钮出现，点击后回到底部。截图 `output/chat-cites-collapsed.png`、`output/chat-cites-expanded.png`。

### 补充（删除会话二次确认）
- 用户反馈「点删除一条却全部消失」，实测后端按 id 精确删除正常、前端传 id 也正常，但仍加固：后端 `removeSession` 增加 `Number.isInteger(id) && id > 0` 校验，异常 id 返回 400「无效的会话 ID」，杜绝误删。
- 前端每次删除改为先弹自定义确认 Modal：`是否确认删除此对话？此操作不可恢复！` + 会话名 + 「今日不再提示」勾选框 + 「取消 / 确认删除」按钮；`askRemove` 做 `e.stopPropagation()` 并校验 id 为数字，确保点哪条删哪条；勾选「今日不再提示」后按本地日期写入 `localStorage.chat_del_notip_date`，当天再删直接执行、跨天失效。
- 实测：弹窗文案/勾选框/按钮齐全，取消不改数据，确认只删被点那条；勾选后第二次删除直接生效不弹窗；截图 `output/chat-del-modal.png`。

### 补充（LLM 额度 / 429 监控记录）
- 背景：百炼 OpenAI 兼容接口只返回每次调用的 `usage`，不暴露账户余额；按用户最终选择「不设定时任务，以 429/额度不足为硬信号，触发时提醒换模型」，不改网站界面。
- 新增 `modules/insights/llm-status.ts`：本地文件 `output/llm-status.json` 持久化调用次数、累计 token、429 次数、`quotaExhausted`、`lastQuotaError`；`isQuotaError()` 识别 HTTP 429 及 `Throttling.AllocationQuota`/`InsufficientBalance`/`额度`/`余额` 等错误码；`recordLlmSuccess/recordLlmFailure/resetLlmStatus`。
- `modules/insights/llm.ts` 的 `chatCompletion` 与 `streamChatCompletion` 统一接入成功/失败记录（覆盖晨报、研报研判、风险解读、信号点评、AI 对话全部路径）；`app.module.ts` 新增 `GET /api/llm/status` 只读接口；`.gitignore` 忽略状态文件。
- 使用方式：一旦用户或开发测试触发 429，`output/llm-status.json` 会标记 `quotaExhausted: true` 并写入错误码与时间；此时在对话中提醒用户换模型/充值即可。曾短暂创建过每小时的 WorkBuddy 定时任务，按用户要求已删除，不做定时轮询。
- 实测：429/额度错误码识别 5 组用例全 PASS，token 累计与状态文件/接口一致，重置生效；已重置为干净状态。

### 补充（资讯深挖 1-7 消除重复扣 token）
- 根因：四处 LLM 产物（晨报 `dailyBrief`、风险解读 `riskAi`、题材研判 `topicAi`、信号点评 `aiSummary`）原来只用内存缓存（TTL 10 分钟），后端进程约每 20 分钟被环境回收重启即清空；且 `Mining.tsx` 挂载时 `load()` 无条件并行调 `dailyBrief()`，导致一进资讯深挖页（哪怕停在 ① 题材热度榜）就调用一次 LLM，切到 ⑦ 又调一次、重启后又调。
- 后端：新增 `AiCache` 实体（`ai_cache` 表：cacheKey 唯一 / payloadJson / created_at / updated_at）+ `modules/insights/ai-cache.service.ts`（`AiCacheService.resolve(key, refresh, fn)`：非 refresh 直接读库命中返回 `{...data, cached:true}`；仅 `generator==='llm'` 才持久化，规则降级版不缓存），`InsightsModule` 与 `SignalsModule` 均导入 `AiCacheModule`；`InsightsService`（dailyBrief / topicAi / riskAi）与 `SignalsService`（aiSummary）全部改为持久化缓存、无 TTL，只有点「重新生成」（`refresh=1`）才真正调用模型。
- 前端 `Mining.tsx`：`load()` 移除 `insights.dailyBrief()`，改为进入 ⑤ 盘前简报标签首次加载一次（`briefLoaded` 保护）、⑦ 风险雷达首次进入加载一次（`!riskAi && !riskAiLoading && !riskAiError`）；①②③④⑥ 纯规则标签不触碰任何 AI 接口；「重新生成」按钮才带 `refresh=true`。
- 实测：连续 4 次调 `risk-ai` 全 `cached=true`、后端重启后仍命中、token 不变；CDP 切 ①-⑦ 标签，①②③④⑥ 零 AI 请求，⑤⑦ 各仅首次 1 次，来回切换不再请求；`ai_cache` 表落 `risk`、`daily-brief` 两条。

## 24. 当日收尾与明日计划（2026-12-23）

### 今日完成
- 首页改为「AI 对话」、`AI 对话` 侧栏置顶；侧栏折叠改为 60px 图标窄栏（图标放大 + 动画 + 悬停提示）。
- 对话页体验修复：参考资料默认折叠（限高滚动）、流式生成时可自由上滚 + 「回到底部」按钮、删除会话二次确认弹窗（「今日不再提示」勾选 + 确认/取消）+ 后端 id 校验。
- 清理了开发测试产生的 6 条对话会话与后续测试会话，用户对话列表为空。
- LLM 额度/429 监控：全站 LLM 调用成功/失败与 token 累计落盘 `output/llm-status.json`，`GET /api/llm/status` 只读接口；不设定时任务，触发 429 时提醒换模型。
- 提交均已推送：`0b576a8`、`be208f7`、`16ad0d3`、`69e004d`（外加当日早些的 `f5d1b15`、`425ac2f`、`5ae071f`）。

### 明日待办清单（按优先级）
0. **补推提交 `03d9225`**（资讯深挖 1-7 持久化缓存修复）：当日收尾时 GitHub 网络不通，提交已在本地 main，网络恢复后执行 `git -c http.proxy= -c https.proxy= push origin main`。
1. **P0 实际部署**：等用户提供服务器 IP / SSH / 域名 / 备案后，按 `deploy/` 方案部署上线（当前所有功能本地已完成，唯一外部阻塞项）。
2. **LLM 额度与 429**：用户或开发测试一旦触发 429，读取 `output/llm-status.json`（或 `GET /api/llm/status`）确认 `quotaExhausted`，提醒用户换模型/充值；充值或换模型后按需调用 `resetLlmStatus()` 清除告警状态。测试对话后务必清理 `chat_sessions`/`chat_messages`，避免污染用户对话列表。
3. **本地服务拉起**：环境约每 20 分钟回收后台进程，需查看时按顺序启动 MySQL(3306) → api(`node apps/api/dist/main.js`) → web(vite 5174)；5173 被其他项目占用。
4. **可选增强（均需用户确认）**：akshare 真实行情、RSSHub 实际接入（当前仅预留 `RSSHUB_BASE` + 6 路由）、网站内即时 429 提示条（当前按用户选择未做）。

### 开工建议
- 明日先确认用户是否已备好部署资料；若已备好直接推进 P0，否则先做本地回归与功能验收。不要主动创建定时任务或改动网站界面，除非用户再次要求。

## 25. 全站 LLM 调用改为按钮触发（2026-12-23 收尾追加）

用户要求「再检查其他页面有没有这种自动持久化调用的问题，都要设定一个按钮，除非我点击按钮不然不允许调用，检查完今天的工作才能结束」。

### 排查结论（全站 LLM 入口清单）
- `api/index.ts` 中仅 5 个 LLM 入口：`dailyBrief`、`topicAi`、`riskAi`、`aiSummary`、`streamChat`。
- 后端 `@Interval` 仅 `intelligence.service.ts` 的 5 分钟抓取资讯（纯规则，无 LLM）；无 `@Cron`、无定时 LLM 任务。
- 逐页核对：Chat 仅用户发送/URL 预填提问触发；Mining ⑤⑦、Premarket、Report、Signals 存在进入页面/切换标签自动调用，需全部改为按钮触发。

### 改动（5 个前端文件）
- `components/AiPanel.tsx`：`onRefresh?: () => void` → `onGenerate?: (refresh: boolean) => void`；组件不再假设已有数据，无数据时显示主按钮「✦ 生成 AI 解读」（`onGenerate(false)`），有数据时显示「重新生成」（`onGenerate(true)`）；占位文案明确「点击右上角「生成 AI 解读」后才会调用模型（未点击不消耗 token）」。
- `pages/Report.tsx`：`[topic]` effect 移除自动 `loadAi(topic)`；`AiPanel` 改 `onGenerate={(refresh) => loadAi(topic, refresh)}`。
- `pages/Signals.tsx`：`load()` 移除自动 `loadAi()`；`AiPanel` 改 `onGenerate={loadAi}`。
- `pages/Mining.tsx`：删除两处自动加载 `useEffect`（`tab==='risk'` 的 `loadRiskAi(false)`、`tab==='brief'` 的 `insights.dailyBrief(false)`）与 `briefLoaded`；`generateBrief(refresh=false)` 统一处理首次生成与重新生成；⑤ 无 brief 时渲染「✦ 生成 AI 解读」按钮面板，有 brief 时「重新生成」带 `refresh=true`；⑦ `AiPanel` 改 `onGenerate={loadRiskAi}`。
- `pages/Premarket.tsx`：删除挂载时 `insights.dailyBrief()`；「隔夜资讯速览」加 `brief-head` +「✦ 生成 AI 解读」按钮（有内容后「重新生成」），不再显示「正在生成简报…」。

### 验证
- `npm run build -w apps/web` 通过（`tsc --noEmit` 无错）。
- CDP 无头浏览器遍历全部 14 个侧栏页面 + 资讯深挖 ①-⑦ 标签来回切换，拦截 Network：LLM 请求 **0 次**；`GET /api/llm/status` 前后均为 `calls:8 / totalTokens:16178`，零增长。
- 逐标签点击验证：⑤ 盘前简报、⑦ 风险雷达、数字溯源研报、自定义信号、盘前态势组均出现「✦ 生成 AI 解读」门控按钮；点按钮前无任何请求，点击「生成」仅发出对应接口且不带 `refresh`（CDP Fetch 拦截确认 `daily-brief` 请求，测试请求全部拦截未消耗 token）。
- README「LLM 增强」「AI 结果持久化缓存」两节同步更新为「按钮触发 + 零自动调用」口径。

## 26. 新一天开工：站内 429 提示条 + 本地 RSSHub 自搭 + akshare 可行性验证（2026-12-24）

读取 md 文件（`DEVELOPMENT_PLAN.md` / `README.md` / `PROJECT.md` / `RESEARCH.md` 与 `.workbuddy-ai/memory/`）确认昨日收尾与待办；用户选择做「可选增强」三项。

### 26.1 站内即时 429 提示条（已落地）
- 新增 `apps/web/src/components/QuotaBanner.tsx`：每 8 秒只读 `GET /api/llm/status`（纯读本地 `output/llm-status.json`，零模型调用/零 token），`quotaExhausted` 为 true 时页面顶部弹出红色醒目提醒条，显示 `quotaErrors`、错误码、最近时间、累计 tokens，提示换模型/充值；提供「重新检测」「本次关闭」「今日不再提示」（localStorage 按日期记忆），新发生 429（`quotaErrors` 增加）时重新弹出；监听 `llm-status-refresh` 自定义事件。
- `App.tsx` 在 `.device` 内、`Chrome` 下挂载 `<QuotaBanner />`；`Chat.tsx` 流式 `finally` 派发 `llm-status-refresh` 实现即时刷新；`styles.css` 新增 `.quota-banner` 等样式（渐变红底、滑入动画）。
- 验证：CDP 模拟 `quotaExhausted:true` 后横幅正常显示且文案对齐不遮挡，「本次关闭」生效，状态文件已恢复干净；截图 `output/quota-banner.png`；build 通过。

### 26.2 本地自搭 RSSHub 并正式接入（已落地）
- 前置探测：公共 RSSHub 实例（`rsshub.app` 等）当前网络全不可达；npm 发布版 `rsshub` 要求 Node ^26.13.0，本机 Node 22 且无 Docker。
- 本地工具链（均放 `.tools/` 并加入 `.gitignore`，不入库）：
  1. 下载便携版 Node 26.15.1（`.tools/node26/node-v26.15.1-win-x64`）；
  2. `git clone --depth 1 https://github.com/DIYgod/RSSHub.git .tools/rsshub-src`（39M）；
  3. 用 Node 26 的 `corepack pnpm install` 安装 978 个依赖，并执行 `pnpm run build:routes` 生成 `assets/build/routes.js`（6.2M）；
  4. 启动命令：`PORT=1200 CACHE_TYPE=memory NODE_ENV=production NODE_OPTIONS='--max-http-header-size=32768' corepack pnpm exec tsx lib/index.ts`（后台常驻，约 20 分钟可能被环境回收，需时重启）。
- 接入：根 `.env` 加 `RSSHUB_BASE=http://127.0.0.1:1200`，重启后端；源从 18→24，6 条预置路由全部启用。
- 验证：6 条路由单独 curl 均 200 且返回真实条目（20/20/20/30/19/10）；`POST /api/intel/fetch` 抓取入库 69 条，6 个 RSSHub 源分别进 20/20/20/19/30/10 条，零警告；`GET /api/intel/rsshub` 显示 `configured:true`。
- 前端：`api/index.ts` 加 `intel.rsshub()`；`Intelligence.tsx` 加载状态并在「来源平台」展开面板顶部显示绿色 RSSHub 实例状态条（`.rsshub-status` 样式）；顺手把硬编码「14 个平台 / 18 个平台」文案改为动态/「全平台」（Intelligence/Mining/Simple）。截图 `output/rsshub-sources.png`；build 通过。

### 26.3 akshare 可行性验证（仅验证，未接入后端）
- Python 3.13 + PyPI 可达，`pip install akshare` 成功（`akshare 1.20.94`）。
- 关键接口探测结果：
  - **稳定可用**：`stock_lhb_detail_em` 龙虎榜(234行)、`stock_zt_pool_em` 涨停池(32行)、`stock_zt_pool_previous_em` 昨涨停(31行)、`stock_zt_pool_zbgc_em` 炸板池(18行)、`stock_hsgt_fund_flow_summary_em` 北向资金(4行)、`stock_margin_sse` 融资融券(7行)、`stock_news_global_cls` 财联社全球快讯(20行)。
  - **受限**：东财 push2 系列（`stock_zh_a_spot_em`、`stock_fund_flow_*_em`、`stock_board_*_spot_em`）触发 `Push2RateLimitError`（当前 IP 被东财临时限流，与项目现有东财源共用 IP）。
- 结论：akshare 可补龙虎榜/北向资金/融资融券/财联社快讯等当前无的维度，但需额外 Python 常驻桥接进程；按用户「先做可行性验证」选择，暂不接入，待用户决定接入哪些指标。临时探测脚本已清理。

## 27. 补「资金流向」模块（2026-12-24 下午）

用户问「你觉得补什么东西最好？按你的建议做就好」。判断：市场八宫格已覆盖指数/广度/成交额/封板率/跌停/连板/两融/估值/情绪温度，唯独缺「钱往哪流」这一 A 股复盘核心维度；而今日 akshare 可行性验证已确认同花顺资金流、龙虎榜稳定可用。故补资金流向，与「题材热度榜」形成「资讯热度 vs 真金白银」交叉验证。

### 实现
- `apps/api/scripts/akshare_capital.py`：按需 Python 脚本，输出 JSON 到 stdout，屏蔽 tqdm 进度条污染；取同花顺行业资金流（90 行业，净额 TOP8 / 垫底 6）、概念资金流（387 概念，净额 TOP8）、东财龙虎榜近 7 日净买额 TOP10（含解读/上榜原因）；pandas 日期列 `上榜日` 先 `astype(str).str.slice(0,10)` 格式化，修复 `to_json` 转 epoch 毫秒的坑。
- `apps/api/src/modules/market/market.service.ts`：新增 `getCapitalFlow(force)`，用 `execFile(PYTHON_BIN || 'python', [script])` 按需执行（30s 超时，4MB buffer），内存缓存 5 分钟，`generator:'akshare'`；`MarketController` 新增 `GET /api/market/capital-flow` 与 `/refresh`。无常驻 Python 进程、不调用 LLM、零 token。
- `apps/web/src/api/index.ts`：`market.capitalFlow(refresh)`。
- `apps/web/src/pages/Sentiment.tsx`：新增 `CapitalFlow` 面板（行业/概念资金净流入双列 + 龙虎榜表格），**默认不自动请求**，点「✦ 加载资金流向」才调用，有数据后「刷新资金数据」；`styles.css` 新增 `.capflow-grid` / `.capflow-row` 等样式。红涨绿跌（净流入红/流出绿）。

### 验证
- 脚本实测：industry 90 / concept 387 / lhb 431 行，errors 空，耗时合计 <2s；龙虎榜日期正确输出 `2026-12-21` 等。
- `GET /api/market/capital-flow` 返回结构化数据；CDP 验证打开 `#/sentiment` 页面 `capital-flow` 请求 0 次，点击「✦ 加载资金流向」后 1 次、渲染 16 行 + 龙虎榜表格，截图 `output/capital-flow.png` 布局对齐、日期正常。
- api / web 均 build 通过。

## 28. 全量回归测试与修复（2026-12-24 傍晚）

用户要求「先给项目跑一遍全量回归测试」。四个本地服务在线（MySQL 3306 / RSSHub 1200 / API 3001 / Web 5174），按构建 → 接口 → 前端 → 数据四层执行。

### 回归结果
- **构建**：`npm run build -w apps/api`、`npm run build -w apps/web` 均通过（web 产物 1,009 kB / gzip 325 kB，仅 chunk 体积提示）。
- **MCP 冒烟**：`node apps/mcp/smoke-test.mjs` 9 个只读工具全部 PASS。
- **后端接口**：38 个 GET 接口逐个请求，37 个 200 且字段正常；唯一失败 `/api/market/capital-flow` 500（见下修复）。LLM 相关 4 个接口：`daily-brief`、`risk-ai` 命中 `ai_cache`（`cached:true`，0 token）；`topic-ai`、`ai-summary` 因模型侧返回 403 `insufficient_quota`（免费额度耗尽）自动降级为 `generator=rule` 且仍返回 200，额度状态被正确记录（`quotaExhausted:true`）。
- **前端 CDP**：20 个路由全量加载 + 资讯深挖 ①-⑦ 标签逐个点击，0 控制台错误、0 接口失败、0 自动 LLM 请求；按钮门控齐全（研报/信号/盘前/情绪页 + 深挖 ⑤⑦）；额度提示条在全站正常显示且不遮挡布局；点「✦ 加载资金流向」前 0 请求、点击后 1 请求并渲染 16 行资金流 + 龙虎榜表格。
- **数据与状态**：`news_feed` 3277 条（RSSHub 来源 229 条，最新 2026-12-24 09:01Z）、`source_health` 24 条、`ai_cache` 2 条（risk / daily-brief）、`chat_sessions` 1 条 / `chat_messages` 4 条（均为 12-23 遗留，本次回归零新增）、`signals` 3 个、`watchlist` 7 个、`alerts` 243 条、`trade_days` 3 天。

### 发现并修复的问题（启动目录依赖）
回归时后端以 `apps/api` 为工作目录启动（`npm run start:prod` / 容器 `WORKDIR /app/apps/api` 同样如此），暴露三处 `process.cwd()` 依赖：
1. `market.service.ts` 拼 `apps/api/scripts/akshare_capital.py` 变成 `apps/api/apps/api/scripts/...` → 资金流接口 500；
2. `data-source.ts` 用 `import 'dotenv/config'` 只读当前目录 `.env`，根 `.env` 未加载 → `RSSHUB_BASE` 未配置（来源退回 18、RSSHub 6 源失效）、`LLM_API_KEY` 为空；
3. `llm-status.ts` 状态文件写到 `apps/api/output/llm-status.json`，与文档约定的根 `output/llm-status.json` 不一致。

修复：新增 `apps/api/src/paths.ts` 的 `repoRoot()`（自 `__dirname` 向上找含 `workspaces` 的 `package.json`）；`data-source.ts` 改为 `dotenv.config({ path: repoRoot/.env })`（已注入环境变量优先，不覆盖）；资金流脚本与 llm-status 文件路径改用 `repoRoot()` 定位。修复后从 `apps/api` 目录重启验证：`/api/intel/rsshub` → `configured:true`、`/api/intel/sources` 24 源（6 个 RSSHub）、`/api/market/capital-flow` 200（首次 14.2s，之后 5 分钟缓存）。

### 遗留说明
- 模型免费额度已耗尽（403 `insufficient_quota`）：AI 解读/对话/点评会降级或失败，需在阿里云百炼控制台充值或等额度恢复；站内提示条已正确亮起。
- `deploy/Dockerfile.api` 未装 Python/akshare，容器内资金流接口不可用（前端会报错提示），如需上线使用需在镜像补装并设置 `PYTHON_BIN`。
- `dev-up.bat` 一键启动脚本尚未在真实 cmd 环境验证，未提交。

## 29. 前端设计系统 v2 重构（2026-12-24 晚，按 premium-ui-kit skill）

用户反馈「页面有些部分展示效果比较杂乱」，要求使用本地新增的前端样式 skill 优化布局与内部组件格局。加载 `premium-ui-kit` skill 后，按其「统一 token + 克制动效 + 不破坏原有设计系统」的原则做了全站 UI 重构，未改动任何业务逻辑与数据流。

### 设计 token 与动效语言（styles.css 追加 ~520 行）
- 新增 token：`--radius-sm/--radius/--radius-lg`、`--shadow-1/2/3`、`--ease-out: cubic-bezier(.16,1,.3,1)`、`--ease-spring`、`--dur-fast/.16s`、`--dur .24s`、`--dur-slow .36s`、`--content-max:1320px`、`--violet:#6a5cf0`。
- 动效（克制、统一 easing、均支持 `prefers-reduced-motion` 降级）：
  - 点击水波纹 `.ripple-ink`：`App.tsx` 全局 `pointerdown` 委托，作用于 `button / .btn / .chip / .quota-btn / .chat-sug / .chat-tool / .nav-item / .agent-card / .module-card / .mcell`；
  - 页面进场 `@keyframes page-in`：`.stage-inner` 随路由切换淡入上移；
  - AI 思考球 `.ai-orb`（conic-gradient + 自转/脉冲）：替换 `AiPanel` 的 AntD `Spin`；
  - AI 面板 `::before` 流光描边（`mask-composite: exclude`），`.is-llm` 态点亮。

### 全局骨架与导航（App.tsx）
- 引入 `ConfigProvider` + `ANT_THEME`：`colorPrimary:#d5343c`、`colorInfo:#2f6fd0`、`borderRadius:8`、`controlHeight:32`、`fontSize:13`，并覆盖 Button/Tabs/Modal/Switch/Tag/Select/Message 组件级 token，AntD 控件与自研样式统一为品牌红。
- 侧栏分组：`NAV` 增加 `group`（智能 / 复盘 / 归档），渲染 `.nav-group-label` 小标题；`.nav-item.active` 改为品牌红渐变 + 左侧色条 + `.ni` 圆角图标底；折叠态 64px；矮屏（`max-height:940px`）隐藏 `.nav-hint` 压缩间距。
- 二级页面侧栏归属：新增 `NAV_PARENT`（themes/source→overview，overseas/sentiment→premarket，timeline→factors），二级页面打开时父级导航保持高亮。
- 内容容器 `.stage` 径向渐变 + `.stage-inner` 限宽 `--content-max` 居中；顶栏 56px 毛玻璃、`.url` 输入 34px；滚动条 9px 细条、`::selection`、`:focus-visible` 焦点环。
- `QuotaBanner` 改为紧凑单行（图标 + 标题 + 省略号详情悬停看全文 + 操作按钮），高度压到 40px，窄屏自动折行。

### 各页面格局重构
- **资讯深挖 `Mining.tsx`**：题材热度榜由散乱表格改为 `.heat-list / .heat-row` 固定列网格（序号 / 题材名+研报按钮 / 热力条 / 分值 / 四因子迷你柱 / 条数 / 24h），表头带「热度分布 / 热度 / 四因子」；权重说明条改 `.wb-item` 带色点；风险雷达 `.risk-grid` 两栏；面板统一 `.panel-head`。
- **情绪天气 `Sentiment.tsx`**：温度卡改 `.temp-grid / .temp-card(.warm/.cool)` 分区着色（区间、数值、描述、温度带胶囊）；情绪指标改 `.metric-grid / .metric-card`；`CapitalFlow` 面板加 `.panel-head`、`.capflow-head` 表头、`.tbl-wrap`、`.mono` 代码列、`.cf-lhb`、`.cf-foot`。
- **盘前速览 `Premarket.tsx`**：三张入口卡改 `.module-card`（`--mc` 主题色、图标块、标题、说明、要点列表、`module-go` 箭头），隔夜资讯面板统一 `.panel-head`。
- **研报 `Report.tsx`**：四因子状态补 `.cap` 说明，`claim-grid` 加 `compact` 紧凑卡；工具栏 `.report-toolbar` sticky。
- **情报工作台**：`.intel-stats` 分隔线统计、`.intel-grid` 三栏（240/1fr/286）、`.feed-item.matched` 渐变高亮、`.alert-item` 左侧色条。
- **数据质量**：`.quality-stats` 五列 KPI 栅格（各卡左侧色条区分指标）、`.quality-grid` 1.15fr/.85fr。
- **信号 `Signals`**：`.sig-cond` 改 7 列 grid（状态/名称/阈值/当前/判定/描述/操作），≤1200px 隐藏描述列。
- **八宫格**：`.mcell` 最小高 150px、hover 上浮、`.mcenter` 加阴影层次。
- 其余：归因卡片 `.cards` 改 `auto-fill minmax(330px,1fr)`；AntD 覆写（Input 8px + 焦点环、Tabs 2px 品牌红 ink bar、Modal 16px 圆角、Select 下拉 12px、Message 10px、Spin 品牌红）。

### 验证
- `npm run build -w apps/web` 通过（CSS 96.67 kB / gzip 18.74 kB，JS 1,012 kB / gzip 326 kB）。
- CDP 回归（20 路由 + 资金流点击 + 深挖 7 标签 + 侧栏折叠）：控制台错误 0、接口失败 0、自动 LLM 请求 0；额度条全站高度 40px；按钮门控齐全；深挖 7 标签切换正常；资金流点击后渲染 18 行 + 龙虎榜 10 行；侧栏折叠正常；二级页面侧栏父级高亮生效。
- 逐页截图核对：overview / intelligence / mining / sentiment / quality / report / attention / signals / premarket / ledger / chat / themes / overseas / risk / agents 布局整齐，无溢出、无错位、无重叠。临时回归与截图脚本已清理。

## 30. LLM 切换为 Agnes 国际站 agnes-3.0-flash（2026-12-24 晚）

用户反馈「原模型太烧 tokens」，提供 Agnes 国际站 key 与模型名「Agnes 3.0 Flash」，要求切换到新模型。

### 接入
- 探测：`GET https://apihub.agnes-ai.com/v1/models` 确认模型 ID 为 `agnes-3.0-flash`（列表同时含 agnes-3.0-pro / 2.5 系列 / 图像视频模型）；国际站域名需经本地代理 `127.0.0.1:7890` 访问（沙箱默认代理对国际站返回 502，直连超时）。
- 根 `.env`：`LLM_BASE_URL=https://apihub.agnes-ai.com/v1`、`LLM_API_KEY=<新 key>`、`LLM_MODEL=agnes-3.0-flash`、`LLM_PROXY=http://127.0.0.1:7890`；旧百炼配置注释保留备查；删除 `output/llm-status.json` 清除历史额度耗尽状态。`.env` 已 gitignore，key 不入库。
- 后端 `llm.ts`：新增 `llmFetch()`，按 `LLM_PROXY` 用 undici `ProxyAgent` 走代理（`apps/api` 新增依赖 `undici@^6`），未配置时直连；`chatCompletion` 与 `streamChatCompletion` 统一走它，其余逻辑不变。
- `GET /api/llm/status` 追加 `model` / `baseUrl` 字段；`Chat.tsx` 的模型名不再硬编码 qwen4-max，改为挂载时读取该接口动态显示（顶部模型标签、输入框底部说明、深度思考 pill 提示）；`QuotaBanner` 文案由「阿里云百炼」改为「模型服务商控制台」。
- 同步更新 README（LLM 环境变量、模型说明、额度监控）与代码注释。

### 验证（真实调用，共 5 次，0 失败）
- `daily-brief?refresh=1` → 200，`generator=llm`；`topic-ai?topic=AI 与大模型&refresh=1` → 200，`generator=llm`；`risk-ai?refresh=1` → 200，`generator=llm`；`signals/ai-summary?refresh=1` → 200，`generator=llm`；`POST /api/chat/stream` → SSE 正常（meta → content×27 → done），`model=agnes-3.0-flash`，耗时 1.07s。
- `/api/llm/status`：`calls:5, totalTokens:27394, quotaErrors:0, quotaExhausted:false, model:"agnes-3.0-flash"`；测试创建的对话会话已删除，未污染 `chat_sessions`。
- api / web 构建均通过。

### 注意
- 开发机访问国际站依赖 `LLM_PROXY`；部署到服务器时若可直连国际站，删掉 `.env` 的 `LLM_PROXY` 即可，若服务器同样受限需在服务器提供代理地址。
- 单次调用 prompt tokens 偏高（约 4k–8k/次，主要来自系统提示 + 引用资料），如需进一步省 token 可后续精简系统提示与注入的事实条数。

## 31. 收尾与下次开工前置流程（2026-12-24 晚）

用户明确要求：下次正式动工前，必须先做两件事，问题修完再动工：
1. **全量回归**：新增 `scripts/regress.mjs`（`npm run regress`）——服务端口（MySQL/RSSHub/API/Web）→ 39 个只读接口（全部 200 且 JSON）→ MCP 冒烟 9 项 → 关键数据表行数（mysql2 只读）→ `/api/llm/status` 额度状态；**默认不含任何 LLM 入口，零 token**，加 `--with-llm` 才实测 4 个非流式 AI 入口。试跑结果：46 PASS / 0 FAIL（news_feed=3765、source_health=24、ai_cache=4、chat_sessions=2、chat_messages=6、signals=3、watchlist=7、alerts=268、trade_days=3；LLM model=agnes-3.0-flash calls=17 tokens=96614 quotaErrors=0）。
2. **样式巡检**：按《D:/前端工具/前端样式合作巡检方案.md》落地 `scripts/ui-audit.mjs`（`npm run audit:ui`）——playwright-core + 系统 Chrome 无头渲染 20 个页面 × 1440/1024/430 三档宽度，逐页 `#/<route>` 切换（不依赖侧栏点击）；检查横向溢出、元素越界、文字截断、侧栏遮挡（`.sidebar` vs `.stage`）、可点击区域 <24px、WCAG AA 对比度（渐变背景跳过）、运行时报错（过滤 favicon）、空视图（`.stage-inner`）；截图 + `ui-audit/ui-audit-report.md`，支持 `--baseline` 基线 diff 与 `--views/--widths` 局部巡检。只读巡检不点击 AI 按钮、不触发 LLM；后端 3001 需在线，前端不在线时自动拉起。冒烟跑 `--views chat,mining --widths 1440` 正常出报告（已发现 `.ni` 侧栏图标对比度 12 条 warn，留待下次巡检后统一修）。
- `.gitignore` 增加 `ui-audit/`；根 `package.json` 增加 `regress`、`audit:ui` 脚本；README 增加「质量检查脚本」章节；新增 `.workbuddy-ai/memory/MEMORY.md` 固化下次开工前置流程。
- 今日收尾状态：git 已提交推送至 `707e9be`（本轮脚本与文档另提交），服务四端口在线，临时脚本/截图已清理，`dev-up.bat` 仍未验证未提交。

## 32. 新一天开工前置检查与修复（2026-12-28）

按第 31 节约定，正式动工前先跑全量回归 + 样式巡检，修完问题再动工。

### 环境恢复
- 四个服务均已被环境回收（3306/1200/3001/5174 全 CLOSED），按顺序重启：MySQL（`mysqld --basedir=... --datadir=.mysql/data --port=3306`）→ RSSHub（`.tools/rsshub-src` + 便携 Node 26，:1200）→ API（`apps/api` 下 `npm run start:prod`）→ Web（`apps/web` 下 `npx vite --host 127.0.0.1 --port 5174`）。
- 便携 Python 环境被重置，`akshare` 丢失导致 `/api/market/capital-flow` 500 → `pip install akshare`（1.20.97）重装后接口恢复（200，generator=akshare，industry top 8 / lhb top 10，约 5s）。

### 首轮回归：45 PASS / 1 FAIL
- 唯一失败：`/api/market/capital-flow` HTTP 500（`ModuleNotFoundError: No module named 'akshare'`，非代码问题）。重装后重跑 **46 PASS / 0 FAIL**。

### 首轮样式巡检：0 错误 / 386 警告
全部为 warn，无布局类错误（无横向溢出/越界/截断/遮挡）；两类：
1. **对比度不足 360 条**：主因 `--muted` 浅灰（#8a93a6 在白/浅灰底仅 2.9–3.1:1）；侧栏 8 色图标白字（2.7–4.4:1）；分类徽标白字（#9aa2b1/#c8871a/#12924a 等 2.6–4.0:1）；浅绿/浅红底上的绿色/红色文字（3.7/4.25:1）；AntD 绿色/橙色 Tag（3.37/3.34:1）。
2. **点击区域过小 26 条**：signals 页 InputNumber 上下箭头 1×15px、Switch small 28×16px；risk 页新闻链接高 15px；chat 页 430 宽时 chat-tool 被压到 22px。
3. 额外发现（截图核对）：≤900px 窄屏侧栏仍展开占满屏幕（430px 下主内容被挤到右侧），巡检未报但体验不可用。

### 修复
- **颜色 token 调深（满足 WCAG AA ≥4.5:1）**：`--muted` #8a93a6→#667085（两处 :root）；`--green` #12924a/#0f8f48→#0b7a3d；`--amber` #c8871a→#a3640c；`--ink2` 不变。
- **彩色徽标/图标底色加深**：`ICON_COLORS`（App/Overview）8 色 → #c62f36/#1b6fa8/#a3640c/#6a4fc0/#0b7a3d/#b5521a/#247878/#566274；`CAT_COLOR`（Intelligence 6 类 + fallback #667085）；Premarket 模块色；Attention `ZONE_COLOR` 偏冷/中性/偏暖；notify-type wecom/feishu；temp-card warm；AntD `colorSuccess/colorWarning`。
- **浅底红/绿字单独加深**：`.nav-item .cnt`、`.chip.on`、`.sig-bt-day`/`.on`、`.watch-type`、`.qbadge.fail`、`.sig-badge.hit`、`.feed-tags`、Ledger 内联标签；`.ant-tag-green`→#1f7a0a、`.ant-tag-orange`→#a04f00（!important 覆盖 AntD 后注入样式）。
- **后端风险雷达等级色**（insights.service.ts）：中 #c8871a→#a3640c、低 #9aa2b1→#667085。
- **点击区域**：signals 去掉 `Switch size="small"` 并全局 `.ant-switch` 高 24px（handle 20px、checked 偏移 calc(100% - 22px)）；`.ant-input-number-handler-wrap{display:none !important}`（输入框不再显示 1px 宽箭头）；risk 页新闻链接 `display:inline-block; line-height:24px`；`.chat-tool{min-width:28px; justify-content:center}`；`.sig-news-item{display:flex; align-items:center; min-height:24px}`。
- **窄屏侧栏**：`App.tsx` 初始 `collapsed = window.innerWidth <= 900`，并监听 `matchMedia('(max-width: 900px)')` 变化自动折叠为 64px 图标条，430px 下主内容完整可用。

### 验证
- 巡检：386 → 66 → 4 → **0 错误 / 0 警告**（60 张截图；`--baseline` 已存 60 张基线）。
- 回归：**46 PASS / 0 FAIL**（news_feed=4254、source_health=24、ai_cache=4、chat_sessions=2、chat_messages=6、signals=3、watchlist=7、alerts=303、trade_days=3；LLM model=agnes-3.0-flash calls=17 tokens=96614 quotaErrors=0，未消耗 token）。
- api / web 构建通过；截图核对 chat/signals @430、signals @1440 正常。
- 临时明细脚本已清理；`dev-up.bat` 仍未验证未提交。
