#!/usr/bin/env node
// 实时资讯工作台 MCP Server（stdio）
// 把工作台后端（apps/api）已算好的真实数据封装为 MCP 工具，供 AI 客户端（WorkBuddy / Claude Desktop / Cursor 等）直接调用。
// 只读工具，不做任何写操作；后端地址默认 http://127.0.0.1:3001，可用环境变量 WORKBENCH_API_BASE 覆盖。
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';

const API_BASE = (process.env.WORKBENCH_API_BASE || 'http://127.0.0.1:3001').replace(/\/$/, '');
const TIMEOUT_MS = Number(process.env.WORKBENCH_API_TIMEOUT_MS || 60000);

async function apiGet(path) {
  let res;
  try {
    res = await fetch(`${API_BASE}/api${path}`, { signal: AbortSignal.timeout(TIMEOUT_MS) });
  } catch (e) {
    const reason = e?.name === 'TimeoutError' ? `请求超时（${TIMEOUT_MS}ms）` : (e?.cause?.code || e?.message || String(e));
    throw new Error(`无法连接实时资讯工作台后端 ${API_BASE}（${reason}）。请确认后端已启动（npm run start:api），或设置环境变量 WORKBENCH_API_BASE。`);
  }
  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new Error(`工作台接口 ${path} 返回 ${res.status}${body ? '：' + body.slice(0, 200) : ''}`);
  }
  return res.json();
}

function ok(text) {
  return { content: [{ type: 'text', text }] };
}

function fail(e) {
  return { isError: true, content: [{ type: 'text', text: `调用失败：${e?.message || e}` }] };
}

function fmtTime(v) {
  if (!v) return '';
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) return String(v);
  // 统一按北京时间展示（UTC+8）
  const bj = new Date(d.getTime() + 8 * 3600 * 1000);
  const p = (n) => String(n).padStart(2, '0');
  return `${bj.getUTCFullYear()}-${p(bj.getUTCMonth() + 1)}-${p(bj.getUTCDate())} ${p(bj.getUTCHours())}:${p(bj.getUTCMinutes())}`;
}

function fmtNewsLines(list, max = 10) {
  return (list || []).slice(0, max).map((n, i) => {
    const t = fmtTime(n.publishedAt || n.time || n.createdAt);
    const src = n.source ? `[${n.source}] ` : '';
    const url = n.url ? `\n   ${n.url}` : '';
    return `${i + 1}. ${src}${n.title || n.text || ''}${t ? `（${t}）` : ''}${url}`;
  }).join('\n');
}

const server = new McpServer({
  name: 'review-workbench',
  version: '1.0.0',
});

// ── 1. 市场状态八宫格 ────────────────────────────────────────────────
server.registerTool(
  'get_market_state',
  {
    title: '市场状态八宫格',
    description: '获取 A 股实时市场状态：上证指数/沪深300/涨跌广度/两市成交额/涨停封板率/跌停家数/最高连板/两融余额，以及合成情绪温度（0~100，冰点/偏冷/中性/偏暖/过热）。数据为真实行情，非交易日回退最近交易日。',
    inputSchema: {
      refresh: z.boolean().optional().describe('true 时强制重新拉取行情（绕过 60 秒缓存），默认 false'),
    },
    annotations: { readOnlyHint: true, openWorldHint: true },
  },
  async ({ refresh }) => {
    try {
      const s = await apiGet('/market/state' + (refresh ? '/refresh' : ''));
      const t = s.temperature || {};
      const lines = [];
      lines.push(`# A 股市场状态（交易日 ${s.tradeDate || '-'} · ${s.session || '-'} · 更新 ${fmtTime(s.asOf || s.generatedAt)}）`);
      lines.push('');
      lines.push(`**情绪温度 ${t.value}°（${t.zone}）** — ${t.verdict || ''}`);
      lines.push('');
      if (s.summary) { lines.push(s.summary); lines.push(''); }
      lines.push('| 指标 | 数值 | 补充 | 数据性质 |');
      lines.push('| --- | --- | --- | --- |');
      for (const c of s.cells || []) {
        lines.push(`| ${c.label} | ${c.value ?? '—'} | ${c.sub || ''}${c.note ? '；' + c.note : ''} | ${c.kind || '-'} |`);
      }
      if (t.factors) {
        lines.push('');
        lines.push(`温度因子：涨跌广度 ${t.factors.breadth} / 封板 ${t.factors.seal} / 涨跌停比 ${t.factors.limit} / 指数 ${t.factors.index}`);
      }
      if (s.valuation) {
        const v = s.valuation;
        lines.push('');
        if (v.kind === 'gap') lines.push(`沪深300 估值：数据缺口（${v.note || '估值源不可用'}）`);
        else lines.push(`沪深300 估值：PE ${v.pe}（历史分位 ${v.pePercentile}%）· PB ${v.pb}（历史分位 ${v.pbPercentile}%）· ROE ${v.roe ?? '—'}% · 股息率 ${v.dividendYield ?? '—'}% · ${v.zone}（${v.source}）`);
      }
      lines.push('');
      lines.push('说明：real=真实抓取，inferred=由真实数据推断合成，gap=该源暂缺。');
      return ok(lines.join('\n'));
    } catch (e) { return fail(e); }
  },
);

