#!/usr/bin/env bash
# 日常更新脚本：拉最新代码、重建镜像、滚动重启，保留数据库数据。
# 用法：bash deploy/update.sh
set -euo pipefail

cd "$(dirname "$0")/.."

echo "==> 拉取最新代码"
git pull origin main

echo "==> 重建并重启服务（数据库 volume 不变，数据保留）"
docker compose -f deploy/docker-compose.yml --env-file deploy/.env up -d --build

sleep 15
docker compose -f deploy/docker-compose.yml --env-file deploy/.env ps
echo "更新完成。查看日志：docker compose -f deploy/docker-compose.yml logs -f api"
