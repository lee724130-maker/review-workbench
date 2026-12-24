/**
 * regress.mjs — 全量回归一键脚本（下次开工前置检查第 1 步）
 *
 * 检查项：
 *   1. 本地服务端口：MySQL 3306 / RSSHub 1200 / API 3001 / Web 5174
 *   2. 后端只读接口（默认不含任何 LLM 入口，零 token）：逐个 GET，要求 200 且返回 JSON
 *   3. MCP 冒烟：node apps/mcp/smoke-test.mjs（9 个只读工具）
 *   4. 数据表关键行数（mysql2 直连，只读 COUNT）
 *   5. LLM 状态信息（只读 output/llm-status.json 经 /api/llm/status，不调用模型）
 *
 * 运行（根目录）：
 *   node scripts/regress.mjs              # 默认：零 LLM 调用
 *   node scripts/regress.mjs --with-llm   # 额外实测 4 个非流式 AI 入口（会消耗 token）
 *
 * 退出码：0 全部通过；1 存在失败项。
 */
import { createRequire } from 'node:module';
import { spawnSync } from 'node:child_process';
import { readFileSync, existsSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import net from 'node:net';

const require = createRequire(import.meta.url);
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const withLlm = process.argv.includes('--with-llm');
const API = 'http://127.0.0.1:3001';

function loadEnv() {
  const out = {};
  const p = join(ROOT, '.env');
  if (!existsSync(p)) return out;
  for (const line of readFileSync(p, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Za-z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && !line.trim().startsWith('#')) out[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
  return out;
}
const ENV = loadEnv();

function portOpen(port, host = '127.0.0.1', timeout = 1500) {
  return new Promise(res => {
    const s = net.connect({ port, host });
    const done = ok => { s.destroy(); res(ok); };
    s.setTimeout(timeout, () => done(false));
    s.on('connect', () => done(true));
    s.on('error', () => done(false));
  });
}

async function getJson(path) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 40000);
  try {
    const r = await fetch(API + path, { signal: ctl.signal });
    const text = await r.text();
    let json = null;
    try { json = JSON.parse(text); } catch {}
    return { status: r.status, json, text };
  } catch (e) {
    return { status: 0, json: null, text: String(e?.message || e) };
  } finally { clearTimeout(timer); }
}

async function main() {
  const fails = [];
  const passes = [];
  const ok = (name, detail = '') => { passes.push(name); console.log(`PASS  ${name}${detail ? ' — ' + detail : ''}`); };
  const bad = (name, detail = '') => { fails.push(name + (detail ? ' — ' + detail : '')); console.log(`FAIL  ${name}${detail ? ' — ' + detail : ''}`); };

  /* 1. 端口 */
  console.log('\n== 1. 本地服务 ==');
  const ports = [[3306, 'MySQL'], [1200, 'RSSHub'], [3001, 'API'], [5174, 'Web']];
  for (const [p, name] of ports) {
    (await portOpen(p)) ? ok(`${name} ${p} 在线`) : bad(`${name} ${p} 未启动`, '按 MySQL → RSSHub → API → Web 顺序启动');
  }
  if (fails.length) { console.log('\n服务未齐，后续检查跳过。'); process.exit(1); }

  /* 2. 只读接口 */
  console.log('\n== 2. 后端只读接口 ==');
  const base = [
    '/api/llm/status',
    '/api/days', '/api/overview', '/api/agents', '/api/attributions', '/api/topics', '/api/timeline',
    '/api/attention', '/api/overseas', '/api/risk', '/api/factors', '/api/ledger',
    '/api/intel/feed', '/api/intel/sources', '/api/intel/rsshub', '/api/intel/quality',
    '/api/intel/dedup-test', '/api/intel/watchlist', '/api/intel/alerts', '/api/intel/alerts/unread',
    '/api/notify/channels', '/api/notify/logs',
    '/api/insights/overview', '/api/insights/topic-heat', '/api/insights/risk-radar',
    '/api/insights/platform-diff', '/api/insights/attribution-evidence',
    '/api/insights/news-factors', '/api/insights/event-threads', '/api/insights/event-cluster', '/api/insights/lead-lag',
    '/api/market/state', '/api/market/capital-flow',
    '/api/signals', '/api/signals/evaluate',
    '/api/chat/sessions', '/api/chat/ref-options',
  ];
  // 动态参数接口：先取题材名
  let topic = '';
  try {
    const h = await getJson('/api/insights/topic-heat');
    const arr = h.json?.topics || h.json?.list || (Array.isArray(h.json) ? h.json : []);
    topic = arr?.[0]?.topic || arr?.[0]?.name || '';
  } catch {}
  const endpoints = base.slice();
  if (topic) {
    endpoints.push(`/api/insights/report?topic=${encodeURIComponent(topic)}`);
    endpoints.push(`/api/insights/topic-evidence?topic=${encodeURIComponent(topic)}`);
  }
  let apiFail = 0;
  for (const ep of endpoints) {
    const r = await getJson(ep);
    const isJson = r.json !== null;
    if (r.status === 200 && isJson) ok(ep);
    else { apiFail++; bad(ep, `HTTP ${r.status}${isJson ? '' : ' 非 JSON: ' + String(r.text).slice(0, 80)}`); }
  }
  console.log(`接口合计：${endpoints.length} 个，通过 ${endpoints.length - apiFail}，失败 ${apiFail}`);

  /* 3. MCP 冒烟 */
  console.log('\n== 3. MCP 冒烟 ==');
  const smoke = spawnSync(process.execPath, [join(ROOT, 'apps/mcp/smoke-test.mjs')], { cwd: ROOT, encoding: 'utf8', timeout: 90000, env: { ...process.env, ...ENV } });
  const out = (smoke.stdout || '') + (smoke.stderr || '');
  const passN = (out.match(/^PASS/gm) || []).length;
  const failN = (out.match(/^FAIL/gm) || []).length;
  if (smoke.status === 0 && failN === 0 && passN > 0) ok(`MCP 冒烟 ${passN} 项全 PASS`);
  else { bad('MCP 冒烟', `exit=${smoke.status} PASS=${passN} FAIL=${failN}`); console.log(out.split('\n').filter(l => /FAIL/.test(l)).slice(0, 8).join('\n')); }

  /* 4. 数据表行数 */
  console.log('\n== 4. 数据表关键行数 ==');
  try {
    const mysql = require('mysql2/promise');
    const conn = await mysql.createConnection({
      host: ENV.DB_HOST || '127.0.0.1', port: Number(ENV.DB_PORT || 3306),
      user: ENV.DB_USER || 'root', password: ENV.DB_PASSWORD || '', database: ENV.DB_NAME || 'review',
    });
    const tables = ['news_feed', 'source_health', 'ai_cache', 'chat_sessions', 'chat_messages', 'signals', 'watchlist', 'alerts', 'trade_days'];
    const counts = {};
    for (const t of tables) {
      try { const [rows] = await conn.query(`SELECT COUNT(*) AS n FROM \`${t}\``); counts[t] = rows[0].n; }
      catch { counts[t] = null; }
    }
    await conn.end();
    const missing = tables.filter(t => counts[t] === null);
    if (missing.length) bad('数据表读取', '缺表: ' + missing.join(', '));
    else ok('数据表可读', Object.entries(counts).map(([k, v]) => `${k}=${v}`).join(' '));
  } catch (e) {
    bad('MySQL 直连', String(e.message).slice(0, 120));
  }

  /* 5. LLM 状态（只读） */
  console.log('\n== 5. LLM 状态（只读） ==');
  const st = await getJson('/api/llm/status');
  if (st.status === 200 && st.json) {
    const s = st.json;
    console.log(`INFO  model=${s.model} base=${s.baseUrl} calls=${s.calls} tokens=${s.totalTokens} quotaErrors=${s.quotaErrors} quotaExhausted=${s.quotaExhausted}`);
    if (s.quotaExhausted) bad('LLM 额度状态', 'quotaExhausted=true，请检查模型服务商余额或更换模型');
    else ok('LLM 未处于额度耗尽状态', `model=${s.model}`);
  } else bad('/api/llm/status', `HTTP ${st.status}`);

  /* 6. 可选：实测 LLM 入口（消耗 token） */
  if (withLlm) {
    console.log('\n== 6. AI 入口实测（--with-llm，消耗 token） ==');
    const llmEps = ['/api/insights/daily-brief?refresh=1', '/api/insights/risk-ai?refresh=1', '/api/signals/ai-summary?refresh=1'];
    if (topic) llmEps.push(`/api/insights/topic-ai?refresh=1&topic=${encodeURIComponent(topic)}`);
    for (const ep of llmEps) {
      const r = await getJson(ep);
      const gen = r.json?.generator;
      if (r.status === 200 && gen === 'llm') ok(ep, `generator=llm model=${r.json?.model || r.json?.ai?.model || ''}`);
      else bad(ep, `HTTP ${r.status} generator=${gen}`);
    }
  } else {
    console.log('\n（默认跳过 AI 入口实测；需要时加 --with-llm，会消耗 token）');
  }

  /* 汇总 */
  console.log('\n== 汇总 ==');
  console.log(`PASS ${passes.length} / FAIL ${fails.length}`);
  if (fails.length) {
    console.log('失败项：');
    for (const f of fails) console.log('  - ' + f);
    process.exit(1);
  }
  console.log('全量回归通过。下一步：node scripts/ui-audit.mjs 做样式巡检。');
}
main().catch(e => { console.error('回归脚本异常：', e); process.exit(1); });
