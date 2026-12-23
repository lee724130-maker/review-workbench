import {
  Entity, PrimaryGeneratedColumn, Column, ManyToOne, OneToMany, JoinColumn, CreateDateColumn,
} from 'typeorm';

@Entity('agents')
export class Agent {
  @PrimaryGeneratedColumn() id: number;
  @Column({ unique: true }) code: string;
  @Column() name: string;
  @Column({ name: 'group_name' }) groupName: string;
  @Column({ default: true }) enabled: boolean;
  @Column({ default: 0 }) sort: number;
  @Column({ nullable: true }) icon: string;
  @Column({ nullable: true }) title: string;
  @Column({ type: 'text', nullable: true }) desc: string;
  @Column({ nullable: true }) view: string;
}

@Entity('trade_days')
export class TradeDay {
  @PrimaryGeneratedColumn() id: number;
  @Column({ type: 'date', unique: true }) date: string;
  @Column({ name: 'sentiment_score', type: 'float', nullable: true }) sentimentScore: number;
  @Column({ type: 'text', nullable: true }) note: string;
}

@Entity('stocks')
export class Stock {
  @PrimaryGeneratedColumn() id: number;
  @Column({ unique: true }) code: string;
  @Column() name: string;
  @Column({ nullable: true }) board: string;
  @Column({ nullable: true }) sector: string;
}

@Entity('attributions')
export class Attribution {
  @PrimaryGeneratedColumn() id: number;
  @Column({ name: 'trade_day_id' }) tradeDayId: number;
  @ManyToOne(() => TradeDay) @JoinColumn({ name: 'trade_day_id' }) tradeDay: TradeDay;
  @Column() bucket: string;
  @Column() count: number;
  @Column({ type: 'float' }) pct: number;
  @Column() sort: number;
  @Column({ nullable: true }) color: string;
}

@Entity('topics')
export class Topic {
  @PrimaryGeneratedColumn() id: number;
  @Column({ name: 'trade_day_id' }) tradeDayId: number;
  @ManyToOne(() => TradeDay) @JoinColumn({ name: 'trade_day_id' }) tradeDay: TradeDay;
  @Column() name: string;
  @Column({ name: 'stock_count' }) stockCount: number;
  @Column({ type: 'text', nullable: true }) chain: string;
  @Column({ type: 'text', nullable: true }) source: string;
  @Column({ type: 'text', nullable: true }) reasoning: string;
  @Column({ nullable: true }) tag1: string;
  @Column({ nullable: true }) tag2: string;
  @Column() sort: number;
  @OneToMany(() => TopicTimeline, t => t.topic, { cascade: true }) timelines: TopicTimeline[];
}

@Entity('topic_timeline')
export class TopicTimeline {
  @PrimaryGeneratedColumn() id: number;
  @Column({ name: 'topic_id' }) topicId: number;
  @ManyToOne(() => Topic, t => t.timelines) @JoinColumn({ name: 'topic_id' }) topic: Topic;
  @Column({ name: 'time_point' }) timePoint: string;
  @Column({ name: 'position', type: 'float' }) position: number;
  @Column({ type: 'float' }) strength: number;
  @Column({ nullable: true }) kind: string;
}

@Entity('news_items')
export class NewsItem {
  @PrimaryGeneratedColumn() id: number;
  @Column({ name: 'trade_day_id' }) tradeDayId: number;
  @ManyToOne(() => TradeDay) @JoinColumn({ name: 'trade_day_id' }) tradeDay: TradeDay;
  @Column({ type: 'text' }) title: string;
  @Column({ type: 'text', nullable: true }) content: string;
  @Column({ nullable: true }) source: string;
  @Column({ name: 'published_at', nullable: true }) publishedAt: string;
  @Column({ type: 'float', default: 0 }) heat: number;
  @Column() sort: number;
}

@Entity('overseas_indices')
export class OverseasIndex {
  @PrimaryGeneratedColumn() id: number;
  @Column({ name: 'trade_day_id' }) tradeDayId: number;
  @ManyToOne(() => TradeDay) @JoinColumn({ name: 'trade_day_id' }) tradeDay: TradeDay;
  @Column() name: string;
  @Column() pct: string;
  @Column() value: string;
  @Column({ name: 'series_json', type: 'text', nullable: true }) seriesJson: string;
  @Column({ type: 'float' }) width: number;
  @Column({ default: 0 }) sort: number;
}

