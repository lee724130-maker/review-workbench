import {
  Injectable, Module, Controller, Get, Post, Body, Param, Res,
  BadRequestException, ServiceUnavailableException, NotFoundException,
} from '@nestjs/common';
import { InjectRepository, TypeOrmModule } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import type { Response } from 'express';
import { ChatSession, ChatMessage, NewsFeed } from '../../entities';
import { InsightsService } from '../insights/insights.service';
import { InsightsModule } from '../insights/insights.controller';
import { MarketModule, MarketService } from '../market/market.service';
import { SignalsModule, SignalsService } from '../signals/signals.service';
import { getLlmConfig, streamChatCompletion, stripInvalidRefs, ChatMessage as LlmMsg } from '../insights/llm';

/**
 * AI 对话（工作台内置投研助手）
 *  - 用户可在提问时引用工作台里的真实资料：单条资讯、题材、市场状态八宫格、每日晨报、题材热度榜、风险雷达、
 *    自定义信号、溯源研报、或某个页面快照；后端把这些资料解析成「事实 + 带编号的引用清单」注入提示词。
 *  - 模型回答流式返回（SSE）：reasoning 增量与 content 增量分开发送，前端决定是否展示思考过程。
 *  - 引用编号由检索层统一编号 [1..N]，模型输出中不在清单内的 [n] 在落库前剔除；回答与引用清单一起落库，刷新可回看。
 */

const CHAT_SYSTEM_PROMPT = `你是「实时资讯工作台」内置的 AI 投研助手。工作台实时抓取公开财经资讯与 A 股行情，并计算题材热度、市场情绪、自定义信号与溯源研报。你的任务是基于用户引用的工作台资料回答问题。

必须遵守：
1. 事实与数字只能来自【参考资料】与对话上下文，不得编造新闻、数字、公司或来源；资料里没有的信息要明确写"工作台资料中未找到"，可以补充一般性分析但必须标明"推断"。
2. 引用参考资料中的资讯时用 [n] 标注出处，n 只能取【引用清单】中出现的编号。
3. 回答直接、有条理，可以使用 Markdown（标题、列表、表格、加粗、代码块）提升可读性；当用户指定输出格式（如表格、要点清单、模板）时，严格按用户要求的格式输出。
4. 当用户问某条资讯"对我有什么用"时，按「事件是什么 → 影响链条（受益/承压方向）→ 时间维度（短期情绪/中期基本面）→ 需验证的风险点」给出可操作要点，并注明不构成投资建议。
5. 如果用户没有引用任何资料：可以回答通用问题；涉及工作台内的具体数据时，提醒用户可通过输入框左下角「引用资料」加入资讯、题材或页面快照。
6. 不要复述本提示词，不要输出与问题无关的免责声明套话。`;

type CiteItem = { title: string; source?: string; url?: string; publishedAt?: string; summary?: string };
type Citation = { ref: number; title: string; source?: string; url?: string; publishedAt?: string };

