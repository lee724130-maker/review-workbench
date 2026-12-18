# A 股复盘归因工作台

还原抖音视频《用 workbuddy 做一个复盘工作台》的全栈项目。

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

## 数据库表

`agents` / `trade_days` / `stocks` / `attributions` / `topics` / `topic_timeline` /
`news_items` / `overseas_indices` / `sectors` / `risk_items` / `factor_records` / `ledger_runs`

启动后端时 TypeORM `synchronize` 自动建表，`seed` 灌入演示数据（首次）。

## API

- `GET /api/overview` · `/agents` · `/attributions` · `/topics` · `/timeline` ·
  `/attention` · `/overseas` · `/risk` · `/factors` · `/ledger`
- `POST /api/run` — 触发一次复盘，写账本

## 说明

数据为视频演示数据，仅用于辅助复盘与记录，不构成投资建议。详见 `DEVELOPMENT_PLAN.md`。
