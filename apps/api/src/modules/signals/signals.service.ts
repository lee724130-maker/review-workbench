import {
  Controller, Get, Post, Body, Param, Query, Injectable, Module, OnModuleInit, BadRequestException,
} from '@nestjs/common';
import { InjectRepository, TypeOrmModule } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Signal, NewsFeed } from '../../entities';
import { TOPIC_DICT, matchTopic, matchRisk, isOverseas } from '../insights/dictionary';
import { MarketModule, MarketService } from '../market/market.service';
import { getLlmConfig, chatCompletion, sanitizeLlmNarrative } from '../insights/llm';
import { AiCacheModule, AiCacheService } from '../insights/ai-cache.service';

const SIGNAL_AI_SYSTEM_PROMPT = `你是一名严谨的中文量化研究员，正在为「自定义信号」的当日命中情况撰写点评。必须遵守：
1. 只能使用提供的信号规则、指标值与可引用材料，不得编造任何数字、事件或来源。
2. 引用新闻时用 [n] 标注出处，n 只能取材料中出现的编号；推断性判断不要标编号，并写明"推断"或"待验证"。
3. 输出纯文本中文正文，不要标题、不要 Markdown 符号（不要 # 或 **）、不要列表符号、不要输出思考过程。
4. 正文分 3 段，段落之间空一行，总字数 150~260 字：第一段概述今日信号命中情况（哪些信号命中哪些题材）；第二段归纳共同指向的主线与共振逻辑（区分事实与推断）；第三段给出需验证的风险点与跟踪建议，结尾注明"不构成投资建议"。
5. 语言简洁、客观。`;

/**
 * 自定义信号 + 规则版验证（借鉴同花顺问财「当某题材 24h 提及量 > N 且海外领先 > 6h」的思路）
 *
 * 设计：
 *  - 信号 = 名称 + 若干条件（AND）；每个条件 = 指标 + 比较符 + 阈值
 *  - 指标分两类：题材指标（逐题材评估）、大盘指标（全局评估一次，如情绪温度/涨跌广度）
 *  - 评估：对每个题材算指标 → 全部条件满足即命中，返回命中题材、指标值与证据资讯
 *  - 规则版验证：把同一规则在过去 7 天逐日滚动求值，统计命中天数/命中次数（不依赖未来数据，只看当日时点前的 24h/7d 窗口）
 *  - 缺失值（如海外领先无法计算、行情缺口）不当作 0，条件直接判不命中
 */

type Row = { id: number; title: string; url: string; source: string; publishedAt: string };
type D = { n: Row; topics: string[]; riskLevel: string | null; overseas: boolean };
type Cond = { metric: string; op: string; value: number };

const HOUR = 3600000;
const DAY = 86400000;
const OPS = ['>', '>=', '<', '<=', '='];

export const METRICS = [
  { key: 'mentions_24h', label: '24h 提及量', unit: '条', scope: 'topic', desc: '该题材近 24 小时命中的资讯条数' },
  { key: 'mentions_prev_24h', label: '前 24h 提及量', unit: '条', scope: 'topic', desc: '24~48 小时前的提及条数（对比基线）' },
  { key: 'growth_24h', label: '24h 提及增速', unit: '%', scope: 'topic', desc: '近 24h 较前 24h 的增长率；前值为 0 且有新增记 100%' },
  { key: 'mentions_7d', label: '近 7 天提及量', unit: '条', scope: 'topic', desc: '近 7 天命中的资讯条数' },
  { key: 'sources', label: '覆盖平台数', unit: '个', scope: 'topic', desc: '近 7 天命中资讯涉及的平台数' },
  { key: 'overseas_ratio', label: '海外信源占比', unit: '%', scope: 'topic', desc: '近 7 天命中资讯中海外源占比' },
  { key: 'overseas_lead', label: '海外领先时长', unit: '小时', scope: 'topic', desc: '海外源最早命中早于国内源的小时数；负数表示国内领先；缺一侧则为缺口' },
  { key: 'risk_high_24h', label: '24h 高风险信号', unit: '条', scope: 'topic', desc: '近 24h 命中且带高风险标签的资讯条数' },
  { key: 'market_temp', label: '情绪温度', unit: '°', scope: 'global', desc: '八宫格合成的市场情绪温度 0~100' },
  { key: 'market_breadth', label: '涨跌广度', unit: '%', scope: 'global', desc: '上涨家数 /（上涨+下跌）' },
  { key: 'market_seal', label: '涨停封板率', unit: '%', scope: 'global', desc: '涨停 /（涨停+炸板）' },
  { key: 'index_pct', label: '上证涨跌幅', unit: '%', scope: 'global', desc: '上证指数当日涨跌幅' },
  { key: 'hs300_pe_pct', label: '沪深300 PE 分位', unit: '%', scope: 'global', desc: '沪深300 市盈率历史分位（0~100，越低越便宜；来自蛋卷指数估值）' },
  { key: 'hs300_dy', label: '沪深300 股息率', unit: '%', scope: 'global', desc: '沪深300 近 12 个月股息率' },
];

