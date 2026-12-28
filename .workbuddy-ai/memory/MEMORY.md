# 项目长期记忆（A 股复盘归因工作台 / review-workbench）

## 下次开工前置流程（用户 2026-12-24 明确要求，必须先做）
1. **先跑全量回归**：`npm run regress`（等价 `node scripts/regress.mjs`，零 LLM token）。前置：MySQL 3306 → RSSHub 1200 → API 3001 → Web 5174 四个服务在线；挂了按此顺序重启。
2. **再跑样式巡检**：`npm run audit:ui`（等价 `node scripts/ui-audit.mjs`，按《D:/前端工具/前端样式合作巡检方案.md》落地，20 页面 × 1440/1024/430，零 LLM token；报告 `ui-audit/ui-audit-report.md` + 截图）。
3. **把两套检查发现的问题全部修好**，修完可 `node scripts/ui-audit.mjs --baseline` 存基线。
4. 以上都完成后，才开始对项目动工（新功能/改动）。

## 本地环境
- 四个服务：MySQL 3306、RSSHub 1200（`.tools/rsshub-src` + `.tools/node26` 便携 Node 26）、API 3001（`apps/api` 下 `npm run start:prod`）、Web 5174（`apps/web` 下 `npx vite --host 127.0.0.1 --port 5174`）。后台进程约 20 分钟会被环境回收（exit 127），需重启。
- LLM：Agnes 国际站 `https://apihub.agnes-ai.com/v1`，模型 `agnes-3.0-flash`，key 在根 `.env`（已 gitignore，不入库）。开发机需 `LLM_PROXY=http://127.0.0.1:7890`（undici ProxyAgent）；服务器可直连时删掉。git push 需 `git -c http.proxy=http://127.0.0.1:7890 -c https.proxy=http://127.0.0.1:7890 push origin main`。
- 全站 LLM 仅 5 个入口，均按钮触发、未点击零调用：dailyBrief、topicAi、riskAi、aiSummary、streamChat；结果落 `ai_cache`。模型非推理模型（无 reasoning_content）。
- 自动化脚本：`scripts/regress.mjs`（回归）、`scripts/ui-audit.mjs`（样式巡检，playwright-core 路径见脚本内 candidates）。巡检/回归不要触发 LLM；测试产生的 chat 会话要删除。
- 待办：`dev-up.bat` 未在真实 cmd 验证（未提交）；`deploy/Dockerfile.api` 未装 Python/akshare；P0 部署等用户提供服务器信息；UI 优化后续可把对话页「深度思考」开关按模型能力隐藏、精简提示词省 token。
- 环境注意：便携 Python 的 akshare 曾因环境重置丢失，资金流 500 时先 `python -c "import akshare"` 检查并 `pip install akshare`。样式巡检基线已存 `ui-audit/baseline/`（2026-12-28，0 错误 0 警告），后续巡检会自动 diff。

## 约定
- 前端 UI 按 `premium-ui-kit` skill（统一 token + 克制动效，支持 prefers-reduced-motion），改动后跑构建 + 截图核对。
- 文档同步：`DEVELOPMENT_PLAN.md` 按节追加、README 相关章节、当日 `.workbuddy-ai/memory/YYYY-MM-DD.md`。
