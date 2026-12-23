import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Interval } from '@nestjs/schedule';
import { NewsFeed, WatchItem, Alert, SourceHealth } from '../../entities';
import { SOURCES, SourceDef, fetchSource, RawItem, getSources, rsshubStatus } from './sources';
import { dedupBatch, buildExistingIndex, fingerprint, selfTest, DedupOutcome } from './dedup';
import { NotifyService } from '../notify/notify.service';
import { hitWord } from '../insights/dictionary';

const CATEGORY_RULES: [string, string[]][] = [
  ['政策', ['政策', '监管', '国务院', '央行', '证监会', '发改委', '工信部', '法案', '规划', 'regulation', 'fed', 'tariff']],
  ['海外', ['美国', '美股', '美联储', '纳指', '道指', '特朗普', '欧洲', '日本', '原油', '布伦特', 'wall street', 'nasdaq', 'dow', 's&p', 'inflation']],
  ['科技', ['AI', '人工智能', '芯片', '半导体', '算力', '机器人', '模型', '发布', '谷歌', 'Meta', 'OpenAI', 'tech', 'software', 'chip', 'nvidia', 'apple']],
  ['公司', ['公司', '股份', '收购', '重组', '业绩', '营收', '中标', 'IPO', '减持', '公告', 'earnings', 'merger', 'shares']],
  ['新能源', ['光伏', '锂电', '储能', '核聚变', '新能源', '风电', '电动车', 'energy', 'ev ', 'battery']],
];

function categorize(title: string): string {
  for (const [cat, words] of CATEGORY_RULES) if (words.some(w => hitWord(title, w))) return cat;
  return '综合';
}

@Injectable()
export class IntelligenceService implements OnModuleInit {
  private readonly logger = new Logger('Intelligence');
  private busy = false;
  // 源启停状态（运行期，重启重置为 sources.ts 默认值）
  private sourceEnabled: Record<string, boolean> = Object.fromEntries(getSources().map(s => [s.id, s.enabled]));

  constructor(
    @InjectRepository(NewsFeed) private feed: Repository<NewsFeed>,
    @InjectRepository(WatchItem) private watch: Repository<WatchItem>,
    @InjectRepository(Alert) private alerts: Repository<Alert>,
    @InjectRepository(SourceHealth) private health: Repository<SourceHealth>,
    private readonly notify: NotifyService,
  ) {}

  // 最近一次去重统计（供数据质量看板展示）
  private lastDedup: DedupOutcome | null = null;
  private lastFetchAt: string | null = null;

  async onModuleInit() {
    const n = await this.feed.count();
    if (n === 0) {
      this.logger.log('首次启动，抓取实时资讯...');
      try { await this.fetchOnce(); } catch (e: any) { this.logger.warn('首抓失败: ' + e.message); }
    }
  }

  @Interval(5 * 60 * 1000)
  async autoFetch() {
    this.logger.log('定时抓取资讯...');
    try { await this.fetchOnce(); } catch (e: any) { this.logger.warn('定时抓取失败: ' + e.message); }
  }

  listSources() {
    return getSources().map(s => ({ id: s.id, name: s.name, region: s.region, kind: s.kind, url: s.url, enabled: this.sourceEnabled[s.id] ?? s.enabled }));
  }
  toggleSource(id: string, enabled: boolean) {
    if (!(id in this.sourceEnabled)) return { ok: false, error: 'unknown source' };
    this.sourceEnabled[id] = enabled; return { ok: true, id, enabled };
  }

