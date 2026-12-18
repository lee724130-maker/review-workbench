# P0 部署手册 · 7×24 无人值守

本目录已经把 P0 需要的全部代码和脚本备好。你只需在服务器上按本文操作，实现"关掉本地电脑，资讯仍在抓取"。

> 当前状态：**代码与脚本已就绪，尚未实际部署**。等下次开工，拿到服务器资料和域名信息后按本文执行。



---

## 一、下次开工时，你需要提供的资料

请在开工时一次性给我以下信息（标「必需」的缺一不可）：

| # | 资料                                                                 | 用途                            | 是否必需  |
| - | ------------------------------------------------------------------ | ----------------------------- | ----- |
| 1 | 服务器公网 IP                                                           | SSH 登录、访问地址                   | 必需    |
| 2 | SSH 登录方式：root 密码 **或** 私钥文件                                        | 登录服务器装 Docker、传文件             | 必需    |
| 3 | 服务器操作系统与版本（如 Ubuntu 22.04）                                         | 决定安装命令                        | 必需    |
| 4 | 服务器配置（几核几G、系统盘多大）                                                  | 确认能否跑 MySQL + 三个容器            | 建议    |
| 5 | 是否已安装 Docker / docker compose                                      | 决定要不要先装环境                     | 建议    |
| 6 | 域名（如 review.example.com）                                           | 配 HTTPS 和正式访问地址               | 备案后必需 |
| 7 | ICP 备案是否已通过                                                        | 决定用 HTTP 版还是 HTTPS 版 Nginx 配置 | 必需    |
| 8 | 如需 HTTPS：证书文件（fullchain.pem + privkey.pem）或授权我用 Let's Encrypt 自动申请 | 启用 HTTPS                      | 备案后必需 |
| 9 | 是否要把本地现有资讯数据和账本迁移到服务器                                              | 决定是否执行数据迁移步骤                  | 建议    |

> 提醒：国内服务器用域名访问必须完成 ICP 备案；备案前可以先用 `http://服务器IP` 跑起来，备案通过后切换 HTTPS 配置，无需重装。

---

## 二、部署架构

```
用户浏览器
    │  http(s) 80/443
    ▼
┌─────────────────────────────┐
│ web 容器 (Nginx)             │  ← 静态页面 + /api 反向代理
└──────────────┬──────────────┘
               │ 内部网络 review-net
    ┌──────────┴──────────┐
    ▼                     ▼
┌─────────┐         ┌──────────────┐
│ api 容器 │  ────►  │ mysql 容器    │
│ NestJS  │         │ 8.4 + 数据卷  │
│ 5min抓取│         │ 每日备份      │
└─────────┘         └──────────────┘
```

- 三个服务全部 `restart: unless-stopped` + 服务器开机自启 Docker → 崩溃自动拉起，断电重启后自动恢复
- `@Interval(5min)` 抓取跑在 api 容器里，容器常驻 → 真正 7×24 不间断
- 前端页面关掉也没关系，抓取由后端负责，不受影响

---

## 三、部署步骤（下次开工执行）

### 步骤 1：服务器装环境

```bash
# 安装 Docker 与 compose 插件（Ubuntu）
curl -fsSL https://get.docker.com | bash
systemctl enable --now docker
docker --version && docker compose version
```

### 步骤 2：上传项目代码

```bash
# 在服务器上（选一个目录，例如 /opt）
cd /opt
git clone https://github.com/lee724130-maker/review-workbench.git
cd review-workbench
```

### 步骤 3：配置环境变量

```bash
cp deploy/.env.example deploy/.env
vim deploy/.env
```

填写真实值：

- `MYSQL_ROOT_PASSWORD`、`DB_PASSWORD`：两个不同的强密码
- `SITE_URL`：备案前填 `http://服务器IP`，备案后填 `https://你的域名`
- `NGINX_CONF`：备案前 `nginx-http.conf`，备案+证书后 `nginx-https.conf`

### 步骤 4：首次部署

```bash
bash deploy/deploy.sh
```

脚本会自动：检查环境 → 构建镜像 → 启动三服务 → TypeORM 自动建表并灌种子数据。

### 步骤 5：验证

```bash
# 看服务状态
docker compose -f deploy/docker-compose.yml ps

# 看抓取日志（应能看到定时抓取）
docker compose -f deploy/docker-compose.yml logs -f api

# 验证 API（把 IP 换成你的服务器）
curl http://服务器IP/api/insights/overview
```

### 步骤 6：备案通过后切换 HTTPS

1. 把证书 `fullchain.pem`、`privkey.pem` 放到 `deploy/nginx/cert/`
2. 改 `deploy/.env`：`SITE_URL=https://你的域名`、`NGINX_CONF=nginx-https.conf`
3. 重启 web：`docker compose -f deploy/docker-compose.yml --env-file deploy/.env up -d web`

### 步骤 7：配置每日自动备份（可选但推荐）

```bash
crontab -e
# 加一行：每天凌晨 3 点备份，保留 7 天
0 3 * * * /opt/review-workbench/deploy/backup.sh >> /var/log/backup.log 2>&1
```

---

## 四、日常运维

| 操作      | 命令                                                                           |
| ------- | ---------------------------------------------------------------------------- |
| 更新代码并重启 | `bash deploy/update.sh`                                                      |
| 查看后端日志  | `docker compose -f deploy/docker-compose.yml logs -f api`                    |
| 手动备份数据库 | `bash deploy/backup.sh`                                                      |
| 重启全部服务  | `docker compose -f deploy/docker-compose.yml --env-file deploy/.env restart` |
| 进入数据库   | `docker compose -f deploy/docker-compose.yml exec mysql mysql -uroot -p`     |

---

## 五、数据迁移（如果你要保留本地数据）

本地 MySQL → 服务器 MySQL：

```bash
# 在本地导出（Windows Git Bash）
"/c/Program Files/MySQL/MySQL Server 8.4/bin/mysqldump.exe" \
  -ureview -p review_workbench > review_workbench_local.sql

# 上传到服务器后导入
docker compose -f deploy/docker-compose.yml exec -T mysql \
  mysql -uroot -p"$MYSQL_ROOT_PASSWORD" review_workbench < review_workbench_local.sql
```

> 也可以不迁移：首次启动会自动建表并灌入演示种子数据，资讯从零开始抓。取决于你是否在意历史数据。

---

## 六、验收标准

部署完成后，最关键的一条：

> **关掉你的本地电脑，过 24 小时，再访问站点，资讯条数应该比部署时更多、命中提醒应该产生新的记录。**

辅助检查：

- `docker compose ps` 三个服务都是 Up
- `curl http://服务器IP/api/intel/feed?limit=1` 能返回资讯
- `docker compose logs api` 里能看到每 5 分钟的抓取日志

---

## 七、安全提醒

- `deploy/.env` 含数据库密码，已被 `.gitignore` 忽略，**永远不要提交到 GitHub**
- HTTPS 证书私钥 `deploy/nginx/cert/` 同样被忽略
- 服务器安全组只开放 22 / 80 / 443，MySQL 端口 3306 不要对公网开放
- 建议 SSH 用密钥登录并禁用密码登录
