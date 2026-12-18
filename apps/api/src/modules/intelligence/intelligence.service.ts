import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Cron, CronExpression, Interval } from '@nestjs/schedule';
import { NewsFeed, WatchItem, Alert } from '../../entities';

const SINA_URL = 'https://feed.mix.sina.com.cn/api/roll/get?pageid=153&lid=2516&num=40';
// 财经相关的滚动频道（多拉几类，覆盖宏观/公司/市场）
const CHANNELS = [
  { lid: 2516, name: '财经滚动' },
  { lid: 2517, name: 'A股公司' },
  { lid: 2518, name: '市场动态' },
];

const CATEGORY_RULES: [string, string[]][] = [
  ['政策', ['政策', '监管', '国务院', '央行', '证监会', '发改委', '工信部', '法案', '规划']],
  ['海外', ['美国', '美股', '美联储', '纳指', '道指', '特朗普', '欧洲', '日本', '原油', '布伦特']],
  ['科技', ['AI', '人工智能', '芯片', '半导体', '算力', '机器人', '模型', '发布', '谷歌', 'Meta', 'OpenAI']],
  ['公司', ['公司', '股份', '收购', '重组', '业绩', '营收', '中标', 'IPO', '减持', '公告']],
  ['新能源', ['光伏', '锂电', '储能', '核聚变', '新能源', '风电', '电动车']],
];

function categorize(title: string): string {
  for (const [cat, words] of CATEGORY_RULES) if (words.some(w => title.includes(w))) return cat;
  return '综合';
}
function tsToIso(ts: string): string {
  const n = Number(ts);
  return isNaN(n) ? new Date().toISOString() : new Date(n * 1000).toISOString();
}

@Injectable()
export class IntelligenceService implements OnModuleInit {
  private readonly logger = new Logger('Intelligence');
  private busy = false;

  async onModuleInit() {
    const n = await this.feed.count();
    if (n === 0) {
      this.logger.log('首次启动，抓取实时资讯...');
      try { await this.fetchOnce(); } catch (e: any) { this.logger.warn('首抓失败: ' + e.message); }
    }
  }

  constructor(
    @InjectRepository(NewsFeed) private feed: Repository<NewsFeed>,
    @InjectRepository(WatchItem) private watch: Repository<WatchItem>,
    @InjectRepository(Alert) private alerts: Repository<Alert>,
  ) {}

  // 每 5 分钟自动抓取一次，实现 24 小时持续更新
  @Interval(5 * 60 * 1000)
  async autoFetch() {
    this.logger.log('定时抓取资讯...');
    try { await this.fetchOnce(); } catch (e: any) { this.logger.warn('定时抓取失败: ' + e.message); }
  }

  async fetchOnce(): Promise<{ added: number; alerts: number; total: number }> {
    if (this.busy) return { added: 0, alerts: 0, total: await this.feed.count() };
    this.busy = true;
    let added = 0, alerts = 0;
    try {
      const watches = await this.watch.find({ where: { enabled: true } });
      const rows: any[] = [];
      for (const ch of CHANNELS) {
        try {
          const res = await fetch(`${SINA_URL.replace('2516', String(ch.lid))}`, {
            headers: { 'User-Agent': 'Mozilla/5.0' },
            signal: AbortSignal.timeout(10000),
          });
          const json: any = await res.json();
          (json?.result?.data || []).forEach((x: any) => rows.push({ ...x, _channel: ch.name }));
        } catch (e: any) { this.logger.warn(`频道 ${ch.name} 抓取失败: ${e.message}`); }
      }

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
          source: row.media_name || row._channel || '新浪财经',
          publishedAt: tsToIso(row.ctime || row.intime),
          summary: (row.intro || row.summary || '').slice(0, 300) || title,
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
      return { added, alerts, total: await this.feed.count() };
    } finally { this.busy = false; }
  }

  async getFeed(limit = 60, category?: string) {
    const qb = this.feed.createQueryBuilder('n').orderBy('n.publishedAt', 'DESC').take(limit);
    if (category && category !== '全部') qb.where('n.category = :category', { category });
    return qb.getMany();
  }

  async getWatchlist() { return this.watch.find({ order: { id: 'DESC' } }); }

  // 用单个关注词回填匹配已有资讯，让"加关注"立刻能看到命中
  private async backfillForWatch(item: WatchItem): Promise<number> {
    const news = await this.feed.find({ order: { publishedAt: 'DESC' }, take: 200 });
    let hit = 0;
    for (const n of news) {
      if (!n.title.toLowerCase().includes(item.keyword.toLowerCase())) continue;
      // 已有提醒则跳过（避免重复）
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

  async getAlerts(limit = 50) {
    return this.alerts.createQueryBuilder('a').orderBy('a.id', 'DESC').take(limit).getMany();
  }
  async readAlert(id: number) { await this.alerts.update(id, { isRead: true }); return { ok: true }; }
  async readAllAlerts() { await this.alerts.update({ isRead: false }, { isRead: true }); return { ok: true }; }
  async unreadCount() { return this.alerts.count({ where: { isRead: false } }); }
}
