import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { NewsFeed } from '../../entities';
import {
  TOPIC_DICT, BUCKET_RULES, matchTopic, matchBucket, matchRisk, matchAction, isOverseas, hitWord,
} from './dictionary';
import { getLlmConfig, chatCompletion, sanitizeLlmNarrative } from './llm';

const BRIEF_SYSTEM_PROMPT = `你是一名严谨的中文财经晨报编辑，为 A 股盘前准备简报。必须遵守：
1. 只能使用用户提供的「统计概览」和「可引用材料」中的信息，不得编造任何数字、事件、公司或来源。
2. 每条事实性陈述句末用 [n] 标注出处，n 只能取材料中出现的编号；没有材料支撑的判断只能写成"需关注 / 待验证"类提示，且不要标引用编号。
3. 输出纯文本中文正文，不要标题、不要 Markdown 符号（不要 # 或 **）、不要列表符号、不要输出思考过程。
4. 正文分 4 段，段落之间空一行，总字数 350~550 字：第一段隔夜外盘与海外映射；第二段近 24 小时最密集的核心主题；第三段风险与负面信号；第四段开盘关注与操作提示（注明不构成投资建议）。
5. 语言简洁、客观，不堆砌形容词。`;

const TOPIC_AI_SYSTEM_PROMPT = `你是一名严谨的中文投研分析师，正在为一个题材的热度数据撰写「综合研判」。必须遵守：
1. 只能使用用户提供的「核验数据」与「可引用材料」，不得编造任何数字、事件、公司或来源。
2. 每条事实性陈述句末用 [n] 标注出处，n 只能取材料中出现的编号；推断性判断不要标编号，并写明"推断"或"待验证"。
3. 输出纯文本中文正文，不要标题、不要 Markdown 符号（不要 # 或 **）、不要列表符号、不要输出思考过程。
4. 正文分 3 段，段落之间空一行，总字数 180~300 字：第一段说明当前热度状态与驱动事件；第二段说明持续性与市场含义（区分事实与推断）；第三段给出需跟踪的验证点与风险，结尾注明"不构成投资建议"。
5. 语言客观克制，不堆砌形容词。`;

const RISK_AI_SYSTEM_PROMPT = `你是一名严谨的中文风控分析师，正在为当日资讯风险雷达撰写「风险解读」。必须遵守：
1. 只能使用用户提供的「风险统计」与「可引用材料」，不得编造任何数字、事件、公司或来源。
2. 每条事实性陈述句末用 [n] 标注出处，n 只能取材料中出现的编号；没有材料支撑的判断写成"需关注 / 待验证"且不标编号。
3. 输出纯文本中文正文，不要标题、不要 Markdown 符号（不要 # 或 **）、不要列表符号、不要输出思考过程。
4. 正文分 3 段，段落之间空一行，总字数 160~280 字：第一段概述整体风险面（高/中/低数量与集中方向）；第二段聚焦最需关注的高风险信号及可能影响（引用 [n]）；第三段给出应对与跟踪提示，结尾注明"不构成投资建议"。
5. 语言简洁、客观，不制造恐慌。`;

type Row = {
  id: number; title: string; url: string; source: string;
  publishedAt: string; summary: string; category: string; dataKind: string;
};

function day(iso?: string): string {
  return (iso || '').slice(0, 10) || 'unknown';
}
function hoursAgo(iso?: string): number {
  if (!iso) return 999;
  return (Date.now() - new Date(iso).getTime()) / 3600000;
}
function clamp(n: number, min = 0, max = 100) { return Math.max(min, Math.min(max, n)); }

/** 轻量分词：连续英数串 + 中文 bigram，用于事件簇的标题相似度（无外部依赖） */
function tokenize(title: string): string[] {
  const t = (title || '').toLowerCase();
  const set = new Set<string>();
  // 纯数字 token（2026/120/q3 等）不参与相似度，避免基金季报类噪音聚成簇
  for (const w of (t.match(/[a-z0-9]+/g) || [])) {
    if (w.length >= 2 && !/^\d+$/.test(w) && !/^q[1-4]$/.test(w)) set.add(w);
  }
  for (const seg of (t.match(/[\u4e00-\u9fa5]+/g) || [])) {
    for (let i = 0; i + 1 < seg.length; i++) set.add(seg.slice(i, i + 2));
  }
  return [...set];
}

/** 是否 RSS 噪音（基金季报、电商促销/礼品导购等模板化外链，无实质事件） */
function isFeedNoise(title: string): boolean {
  const t = title || '';
  if (/commentary|quarterly update|fund.*q[1-4]\s*20\d\d/i.test(t)) return true;
  if (/promo codes?|best gifts?|best deals?|\d+%\s*off|gift guide|shopping|buyer.s guide/i.test(t)) return true;
  return false;
}

