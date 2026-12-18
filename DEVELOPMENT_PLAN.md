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
- 迭代提交：0c391c6（顶栏）、ec8366c（账本+日期+搜索）。
