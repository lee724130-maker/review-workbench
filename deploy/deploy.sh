#!/usr/bin/env bash
# 首次部署脚本：在服务器上执行一次，拉代码、装环境、起服务。
# 用法：bash deploy/deploy.sh
set -euo pipefail

cd "$(dirname "$0")/.."
echo "==> [1/5] 检查 Docker 环境"
if ! command -v docker >/dev/null 2>&1; then
  echo "未检测到 Docker，请先安装："
  echo "  curl -fsSL https://get.docker.com | bash"
  echo "  systemctl enable --now docker"
  exit 1
fi
docker --version
if ! docker compose version >/dev/null 2>&1; then
  echo "未检测到 docker compose 插件，请先安装 docker-compose-plugin"
  exit 1
fi

echo "==> [2/5] 检查环境变量文件"
if [ ! -f deploy/.env ]; then
  echo "deploy/.env 不存在。请先执行：cp deploy/.env.example deploy/.env 并填写真实值。"
  exit 1
fi

echo "==> [3/5] 准备证书与日志目录"
mkdir -p deploy/nginx/cert deploy/logs/nginx

echo "==> [4/5] 拉取代码并构建启动"
git pull origin main
docker compose -f deploy/docker-compose.yml --env-file deploy/.env up -d --build

echo "==> [5/5] 等待服务就绪并显示状态"
sleep 20
docker compose -f deploy/docker-compose.yml --env-file deploy/.env ps
echo ""
echo "部署完成。"
echo "  - 页面：查看 deploy/.env 中的 SITE_URL"
echo "  - 首次启动 TypeORM 会自动建表并灌入种子数据"
echo "  - 查看日志：docker compose -f deploy/docker-compose.yml logs -f api"