/** 并查集：连通分量合并，簇数由数据决定而非预设 K */
class UnionFind {
  private p: number[];
  constructor(n: number) { this.p = Array.from({ length: n }, (_, i) => i); }
  find(x: number): number { return this.p[x] === x ? x : (this.p[x] = this.find(this.p[x])); }
  union(a: number, b: number) {
    const ra = this.find(a), rb = this.find(b);
    if (ra !== rb) this.p[ra] = rb;
  }
}

@Injectable()
export class InsightsService {
  constructor(
    @InjectRepository(NewsFeed) private feed: Repository<NewsFeed>,
  ) {}

  private async rows(limit = 1000): Promise<Row[]> {
    const all = await this.feed.find({ order: { publishedAt: 'DESC' }, take: limit });
    // 过滤异常旧数据（如 RSS 源误带的 2018 年旧闻），只保留近 30 天，避免污染跨日因子与领先滞后计算
    const cutoff = Date.now() - 30 * 24 * 3600000;
    return all.filter(n => {
      const t = new Date(n.publishedAt).getTime();
      return isFinite(t) && t >= cutoff;
    }).map(n => ({
      id: n.id, title: n.title, url: n.url, source: n.source,
      publishedAt: n.publishedAt, summary: n.summary, category: n.category,
      dataKind: n.dataKind || 'real',
    }));
  }

  // ============ L1 聚合 ============

  /** 题材热度榜 v2：四因子 + 动态权重（借鉴 market-signal-radar）
   *  - 覆盖度 coverage：命中资讯条数（对数归一）
   *  - 爆发速度 burst：近 24h 命中条数占比（对数归一）
   *  - 持续时长 persistence：命中横跨的天数（对数归一）
   *  - 媒体覆盖 breadth：命中来源数（对数归一）
   *  窗口内对数归一到 0~100；某因子若全体题材取值相同（标准差≈0，退化成常数），
   *  则视为无区分度，权重自动让渡给其他方差更大的因子。 */
  async topicHeat() {
    const list = await this.rows();
    const lnorm = (v: number, cap: number) => Math.log1p(Math.max(0, v)) / Math.log1p(cap) * 100;

    const raw = TOPIC_DICT.map(d => {
      const hits = list.filter(n => matchTopic(n.title).includes(d.name));
      const sources = new Set(hits.map(n => n.source).filter(Boolean));
      const fresh = hits.filter(n => hoursAgo(n.publishedAt) <= 24);
      const days = new Set(hits.map(n => day(n.publishedAt)).filter(x => x !== 'unknown'));
      return {
        def: d, hits, sources, fresh, days,
        overseas: hits.filter(n => isOverseas(n.source)).length,
        f: {
          coverage: lnorm(hits.length, 60),
          burst: lnorm(fresh.length, 25),
          persistence: lnorm(days.size, 10),
          breadth: lnorm(sources.size, 12),
        },
      };
    });

    // 动态权重：因子标准差越大越有区分度，权重越高；常数因子权重趋零
    const keys = ['coverage', 'burst', 'persistence', 'breadth'] as const;
    const std: Record<string, number> = {};
    for (const k of keys) {
      const xs = raw.map(r => r.f[k]);
      const mean = xs.reduce((a, b) => a + b, 0) / (xs.length || 1);
      std[k] = Math.sqrt(xs.reduce((a, b) => a + (b - mean) ** 2, 0) / (xs.length || 1));
    }
    let wsum = 0;
    const weights: Record<string, number> = {};
    for (const k of keys) { weights[k] = std[k] + 0.01; wsum += weights[k]; }
    for (const k of keys) weights[k] = Math.round(weights[k] / wsum * 100);

    const stats = raw.map(r => {
      const heat = Math.round(clamp(
        keys.reduce((acc, k) => acc + (r.f[k] * weights[k]) / 100, 0), 0, 100,
      ));
      return {
        name: r.def.name, color: r.def.color, heat, count: r.hits.length,
        sources: r.sources.size, fresh: r.fresh.length, overseas: r.overseas,
        trend: r.fresh.length >= 3 ? 'up' : r.fresh.length === 0 ? 'flat' : 'steady',
        factors: {
          coverage: Math.round(clamp(r.f.coverage)), burst: Math.round(clamp(r.f.burst)),
          persistence: Math.round(clamp(r.f.persistence)), breadth: Math.round(clamp(r.f.breadth)),
        },
        latest: r.hits.slice(0, 3).map(n => ({ id: n.id, title: n.title, source: n.source, url: n.url })),
      };
    }).sort((a, b) => b.heat - a.heat);
    return {
      total: list.length, topics: stats, weights,
      model: '四因子·动态权重', generatedAt: new Date().toISOString(),
    };
  }

