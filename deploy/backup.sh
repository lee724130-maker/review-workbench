#!/usr/bin/env bash
# 数据库备份脚本：把 MySQL 容器数据导出到 deploy/backups/，保留最近 7 天。
# 建议加入 crontab 每日 3 点执行：0 3 * * * /opt/review-workbench/deploy/backup.sh >> /var/log/backup.log 2>&1
set -euo pipefail

cd "$(dirname "$0")/.."
set -a
source deploy/.env
set +a

BACKUP_DIR="deploy/backups"
mkdir -p "$BACKUP_DIR"
STAMP=$(date +%Y%m%d_%H%M%S)
OUT="$BACKUP_DIR/review_workbench_$STAMP.sql.gz"

echo "==> 备份数据库到 $OUT"
docker compose -f deploy/docker-compose.yml --env-file deploy/.env exec -T mysql \
  mysqldump -u"$DB_USER" -p"$DB_PASSWORD" --single-transaction --routines "$DB_NAME" \
  | gzip > "$OUT"

echo "==> 清理 7 天前的备份"
find "$BACKUP_DIR" -name "*.sql.gz" -mtime +7 -delete
ls -lh "$BACKUP_DIR" | tail -5
echo "备份完成：$OUT"