  async fetchOnce(): Promise<{
    added: number; alerts: number; total: number; bySource: Record<string, number>;
    dedup: DedupOutcome | null; warnings: string[];
  }> {
    if (this.busy) return { added: 0, alerts: 0, total: await this.feed.count(), bySource: {}, dedup: this.lastDedup, warnings: [] };
    this.busy = true;
    let added = 0, alerts = 0;
    const bySource: Record<string, number> = {};
    const warnings: string[] = [];
    const pendingAlerts: { keyword: string; title: string; source: string; url: string }[] = [];
    try {
      const watches = await this.watch.find({ where: { enabled: true } });
      const active = getSources().filter(s => this.sourceEnabled[s.id] ?? s.enabled);
      const results = await Promise.all(active.map(async src => {
        let count = 0, error: string | null = null;
        try {
          const items = await fetchSource(src);
          count = items.length;
          bySource[src.name] = count;
          return items.map(x => ({ ...x, _source: src.name }));
        } catch (e: any) {
          error = e?.message || String(e);
          this.logger.warn(`源 ${src.name} 抓取失败: ${error}`);
          bySource[src.name] = 0;
          warnings.push(`${src.name}: ${error}`);
          return [] as (RawItem & { _source: string })[];
        } finally {
          // 源健康度落库
          await this.recordSourceHealth(src.name, count, error);
        }
      }));
      const rows = results.flat();

      // 采集体检：总量过低时告警（正常源全量应有 300+ 条）
      const COLLECT_MIN = 200;
      if (rows.length < COLLECT_MIN) {
        const msg = `采集量偏低：仅 ${rows.length} 条（阈值 ${COLLECT_MIN}），本次结果可能不完整`;
        this.logger.warn(msg);
        warnings.push(msg);
      }

      // 三层去重：与库内已有资讯 + 本批次内部同时去重
      const existing = await this.feed.find({ select: ['title', 'url', 'dedupeKey'] });
      const index = buildExistingIndex(existing);
      const { unique, outcome } = dedupBatch(rows, index);
      this.lastDedup = outcome;
      this.lastFetchAt = new Date().toISOString();

      for (const row of unique) {
        const title = String(row.title || '').trim();
        if (!title) continue;
        const dedupeKey = String(row.url || title).slice(0, 200);

        const matched = watches.filter(w => title.toLowerCase().includes(w.keyword.toLowerCase()));
        const news = this.feed.create({
          title,
          url: row.url || '',
          source: row._source || row.source || '未知来源',
          publishedAt: row.publishedAt,
          summary: (row.summary || '').slice(0, 300) || title,
          category: categorize(title),
          tags: JSON.stringify(matched.map(w => w.keyword)),
          matchedWatch: matched.length ? JSON.stringify(matched.map(w => w.keyword)) : null,
          isRead: false,
          createdAt: new Date().toISOString(),
          dedupeKey,
          dataKind: 'real',
          fingerprint: fingerprint(title),
        });
        await this.feed.save(news);
        added++;
        for (const w of matched) {
          await this.alerts.save(this.alerts.create({
            newsId: news.id, watchId: w.id, keyword: w.keyword,
            title, createdAt: new Date().toISOString(), isRead: false,
          }));
          alerts++;
          pendingAlerts.push({ keyword: w.keyword, title, source: news.source, url: news.url });
        }
      }
      // 命中提醒异步分发到已启用的群机器人渠道，不阻塞抓取主流程
      if (pendingAlerts.length) {
        setImmediate(() => {
          this.notify.dispatch(pendingAlerts)
            .then(r => { if (r.sent || r.failed) this.logger.log(`推送分发：成功 ${r.sent}，失败 ${r.failed}`); })
            .catch(e => this.logger.warn('推送分发异常: ' + e.message));
        });
      }
      return { added, alerts, total: await this.feed.count(), bySource, dedup: outcome, warnings };
    } finally { this.busy = false; }
  }

  private async recordSourceHealth(name: string, count: number, error: string | null) {
    let h = await this.health.findOne({ where: { source: name } });
    if (!h) h = this.health.create({ source: name, lastFetchAt: new Date().toISOString(), lastCount: count, successCount: error ? 0 : 1, failCount: error ? 1 : 0, totalItems: count, lastError: error });
    else {
      h.lastFetchAt = new Date().toISOString();
      h.lastCount = count;
      h.totalItems = (h.totalItems || 0) + count;
      if (error) { h.failCount = (h.failCount || 0) + 1; h.lastError = error; }
      else { h.successCount = (h.successCount || 0) + 1; h.lastError = null; }
    }
    await this.health.save(h);
  }

  /** 去重算法自检结果 */
  getDedupSelfTest() { return selfTest(); }