  /** 风险雷达：按高/中/低聚合负面信号，含证据资讯 */
  async riskRadar() {
    const list = await this.rows();
    const groups: Record<string, any[]> = { 高: [], 中: [], 低: [] };
    for (const n of list) {
      const r = matchRisk(n.title);
      if (r) groups[r.level].push({
        id: n.id, title: n.title, source: n.source, url: n.url,
        publishedAt: n.publishedAt, signal: r.title,
      });
    }
    return {
      levels: [
        { level: '高', color: '#d5343c', count: groups['高'].length, items: groups['高'].slice(0, 8) },
        { level: '中', color: '#c8871a', count: groups['中'].length, items: groups['中'].slice(0, 8) },
        { level: '低', color: '#9aa2b1', count: groups['低'].length, items: groups['低'].slice(0, 8) },
      ],
      generatedAt: new Date().toISOString(),
    };
  }

  /** 平台分歧：同一题材国内/海外报道量与口径差异 */
  async platformDiff() {
    const list = await this.rows();
    const topics = TOPIC_DICT.map(d => {
      const hits = list.filter(n => matchTopic(n.title).includes(d.name));
      const domestic = hits.filter(n => !isOverseas(n.source)).length;
      const overseas = hits.filter(n => isOverseas(n.source)).length;
      const total = domestic + overseas;
      const overseasPct = total ? Math.round(overseas / total * 100) : 0;
      // 海外占比明显偏离 50% 视为存在口径差
      const divergence = Math.abs(overseasPct - 50);
      return {
        name: d.name, color: d.color, total, domestic, overseas, overseasPct,
        avg: overseasPct, divergence,
        tag: divergence >= 30 ? (overseasPct > 50 ? '海外主导' : '国内主导')
          : divergence >= 15 ? '轻微偏向' : '口径一致',
        domesticSample: hits.find(n => !isOverseas(n.source))?.title || '',
        overseasSample: hits.find(n => isOverseas(n.source))?.title || '',
      };
    }).filter(x => x.total > 0).sort((a, b) => b.divergence - a.divergence);
    return { topics, generatedAt: new Date().toISOString() };
  }

  // ============ L2 关联 ============

  /** 归因证据链：五档归因每档挂真实资讯 */
  async attributionEvidence(date?: string) {
    const list = await this.rows();
    const buckets = BUCKET_RULES.map(r => {
      const hits = list.filter(n => matchBucket(n.title).includes(r.bucket));
      return {
        bucket: r.bucket, color: r.color, logic: r.logic,
        count: hits.length,
        evidence: hits.slice(0, 5).map(n => ({
          id: n.id, title: n.title, source: n.source,
          url: n.url, publishedAt: n.publishedAt,
        })),
      };
    });
    return { date: date || 'latest', buckets, generatedAt: new Date().toISOString() };
  }

  /** 晨报缓存：LLM 版缓存 10 分钟，规则降级版缓存 60 秒，避免每次打开都调用模型 */
  private briefCache: { at: number; data: any } | null = null;

