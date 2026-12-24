/**
 * ui-audit.mjs — 前端样式 / 布局「合作巡检」（按《前端样式合作巡检方案》落地到本项目）
 *
 * 原理：一个脚本同时当「大脑（规则）」和「调度器」，驱动无头 Chrome 渲染真实页面，
 *       一次遍历里并行跑多层检查：布局几何 / 对比度 / 可点击区域 / 运行时报错 / 截图留档 / 基线 diff。
 *       纯 DOM/CSS 计算，不消耗任何 LLM token。
 *
 * 本项目的适配点：
 *   - 20 个 hash 路由页面（views = 路由名），逐页 goto #/<route>，不依赖侧栏点击
 *   - 布局类名：侧栏 .sidebar、主内容 .stage（遮挡检测用）
 *   - 只读巡检：不点击任何 AI 按钮，不会触发 LLM 调用
 *
 * 运行（根目录）：
 *   node scripts/ui-audit.mjs                      # 全量巡检（20 页 × 1440/1024/430）
 *   node scripts/ui-audit.mjs --views chat,mining  # 只巡检部分页面
 *   node scripts/ui-audit.mjs --widths 1440,430    # 自定义宽度
 *   node scripts/ui-audit.mjs --baseline           # 修完问题后把本轮截图存为基线
 *   node scripts/ui-audit.mjs --no-server          # 不自动拉起前端
 *
 * 产物：ui-audit/ui-audit-report.md（问题清单 + 截图表）、ui-audit/shots/*.png、ui-audit/baseline/*.png
 * 注意：需要后端 3001 在线（否则页面数据为空，会多出「视图未渲染」类问题）。
 */
import { createRequire } from 'node:module';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';

const require = createRequire(import.meta.url);
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

/* ---------- 默认配置 ---------- */
const DEFAULT_CONFIG = {
  url: 'http://127.0.0.1:5174/',
  apiUrl: 'http://127.0.0.1:3001/api/llm/status',
  startServer: 'npm run dev -w apps/web -- --host 127.0.0.1 --port 5174',
  views: [
    'chat', 'intelligence', 'mining', 'quality', 'report', 'signals', 'premarket',
    'overview', 'factors', 'attention', 'risk', 'company', 'chain', 'ledger',
    'themes', 'timeline', 'overseas', 'sentiment', 'source', 'agents',
  ],
  widths: [1440, 1024, 430],
  height: 900,
  outDir: join(ROOT, 'ui-audit'),
  contrastAA: 4.5,        // WCAG AA 正文对比度阈值
  minTapSize: 24,         // 可点击元素最小边长(px)
  overflowTolerance: 2,   // 溢出容差(px)
  waitMs: 1100,           // 路由切换后等待渲染/接口返回(ms)
};

/* ---------- 参数解析 ---------- */
function parseArgs(argv) {
  const a = { ...DEFAULT_CONFIG, baseline: false, noServer: false };
  for (let i = 0; i < argv.length; i++) {
    const k = argv[i];
    if (k === '--baseline') a.baseline = true;
    else if (k === '--no-server') a.noServer = true;
    else if (k === '--url') a.url = argv[++i];
    else if (k === '--views') a.views = argv[++i].split(',').map(s => s.trim()).filter(Boolean);
    else if (k === '--widths') a.widths = argv[++i].split(',').map(Number).filter(Boolean);
    else if (k === '--out') a.outDir = resolve(argv[++i]);
    else if (k === '--wait') a.waitMs = Number(argv[++i]) || a.waitMs;
  }
  return a;
}

/* ---------- 资产探测：playwright-core + 系统浏览器 ---------- */
function loadPlaywright() {
  let globalRoot = '';
  try {
    const { execSync } = require('node:child_process');
    globalRoot = execSync('npm root -g', { encoding: 'utf8' }).trim();
  } catch {}
  const candidates = [
    'playwright-core', 'playwright',
    globalRoot && join(globalRoot, '@playwright/cli/node_modules/playwright-core'),
    globalRoot && join(globalRoot, 'playwright-core'),
    'C:/Users/Administrator/.workbuddy-ai/binaries/node/versions/22.23.4-6/node_modules/@playwright/cli/node_modules/playwright-core',
  ].filter(Boolean);
  for (const c of candidates) { try { return require(c); } catch {} }
  throw new Error('未找到 playwright-core / playwright（见方案 MD「资产探测」）');
}
function pickBrowser() {
  for (const p of [
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  ]) if (existsSync(p)) return { executablePath: p };
  return { channel: 'chrome' };
}