const METRIC_MAP: Record<string, typeof METRICS[number]> = Object.fromEntries(METRICS.map(m => [m.key, m]));
const OP_SIGN: Record<string, string> = { '>': '>', '>=': '≥', '<': '<', '<=': '≤', '=': '=' };

function ts(iso?: string) {
  const t = new Date(iso || '').getTime();
  return isFinite(t) ? t : 0;
}
function ymdLocal(ms: number) {
  const d = new Date(ms);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
function compare(v: number, op: string, target: number) {
  switch (op) {
    case '>': return v > target;
    case '>=': return v >= target;
    case '<': return v < target;
    case '<=': return v <= target;
    case '=': return v === target;
    default: return false;
  }
}

const PRESETS = [
  {
    name: '海外领先 + 持续发酵',
    description: '海外源明显早于国内报道（≥6 小时）且近 7 天有持续提及的题材，通常意味着海外逻辑尚未被国内充分消化。',
    conditions: [{ metric: 'overseas_lead', op: '>=', value: 6 }, { metric: 'mentions_7d', op: '>=', value: 3 }],
  },
  {
    name: '情绪冰点 + 风险升温',
    description: '市场情绪温度 ≤ 45（偏冷/冰点）且某题材近 24h 出现高风险信号时提示防守。',
    conditions: [{ metric: 'market_temp', op: '<=', value: 45 }, { metric: 'risk_high_24h', op: '>=', value: 1 }],
  },
  {
    name: '提及量突增',
    description: '近 24h 提及量较前 24h 翻倍（+100%）且至少 3 条，捕捉正在发酵的新热点。',
    conditions: [{ metric: 'growth_24h', op: '>=', value: 100 }, { metric: 'mentions_24h', op: '>=', value: 3 }],
  },
];

@Injectable()
export class SignalsService implements OnModuleInit {
  constructor(
    @InjectRepository(Signal) private signalRepo: Repository<Signal>,
    @InjectRepository(NewsFeed) private feed: Repository<NewsFeed>,
    private readonly market: MarketService,
    private readonly aiCacheSvc: AiCacheService,
  ) {}

  async onModuleInit() {
    await this.seedPresets();
  }

  private async seedPresets() {
    try {
      const count = await this.signalRepo.count();
      if (count > 0) return;
      const now = new Date().toISOString();
      for (const p of PRESETS) {
        await this.signalRepo.save(this.signalRepo.create({
          name: p.name, description: p.description,
          conditionsJson: JSON.stringify(p.conditions),
          enabled: true, createdAt: now, updatedAt: now,
        }));
      }
    } catch { /* 表尚未就绪时忽略，下次启动再种 */ }
  }

  // ---------- 数据准备 ----------

  private async loadRows(): Promise<D[]> {
    const all = await this.feed.find({ order: { publishedAt: 'DESC' }, take: 1500 });
    const cutoff = Date.now() - 30 * DAY;
    return all
      .filter(n => { const t = ts(n.publishedAt); return t > 0 && t >= cutoff; })
      .map(n => {
        const row: Row = { id: n.id, title: n.title, url: n.url, source: n.source, publishedAt: n.publishedAt };
        const risk = matchRisk(n.title);
        return {
          n: row,
          topics: matchTopic(n.title),
          riskLevel: risk ? risk.level : null,
          overseas: isOverseas(n.source),
        };
      });
  }

  private async globalMetrics(): Promise<Record<string, number | null>> {
    const empty = { market_temp: null, market_breadth: null, market_seal: null, index_pct: null, hs300_pe_pct: null, hs300_dy: null };
    try {
      const m = await this.market.getState();
      const t = m?.temperature;
      const v = m?.valuation && m.valuation.kind !== 'gap' ? m.valuation : null;
      if (!t && !v) return empty;
      return {
        market_temp: t?.value ?? null,
        market_breadth: t?.factors?.breadth ?? null,
        market_seal: t?.factors?.seal ?? null,
        index_pct: t?.factors?.index ?? null,
        hs300_pe_pct: v?.pePercentile ?? null,
        hs300_dy: v?.dividendYield ?? null,
      };
    } catch { return empty; }
  }

  /** 计算某题材在 asOf 时点的全部题材指标（严格只用 asOf 之前的数据，避免未来函数） */
  private topicMetrics(list: D[], asOf: number): Record<string, number | null> {
    const h24 = list.filter(d => { const t = ts(d.n.publishedAt); return t <= asOf && t > asOf - 24 * HOUR; });
    const prev = list.filter(d => { const t = ts(d.n.publishedAt); return t <= asOf - 24 * HOUR && t > asOf - 48 * HOUR; });
    const d7 = list.filter(d => { const t = ts(d.n.publishedAt); return t <= asOf && t > asOf - 7 * DAY; });

    const sources = new Set(d7.map(d => d.n.source)).size;
    const overseas = d7.filter(d => d.overseas);
    const domestic = d7.filter(d => !d.overseas);
    const overseasRatio = d7.length ? Math.round(overseas.length / d7.length * 100) : 0;

    let overseasLead: number | null = null;
    if (overseas.length && domestic.length) {
      const oFirst = Math.min(...overseas.map(d => ts(d.n.publishedAt)));
      const dFirst = Math.min(...domestic.map(d => ts(d.n.publishedAt)));
      overseasLead = Math.round((dFirst - oFirst) / HOUR);
    }
    const growth = prev.length === 0
      ? (h24.length > 0 ? 100 : 0)
      : Math.round((h24.length - prev.length) / prev.length * 100);
    const riskHigh24 = h24.filter(d => d.riskLevel === '高').length;

    return {
      mentions_24h: h24.length,
      mentions_prev_24h: prev.length,
      growth_24h: growth,
      mentions_7d: d7.length,
      sources,
      overseas_ratio: overseasRatio,
      overseas_lead: overseasLead,
      risk_high_24h: riskHigh24,
    };
  }

  // ---------- 规则求值 ----------

  private normalizeConditions(input: any): Cond[] {
    if (!Array.isArray(input) || input.length === 0) throw new BadRequestException('至少需要一个条件');
    if (input.length > 6) throw new BadRequestException('条件最多 6 个');
    return input.map((c, i) => {
      const m = METRIC_MAP[c?.metric];
      if (!m) throw new BadRequestException(`第 ${i + 1} 个条件的指标不存在`);
      const op = String(c?.op || '');
      if (!OPS.includes(op)) throw new BadRequestException(`第 ${i + 1} 个条件的比较符不支持`);
      const value = Number(c?.value);
      if (!isFinite(value)) throw new BadRequestException(`第 ${i + 1} 个条件的阈值必须是数字`);
      return { metric: m.key, op, value };
    });
  }

  private conditionText(conds: Cond[]): string {
    return conds.map(c => {
      const m = METRIC_MAP[c.metric];
      return `${m?.label || c.metric} ${OP_SIGN[c.op] || c.op} ${c.value}${m?.unit ? ' ' + m.unit : ''}`;
    }).join(' 且 ');
  }

  private passes(conds: Cond[], values: Record<string, number | null>): boolean {
    for (const c of conds) {
      const v = values[c.metric];
      if (v == null || !isFinite(v)) return false; // 缺口不当作 0
      if (!compare(v, c.op, c.value)) return false;
    }
    return true;
  }

  /** 在给定数据快照下评估一组条件，返回命中题材 + 指标值 + 证据资讯 */
  private evaluateConditions(
    conds: Cond[],
    decorated: D[],
    globals: Record<string, number | null>,
    asOf: number,
  ) {
    const hasTopicCond = conds.some(c => METRIC_MAP[c.metric]?.scope === 'topic');
    if (!hasTopicCond) {
      // 只有大盘条件：全局评估一次
      const ok = conds.every(c => { const v = globals[c.metric]; return v != null && isFinite(v) && compare(v, c.op, c.value); });
      return ok ? [{ topic: '全市场', color: '#6b7a90', values: { ...globals }, topNews: [] as any[] }] : [];
    }
    const hits: { topic: string; color: string; values: Record<string, number | null>; topNews: any[] }[] = [];
    for (const def of TOPIC_DICT) {
      const list = decorated.filter(d => d.topics.includes(def.name));
      if (list.length === 0) continue;
      const tm = this.topicMetrics(list, asOf);
      const values: Record<string, number | null> = { ...tm, ...globals };
      if (!this.passes(conds, values)) continue;
      const topNews = [...list]
        .sort((a, b) => ts(b.n.publishedAt) - ts(a.n.publishedAt))
        .slice(0, 3)
        .map(d => ({ id: d.n.id, title: d.n.title, source: d.n.source, url: d.n.url, publishedAt: d.n.publishedAt }));
      hits.push({ topic: def.name, color: def.color, values, topNews });
    }
    return hits.sort((a, b) => (b.values.mentions_24h || 0) - (a.values.mentions_24h || 0));
  }

  /** 过去 7 天逐日滚动求值（0=今天，1=昨天…），每天只看该时点之前的数据 */
  private backtest(
    conds: Cond[],
    decorated: D[],
    nowMs: number,
    globals: Record<string, number | null>,
  ) {
    // 历史日期的大盘指标无法还原，统一用当前值近似并在结果里标注（仅题材条件不受影响）
    const hasGlobalCond = conds.some(c => METRIC_MAP[c.metric]?.scope === 'global');
    const daily: { date: string; asOf: string; hits: string[] }[] = [];
    let hitDays = 0, totalHits = 0;
    for (let off = 0; off < 7; off++) {
      const asOf = nowMs - off * DAY;
      const res = this.evaluateConditions(conds, decorated, globals, asOf);
      const topics = res.map(h => h.topic);
      if (topics.length > 0) hitDays++;
      totalHits += topics.length;
      daily.push({ date: ymdLocal(asOf), asOf: new Date(asOf).toISOString(), hits: topics });
    }
    return { days: 7, hitDays, totalHits, daily: daily.reverse(), globalApproximated: hasGlobalCond };
  }

  private parseSignal(s: Signal) {
    let conditions: Cond[] = [];
    try {
      conditions = this.normalizeConditions(JSON.parse(s.conditionsJson || '[]'));
    } catch { conditions = []; }
    return {
      id: s.id, name: s.name, description: s.description || '', enabled: !!s.enabled,
      conditions, text: conditions.length ? this.conditionText(conditions) : '（条件无效）',
      createdAt: s.createdAt, updatedAt: s.updatedAt, lastHitAt: s.lastHitAt,
    };
  }

  // ---------- 对外能力 ----------

  async list() {
    const rows = await this.signalRepo.find({ order: { id: 'ASC' } });
    return { signals: rows.map(s => this.parseSignal(s)), metrics: METRICS, ops: OPS, presets: PRESETS };
  }

  async create(body: any) {
    const name = String(body?.name || '').trim();
    if (!name) throw new BadRequestException('信号名称不能为空');
    if (name.length > 40) throw new BadRequestException('信号名称最多 40 字');
    const conditions = this.normalizeConditions(body?.conditions);
    const now = new Date().toISOString();
    const saved = await this.signalRepo.save(this.signalRepo.create({
      name,
      description: String(body?.description || '').trim().slice(0, 200),
      conditionsJson: JSON.stringify(conditions),
      enabled: body?.enabled !== false,
      createdAt: now, updatedAt: now,
    }));
    return this.parseSignal(saved);
  }

  async toggle(id: number, enabled: boolean) {
    const s = await this.signalRepo.findOne({ where: { id } });
    if (!s) throw new BadRequestException('信号不存在');
    s.enabled = !!enabled;
    s.updatedAt = new Date().toISOString();
    await this.signalRepo.save(s);
    return this.parseSignal(s);
  }

  async remove(id: number) {
    await this.signalRepo.delete({ id });
    return { ok: true };
  }

  /** 评估全部信号：当前命中 + 近 7 日回测 */
  async evaluate() {
    const nowMs = Date.now();
    const [rows, globals, raw] = await Promise.all([
      this.loadRows(),
      this.globalMetrics(),
      this.signalRepo.find({ order: { id: 'ASC' } }),
    ]);
    const signals = raw.map(s => {
      const base = this.parseSignal(s);
      if (!s.enabled || base.conditions.length === 0) {
        return { ...base, hits: [], hitCount: 0, backtest: null };
      }
      const hits = this.evaluateConditions(base.conditions, rows, globals, nowMs);
      const bt = this.backtest(base.conditions, rows, nowMs, globals);
      return { ...base, hits, hitCount: hits.length, backtest: bt };
    });
    const enabled = signals.filter(s => s.enabled);
    return {
      evaluatedAt: new Date().toISOString(),
      now: new Date(nowMs).toISOString(),
      newsCount: rows.length,
      metrics: METRICS,
      globals,
      summary: {
        total: signals.length,
        enabled: enabled.length,
        hitSignals: enabled.filter(s => s.hitCount > 0).length,
        hitTopics: enabled.reduce((s, x) => s + x.hitCount, 0),
      },
      signals,
    };
  }

  /** AI 点评：对当日信号命中情况生成一段解读（持久化缓存，只有 refresh=true 才重新调用模型） */
  async aiSummary(refresh = false) {
    return this.aiCacheSvc.resolve('signals-ai', refresh, () => this.buildAiSummary());
  }

  private async buildAiSummary() {
    const ev = await this.evaluate();
    const enabled = ev.signals.filter(s => s.enabled);
    const refs: { ref: number; title: string; source: string; url: string; topic: string; signal: string }[] = [];
    const seen = new Set<string>();
    for (const s of enabled) {
      for (const h of s.hits || []) {
        for (const n of h.topNews || []) {
          const key = n.url || n.title;
          if (seen.has(key) || refs.length >= 20) continue;
          seen.add(key);
          refs.push({ ref: refs.length + 1, title: n.title, source: n.source, url: n.url, topic: h.topic, signal: s.name });
        }
      }
    }
    const base = { refs, summary: ev.summary, globals: ev.globals, generatedAt: new Date().toISOString() };
    if (!enabled.some(s => (s.hits || []).length > 0)) {
      return { ...base, ai: null, generator: 'rule', fallbackReason: '当前没有信号命中，无法生成点评' };
    }
    const cfg = getLlmConfig();
    if (!cfg) return { ...base, ai: null, generator: 'rule', fallbackReason: '未配置 LLM 凭证' };
    const validRefs = new Set(refs.map(r => r.ref));
    const facts = enabled.map(s => {
      const hitsTxt = (s.hits || []).length
        ? (s.hits || []).map(h => `${h.topic}（${Object.entries(h.values || {}).map(([k, v]) => `${k}=${v}`).join('，')}）`).join('；')
        : '无命中';
      return `- ${s.name}｜规则：${s.text}｜今日命中：${hitsTxt}｜近 7 日命中 ${s.backtest?.hitDays ?? '—'}/7 天`;
    }).join('\n');
    const globalsTxt = Object.entries(ev.globals || {}).map(([k, v]) => `${k}=${v ?? '缺口'}`).join('，');
    const material = refs.map(r => `[${r.ref}] ${r.title}（来源：${r.source}，命中题材：${r.topic}）`).join('\n');
    try {
      const res = await chatCompletion(cfg, [
        { role: 'system', content: SIGNAL_AI_SYSTEM_PROMPT },
        { role: 'user', content: `【大盘指标】${globalsTxt}\n\n【信号命中】\n${facts}\n\n【可引用材料】（编号即出处，正文只能引用以下编号）\n${material}\n\n请写出今日信号点评。` },
      ], { temperature: 0.3, maxTokens: 1400, timeoutMs: 45000 });
      const ai = sanitizeLlmNarrative(res.content, validRefs);
      if (!ai) throw new Error('LLM 正文清洗后为空');
      const data = { ...base, ai, generator: 'llm', model: res.model, latencyMs: res.latencyMs, usage: res.usage };
      return data;
    } catch (e: any) {
      return { ...base, ai: null, generator: 'rule', model: cfg.model, fallbackReason: String(e?.message || e).slice(0, 200) };
    }
  }

  /** 试算：不落库，直接看当前命中与 7 日回测（用于配置时预览） */
  async test(body: any) {
    const conditions = this.normalizeConditions(body?.conditions);
    const nowMs = Date.now();
    const [rows, globals] = await Promise.all([this.loadRows(), this.globalMetrics()]);
    const hits = this.evaluateConditions(conditions, rows, globals, nowMs);
    const bt = this.backtest(conditions, rows, nowMs, globals);
    return {
      text: this.conditionText(conditions),
      conditions, globals, hits, hitCount: hits.length, backtest: bt,
      evaluatedAt: new Date().toISOString(),
    };
  }
}

@Controller('api/signals')
export class SignalsController {
  constructor(private readonly svc: SignalsService) {}

  @Get()
  list() { return this.svc.list(); }

  @Get('evaluate')
  evaluate() { return this.svc.evaluate(); }

  @Get('ai-summary')
  aiSummary(@Query('refresh') refresh?: string) {
    return this.svc.aiSummary(refresh === '1' || refresh === 'true');
  }

  @Post('test')
  test(@Body() body: any) { return this.svc.test(body); }

  @Post()
  create(@Body() body: any) { return this.svc.create(body); }

  @Post(':id/toggle')
  toggle(@Param('id') id: string, @Body() body: any) { return this.svc.toggle(Number(id), body?.enabled); }

  @Post(':id/remove')
  remove(@Param('id') id: string) { return this.svc.remove(Number(id)); }
}

@Module({
  imports: [TypeOrmModule.forFeature([Signal, NewsFeed]), MarketModule, AiCacheModule],
  controllers: [SignalsController],
  providers: [SignalsService],
  exports: [SignalsService],
})
export class SignalsModule {}
