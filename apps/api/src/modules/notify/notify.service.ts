import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { NotifyChannel, NotifyLog } from '../../entities';

type AlertLike = { keyword: string; title: string; source?: string; url?: string };

/** webhook 脱敏：只保留协议+主机+末尾 6 位，中间打码，避免前端明文回显凭证 */
export function maskWebhook(url: string): string {
  if (!url) return '';
  try {
    const u = new URL(url);
    const tail = url.slice(-6);
    return `${u.protocol}//${u.host}/…${tail}`;
  } catch { return url.slice(0, 8) + '…' + url.slice(-6); }
}

@Injectable()
export class NotifyService {
  private readonly logger = new Logger('Notify');

  constructor(
    @InjectRepository(NotifyChannel) private channels: Repository<NotifyChannel>,
    @InjectRepository(NotifyLog) private logs: Repository<NotifyLog>,
  ) {}

  async listChannels() {
    const rows = await this.channels.find({ order: { id: 'DESC' } });
    return rows.map(c => ({ ...c, webhook: maskWebhook(c.webhook) }));
  }

  async addChannel(name: string, type: string, webhook: string, keywords: string[]) {
    if (!['wecom', 'dingtalk', 'feishu'].includes(type)) throw new Error('不支持的渠道类型（wecom/dingtalk/feishu）');
    if (!webhook || !/^https?:\/\//.test(webhook)) throw new Error('webhook 必须是 http(s) 地址');
    const c = this.channels.create({
      name: name.trim() || type, type, webhook: webhook.trim(), enabled: true,
      keywords: keywords.length ? JSON.stringify(keywords) : null,
      createdAt: new Date().toISOString(),
    });
    await this.channels.save(c);
    return { ok: true, id: c.id };
  }

  async toggleChannel(id: number, enabled: boolean) {
    await this.channels.update(id, { enabled });
    return { ok: true, id, enabled };
  }

  async removeChannel(id: number) {
    await this.channels.delete(id);
    await this.logs.delete({ channelId: id });
    return { ok: true };
  }

  async getLogs(limit = 50) {
    return this.logs.find({ order: { id: 'DESC' }, take: limit });
  }

  /** 构造各群机器人的消息体 */
  private payload(type: string, content: string): string {
    if (type === 'feishu') return JSON.stringify({ msg_type: 'text', content: { text: content } });
    // 企业微信 / 钉钉文本消息格式一致
    return JSON.stringify({ msgtype: 'text', text: { content } });
  }

  /** 单条推送：成功/失败都落日志，绝不抛错中断抓取 */
  private async send(channel: NotifyChannel, alert: AlertLike): Promise<boolean> {
    const content = `【实时资讯工作台·关注命中】\n「${alert.keyword}」命中\n${alert.title}${alert.source ? `\n来源：${alert.source}` : ''}${alert.url ? `\n原文：${alert.url}` : ''}`;
    let ok = true, error: string | null = null;
    try {
      const res = await fetch(channel.webhook, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: this.payload(channel.type, content),
        signal: AbortSignal.timeout(8000),
      });
      const text = await res.text();
      // 群机器人成功时 errcode=0（企微/钉钉）或 code=0（飞书）
      if (!res.ok) { ok = false; error = `HTTP ${res.status}: ${text.slice(0, 200)}`; }
      else if (/"errcode"\s*:\s*[1-9]/.test(text) || /"code"\s*:\s*[1-9]/.test(text)) {
        ok = false; error = text.slice(0, 200);
      }
    } catch (e: any) { ok = false; error = e?.message || String(e); }
    await this.logs.save(this.logs.create({
      channelId: channel.id, channel: channel.name, keyword: alert.keyword,
      title: alert.title, status: ok ? 'ok' : 'fail', error,
      createdAt: new Date().toISOString(),
    }));
    if (!ok) this.logger.warn(`推送失败 [${channel.name}]: ${error}`);
    return ok;
  }

  /** 批量分发：命中提醒生成后调用，按渠道 keywords 过滤，异步不阻塞抓取 */
  async dispatch(alerts: AlertLike[]): Promise<{ sent: number; failed: number }> {
    if (!alerts.length) return { sent: 0, failed: 0 };
    const channels = await this.channels.find({ where: { enabled: true } });
    if (!channels.length) return { sent: 0, failed: 0 };
    let sent = 0, failed = 0;
    for (const c of channels) {
      let kws: string[] = [];
      try { kws = c.keywords ? JSON.parse(c.keywords) : []; } catch { kws = []; }
      for (const a of alerts) {
        // 渠道设了关键词则只推命中的，未设则推全部命中
        if (kws.length && !kws.some(k => a.keyword.includes(k) || k.includes(a.keyword))) continue;
        const ok = await this.send(c, a);
        ok ? sent++ : failed++;
      }
    }
    return { sent, failed };
  }

  /** 测试推送：向指定渠道发一条固定测试消息 */
  async testChannel(id: number): Promise<{ ok: boolean; error?: string }> {
    const c = await this.channels.findOne({ where: { id } });
    if (!c) return { ok: false, error: '渠道不存在' };
    const ok = await this.send(c, { keyword: '测试', title: '推送测试消息', source: '实时资讯工作台' });
    return ok ? { ok: true } : { ok: false, error: '推送失败，请查看推送日志' };
  }
}