  /** 盘前简报 v3：LLM 晨报（阿里云百炼 OpenAI 兼容接口）+ 独立引用清单
   *  引用清单由检索层独立产出、与晨报并排展示，不依赖 LLM 自觉加引用；
   *  LLM 正文输出后校验 [n] 编号，剔除引用清单里不存在的编号，避免"编造出处"；
   *  未配置凭证 / 调用失败 / 返回空正文时自动降级为规则版，主流程不受影响。 */
  async dailyBrief(refresh = false) {
    const ttl = this.briefCache?.data?.generator === 'llm' ? 10 * 60 * 1000 : 60 * 1000;
    if (!refresh && this.briefCache && Date.now() - this.briefCache.at < ttl) {
      return { ...this.briefCache.data, cached: true };
    }

    const list = await this.rows();
    const fresh = list.filter(n => hoursAgo(n.publishedAt) <= 24);
    const groups: Record<string, Row[]> = {};
    for (const n of fresh) {
      const c = n.category || '综合';
      (groups[c] ||= []).push(n);
    }
    const sections = Object.entries(groups).map(([category, items]) => ({
      category,
      count: items.length,
      points: items.slice(0, 6).map(n => ({
        id: n.id, text: n.title, source: n.source, url: n.url, time: n.publishedAt,
      })),
    })).sort((a, b) => b.count - a.count);

    // 引用清单：检索层独立产出，按分类取最新条，编号供晨报引用
    const citations: { ref: number; title: string; source: string; url: string; category: string }[] = [];
    let ref = 1;
    for (const s of sections) {
      for (const p of s.points.slice(0, 2)) {
        citations.push({ ref: ref++, title: p.text, source: p.source, url: p.url, category: s.category });
      }
    }

    // ---- 规则版正文（无 LLM 或 LLM 失败时的降级稿） ----
    const top = sections.slice(0, 3);
    const hotTopic = top[0]?.category || '综合';
    const parts: string[] = [];
    parts.push(`过去 24 小时，工作台共捕捉到 ${fresh.length} 条资讯，覆盖 ${Object.keys(groups).length} 类主题。`);
    if (top.length) {
      parts.push(`其中「${top.map(s => `${s.category}（${s.count} 条）`).join('、')}」最为密集，市场注意力集中在「${hotTopic}」方向。`);
    }
    const overseasCount = fresh.filter(n => isOverseas(n.source)).length;
    if (overseasCount) {
      parts.push(`海外信源贡献 ${overseasCount} 条（占 ${Math.round(overseasCount / fresh.length * 100)}%），需留意隔夜外盘对开盘定价的映射。`);
    }
    const risks = fresh.filter(n => matchRisk(n.title));
    const highRisks = risks.filter(n => matchRisk(n.title)?.level === '高').length;
    if (risks.length) {
      parts.push(`风险端出现 ${risks.length} 条负面信号，其中 ${highRisks} 条为高等级，建议盘前优先核查。`);
    }
    const lead = top[0]?.points?.[0];
    if (lead) {
      parts.push(`开盘前建议先看：${lead.text}（${lead.source}，见引用 [1]）。`);
    }
    const ruleNarrative = parts.join('');

    const base = { window: '近 24 小时', total: fresh.length, sections, citations };
    const cfg = getLlmConfig();

    if (!cfg) {
      const data = {
        ...base, narrative: ruleNarrative, generator: 'rule', llmReady: false, model: null, llm: null,
        generatedAt: new Date().toISOString(),
      };
      this.briefCache = { at: Date.now(), data };
      return data;
    }

    // ---- LLM 版正文 ----
    try {
      const material = citations
        .map(c => `[${c.ref}] ${c.title}（来源：${c.source}，分类：${c.category}）`)
        .join('\n');
      const overview = `近 24 小时共 ${fresh.length} 条资讯，覆盖 ${Object.keys(groups).length} 类主题；分类分布：${sections.slice(0, 6).map(s => `${s.category} ${s.count} 条`).join('、')}；海外信源 ${overseasCount} 条；风险信号 ${risks.length} 条（其中高风险 ${highRisks} 条）。`;
      const res = await chatCompletion(cfg, [
        { role: 'system', content: BRIEF_SYSTEM_PROMPT },
        {
          role: 'user',
          content: `【统计概览】\n${overview}\n\n【可引用材料】（编号即出处，正文只能引用以下编号）\n${material}\n\n请按系统要求写出晨报正文。`,
        },
      ], { temperature: 0.3, maxTokens: 1800, timeoutMs: 45000 });

      const validRefs = new Set(citations.map(c => c.ref));
      const narrative = sanitizeLlmNarrative(res.content, validRefs);
      if (!narrative) throw new Error('LLM 正文清洗后为空');

      const data = {
        ...base, narrative, generator: 'llm', llmReady: true, model: res.model,
        llm: { model: res.model, latencyMs: res.latencyMs, usage: res.usage },
        generatedAt: new Date().toISOString(),
      };
      this.briefCache = { at: Date.now(), data };
      return data;
    } catch (e: any) {
      const data = {
        ...base, narrative: ruleNarrative, generator: 'rule', llmReady: true, model: cfg.model,
        llm: { model: cfg.model, fallbackReason: String(e?.message || e).slice(0, 200) },
        generatedAt: new Date().toISOString(),
      };
      this.briefCache = { at: Date.now(), data };
      return data;
    }
  }

  /** 题材溯源：给定题材名返回全部命中资讯 */
  async topicEvidence(topic: string) {
    const list = await this.rows();
    const def = TOPIC_DICT.find(d => d.name === topic);
    const hits = list.filter(n => matchTopic(n.title).includes(topic));
    return {
      topic, color: def?.color || '#9aa2b1', count: hits.length,
      items: hits.slice(0, 30).map(n => ({
        id: n.id, title: n.title, source: n.source, url: n.url,
        publishedAt: n.publishedAt, summary: n.summary,
      })),
      generatedAt: new Date().toISOString(),
    };
  }

  // ============ L3 挖掘 ============

  /** 资讯因子突变：按天统计关键词频次，算最近一天环比 */
  async newsFactors() {
    const list = await this.rows();
    const dates = [...new Set(list.map(n => day(n.publishedAt)))].filter(d => d !== 'unknown').sort();
    const recent = dates[dates.length - 1];
    const prev = dates[dates.length - 2];
    const countOn = (d: string, words: string[]) =>
      list.filter(n => day(n.publishedAt) === d && words.some(w => hitWord(n.title, w))).length;

    const factors = TOPIC_DICT.map(d => {
      const today = countOn(recent, d.words);
      const before = prev ? countOn(prev, d.words) : 0;
      const delta = before === 0 ? (today > 0 ? 100 : 0) : Math.round((today - before) / before * 100);
      return {
        name: d.name, color: d.color, today, before, delta,
        signal: delta >= 50 ? '骤增' : delta <= -50 && before > 0 ? '退潮' : '平稳',
        strength: clamp(today * 8 + Math.max(delta, 0) * 0.3),
        recentDate: recent, prevDate: prev || '',
      };
    }).filter(x => x.today + x.before > 0).sort((a, b) => b.strength - a.strength);
    return { dates, recent, prev, factors, generatedAt: new Date().toISOString() };
  }