  /** 数据质量看板数据：去重漏斗 + 源健康度 + 数据三态分布 */
  async getQuality() {
    const [total, health, dedup] = await Promise.all([
      this.feed.count(),
      this.health.find({ order: { lastFetchAt: 'DESC' } }),
      Promise.resolve(this.lastDedup),
    ]);
    // 数据三态：当前全部为真实抓取（real）；demo/inferred 通过种子与推断层另行标注
    const byKind = await this.feed.createQueryBuilder('n')
      .select('n.data_kind', 'kind').addSelect('COUNT(*)', 'cnt')
      .groupBy('n.data_kind').getRawMany();
    const kindMap: Record<string, number> = { real: 0, demo: 0, inferred: 0 };
    for (const r of byKind) kindMap[r.kind] = Number(r.cnt);
    // 覆盖兜底：库里已有但未打标的算作 real
    if (!kindMap.real && total) kindMap.real = total;

    const healthySources = health.filter(h => h.failCount === 0 || h.successCount > h.failCount).length;
    const failingSources = health.filter(h => h.lastError).length;
    return {
      total,
      dataKinds: kindMap,
      dedup: dedup || { collected: 0, urlDup: 0, l1Dup: 0, l2Dup: 0, l3Dup: 0, kept: 0, dropped: 0 },
      lastFetchAt: this.lastFetchAt,
      sources: health.map(h => ({
        source: h.source, lastFetchAt: h.lastFetchAt, lastCount: h.lastCount,
        successCount: h.successCount, failCount: h.failCount, totalItems: h.totalItems,
        lastError: h.lastError,
        status: h.lastError ? 'fail' : h.lastCount === 0 ? 'empty' : 'ok',
      })),
      summary: { healthySources, failingSources, totalSources: health.length },
    };
  }

  async getFeed(limit = 60, category?: string, source?: string) {
    const qb = this.feed.createQueryBuilder('n').orderBy('n.publishedAt', 'DESC').take(limit);
    if (category && category !== '全部') qb.andWhere('n.category = :category', { category });
    if (source && source !== '全部') qb.andWhere('n.source = :source', { source });
    return qb.getMany();
  }
  async getSources() { return this.listSources(); }
  getRsshub() { return rsshubStatus(); }

  async getWatchlist() { return this.watch.find({ order: { id: 'DESC' } }); }

  private async backfillForWatch(item: WatchItem): Promise<number> {
    const news = await this.feed.find({ order: { publishedAt: 'DESC' }, take: 300 });
    let hit = 0;
    for (const n of news) {
      if (!n.title.toLowerCase().includes(item.keyword.toLowerCase())) continue;
      const dup = await this.alerts.findOne({ where: { newsId: n.id, watchId: item.id } });
      if (dup) continue;
      let tags: string[] = [];
      try { tags = JSON.parse(n.matchedWatch || '[]'); } catch { tags = []; }
      if (!tags.includes(item.keyword)) tags.push(item.keyword);
      n.matchedWatch = JSON.stringify(tags);
      await this.feed.save(n);
      await this.alerts.save(this.alerts.create({
        newsId: n.id, watchId: item.id, keyword: item.keyword,
        title: n.title, createdAt: new Date().toISOString(), isRead: false,
      }));
      hit++;
    }
    return hit;
  }

  async addWatch(keyword: string, type = '题材', note = '') {
    const exist = await this.watch.findOne({ where: { keyword } });
    if (exist) return exist;
    const item = await this.watch.save(this.watch.create({ keyword, type, note, enabled: true, createdAt: new Date().toISOString() }));
    await this.backfillForWatch(item);
    return item;
  }
  async toggleWatch(id: number, enabled: boolean) {
    await this.watch.update(id, { enabled });
    const item = await this.watch.findOne({ where: { id } });
    if (enabled && item) await this.backfillForWatch(item);
    return item;
  }
  async removeWatch(id: number) { await this.watch.delete(id); return { ok: true }; }

  async getNewsById(id: number) { return this.feed.findOne({ where: { id } }); }
  async getAlerts(limit = 50) { return this.alerts.createQueryBuilder('a').orderBy('a.id', 'DESC').take(limit).getMany(); }
  async readAlert(id: number) { await this.alerts.update(id, { isRead: true }); return { ok: true }; }
  async readAllAlerts() { await this.alerts.update({ isRead: false }, { isRead: true }); return { ok: true }; }
  async unreadCount() { return this.alerts.count({ where: { isRead: false } }); }
}