// ── 2. 每日晨报（LLM） ──────────────────────────────────────────────
server.registerTool(
  'get_daily_brief',
  {
    title: '每日晨报',
    description: '获取近 24 小时资讯晨报：AI 生成的四段式综述（带 [n] 引用编号）+ 引用清单（标题/来源/链接）+ 分类要点。生成器可能为 LLM（阿里云百炼）或规则版降级，返回中会标明。',
    inputSchema: {
      refresh: z.boolean().optional().describe('true 时强制重新生成（绕过 10 分钟缓存），默认 false'),
      includeCitations: z.boolean().optional().describe('是否附引用清单与分类要点，默认 true'),
    },
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  async ({ refresh, includeCitations }) => {
    try {
      const b = await apiGet('/insights/daily-brief' + (refresh ? '?refresh=1' : ''));
      const lines = [];
      lines.push(`# 每日晨报（${b.window || '近 24 小时'} · 共 ${b.total ?? '-'} 条）`);
      lines.push(`生成方式：${b.generator === 'llm' ? `LLM（${b.model || '未知模型'}）` : '规则版降级'}${b.cached ? ' · 命中缓存' : ''}${b.llm?.latencyMs ? ` · 耗时 ${(b.llm.latencyMs / 1000).toFixed(1)}s` : ''}`);
      lines.push('');
      lines.push(b.narrative || '（暂无正文）');
      if (includeCitations !== false) {
        const cites = b.citations || [];
        if (cites.length) {
          lines.push('');
          lines.push('## 引用清单');
          for (const c of cites) {
            const n = c.n ?? c.index ?? c.ref ?? '';
            lines.push(`[${n}] ${c.title || c.text || ''}${c.source ? `（${c.source}${c.category ? ' · ' + c.category : ''}）` : ''}${c.url ? `\n   ${c.url}` : ''}`);
          }
        }
        const secs = b.sections || [];
        if (secs.length) {
          lines.push('');
          lines.push('## 分类要点');
          for (const s of secs) {
            lines.push(`### ${s.category}（${s.count} 条）`);
            lines.push(fmtNewsLines(s.points, 5));
          }
        }
      }
      return ok(lines.join('\n'));
    } catch (e) { return fail(e); }
  },
);

// ── 3. 资讯流 / 关键词检索 ───────────────────────────────────────────
server.registerTool(
  'list_news',
  {
    title: '实时资讯流（可按关键词过滤）',
    description: '读取已抓取的实时资讯（来自 14 个公开源：新浪财经/华尔街见闻/RSS 等）。可按分类、来源、关键词过滤，返回标题、来源、时间、摘要、链接。用于查最新消息或检索某个题材/公司的报道。',
    inputSchema: {
      limit: z.number().int().min(1).max(100).optional().describe('返回条数，1~100，默认 20'),
      category: z.string().optional().describe('分类过滤，如 科技 / 财经 / 宏观（可选）'),
      source: z.string().optional().describe('来源名称过滤，如 新浪财经（可选）'),
      keyword: z.string().optional().describe('关键词过滤（在标题/摘要中不区分大小写匹配，支持空格分隔多关键词任一命中）'),
    },
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  async ({ limit, category, source, keyword }) => {
    try {
      const lim = limit ?? 20;
      const q = new URLSearchParams({ limit: String(keyword ? Math.min(300, Math.max(lim * 8, 120)) : lim) });
      if (category) q.set('category', category);
      if (source) q.set('source', source);
      let list = await apiGet('/intel/feed?' + q.toString());
      if (!Array.isArray(list)) list = list.items || list.data || [];
      if (keyword) {
        const kws = keyword.toLowerCase().split(/\s+/).filter(Boolean);
        list = list.filter((n) => {
          const hay = `${n.title || ''} ${n.summary || ''} ${n.category || ''} ${n.tags || ''}`.toLowerCase();
          return kws.some((k) => hay.includes(k));
        });
      }
      list = list.slice(0, lim);
      if (!list.length) return ok(`没有匹配的资讯${keyword ? `（关键词：${keyword}）` : ''}。`);
      const lines = [`# 实时资讯（${list.length} 条${keyword ? ` · 关键词「${keyword}」` : ''}）`, ''];
      lines.push(fmtNewsLines(list, lim));
      return ok(lines.join('\n'));
    } catch (e) { return fail(e); }
  },
);

// ── 4. 题材热度榜 ────────────────────────────────────────────────────
server.registerTool(
  'get_topic_heat',
  {
    title: '题材热度榜',
    description: '获取题材热度排行：热度分（0~100）、命中条数、覆盖来源数、近 24h 新增、海外信源占比、趋势方向与最新代表资讯。',
    inputSchema: {
      limit: z.number().int().min(1).max(30).optional().describe('返回题材数量，1~30，默认 10'),
    },
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  async ({ limit }) => {
    try {
      const d = await apiGet('/insights/topic-heat');
      const topics = (d.topics || []).slice(0, limit ?? 10);
      if (!topics.length) return ok('暂无题材热度数据。');
      const lines = [`# 题材热度榜（统计窗口内共 ${d.total ?? '-'} 条资讯）`, ''];
      lines.push('| # | 题材 | 热度 | 命中 | 来源 | 近24h | 海外 | 趋势 |');
      lines.push('| --- | --- | --- | --- | --- | --- | --- | --- |');
      topics.forEach((t, i) => {
        lines.push(`| ${i + 1} | ${t.name} | ${t.heat} | ${t.count} | ${t.sources} | ${t.fresh} | ${t.overseas} | ${t.trend === 'up' ? '↑ 上升' : t.trend === 'down' ? '↓ 下降' : '→ 平稳'} |`);
      });
      lines.push('');
      lines.push('## 代表资讯');
      for (const t of topics) {
        const latest = (t.latest || [])[0];
        if (latest) lines.push(`- **${t.name}**：${latest.title}${latest.source ? `（${latest.source}）` : ''}`);
      }
      return ok(lines.join('\n'));
    } catch (e) { return fail(e); }
  },
);

// ── 5. 题材溯源研报 ──────────────────────────────────────────────────
server.registerTool(
  'get_topic_report',
  {
    title: '题材溯源研报',
    description: '针对指定题材生成带数字溯源的研报：命中总数/覆盖平台/持续天数/近 24h 新增等指标均带 [n] 引用编号，可核对到具体资讯；另含 7 天时间线、来源分桶、风险清单与完整引用列表。',
    inputSchema: {
      topic: z.string().min(1).describe('题材名称，例如「AI 与大模型」「核聚变」「人形机器人」；可先调 get_topic_heat 查看可选题材'),
    },
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  async ({ topic }) => {
    try {
      const r = await apiGet('/insights/report?topic=' + encodeURIComponent(topic));
      const lines = [];
      lines.push(`# 题材溯源研报：${r.topic}（${r.window || '近 30 天'} · 生成于 ${fmtTime(r.generatedAt)}）`);
      lines.push('');
      if (r.verdict) { lines.push(r.verdict); lines.push(''); }
      const sum = r.summary || {};
      if (Object.keys(sum).length) {
        lines.push('## 核心指标（带引用编号）');
        for (const [k, v] of Object.entries(sum)) {
          const refs = Array.isArray(v?.refs) && v.refs.length ? ` [${v.refs.join('][')}]` : '';
          lines.push(`- ${v?.label || k}：${v?.value ?? '—'}${refs}${v?.verified === false ? '（未验证）' : ''}`);
        }
        lines.push('');
      }
      if (r.factors && typeof r.factors === 'object') {
        lines.push('## 热度因子');
        for (const [k, v] of Object.entries(r.factors)) {
          lines.push(`- ${v?.label || k}：${v?.value ?? '—'}${Array.isArray(v?.refs) && v.refs.length ? ` [${v.refs.join('][')}]` : ''}`);
        }
        lines.push('');
      }
      if (Array.isArray(r.timeline) && r.timeline.length) {
        lines.push('## 7 天时间线');
        for (const d of r.timeline) lines.push(`- ${d.date}：${d.count} 条${d.headline ? ` — ${d.headline}` : ''}`);
        lines.push('');
      }
      if (Array.isArray(r.buckets) && r.buckets.length) {
        lines.push('## 来源分桶');
        for (const b of r.buckets) lines.push(`- ${b.bucket}：${b.count} 条`);
        lines.push('');
      }
      if (Array.isArray(r.risks) && r.risks.length) {
        lines.push('## 风险信号');
        for (const k of r.risks) lines.push(`- [${k.level || '-'}] ${k.title}`);
        lines.push('');
      }
      const refs = r.references || [];
      if (refs.length) {
        lines.push('## 引用列表');
        for (const ref of refs.slice(0, 40)) {
          lines.push(`[${ref.ref}] ${ref.title}${ref.source ? `（${ref.source}` : ''}${ref.publishedAt ? `${ref.source ? ' · ' : '（'}${fmtTime(ref.publishedAt)}` : ''}${ref.source || ref.publishedAt ? '）' : ''}${ref.dataKind ? ` · ${ref.dataKind}` : ''}${ref.url ? `\n   ${ref.url}` : ''}`);
        }
        if (refs.length > 40) lines.push(`… 其余 ${refs.length - 40} 条引用已省略`);
      }
      return ok(lines.join('\n'));
    } catch (e) { return fail(e); }
  },
);

// ── 6. 自定义信号命中 ────────────────────────────────────────────────
server.registerTool(
  'evaluate_signals',
  {
    title: '自定义信号命中',
    description: '评估用户配置的规则信号（AND 条件，指标含题材提及量/增速/海外领先时长/风险高发数/市场情绪温度/涨跌广度/封板率/上证涨跌），返回每个信号的命中题材、指标实测值、证据资讯与 7 日逐日命中回测。',
    inputSchema: {
      signal: z.string().optional().describe('只看名称包含该关键词的信号（可选）'),
    },
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  async ({ signal }) => {
    try {
      const d = await apiGet('/signals/evaluate');
      let sigs = d.signals || [];
      if (signal) sigs = sigs.filter((s) => (s.name || '').includes(signal));
      const lines = [`# 自定义信号命中（评估于 ${fmtTime(d.evaluatedAt || d.now)} · 资讯样本 ${d.newsCount ?? '-'} 条）`, ''];
      if (d.summary) {
        const sm = d.summary;
        lines.push(`总览：${typeof sm === 'string' ? sm : `启用信号 ${sm.enabled ?? sm.total ?? '-'} 个，命中 ${sm.hitTopics ?? sm.hits ?? '-'} 个题材次`}`);
        lines.push('');
      }
      if (!sigs.length) return ok(lines.join('\n') + (signal ? `没有匹配「${signal}」的信号。` : '当前没有信号。'));
      for (const s of sigs) {
        lines.push(`## ${s.name}${s.enabled === false ? '（已停用）' : ''}`);
        if (s.text) lines.push(`条件：${s.text}`);
        const hits = s.hits || [];
        if (!hits.length) {
          lines.push('当前无命中题材。');
        } else {
          lines.push(`命中 ${hits.length} 个题材：`);
          for (const h of hits) {
            const vals = Object.entries(h.values || {}).map(([k, v]) => `${k}=${v}`).join(', ');
            lines.push(`- **${h.topic}**：${vals}`);
            const top = h.topNews || h.evidence || [];
            if (top.length) lines.push(`  证据：${top.slice(0, 2).map((n) => `${n.title}${n.url ? ` <${n.url}>` : ''}`).join('；')}`);
          }
        }
        const bt = s.backtest;
        if (Array.isArray(bt)) {
          lines.push(`7 日回测：${bt.map((b) => `${b.date || b.day} ${b.hit ? '✓' : '✗'}`).join('  ')}`);
        } else if (bt && Array.isArray(bt.days)) {
          lines.push(`7 日回测：${bt.days.map((b) => `${b.date || b.day} ${b.hit ? '✓' : '✗'}`).join('  ')}`);
        }
        lines.push('');
      }
      return ok(lines.join('\n'));
    } catch (e) { return fail(e); }
  },
);

// ── 7. 风险雷达 ──────────────────────────────────────────────────────
server.registerTool(
  'get_risk_radar',
  {
    title: '风险雷达',
    description: '按风险等级（高/中/低）列出识别到的风险资讯及命中的风险信号类型。',
    inputSchema: {
      perLevel: z.number().int().min(1).max(20).optional().describe('每个风险等级最多返回条数，默认 5'),
    },
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  async ({ perLevel }) => {
    try {
      const d = await apiGet('/insights/risk-radar');
      const levels = d.levels || [];
      const lines = ['# 风险雷达', ''];
      for (const lv of levels) {
        lines.push(`## ${lv.level}风险（${lv.count} 条）`);
        const items = (lv.items || []).slice(0, perLevel ?? 5);
        for (const it of items) {
          lines.push(`- ${it.title}${it.source ? `（${it.source}）` : ''}${it.signal ? ` · ${it.signal}` : ''}${it.publishedAt ? ` · ${fmtTime(it.publishedAt)}` : ''}`);
        }
        if (!items.length) lines.push('（无）');
        lines.push('');
      }
      return ok(lines.join('\n'));
    } catch (e) { return fail(e); }
  },
);

// ── 8. 总览 ──────────────────────────────────────────────────────────
server.registerTool(
  'get_overview',
  {
    title: '资讯总览',
    description: '工作台总览指标：资讯总量、当前最热题材、高风险条数、突增因子、持续最久事件线、分歧最大题材。',
    inputSchema: {},
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  async () => {
    try {
      const o = await apiGet('/insights/overview');
      const lines = ['# 资讯总览', ''];
      lines.push(`- 资讯总量：${o.totalNews ?? '—'}`);
      lines.push(`- 最热题材：${o.hotTopic ?? '—'}`);
      lines.push(`- 高风险条数：${o.riskHigh ?? '—'}`);
      lines.push(`- 突增因子：${o.surgeFactor ?? '—'}`);
      lines.push(`- 持续最久事件线：${o.longestThread ?? '—'}`);
      lines.push(`- 分歧最大题材：${o.divergentTopic ?? '—'}`);
      return ok(lines.join('\n'));
    } catch (e) { return fail(e); }
  },
);

// ── 9. 资讯源状态 ────────────────────────────────────────────────────
server.registerTool(
  'list_sources',
  {
    title: '资讯源列表',
    description: '列出已配置的资讯源及其启用状态（新浪财经、华尔街见闻、RSS/Atom、公开热榜直连源等）。',
    inputSchema: {},
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  async () => {
    try {
      const list = await apiGet('/intel/sources');
      const arr = Array.isArray(list) ? list : (list.sources || []);
      const lines = [`# 资讯源（${arr.length} 个）`, '', '| 名称 | 区域 | 类型 | 状态 |', '| --- | --- | --- | --- |'];
      for (const s of arr) lines.push(`| ${s.name} | ${s.region || '-'} | ${s.kind || '-'} | ${s.enabled ? '启用' : '停用'} |`);
      try {
        const rh = await apiGet('/intel/rsshub');
        lines.push('');
        lines.push(rh.configured ? `RSSHub 已配置：${rh.base}（预置路由 ${rh.routes?.length || 0} 个已启用）` : `RSSHub 未配置（${rh.hint || '设置 RSSHUB_BASE 后启用'}）`);
      } catch { /* 旧版后端无此接口时忽略 */ }
      return ok(lines.join('\n'));
    } catch (e) { return fail(e); }
  },
);

async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
  // 注意：stdio 传输下 stdout 只能输出协议消息，日志一律写 stderr
  console.error(`[review-workbench-mcp] ready · API=${API_BASE}`);
}

main().catch((e) => {
  console.error('[review-workbench-mcp] fatal:', e);
  process.exit(1);
});