  /** 事件演化线索：按题材跨日出现天数，构造叙事链 */
  async eventThreads() {
    const list = await this.rows();
    const threads = TOPIC_DICT.map(d => {
      const hits = list.filter(n => matchTopic(n.title).includes(d.name));
      const byDay: Record<string, number> = {};
      for (const n of hits) {
        const dt = day(n.publishedAt);
        byDay[dt] = (byDay[dt] || 0) + 1;
      }
      const days = Object.entries(byDay).sort((a, b) => a[0].localeCompare(b[0]));
      const span = days.length;
      return {
        name: d.name, color: d.color, span, total: hits.length,
        timeline: days.map(([dt, cnt], i) => ({
          date: dt, count: cnt,
          stage: i === 0 ? '首次出现' : i === days.length - 1 ? '最新进展' : '持续发酵',
          headline: hits.find(n => day(n.publishedAt) === dt)?.title || '',
        })),
      };
    }).filter(x => x.total > 0 && x.span >= 2).sort((a, b) => b.span - a.span || b.total - a.total);
    return { threads, generatedAt: new Date().toISOString() };
  }

  /** 无 K 值事件聚类 v2（借鉴 market-signal-radar）
   *  步骤：标题分词 → 倒排索引召回候选对 → token Jaccard 建边 → 并查集连通合并。
   *  簇数由数据决定，能发现词库外的新兴事件；每簇产出主体/动作/影响标的/跨日时间线。
   *  相似度阈值过高时可能无簇，此时降级到关键词事件链 eventThreads()。 */
  async eventCluster() {
    const rawList = await this.rows();
    const list = rawList.filter(n => !isFeedNoise(n.title)); // 过滤基金季报等 RSS 噪音
    const SIM_THRESHOLD = 0.34; // Jaccard 阈值，事件级报道比去重更宽松
    const MIN_CLUSTER = 2;

    const toks = list.map(n => tokenize(n.title));
    // 倒排索引：token -> 文档下标，只为共享 token 的文档对计算相似度，避免 O(n²)
    const inv = new Map<string, number[]>();
    toks.forEach((ts, i) => ts.forEach(t => {
      const arr = inv.get(t) || [];
      arr.push(i); inv.set(t, arr);
    }));

    const uf = new UnionFind(list.length);
    const seen = new Set<string>();
    for (const idxs of inv.values()) {
      if (idxs.length < 2 || idxs.length > 80) continue; // 跳过过于常见的通用词
      for (let a = 0; a < idxs.length; a++) {
        for (let b = a + 1; b < idxs.length; b++) {
          const i = idxs[a], j = idxs[b];
          const key = i < j ? `${i}-${j}` : `${j}-${i}`;
          if (seen.has(key)) continue;
          seen.add(key);
          const sa = new Set(toks[i]), sb = new Set(toks[j]);
          let inter = 0;
          for (const t of sa) if (sb.has(t)) inter++;
          const jac = inter / (sa.size + sb.size - inter || 1);
          if (jac >= SIM_THRESHOLD) uf.union(i, j);
        }
      }
    }

    // 按根聚合
    const groups = new Map<number, number[]>();
    for (let i = 0; i < list.length; i++) {
      const r = uf.find(i);
      const g = groups.get(r) || [];
      g.push(i); groups.set(r, g);
    }

    const clusters = [...groups.values()]
      .filter(g => g.length >= MIN_CLUSTER)
      .map(g => {
        const items = g.map(i => list[i]);
        // 结构化摘要：主体=题材命中(降级取高频 token)，动作=动作词，影响标的=命中题材
        const topicCount: Record<string, number> = {};
        const tokenCount: Record<string, number> = {};
        const actions: Record<string, number> = {};
        const byDay: Record<string, number> = {};
        for (const n of items) {
          for (const t of matchTopic(n.title)) topicCount[t] = (topicCount[t] || 0) + 1;
          for (const a of matchAction(n.title)) actions[a] = (actions[a] || 0) + 1;
          for (const t of tokenize(n.title)) tokenCount[t] = (tokenCount[t] || 0) + 1;
          const d = day(n.publishedAt);
          byDay[d] = (byDay[d] || 0) + 1;
        }
        const targets = Object.entries(topicCount).sort((a, b) => b[1] - a[1]).map(x => x[0]);
        const topTokens = Object.entries(tokenCount)
          .filter(([t]) => !/^\d+$/.test(t)) // 主体/关键词跳过纯数字
          .sort((a, b) => b[1] - a[1]).map(x => x[0]);
        // 主体优先级：题材名 > 中文词(≥2字) > 英文词 > 兜底
        const zhTokens = topTokens.filter(t => /[\u4e00-\u9fa5]/.test(t));
        const subject = targets[0] || zhTokens[0] || topTokens[0] || '未命名事件';
        const verbs = Object.entries(actions).sort((a, b) => b[1] - a[1]).slice(0, 3).map(x => x[0]);
        const timeline = Object.entries(byDay).sort((a, b) => a[0].localeCompare(b[0])).map(([dt, cnt], i, arr) => ({
          date: dt, count: cnt,
          stage: i === 0 ? '首次出现' : i === arr.length - 1 ? '最新进展' : '持续发酵',
          headline: items.find(n => day(n.publishedAt) === dt)?.title || '',
        }));
        const sorted = items.slice().sort((a, b) => (b.publishedAt || '').localeCompare(a.publishedAt || ''));
        return {
          subject, verbs, targets, topTokens, size: g.length, span: timeline.length,
          keywords: topTokens,
          heat: Math.round(clamp(g.length * 8 + timeline.length * 6)),
          timeline,
          evidence: sorted.slice(0, 5).map(n => ({ id: n.id, title: n.title, source: n.source, url: n.url, publishedAt: n.publishedAt })),
        };
      })
      .sort((a, b) => b.size - a.size || b.span - a.span)
      .slice(0, 12);

    const degraded = clusters.length === 0;
    const fallback = degraded ? await this.eventThreads() : null;
    return {
      mode: degraded ? 'keyword-fallback' : 'kless-cluster',
      threshold: SIM_THRESHOLD, total: list.length, clusters,
      fallbackThreads: fallback?.threads || [], generatedAt: new Date().toISOString(),
    };
  }