/* ---------- 服务就绪 ---------- */
async function isUp(url) {
  try { const r = await fetch(url); return r.ok || r.status < 500; } catch { return false; }
}
async function ensureServer(cfg) {
  if (cfg.noServer || !cfg.startServer) return null;
  if (await isUp(cfg.url)) return null;
  const child = spawn(cfg.startServer, { cwd: ROOT, stdio: 'ignore', shell: true, detached: false });
  for (let i = 0; i < 60; i++) {
    await new Promise(r => setTimeout(r, 500));
    if (await isUp(cfg.url)) return child;
  }
  child.kill();
  throw new Error('前端服务自动拉起失败：' + cfg.startServer);
}

/* ---------- 浏览器内检查引擎（纯 DOM/CSS，零外部依赖） ---------- */
const AUDIT_FN = (opts) => {
  const { view, width, contrastAA, minTapSize, tol } = opts;
  const issues = [];
  const VW = window.innerWidth, VH = window.innerHeight;
  const add = (severity, type, detail, sel = '') => issues.push({ severity, type, detail, selector: sel });

  const vis = el => {
    const s = getComputedStyle(el);
    if (s.display === 'none' || s.visibility === 'hidden' || +s.opacity === 0) return false;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  };
  const selOf = el => {
    let s = el.tagName.toLowerCase();
    if (el.id) return s + '#' + el.id;
    if (el.className && typeof el.className === 'string') {
      const c = el.className.trim().split(/\s+/).slice(0, 2).join('.');
      if (c) s += '.' + c;
    }
    return s;
  };
  const scrollableAncestor = el => {
    for (let p = el.parentElement; p; p = p.parentElement) {
      const s = getComputedStyle(p);
      if (/auto|scroll|hidden/.test(s.overflowX + ' ' + s.overflowY)) return p;
    }
    return null;
  };

  // 1. 页面级横向溢出
  const docOverflow = document.documentElement.scrollWidth - VW;
  if (docOverflow > tol) add('error', '横向溢出', `文档 scrollWidth 超出视口 ${docOverflow}px`, 'html');

  // 2. 元素越界 / 文字截断（跳过可滚动祖先内的正常滚动内容）
  const nodes = [...document.querySelectorAll('body *')].filter(vis);
  let rightOut = 0, clipped = 0;
  for (const el of nodes) {
    if (scrollableAncestor(el)) continue;
    const r = el.getBoundingClientRect();
    if (r.right > VW + tol && r.left >= -tol) {
      rightOut++;
      if (rightOut <= 4) add('warn', '元素越界', `右边界超出视口 ${Math.round(r.right - VW)}px`, selOf(el));
    }
    const s = getComputedStyle(el);
    if (el.children.length === 0 && el.textContent.trim() && s.textOverflow !== 'ellipsis'
        && s.overflowX === 'visible' && el.scrollWidth > el.clientWidth + tol + 2) {
      clipped++;
      if (clipped <= 4) add('warn', '文字截断', `内容宽 ${el.scrollWidth}px > 容器 ${el.clientWidth}px`, selOf(el));
    }
  }
  if (rightOut > 4) add('warn', '元素越界', `另有 ${rightOut - 4} 处右边界越界`, 'body');
  if (clipped > 4) add('warn', '文字截断', `另有 ${clipped - 4} 处文字溢出`, 'body');

  // 3. 侧栏遮挡主内容（本项目：.sidebar 与 .stage）
  const sidebar = document.querySelector('.sidebar');
  const main = document.querySelector('.stage');
  if (sidebar && main && getComputedStyle(sidebar).display !== 'none') {
    const sr = sidebar.getBoundingClientRect(), mr = main.getBoundingClientRect();
    if (sr.right > mr.left + tol) add('error', '遮挡', `侧栏右缘(${Math.round(sr.right)})覆盖主内容左缘(${Math.round(mr.left)})`, '.sidebar');
  }

  // 4. 可点击区域过小
  let smallTap = 0;
  const interactive = document.querySelectorAll('button, a, .btn, .nav-item, .chip, .mcell, .module-card, .agent-card, [role="button"], input[type="button"]');
  for (const el of interactive) {
    if (!vis(el)) continue;
    const r = el.getBoundingClientRect();
    if (r.width < minTapSize || r.height < minTapSize) {
      smallTap++;
      if (smallTap <= 4) add('warn', '点击区域过小', `${Math.round(r.width)}×${Math.round(r.height)}px < ${minTapSize}px`, selOf(el));
    }
  }
  if (smallTap > 4) add('warn', '点击区域过小', `另有 ${smallTap - 4} 处过小`, 'body');

  // 5. 对比度（WCAG AA；自身或背景祖先有渐变/图片时跳过避免误报）
  const parseColor = str => {
    const m = String(str).match(/rgba?\(([^)]+)\)/);
    if (!m) return null;
    const p = m[1].split(',').map(s => parseFloat(s.trim()));
    return { r: p[0], g: p[1], b: p[2], a: p[3] === undefined ? 1 : p[3] };
  };
  const hasGradientBg = el => {
    for (let p = el; p; p = p.parentElement) {
      const s = getComputedStyle(p);
      if (s.backgroundImage && s.backgroundImage !== 'none') return true;
      const c = parseColor(s.backgroundColor);
      if (c && c.a > 0.5) return false;
    }
    return false;
  };
  const bgOf = el => {
    for (let p = el; p; p = p.parentElement) {
      const c = parseColor(getComputedStyle(p).backgroundColor);
      if (c && c.a > 0.5) return c;
    }
    return { r: 255, g: 255, b: 255, a: 1 };
  };
  const lum = c => {
    const f = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
    return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b);
  };
  const ratio = (a, b) => { const l1 = lum(a), l2 = lum(b); return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05); };
  let lowContrast = 0;
  for (const el of nodes) {
    if (el.children.length !== 0 || !el.textContent.trim()) continue;
    const s = getComputedStyle(el);
    if (hasGradientBg(el)) continue;
    const fg = parseColor(s.color), bg = bgOf(el);
    if (!fg || fg.a < 0.5) continue;
    const cr = ratio(fg, bg);
    if (cr < contrastAA) {
      lowContrast++;
      if (lowContrast <= 5) add('warn', '对比度不足', `${cr.toFixed(2)}:1 < ${contrastAA}:1`, selOf(el));
    }
  }
  if (lowContrast > 5) add('warn', '对比度不足', `另有 ${lowContrast - 5} 处低于 ${contrastAA}:1`, 'body');

  // 6. 空视图 / 未渲染（本项目：.stage-inner）
  const stage = document.querySelector('.stage-inner');
  if (!stage || stage.getBoundingClientRect().height < 40) {
    add('error', '视图未渲染', stage ? `内容区高度仅 ${Math.round(stage.getBoundingClientRect().height)}px` : '未找到 .stage-inner', '.stage-inner');
  }

  return { view, width, height: VH, issues, checkedElements: nodes.length };
};