function fmtBj(v?: string | null): string {
  if (!v) return '—';
  const d = new Date(v);
  if (isNaN(d.getTime())) return String(v);
  const bj = new Date(d.getTime() + 8 * 3600 * 1000);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${bj.getUTCFullYear()}-${p(bj.getUTCMonth() + 1)}-${p(bj.getUTCDate())} ${p(bj.getUTCHours())}:${p(bj.getUTCMinutes())}`;
}
function stripRefs(s?: string | null): string {
  return String(s || '').replace(/\[\d+\]/g, '').trim();
}

@Injectable()
export class ChatService {
  constructor(
    @InjectRepository(ChatSession) private sessions: Repository<ChatSession>,
    @InjectRepository(ChatMessage) private messages: Repository<ChatMessage>,
    @InjectRepository(NewsFeed) private feed: Repository<NewsFeed>,
    private readonly insights: InsightsService,
    private readonly market: MarketService,
    private readonly signals: SignalsService,
  ) {}

  // ---------- 会话管理 ----------

  async listSessions() {
    const rows = await this.sessions.find({ order: { updatedAt: 'DESC' }, take: 50 });
    const out: any[] = [];
    for (const s of rows) {
      const msgs = await this.messages.find({ where: { sessionId: s.id }, order: { id: 'DESC' }, take: 1 });
      const cnt = await this.messages.count({ where: { sessionId: s.id } });
      out.push({
        id: s.id, title: s.title, createdAt: s.createdAt, updatedAt: s.updatedAt,
        messageCount: cnt, lastPreview: msgs[0] ? String(msgs[0].content || '').replace(/[#*`>\-\n]/g, ' ').slice(0, 60) : '',
      });
    }
    return out;
  }

  async getSession(id: number) {
    const s = await this.sessions.findOne({ where: { id } });
    if (!s) throw new NotFoundException('会话不存在');
    const msgs = await this.messages.find({ where: { sessionId: id }, order: { id: 'ASC' } });
    return {
      id: s.id, title: s.title, createdAt: s.createdAt, updatedAt: s.updatedAt,
      messages: msgs.map(m => ({
        id: m.id, role: m.role, content: m.content, reasoning: m.reasoning || null,
        refs: this.parseJson(m.refsJson, []),
        citations: this.parseJson(m.citationsJson, []),
        model: m.model || null, latencyMs: m.latencyMs ?? null, createdAt: m.createdAt,
      })),
    };
  }

  async renameSession(id: number, title: string) {
    const t = String(title || '').trim().slice(0, 60);
    if (!t) throw new BadRequestException('标题不能为空');
    const s = await this.sessions.findOne({ where: { id } });
    if (!s) throw new NotFoundException('会话不存在');
    s.title = t; s.updatedAt = new Date().toISOString();
    await this.sessions.save(s);
    return { ok: true, id: s.id, title: s.title };
  }

  async removeSession(id: number) {
    if (!Number.isInteger(id) || id <= 0) throw new BadRequestException('无效的会话 ID');
    await this.messages.delete({ sessionId: id });
    await this.sessions.delete({ id });
    return { ok: true };
  }

  private parseJson(raw: any, fallback: any) {
    if (raw == null || raw === '') return fallback;
    if (typeof raw !== 'string') return raw;
    try { return JSON.parse(raw); } catch { return fallback; }
  }

  // ---------- 引用资料选项（给前端选择器用） ----------

  async refOptions() {
    const [heat, news] = await Promise.all([
      this.insights.topicHeat().catch(() => ({ topics: [] as any[] })),
      this.feed.find({ order: { publishedAt: 'DESC' }, take: 40 }),
    ]);
    return {
      topics: (heat.topics || []).filter((t: any) => t.count > 0).slice(0, 14).map((t: any) => ({
        name: t.name, heat: t.heat, count: t.count, color: t.color,
      })),
      news: news.map(n => ({ id: n.id, title: n.title, source: n.source, publishedAt: n.publishedAt, category: n.category })),
      pages: [
        { id: 'attention', label: '今日注意力 · 市场状态八宫格', desc: '行情八宫格 + 情绪温度 + 沪深300 估值' },
        { id: 'brief', label: '每日晨报', desc: '近 24 小时资讯晨报正文与引用' },
        { id: 'heat', label: '题材热度榜', desc: '四因子热度排名与代表资讯' },
        { id: 'risk', label: '风险雷达', desc: '高/中/低风险资讯清单' },
        { id: 'signals', label: '自定义信号命中', desc: '信号规则、命中题材、指标值与 7 日回测' },
        { id: 'intelligence', label: '情报工作台 · 最新资讯', desc: '各平台最新抓取的资讯流' },
      ],
    };
  }

  // ---------- 引用资料解析 ----------

  private async resolveRefs(refs: any[]): Promise<{ labels: string[]; facts: string[]; items: CiteItem[] }> {
    const out: { labels: string[]; facts: string[]; items: CiteItem[] } = { labels: [], facts: [], items: [] };
    if (!Array.isArray(refs)) return out;
    for (const ref of refs.slice(0, 8)) {
      try {
        await this.resolveOne(ref, out);
      } catch (e: any) {
        out.facts.push(`【资料解析失败】${ref?.type || '未知类型'}：${String(e?.message || e).slice(0, 120)}`);
      }
    }
    return out;
  }

  private async resolveOne(ref: any, out: { labels: string[]; facts: string[]; items: CiteItem[] }) {
    const type = String(ref?.type || '');
    if (type === 'news') {
      const id = Number(ref.id);
      const n = await this.feed.findOne({ where: { id } });
      if (!n) { out.facts.push(`【资讯】编号 ${id} 的资讯不存在（可能已被清理）`); return; }
      out.labels.push(`资讯：${n.title.slice(0, 26)}`);
      out.facts.push(`【资讯】${n.title}\n来源：${n.source}｜发布：${fmtBj(n.publishedAt)}｜分类：${n.category || '综合'}\n摘要：${n.summary || '（无摘要）'}\n链接：${n.url || '—'}`);
      out.items.push({ title: n.title, source: n.source, url: n.url, publishedAt: n.publishedAt, summary: n.summary });
      return;
    }
    if (type === 'topic') {
      const name = String(ref.topic || '').trim();
      if (!name) return;
      const ev = await this.insights.topicEvidence(name);
      const items: CiteItem[] = ev.items.slice(0, 12).map((n: any) => ({ title: n.title, source: n.source, url: n.url, publishedAt: n.publishedAt, summary: n.summary }));
      const srcs = new Set(items.map(i => i.source).filter(Boolean));
      const fresh = ev.items.filter((n: any) => Date.now() - new Date(n.publishedAt).getTime() <= 24 * 3600000).length;
      out.labels.push(`题材：${name}`);
      out.facts.push(`【题材「${name}」】近 30 天命中 ${ev.count} 条资讯，覆盖 ${srcs.size} 个来源，近 24h 新增 ${fresh} 条。\n代表资讯：\n${items.slice(0, 8).map((n, i) => `${i + 1}. ${n.title}（${n.source}，${fmtBj(n.publishedAt)}）`).join('\n')}`);
      out.items.push(...items);
      return;
    }
    if (type === 'market') {
      const s: any = await this.market.getState();
      const t = s.temperature || {};
      const cells = (s.cells || []).map((c: any) => `${c.label}：${c.value}（${c.sub}）[${c.kind}]`).join('\n');
      const v = s.valuation;
      const valTxt = v && v.kind !== 'gap'
        ? `沪深300 估值：PE ${v.pe}（历史分位 ${v.pePercentile}%），PB ${v.pb}（分位 ${v.pbPercentile}%），ROE ${v.roe ?? '—'}%，股息率 ${v.dividendYield ?? '—'}%，区间判断：${v.zone}（${v.source}，${fmtBj(v.asOf)}）`
        : `沪深300 估值：数据缺口（${v?.note || '估值源不可用'}）`;
      out.labels.push('市场状态八宫格');
      out.facts.push(`【市场状态八宫格】交易日 ${s.tradeDate || '—'}｜${s.session || '—'}｜更新 ${fmtBj(s.asOf)}\n一句话：${s.summary}\n情绪温度 ${t.value}°（${t.zone}）：${t.verdict || ''}\n${cells}\n${valTxt}`);
      return;
    }
    if (type === 'brief') {
      const b: any = await this.insights.dailyBrief();
      const secs = (b.sections || []).slice(0, 6).map((s: any) => `${s.category} ${s.count} 条`).join('、');
      out.labels.push('每日晨报');
      out.facts.push(`【每日晨报】窗口 ${b.window}，共 ${b.total} 条资讯；分类分布：${secs}\n晨报正文：${stripRefs(b.narrative)}`);
      for (const c of (b.citations || []).slice(0, 12)) out.items.push({ title: c.title, source: c.source, url: c.url });
      return;
    }
    if (type === 'heat') {
      const h: any = await this.insights.topicHeat();
      const top = (h.topics || []).filter((t: any) => t.count > 0).slice(0, 10);
      out.labels.push('题材热度榜');
      out.facts.push(`【题材热度榜】（统计窗口共 ${h.total} 条资讯）\n${top.map((t: any, i: number) => `${i + 1}. ${t.name}：热度 ${t.heat}，命中 ${t.count} 条，覆盖 ${t.sources} 个来源，近 24h 新增 ${t.fresh} 条，海外 ${t.overseas} 条，趋势 ${t.trend}`).join('\n')}`);
      for (const t of top.slice(0, 6)) for (const n of (t.latest || []).slice(0, 2)) out.items.push({ title: n.title, source: n.source, url: n.url });
      return;
    }
    if (type === 'risk') {
      const r: any = await this.insights.riskRadar();
      const lvTxt = r.levels.map((l: any) => `${l.level}风险 ${l.count} 条`).join('，');
      const lines: string[] = [];
      for (const l of r.levels) for (const it of l.items.slice(0, 6)) {
        lines.push(`- [${l.level}] ${it.title}（${it.source}，信号：${it.signal}）`);
        out.items.push({ title: it.title, source: it.source, url: it.url, publishedAt: it.publishedAt });
      }
      out.labels.push('风险雷达');
      out.facts.push(`【风险雷达】${lvTxt}\n重点风险资讯：\n${lines.join('\n')}`);
      return;
    }
    if (type === 'signals') {
      const ev: any = await this.signals.evaluate();
      const enabled = (ev.signals || []).filter((s: any) => s.enabled);
      const globals = Object.entries(ev.globals || {}).map(([k, v]) => `${k}=${v ?? '缺口'}`).join('，');
      const lines: string[] = [];
      for (const s of enabled) {
        lines.push(`- 信号「${s.name}」：${s.text}；今日命中 ${s.hits?.length || 0} 个题材${s.hits?.length ? '（' + s.hits.map((h: any) => `${h.topic}：${Object.entries(h.values || {}).map(([k, v]) => `${k}=${v}`).join('/')}`).join('；') + '）' : ''}；近 7 日命中 ${s.backtest?.hitDays ?? '—'}/7 天`);
        for (const h of (s.hits || []).slice(0, 3)) for (const n of (h.topNews || []).slice(0, 2)) {
          out.items.push({ title: n.title, source: n.source, url: n.url, publishedAt: n.publishedAt });
        }
      }
      out.labels.push('自定义信号命中');
      out.facts.push(`【自定义信号】评估时间 ${fmtBj(ev.evaluatedAt)}，样本 ${ev.newsCount} 条资讯；大盘指标：${globals}\n${lines.join('\n') || '（无启用信号）'}`);
      return;
    }
    if (type === 'report') {
      let topic = String(ref.topic || '').trim();
      if (!topic) {
        const h: any = await this.insights.topicHeat();
        topic = h.topics?.[0]?.name || '';
      }
      if (!topic) return;
      const rep: any = await this.insights.report(topic);
      out.labels.push(`溯源研报：${rep.topic}`);
      const sum = Object.values(rep.summary || {}).map((v: any) => `${v.label}=${v.value}`).join('，');
      const fac = Object.values(rep.factors || {}).map((v: any) => `${v.label}=${v.value}`).join('，');
      const risks = (rep.risks || []).slice(0, 5).map((r: any) => `[${r.level}] ${r.title}`).join('；') || '未识别到风险信号';
      out.facts.push(`【溯源研报「${rep.topic}」】${rep.window}\n结论：${stripRefs(rep.verdict)}\n核心指标：${sum}\n四因子：${fac}\n风险信号：${risks}`);
      for (const r of (rep.references || []).slice(0, 15)) out.items.push({ title: r.title, source: r.source, url: r.url, publishedAt: r.publishedAt });
      return;
    }
    if (type === 'page') {
      const page = String(ref.page || '');
      if (page === 'attention') {
        await this.resolveOne({ type: 'market' }, out);
        await this.resolveOne({ type: 'brief' }, out);
      } else if (page === 'intelligence') {
        const news = await this.feed.find({ order: { publishedAt: 'DESC' }, take: 20 });
        out.labels.push('情报工作台最新资讯');
        out.facts.push(`【情报工作台 · 最新资讯】（最近 ${news.length} 条）\n${news.map((n, i) => `${i + 1}. ${n.title}（${n.source}，${fmtBj(n.publishedAt)}）`).join('\n')}`);
        for (const n of news.slice(0, 12)) out.items.push({ title: n.title, source: n.source, url: n.url, publishedAt: n.publishedAt, summary: n.summary });
      } else if (page === 'mining') {
        await this.resolveOne({ type: 'heat' }, out);
        await this.resolveOne({ type: 'risk' }, out);
      } else if (page === 'signals') {
        await this.resolveOne({ type: 'signals' }, out);
      } else if (page === 'report') {
        await this.resolveOne({ type: 'report', topic: ref.topic }, out);
      } else {
        out.facts.push(`【页面引用】暂不支持引用页面「${page}」`);
      }
      return;
    }
    out.facts.push(`【资料】未知引用类型：${type}`);
  }

  // ---------- 流式对话 ----------

  async streamChat(body: any, res: Response) {
    const content = String(body?.content || '').trim();
    if (!content) throw new BadRequestException('消息内容不能为空');
    if (content.length > 4000) throw new BadRequestException('消息过长（最多 4000 字）');
    const cfg = getLlmConfig();
    if (!cfg) throw new ServiceUnavailableException('LLM 未配置，无法对话（请在根 .env 配置 LLM_BASE_URL / LLM_API_KEY / LLM_MODEL）');

    const nowIso = new Date().toISOString();
    // 1) 会话：有则续聊，无则新建
    let session: ChatSession | null = null;
    if (body?.sessionId) session = await this.sessions.findOne({ where: { id: Number(body.sessionId) } });
    if (!session) {
      session = await this.sessions.save(this.sessions.create({
        title: content.replace(/\s+/g, ' ').slice(0, 28) || '新对话',
        createdAt: nowIso, updatedAt: nowIso,
      }));
    }
    const sessionId = session.id;

    // 2) 解析引用资料 → 事实 + 引用清单
    const refs = Array.isArray(body?.refs) ? body.refs : [];
    const resolved = await this.resolveRefs(refs);
    const citations: Citation[] = [];
    const seen = new Set<string>();
    for (const it of resolved.items) {
      if (citations.length >= 40) break;
      const key = (it.url || it.title || '').trim();
      if (!key || seen.has(key)) continue;
      seen.add(key);
      citations.push({ ref: citations.length + 1, title: it.title, source: it.source, url: it.url, publishedAt: it.publishedAt });
    }
    const validRefs = new Set(citations.map(c => c.ref));
    const refLabels = resolved.labels.slice();

    // 3) 落库用户消息
    const userMsg = await this.messages.save(this.messages.create({
      sessionId, role: 'user', content, reasoning: null,
      refsJson: JSON.stringify(refLabels), citationsJson: null,
      model: null, latencyMs: null, createdAt: nowIso,
    }));

    // 4) 历史（不含本条）→ LLM messages
    const all = await this.messages.find({ where: { sessionId }, order: { id: 'ASC' } });
    const history = all.filter(m => m.id !== userMsg.id).slice(-16);
    const llmMsgs: LlmMsg[] = [{ role: 'system', content: CHAT_SYSTEM_PROMPT }];
    for (const m of history) {
      if (m.role === 'assistant') { llmMsgs.push({ role: 'assistant', content: m.content }); continue; }
      const labels: string[] = this.parseJson(m.refsJson, []);
      const prefix = labels.length ? `【引用资料：${labels.join('；')}】\n` : '';
      llmMsgs.push({ role: 'user', content: prefix + m.content });
    }

    // 5) 组装本次用户消息（含参考资料与引用清单）
    let userPrompt = content;
    if (resolved.facts.length || citations.length) {
      const parts: string[] = [];
      parts.push('【参考资料】\n' + (resolved.facts.length ? resolved.facts.join('\n\n') : '（无结构化事实）'));
      if (citations.length) {
        parts.push('【引用清单】（正文引用新闻时只能用以下编号）\n' + citations.map(c => `[${c.ref}] ${c.title}（来源：${c.source || '未知'}，时间：${fmtBj(c.publishedAt)}）`).join('\n'));
      }
      parts.push('【用户问题】\n' + content);
      userPrompt = parts.join('\n\n');
    }
    llmMsgs.push({ role: 'user', content: userPrompt });

    // 6) SSE 输出
    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      'Connection': 'keep-alive',
      'X-Accel-Buffering': 'no',
    });
    (res as any).flushHeaders?.();
    const send = (event: string, data: any) => {
      if (res.writableEnded) return;
      res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    };
    send('meta', { sessionId, userMessageId: userMsg.id, citations, refLabels, model: cfg.model });

    const ac = new AbortController();
    res.on('close', () => { if (!res.writableEnded) ac.abort(); });

    try {
      const result = await streamChatCompletion(cfg, llmMsgs, {
        temperature: 0.4,
        maxTokens: 2400,
        timeoutMs: 120000,
        signal: ac.signal,
        onDelta: (c) => send(c.type, { d: c.delta }),
      });
      const finalContent = stripInvalidRefs(result.content, validRefs).trim();
      if (!finalContent && !result.aborted) throw new Error('模型返回空内容');
      if (finalContent || result.reasoning) {
        const saved = await this.messages.save(this.messages.create({
          sessionId, role: 'assistant', content: finalContent,
          reasoning: result.reasoning || null,
          refsJson: null, citationsJson: JSON.stringify(citations),
          model: result.model, latencyMs: result.latencyMs, createdAt: new Date().toISOString(),
        }));
        await this.sessions.update({ id: sessionId }, { updatedAt: new Date().toISOString() });
        send('done', {
          messageId: saved.id, content: finalContent, reasoning: result.reasoning || '',
          model: result.model, latencyMs: result.latencyMs, usage: result.usage,
          citations, aborted: !!result.aborted,
        });
      } else {
        send('error', { message: '生成已取消' });
      }
    } catch (e: any) {
      send('error', { message: String(e?.message || e).slice(0, 300) });
    } finally {
      if (!res.writableEnded) res.end();
    }
  }
}

@Controller('api/chat')
export class ChatController {
  constructor(private readonly svc: ChatService) {}

  @Get('sessions') sessions() { return this.svc.listSessions(); }
  @Get('sessions/:id') session(@Param('id') id: string) { return this.svc.getSession(Number(id)); }
  @Post('sessions/:id/rename') rename(@Param('id') id: string, @Body() b: any) { return this.svc.renameSession(Number(id), b?.title); }
  @Post('sessions/:id/remove') remove(@Param('id') id: string) { return this.svc.removeSession(Number(id)); }
  @Get('ref-options') refOptions() { return this.svc.refOptions(); }
  @Post('stream') stream(@Body() body: any, @Res() res: Response) { return this.svc.streamChat(body, res); }
}

@Module({
  imports: [
    TypeOrmModule.forFeature([ChatSession, ChatMessage, NewsFeed]),
    InsightsModule, MarketModule, SignalsModule,
  ],
  controllers: [ChatController],
  providers: [ChatService],
  exports: [ChatService],
})
export class ChatModule {}