  /** 跨日领先滞后：海外源最早命中时间 vs 国内源，看谁先说话 */
  async leadLag() {
    const list = await this.rows();
    const rows = TOPIC_DICT.map(d => {
      const hits = list.filter(n => matchTopic(n.title).includes(d.name));
      const overseas = hits.filter(n => isOverseas(n.source)).sort((a, b) => (a.publishedAt || '').localeCompare(b.publishedAt || ''));
      const domestic = hits.filter(n => !isOverseas(n.source)).sort((a, b) => (a.publishedAt || '').localeCompare(b.publishedAt || ''));
      if (!overseas.length || !domestic.length) return null;
      const o = overseas[0], dm = domestic[0];
      const diffH = Math.round((new Date(dm.publishedAt).getTime() - new Date(o.publishedAt).getTime()) / 3600000);
      return {
        name: d.name, color: d.color,
        overseasFirst: o.publishedAt, domesticFirst: dm.publishedAt,
        lagHours: diffH,
        verdict: diffH > 6 ? '海外领先' : diffH < -6 ? '国内领先' : '几乎同步',
        overseasTitle: o.title, domesticTitle: dm.title,
      };
    }).filter(Boolean);
    return { rows, generatedAt: new Date().toISOString() };
  }

  /** 数字溯源研报（第四批）：把某题材的所有结论聚合成一份可导出报告，
   *  每个数字结论都绑定支撑它的原始资讯引用（来源/URL/时间/三态），
   *  无证据支撑的数字标 unverified，杜绝"编造数字"。借鉴 Vibe-Research 的可溯源原则。 */
  async report(topic: string) {
    const def = TOPIC_DICT.find(d => d.name === topic) || TOPIC_DICT[0];
    const name = def.name;
    const list = await this.rows();
    const hits = list.filter(n => matchTopic(n.title).includes(name));

    // 引用清单：研报中每个数字都指向这里的 [n]，由检索层独立产出
    const refs: { ref: number; title: string; source: string; url: string; publishedAt: string; dataKind: string }[] = [];
    const refIndex = new Map<number, number>(); // newsId -> ref
    const addRef = (n: Row) => {
      if (refIndex.has(n.id)) return refIndex.get(n.id)!;
      const ref = refs.length + 1;
      refs.push({ ref, title: n.title, source: n.source, url: n.url, publishedAt: n.publishedAt, dataKind: n.dataKind });
      refIndex.set(n.id, ref);
      return ref;
    };
    // 数字结论：value + 支撑证据的 ref 列表；无证据则 unverified
    const claim = (value: string | number, label: string, evidence: Row[]) => ({
      value, label, verified: evidence.length > 0,
      refs: evidence.slice(0, 5).map(addRef),
    });

    const sources = new Set(hits.map(n => n.source).filter(Boolean));
    const fresh = hits.filter(n => hoursAgo(n.publishedAt) <= 24);
    const days = new Set(hits.map(n => day(n.publishedAt)).filter(d => d !== 'unknown'));
    const overseas = hits.filter(n => isOverseas(n.source));

    // 事件时间线（跨日）
    const byDay: Record<string, Row[]> = {};
    for (const n of hits) { const d = day(n.publishedAt); (byDay[d] ||= []).push(n); }
    const timeline = Object.entries(byDay).sort((a, b) => a[0].localeCompare(b[0])).map(([dt, items]) => ({
      date: dt, count: items.length,
      headline: items[0].title, ref: addRef(items[0]),
    }));

    // 归因证据（该题材命中的五档归因）
    const buckets = BUCKET_RULES.map(r => {
      const ev = hits.filter(n => matchBucket(n.title).includes(r.bucket));
      return { bucket: r.bucket, color: r.color, count: ev.length, refs: ev.slice(0, 3).map(addRef) };
    }).filter(b => b.count > 0);

    // 风险信号
    const riskRows = hits.filter(n => matchRisk(n.title));
    const risks = riskRows.map(n => ({
      level: matchRisk(n.title)?.level, title: n.title, ref: addRef(n),
    }));

    // 四因子（复用 topicHeat 口径）
    const factors = {
      coverage: claim(hits.length, '覆盖资讯条数', hits),
      burst: claim(fresh.length, '近 24h 新增', fresh),
      persistence: claim(days.size, '持续发酵天数', hits),
      breadth: claim(sources.size, '覆盖平台数', hits),
      overseasShare: claim(hits.length ? Math.round(overseas.length / hits.length * 100) + '%' : '—', '海外信源占比', overseas),
    };

    // 结论段落：每个数字用 [n] 显式指向引用，数字来自 claim.value
    const verdictParts: string[] = [];
    verdictParts.push(`「${name}」近 30 天共命中 ${hits.length} 条真实资讯（引用 [${factors.coverage.refs.slice(0, 1)}]），覆盖 ${sources.size} 个平台，横跨 ${days.size} 天。`);
    if (fresh.length) verdictParts.push(`近 24 小时新增 ${fresh.length} 条，热度处于${fresh.length >= 5 ? '高位' : '温和'}区间。`);
    if (overseas.length) verdictParts.push(`海外信源 ${overseas.length} 条（占比 ${factors.overseasShare.value}），需关注外盘映射。`);
    if (risks.length) verdictParts.push(`识别到 ${risks.length} 条风险信号，其中高风险 ${risks.filter(r => r.level === '高').length} 条。`);
    if (!hits.length) verdictParts.push('当前窗口内无命中资讯，本报告结论均为 unverified（无证据支撑），请勿作为决策依据。');

    return {
      topic: name, color: def.color, generatedAt: new Date().toISOString(),
      window: '近 30 天', dataKindNote: 'real=真实抓取 / demo=演示种子 / inferred=推断结论',
      summary: {
        total: claim(hits.length, '命中资讯总数', hits),
        sources: claim(sources.size, '覆盖平台数', hits),
        days: claim(days.size, '持续天数', hits),
        fresh: claim(fresh.length, '近24h新增', fresh),
        highRisk: claim(riskRows.filter(n => matchRisk(n.title)?.level === '高').length, '高风险信号', riskRows.filter(n => matchRisk(n.title)?.level === '高')),
      },
      verdict: verdictParts.join(''),
      factors, timeline, buckets, risks,
      references: refs,
      unverified: hits.length === 0,
    };
  }