/* ---------- 基线 diff ---------- */
function sha(buf) { return createHash('sha256').update(buf).digest('hex').slice(0, 12); }
function baselineDiff(baseDir, curDir, key) {
  const base = join(baseDir, key + '.png'), cur = join(curDir, key + '.png');
  if (!existsSync(base)) return 'new';
  if (!existsSync(cur)) return 'missing';
  return sha(readFileSync(base)) === sha(readFileSync(cur)) ? 'same' : 'changed';
}

/* ---------- 主流程 ---------- */
async function main() {
  const cfg = parseArgs(process.argv.slice(2));
  const pw = loadPlaywright();
  const shotsDir = join(cfg.outDir, 'shots');
  const baseDir = join(cfg.outDir, 'baseline');
  mkdirSync(shotsDir, { recursive: true });
  if (cfg.baseline) mkdirSync(baseDir, { recursive: true });

  const apiUp = await isUp(cfg.apiUrl);
  const child = await ensureServer(cfg);
  const browser = await pw.chromium.launch({ headless: true, ...pickBrowser() });
  const results = [];
  if (!apiUp) {
    results.push({ view: '(环境)', width: 0, issues: [{ severity: 'info', type: '后端未在线', detail: '3001 未响应，页面数据可能为空；请先启动后端再巡检' }], checkedElements: 0 });
  }
  try {
    const context = await browser.newContext({ viewport: { width: cfg.widths[0], height: cfg.height }, deviceScaleFactor: 1 });
    const page = await context.newPage();
    const consoleErrors = [];
    page.on('pageerror', e => consoleErrors.push({ severity: 'error', type: '页面异常', detail: e.message }));
    page.on('console', m => {
      if (m.type() !== 'error') return;
      const text = m.text();
      const url = m.location()?.url || '';
      if (/favicon\.ico/i.test(text + url)) return;
      consoleErrors.push({ severity: 'error', type: '控制台报错', detail: text + (url ? ` (${url})` : '') });
    });

    for (const w of cfg.widths) {
      await page.setViewportSize({ width: w, height: cfg.height });
      for (const v of cfg.views) {
        await page.goto(`${cfg.url}#/${v}`, { waitUntil: 'domcontentloaded', timeout: 30000 });
        try { await page.waitForSelector('.stage-inner', { timeout: 8000 }); } catch {}
        await page.waitForTimeout(cfg.waitMs);
        const r = await page.evaluate(AUDIT_FN, { view: v, width: w, contrastAA: cfg.contrastAA, minTapSize: cfg.minTapSize, tol: cfg.overflowTolerance });
        const key = `${v}_${w}`;
        const shot = await page.screenshot({ path: join(shotsDir, key + '.png'), fullPage: false });
        if (cfg.baseline) writeFileSync(join(baseDir, key + '.png'), shot);
        r.diff = cfg.baseline ? 'baseline' : baselineDiff(baseDir, shotsDir, key);
        r.shot = `shots/${key}.png`;
        results.push(r);
      }
    }
    if (consoleErrors.length) {
      const uniq = [...new Map(consoleErrors.map(e => [e.detail, e])).values()].slice(0, 10);
      results.push({ view: '(运行时)', width: 0, issues: uniq, checkedElements: 0 });
    }
    await context.close();
  } finally {
    await browser.close();
    if (child) { try { child.kill(); } catch {} }
  }

  /* ---------- 生成报告 ---------- */
  const totalIssues = results.reduce((n, r) => n + r.issues.length, 0);
  const errors = results.reduce((n, r) => n + r.issues.filter(i => i.severity === 'error').length, 0);
  const warns = results.reduce((n, r) => n + r.issues.filter(i => i.severity === 'warn').length, 0);
  const changed = results.filter(r => r.diff === 'changed').map(r => `${r.view}@${r.width}`);
  const L = [];
  L.push('# 前端样式 / 布局合作巡检报告', '');
  L.push(`- 目标：\`${cfg.url}\``);
  L.push(`- 页面：${cfg.views.length} 个 × 宽度：${cfg.widths.join(' / ')}px`);
  L.push(`- 检查层：布局几何 · 对比度 · 点击区域 · 运行时报错 · 截图留档 · 基线 diff`);
  L.push(`- 结果：**${errors} 错误 / ${warns} 警告 / ${totalIssues} 条合计**；${cfg.baseline ? '已更新基线' : (changed.length ? '视觉变化：' + changed.join(', ') : (existsSync(baseDir) ? '与基线一致' : '未建基线（--baseline 生成）'))}`);
  L.push(`- 生成时间：${new Date().toLocaleString('zh-CN')}`, '');
  L.push('## 问题清单', '');
  if (!totalIssues) L.push('未发现客观样式/布局问题。', '');
  for (const r of results) {
    if (!r.issues.length) continue;
    L.push(`### ${r.view} @ ${r.width}px（检查 ${r.checkedElements} 个元素，截图 \`${r.shot || '-'}\`）`, '');
    L.push('| 级别 | 类型 | 说明 | 选择器 |');
    L.push('|---|---|---|---|');
    for (const i of r.issues) L.push(`| ${i.severity === 'error' ? '❌ error' : i.severity === 'warn' ? '⚠️ warn' : 'ℹ️ info'} | ${i.type} | ${String(i.detail).replace(/\|/g, '\\|')} | \`${i.selector || '-'}\` |`);
    L.push('');
  }
  L.push('## 逐页面截图', '');
  L.push('| 页面 | ' + cfg.widths.map(w => w + 'px').join(' | ') + ' |');
  L.push('|---|' + cfg.widths.map(() => '---').join('|') + '|');
  for (const v of cfg.views) {
    L.push(`| ${v} | ` + cfg.widths.map(w => `![${v}@${w}](shots/${v}_${w}.png)`).join(' | ') + ' |');
  }
  L.push('');
  const reportPath = join(cfg.outDir, 'ui-audit-report.md');
  writeFileSync(reportPath, L.join('\n'), 'utf8');
  console.log(`巡检完成：${errors} 错误 / ${warns} 警告 / ${totalIssues} 条；报告 → ${reportPath}`);
  console.log(`截图 ${results.filter(r => r.shot).length} 张 → ${shotsDir}`);
}
main().catch(e => { console.error('巡检失败：', e.message); process.exitCode = 1; });
