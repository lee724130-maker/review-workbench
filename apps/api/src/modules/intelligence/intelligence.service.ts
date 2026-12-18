import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Interval } from '@nestjs/schedule';
import { NewsFeed, WatchItem, Alert } from '../../entities';
import { SOURCES, SourceDef, fetchSource, RawItem } from './sources';

const CATEGORY_RULES: [string, string[]][] = [
  ['政策', ['政策', '监管', '国务院', '央行', '证监会', '发改委', '工信部', '法案', '规划', 'regulation', 'fed', 'tariff']],
  ['海外', ['美国', '美股', '美联储', '纳指', '道指', '特朗普', '欧洲', '日本', '原油', '布伦特', 'wall street', 'nasdaq', 'dow', 's&p', 'inflation']],
  ['科技', ['AI', '人工智能', '芯片', '半导体', '算力', '机器人', '模型', '发布', '谷歌', 'Meta', 'OpenAI', 'tech', 'software', 'chip', 'nvidia', 'apple']],
  ['公司', ['公司', '股份', '收购', '重组', '业绩', '营收', '中标', 'IPO', '减持', '公告', 'earnings', 'merger', 'shares']],
  ['新能源', ['光伏', '锂电', '储能', '核聚变', '新能源', '风电', '电动车', 'energy', 'ev ', 'battery']],
];

function categorize(title: string): string {
  const t = title.toLowerCase();
  for (const [cat, words] of CATEGORY_RULES) if (words.some(w => t.includes(w.toLowerCase()))) return cat;
  return '综合';
}

@Injectable()
export class IntelligenceService implements OnModuleInit {
  private readonly logger = new Logger('Intelligence');
  private busy = false;
  // 源启停状态（运行期，重启重置为 sources.ts 默认值）
  private sourceEnabled: Record<string, boolean> = Object.fromEntries(SOURCES.map(s => [s.id, s.enabled]));

  constructor(
    @InjectRepository(NewsFeed) private feed: Repository<NewsFeed>,
    @InjectRepository(WatchItem) private watch: Repository<WatchItem>,
    @InjectRepository(Alert) private alerts: Repository<Alert>,
  ) {}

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
    return SOURCES.map(s => ({ id: s.id, name: s.name, region: s.region, kind: s.kind, url: s.url, enabled: this.sourceEnabled[s.id] }));
  }
  toggleSource(id: string, enabled: boolean) {
    if (!(id in this.sourceEnabled)) return { ok: false, error: 'unknown source' };
    this.sourceEnabled[id] = enabled; return { ok: true, id, enabled };
  }

  async fetchOnce(): Promise<{ added: number; alerts: number; total: number; bySource: Record<string, number> }> {
    if (this.busy) return { added: 0, alerts: 0, total: await this.feed.count(), bySource: {} };
    this.busy = true;
    let added = 0, alerts = 0;
    const bySource: Record<string, number> = {};
    try {
      const watches = await this.watch.find({ where: { enabled: true } });
      const active = SOURCES.filter(s => this.sourceEnabled[s.id]);
      const results = await Promise.all(active.map(async src => {
        try {
          const items = await fetchSource(src);
          bySource[src.name] = items.length;
          return items.map(x => ({ ...x, _source: src.name }));
        } catch (e: any) {
          this.logger.warn(`源 ${src.name} 抓取失败: ${e.message}`);
          bySource[src.name] = 0;
          return [] as (RawItem & { _source: string })[];
        }
      }));
      const rows = results.flat();

      for (const row of rows) {
        const title = String(row.title || '').trim();
        if (!title) continue;
        const dedupeKey = String(row.url || title).slice(0, 200);
        const exists = await this.feed.findOne({ where: { dedupeKey } });
        if (exists) continue;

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
        });
        await this.feed.save(news);
        added++;
        for (const w of matched) {
          await this.alerts.save(this.alerts.create({
            newsId: news.id, watchId: w.id, keyword: w.keyword,
            title, createdAt: new Date().toISOString(), isRead: false,
          }));
          alerts++;
        }
      }
      return { added, alerts, total: await this.feed.count(), bySource };
    } finally { this.busy = false; }
  }

  async getFeed(limit = 60, category?: string, source?: string) {
    const qb = this.feed.createQueryBuilder('n').orderBy('n.publishedAt', 'DESC').take(limit);
    if (category && category !== '全部') qb.andWhere('n.category = :category', { category });
    if (source && source !== '全部') qb.andWhere('n.source = :source', { source });
    return qb.getMany();
  }
  async getSources() { return this.listSources(); }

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