@Entity('sectors')
export class Sector {
  @PrimaryGeneratedColumn() id: number;
  @Column({ name: 'trade_day_id' }) tradeDayId: number;
  @ManyToOne(() => TradeDay) @JoinColumn({ name: 'trade_day_id' }) tradeDay: TradeDay;
  @Column() name: string;
  @Column() code: string;
  @Column() pct: string;
  @Column({ default: true }) up: boolean;
  @Column({ type: 'float' }) width: number;
  @Column({ default: 0 }) sort: number;
}

@Entity('risk_items')
export class RiskItem {
  @PrimaryGeneratedColumn() id: number;
  @Column({ name: 'trade_day_id' }) tradeDayId: number;
  @ManyToOne(() => TradeDay) @JoinColumn({ name: 'trade_day_id' }) tradeDay: TradeDay;
  @Column() level: string;
  @Column() title: string;
  @Column({ type: 'text', nullable: true }) detail: string;
  @Column({ type: 'text', nullable: true }) color: string;
  @Column({ default: 0 }) sort: number;
}

@Entity('factor_records')
export class FactorRecord {
  @PrimaryGeneratedColumn() id: number;
  @Column({ name: 'trade_day_id' }) tradeDayId: number;
  @ManyToOne(() => TradeDay) @JoinColumn({ name: 'trade_day_id' }) tradeDay: TradeDay;
  @Column() factor: string;
  @Column() behavior: string;
  @Column({ type: 'float' }) strength: number;
  @Column({ name: 'last_time', nullable: true }) lastTime: string;
  @Column({ default: 0 }) sort: number;
}

@Entity('ledger_runs')
export class LedgerRun {
  @PrimaryGeneratedColumn() id: number;
  @Column({ name: 'trade_day_id' }) tradeDayId: number;
  @ManyToOne(() => TradeDay) @JoinColumn({ name: 'trade_day_id' }) tradeDay: TradeDay;
  @Column({ name: 'started_at', nullable: true }) startedAt: string;
  @Column({ name: 'finished_at', nullable: true }) finishedAt: string;
  @Column({ default: 'running' }) status: string;
  @Column({ name: 'summary_json', type: 'text', nullable: true }) summaryJson: string;
  @CreateDateColumn({ name: 'created_at' }) createdAt: Date;
}

@Entity('news_feed')
export class NewsFeed {
  @PrimaryGeneratedColumn() id: number;
  @Column({ type: 'text' }) title: string;
  @Column({ type: 'text', nullable: true }) url: string;
  @Column({ nullable: true }) source: string;
  @Column({ name: 'published_at', nullable: true }) publishedAt: string;
  @Column({ type: 'text', nullable: true }) summary: string;
  @Column({ nullable: true }) category: string;
  @Column({ type: 'text', nullable: true }) tags: string;
  @Column({ name: 'matched_watch', type: 'text', nullable: true }) matchedWatch: string;
  @Column({ name: 'is_read', default: false }) isRead: boolean;
  @Column({ name: 'created_at' }) createdAt: string;
  @Column({ name: 'dedupe_key', unique: true, nullable: true }) dedupeKey: string;
  // 数据三态：real=真实抓取 / demo=演示种子 / inferred=推断结论
  @Column({ name: 'data_kind', default: 'real' }) dataKind: string;
  // 去重指纹（L1 标题哈希 + L2 SimHash 分块），用于跨批次幂等
  @Column({ name: 'fingerprint', nullable: true }) fingerprint: string;
}

@Entity('source_health')
export class SourceHealth {
  @PrimaryGeneratedColumn() id: number;
  @Column({ unique: true }) source: string;
  @Column({ name: 'last_fetch_at', nullable: true }) lastFetchAt: string;
  @Column({ name: 'last_count', default: 0 }) lastCount: number;
  @Column({ name: 'success_count', default: 0 }) successCount: number;
  @Column({ name: 'fail_count', default: 0 }) failCount: number;
  @Column({ name: 'total_items', default: 0 }) totalItems: number;
  @Column({ name: 'last_error', nullable: true, type: 'text' }) lastError: string;
}

