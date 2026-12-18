import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { NewsFeed } from '../../entities';
import {
  TOPIC_DICT, BUCKET_RULES, matchTopic, matchBucket, matchRisk, isOverseas,
} from './dictionary';

type Row = {
  id: number; title: string; url: string; source: string;
  publishedAt: string; summary: string; category: string;
};

function day(iso?: string): string {
  return (iso || '').slice(0, 10) || 'unknown';
}
function hoursAgo(iso?: string): number {
  if (!iso) return 999;
  return (Date.now() - new Date(iso).getTime()) / 3600000;
}
function clamp(n: number, min = 0, max = 100) { return Math.max(min, Math.min(max, n)); }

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
    }));
  }

  // ============ L1 聚合 ============

  /** 题材热度榜：命中词频 + 来源广度 + 近 24h 加速度，合成热度分 */
  async topicHeat() {
    const list = await this.rows();
    const stats = TOPIC_DICT.map(d => {
      const hits = list.filter(n => matchTopic(n.title).includes(d.name));
      const sources = new Set(hits.map(n => n.source).filter(Boolean));
      const fresh = hits.filter(n => hoursAgo(n.publishedAt) <= 24).length;
      const overseasHits = hits.filter(n => isOverseas(n.source)).length;
      // 热度 = 条数(40%) + 来源广度(30%) + 近24h新鲜度(30%)
      const heat = Math.round(clamp(
        Math.min(hits.length, 40) * 1.0 +
        Math.min(sources.size, 10) * 3.0 +
        Math.min(fresh, 20) * 1.5,
      ));
      return {
        name: d.name, color: d.color, heat, count: hits.length,
        sources: sources.size, fresh, overseas: overseasHits,
        trend: fresh >= 3 ? 'up' : fresh === 0 ? 'flat' : 'steady',
        latest: hits.slice(0, 3).map(n => ({ id: n.id, title: n.title, source: n.source, url: n.url })),
      };
    }).sort((a, b) => b.heat - a.heat);
    return { total: list.length, topics: stats, generatedAt: new Date().toISOString() };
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

  /** 盘前简报：近 24h 按分类摘要，每条 feed 生成要点句 */
  async dailyBrief() {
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
      // 取最新 6 条，标题即要点，附来源
      points: items.slice(0, 6).map(n => ({
        id: n.id, text: n.title, source: n.source, url: n.url, time: n.publishedAt,
      })),
    })).sort((a, b) => b.count - a.count);
    return {
      window: '近 24 小时', total: fresh.length, sections,
      generatedAt: new Date().toISOString(),
    };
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
      list.filter(n => day(n.publishedAt) === d && words.some(w => n.title.toLowerCase().includes(w))).length;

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