  // ============ LLM 增强：题材 AI 研判 / 风险 AI 解读 ============

  private aiCache = new Map<string, { at: number; data: any }>();

  private async cachedAi(key: string, ttlMs: number, refresh: boolean, fn: () => Promise<any>) {
    const hit = this.aiCache.get(key);
    if (!refresh && hit && Date.now() - hit.at < ttlMs) return { ...hit.data, cached: true };
    const data = await fn();
    if (data?.generator === 'llm') this.aiCache.set(key, { at: Date.now(), data });
    return data;
  }

  /** 题材 AI 研判：基于溯源研报中已核验的真实数据与引用，生成一段综合研判 */
  async topicAi(topic: string, refresh = false) {
    const def = TOPIC_DICT.find(d => d.name === topic) || TOPIC_DICT[0];
    const name = def.name;
    return this.cachedAi(`topic:${name}`, 10 * 60 * 1000, refresh, async () => {
      const rep = await this.report(name);
      const refs = rep.references.slice(0, 24);
      const base = { topic: name, color: def.color, refs, generatedAt: new Date().toISOString() };
      if (!rep.references.length) {
        return { ...base, ai: null, generator: 'rule', fallbackReason: '该题材暂无命中资讯，无法生成研判' };
      }
      const cfg = getLlmConfig();
      if (!cfg) return { ...base, ai: null, generator: 'rule', fallbackReason: '未配置 LLM 凭证' };
      const validRefs = new Set(refs.map(r => r.ref));
      const material = refs.map(r => `[${r.ref}] ${r.title}（来源：${r.source}，时间：${day(r.publishedAt)}）`).join('\n');
      const facts = [
        `命中资讯总数 ${rep.summary.total.value}；覆盖平台数 ${rep.summary.sources.value}；持续天数 ${rep.summary.days.value}；近 24h 新增 ${rep.summary.fresh.value}；高风险信号 ${rep.summary.highRisk.value}。`,
        `四因子：覆盖度 ${rep.factors.coverage.value}、爆发 ${rep.factors.burst.value}、持续 ${rep.factors.persistence.value}、平台广度 ${rep.factors.breadth.value}、海外占比 ${rep.factors.overseasShare.value}。`,
        rep.risks.length ? `风险信号：${rep.risks.slice(0, 6).map(r => `[${r.level}] ${r.title}`).join('；')}` : '未识别到风险信号。',
        `系统规则结论（供参考，可不复述）：${rep.verdict.replace(/\[\d+\]/g, '')}`,
      ].join('\n');
      try {
        const res = await chatCompletion(cfg, [
          { role: 'system', content: TOPIC_AI_SYSTEM_PROMPT },
          { role: 'user', content: `【题材】${name}\n【核验数据】\n${facts}\n\n【可引用材料】（编号即出处，正文只能引用以下编号）\n${material}\n\n请写出对该题材的综合研判。` },
        ], { temperature: 0.3, maxTokens: 1400, timeoutMs: 45000 });
        const ai = sanitizeLlmNarrative(res.content, validRefs);
        if (!ai) throw new Error('LLM 正文清洗后为空');
        return { ...base, ai, generator: 'llm', model: res.model, latencyMs: res.latencyMs, usage: res.usage };
      } catch (e: any) {
        return { ...base, ai: null, generator: 'rule', model: cfg.model, fallbackReason: String(e?.message || e).slice(0, 200) };
      }
    });
  }