@Entity('watchlist')
export class WatchItem {
  @PrimaryGeneratedColumn() id: number;
  @Column() keyword: string;
  @Column({ default: '题材' }) type: string;
  @Column({ nullable: true }) note: string;
  @Column({ default: true }) enabled: boolean;
  @Column({ name: 'created_at' }) createdAt: string;
}

@Entity('alerts')
export class Alert {
  @PrimaryGeneratedColumn() id: number;
  @Column({ name: 'news_id' }) newsId: number;
  @Column({ name: 'watch_id' }) watchId: number;
  @Column() keyword: string;
  @Column({ type: 'text' }) title: string;
  @Column({ name: 'created_at' }) createdAt: string;
  @Column({ name: 'is_read', default: false }) isRead: boolean;
}

@Entity('notify_channels')
export class NotifyChannel {
  @PrimaryGeneratedColumn() id: number;
  @Column() name: string;
  @Column() type: string; // wecom | dingtalk | feishu
  @Column({ type: 'text' }) webhook: string;
  @Column({ default: true }) enabled: boolean;
  @Column({ name: 'keywords', nullable: true, type: 'text' }) keywords: string; // JSON 数组；空=全部命中都推
  @Column({ name: 'created_at' }) createdAt: string;
}

@Entity('notify_logs')
export class NotifyLog {
  @PrimaryGeneratedColumn() id: number;
  @Column({ name: 'channel_id' }) channelId: number;
  @Column() channel: string;
  @Column({ nullable: true }) keyword: string;
  @Column({ type: 'text' }) title: string;
  @Column() status: string; // ok | fail
  @Column({ nullable: true, type: 'text' }) error: string;
  @Column({ name: 'created_at' }) createdAt: string;
}

@Entity('signals')
export class Signal {
  @PrimaryGeneratedColumn() id: number;
  @Column() name: string;
  @Column({ nullable: true, type: 'text' }) description: string;
  @Column({ default: true }) enabled: boolean;
  @Column({ name: 'conditions_json', type: 'text' }) conditionsJson: string; // JSON: [{metric,op,value}]
  @Column({ name: 'created_at' }) createdAt: string;
  @Column({ name: 'updated_at', nullable: true }) updatedAt: string;
  @Column({ name: 'last_hit_at', nullable: true }) lastHitAt: string;
}

@Entity('chat_sessions')
export class ChatSession {
  @PrimaryGeneratedColumn() id: number;
  @Column({ length: 120, default: '新对话' }) title: string;
  @Column({ name: 'created_at' }) createdAt: string;
  @Column({ name: 'updated_at', nullable: true }) updatedAt: string;
}

@Entity('chat_messages')
export class ChatMessage {
  @PrimaryGeneratedColumn() id: number;
  @Column({ name: 'session_id' }) sessionId: number;
  @Column({ length: 16 }) role: string; // user | assistant
  @Column({ type: 'longtext' }) content: string;
  @Column({ type: 'longtext', nullable: true }) reasoning: string | null;
  @Column({ name: 'refs_json', type: 'text', nullable: true }) refsJson: string | null; // 用户消息引用的资料
  @Column({ name: 'citations_json', type: 'text', nullable: true }) citationsJson: string | null; // 助手回答用到的引用清单
  @Column({ length: 64, nullable: true }) model: string | null;
  @Column({ name: 'latency_ms', nullable: true }) latencyMs: number | null;
  @Column({ name: 'created_at' }) createdAt: string;
}

@Entity('ai_cache')
export class AiCache {
  @PrimaryGeneratedColumn() id: number;
  @Column({ unique: true, length: 120 }) cacheKey: string;
  @Column({ type: 'longtext' }) payloadJson: string;
  @Column({ name: 'created_at' }) createdAt: string;
  @Column({ name: 'updated_at', nullable: true }) updatedAt: string;
}

export const ENTITIES = [Agent, TradeDay, Stock, Attribution, Topic, TopicTimeline,
  NewsItem, OverseasIndex, Sector, RiskItem, FactorRecord, LedgerRun,
  NewsFeed, WatchItem, Alert, SourceHealth, NotifyChannel, NotifyLog, Signal,
  ChatSession, ChatMessage, AiCache];