  /** 风险 AI 解读：基于风险雷达中的真实高风险/中风险资讯，生成一段风控解读 */
  async riskAi(refresh = false) {
    return this.cachedAi('risk', 10 * 60 * 1000, refresh, async () => {
      const radar = await this.riskRadar();
      const flat: { ref: number; title: string; source: string; url: string; level: string; signal: string }[] = [];
      let ref = 1;
      for (const lv of radar.levels) {
        const take = lv.level === '高' ? 6 : lv.level === '中' ? 5 : 3;
        for (const it of lv.items.slice(0, take)) {
          flat.push({ ref: ref++, title: it.title, source: it.source, url: it.url, level: lv.level, signal: it.signal });
        }
      }
      const counts = radar.levels.map(l => ({ level: l.level, count: l.count }));
      const base = { refs: flat, levels: counts, generatedAt: new Date().toISOString() };
      if (!flat.length) return { ...base, ai: null, generator: 'rule', fallbackReason: '当前窗口内未识别到风险信号' };
      const cfg = getLlmConfig();
      if (!cfg) return { ...base, ai: null, generator: 'rule', fallbackReason: '未配置 LLM 凭证' };
      const validRefs = new Set(flat.map(r => r.ref));
      const material = flat.map(r => `[${r.ref}] [${r.level}] ${r.title}（来源：${r.source}，信号：${r.signal}）`).join('\n');
      const stats = `高风险 ${counts.find(c => c.level === '高')?.count || 0} 条；中风险 ${counts.find(c => c.level === '中')?.count || 0} 条；低风险 ${counts.find(c => c.level === '低')?.count || 0} 条。`;
      try {
        const res = await chatCompletion(cfg, [
          { role: 'system', content: RISK_AI_SYSTEM_PROMPT },
          { role: 'user', content: `【风险统计】${stats}\n\n【可引用材料】（编号即出处，正文只能引用以下编号）\n${material}\n\n请写出今日风险解读。` },
        ], { temperature: 0.3, maxTokens: 1400, timeoutMs: 45000 });
        const ai = sanitizeLlmNarrative(res.content, validRefs);
        if (!ai) throw new Error('LLM 正文清洗后为空');
        return { ...base, ai, generator: 'llm', model: res.model, latencyMs: res.latencyMs, usage: res.usage };
      } catch (e: any) {
        return { ...base, ai: null, generator: 'rule', model: cfg.model, fallbackReason: String(e?.message || e).slice(0, 200) };
      }
    });
  }

  /** 总览：一次性返回三层关键指标，供情报页顶部卡片使用 */
  async overview() {
    const [heat, risk, factors, threads, diff] = await Promise.all([
      this.topicHeat(), this.riskRadar(), this.newsFactors(), this.eventThreads(), this.platformDiff(),
    ]);
    return {
      totalNews: heat.total,
      hotTopic: heat.topics[0]?.name || '—',
      riskHigh: risk.levels[0]?.count || 0,
      surgeFactor: factors.factors.find(f => f.signal === '骤增')?.name || '—',
      longestThread: threads.threads[0]?.name || '—',
      divergentTopic: diff.topics[0]?.name || '—',
    };
  }
}
