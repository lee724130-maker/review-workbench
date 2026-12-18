import React, { useEffect, useState, useCallback } from 'react';
import { intel } from '../api';
import { message, Modal, Input, Select, Button } from 'antd';

const CATS = ['全部', '综合', '政策', '海外', '科技', '公司', '新能源'];
const CAT_COLOR: Record<string, string> = {
  政策: '#7b61c9', 海外: '#d9752b', 科技: '#2f6fd0', 公司: '#12924a', 新能源: '#c8871a', 综合: '#9aa2b1',
};

function fmtTime(iso: string) {
  if (!iso) return '';
  const d = new Date(iso);
  const diff = (Date.now() - d.getTime()) / 1000;
  if (diff < 60) return '刚刚';
  if (diff < 3600) return `${Math.floor(diff / 60)} 分钟前`;
  if (diff < 86400) return `${Math.floor(diff / 3600)} 小时前`;
  return d.toLocaleString('zh-CN', { hour12: false, month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });
}

export default function Intelligence() {
  const [feed, setFeed] = useState<any[]>([]);
  const [watch, setWatch] = useState<any[]>([]);
  const [alerts, setAlerts] = useState<any[]>([]);
  const [unread, setUnread] = useState(0);
  const [cat, setCat] = useState('全部');
  const [auto, setAuto] = useState(true);
  const [fetching, setFetching] = useState(false);
  const [kw, setKw] = useState('');
  const [detail, setDetail] = useState<any>(null);
  const [lastFetch, setLastFetch] = useState('');

  const load = useCallback(async (category = cat, silent = false) => {
    try {
      const [f, w, a, u] = await Promise.all([intel.feed(80, category), intel.watchlist(), intel.alerts(40), intel.unread()]);
      setFeed(f); setWatch(w); setAlerts(a); setUnread(u.count);
      if (!silent) setLastFetch(new Date().toLocaleTimeString('zh-CN', { hour12: false }));
    } catch (e: any) { if (!silent) message.error('加载失败：' + e.message); }
  }, [cat]);

  useEffect(() => { load(cat); }, [cat, load]);
  useEffect(() => {
    if (!auto) return;
    const t = setInterval(() => { intel.fetch().then(() => load(cat, true)).catch(() => {}); }, 60_000);
    return () => clearInterval(t);
  }, [auto, cat, load]);

  const manualFetch = async () => {
    setFetching(true);
    try {
      const r: any = await intel.fetch();
      await load(cat, true);
      message.success(`抓取完成：新增 ${r.added} 条，命中关注 ${r.alerts} 条`);
      setLastFetch(new Date().toLocaleTimeString('zh-CN', { hour12: false }));
    } catch (e: any) { message.error('抓取失败：' + e.message); }
    setFetching(false);
  };

  const addWatch = async () => {
    const k = kw.trim();
    if (!k) return message.warning('请输入要关注的关键词');
    try { await intel.addWatch(k, '关键词'); setKw(''); await load(cat, true); message.success(`已关注「${k}」，新资讯命中会提醒`); }
    catch (e: any) { message.error(e.message); }
  };

  const toggleWatch = async (id: number, enabled: boolean) => { await intel.toggleWatch(id, enabled); await load(cat, true); };
  const removeWatch = async (id: number) => { await intel.removeWatch(id); await load(cat, true); message.success('已取消关注'); };
  const readAlert = async (id: number) => { await intel.readAlert(id); await load(cat, true); setDetail(null); };

  const activeWatch = watch.filter(w => w.enabled);

  return <>
    <div className="vhead">
      <div className="crumb">afa 因子复盘工作台 / <b>情报工作台</b></div>
      <h1>情报工作台</h1>
      <p>让资讯为你所用：实时抓取财经资讯 → 自动分类打标 → 命中你的关注词即提醒 → 点开原文、加入关注、持续追踪。此刻的资讯是决策的起点，不是噪音。</p>
    </div>

    <div className="intel-stats">
      <div className="stat"><span className="stat-n">{feed.length}</span><span className="stat-l">当前资讯（本次筛选）</span></div>
      <div className="stat"><span className="stat-n" style={{ color: 'var(--blue)' }}>{activeWatch.length}</span><span className="stat-l">关注中的关键词</span></div>
      <div className="stat"><span className="stat-n" style={{ color: 'var(--red)' }}>{unread}</span><span className="stat-l">未读命中提醒</span></div>
      <div className="stat" style={{ marginLeft: 'auto', alignItems: 'flex-end' }}>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <span className="chip" onClick={() => setAuto(a => !a)} style={{ borderColor: auto ? 'var(--green)' : 'var(--line)', color: auto ? 'var(--green)' : 'var(--muted)' }}>
            <span style={{ display: 'inline-block', width: 6, height: 6, borderRadius: '50%', background: auto ? 'var(--green)' : 'var(--muted)', marginRight: 5 }} />
            {auto ? '自动刷新 每60秒' : '自动刷新已关'}
          </span>
          <button className="btn" onClick={manualFetch} disabled={fetching}>{fetching ? '抓取中…' : '立即抓取'}</button>
        </div>
        <span className="stat-l">最近更新 {lastFetch || '—'} · 后端每 5 分钟自动抓取</span>
      </div>
    </div>

    <div className="intel-grid">
      <aside className="intel-col intel-watch">
        <div className="intel-col-head">
          <b>我的关注</b>
          <span style={{ fontSize: 10, color: 'var(--muted)' }}>{activeWatch.length} 个生效</span>
        </div>
        <div className="intel-add">
          <Input value={kw} onChange={e => setKw(e.target.value)} onPressEnter={addWatch} placeholder="如：机器人 / 英伟达 / 降准" size="small" />
          <Button type="primary" size="small" onClick={addWatch}>加关注</Button>
        </div>
        <div className="watch-list">
          {watch.length === 0 && <div className="intel-empty">还没有关注词。<br />添加一个，新资讯命中时会自动提醒你。</div>}
          {watch.map(w => <div className={`watch-item ${w.enabled ? '' : 'off'}`} key={w.id}>
            <span className="watch-kw">{w.keyword}</span>
            <span className="watch-type">{w.type}</span>
            <span className="watch-actions">
              <span title={w.enabled ? '暂停' : '启用'} onClick={() => toggleWatch(w.id, !w.enabled)}>{w.enabled ? '◉' : '○'}</span>
              <span title="移除" onClick={() => removeWatch(w.id)}>×</span>
            </span>
          </div>)}
        </div>
      </aside>

      <section className="intel-col intel-feed">
        <div className="intel-col-head">
          <b>实时资讯流</b>
          <div className="intel-cats">
            {CATS.map(c => <span key={c} className={`chip ${cat === c ? 'on' : ''}`} onClick={() => setCat(c)}>{c}</span>)}
          </div>
        </div>
        <div className="feed-list">
          {feed.length === 0 && <div className="intel-empty">资讯加载中或暂无数据，点「立即抓取」试试。</div>}
          {feed.map(n => {
            const matched: string[] = (() => { try { return JSON.parse(n.matchedWatch || '[]'); } catch { return []; } })();
            return <div className={`feed-item ${matched.length ? 'matched' : ''}`} key={n.id} onClick={() => setDetail(n)}>
              <div className="feed-top">
                <span className="feed-cat" style={{ background: CAT_COLOR[n.category] || '#9aa2b1' }}>{n.category}</span>
                <span className="feed-time">{fmtTime(n.publishedAt)}</span>
                <span className="feed-src">{n.source}</span>
              </div>
              <div className="feed-title">{n.title}</div>
              {matched.length > 0 && <div className="feed-tags">命中关注：{matched.map(m => <span key={m}>{m}</span>)}</div>}
            </div>;
          })}
        </div>
      </section>

      <aside className="intel-col intel-alerts">
        <div className="intel-col-head">
          <b>命中提醒</b>
          {unread > 0 && <button className="btn" style={{ padding: '2px 8px', fontSize: 10 }} onClick={async () => { await intel.readAll(); await load(cat, true); }}>全部已读</button>}
        </div>
        <div className="alert-list">
          {alerts.length === 0 && <div className="intel-empty">关注词命中的资讯会出现在这里。<br />这是把资讯变成行动的第一步。</div>}
          {alerts.map(a => <div className={`alert-item ${a.isRead ? 'read' : ''}`} key={a.id}
            onClick={() => { setDetail({ title: a.title, source: '关注命中', category: '提醒', matchedWatch: JSON.stringify([a.keyword]) }); readAlert(a.id); }}>
            <div className="alert-kw">「{a.keyword}」命中</div>
            <div className="alert-title">{a.title}</div>
            <div className="alert-time">{fmtTime(a.createdAt)}</div>
          </div>)}
        </div>
      </aside>
    </div>

    <Modal open={!!detail} onCancel={() => setDetail(null)} footer={null} title="资讯详情" width={560}>
      {detail && <div className="detail-box">
        <div className="feed-cat" style={{ background: CAT_COLOR[detail.category] || '#9aa2b1' }}>{detail.category}</div>
        <h3>{detail.title}</h3>
        <div className="detail-meta">来源：{detail.source} · {fmtTime(detail.publishedAt)}</div>
        {detail.summary && <p className="detail-summary">{detail.summary}</p>}
        {(() => { const m: string[] = (() => { try { return JSON.parse(detail.matchedWatch || '[]'); } catch { return []; } })();
          return m.length ? <div className="feed-tags">命中关注：{m.map((x: string) => <span key={x}>{x}</span>)}</div> : null; })()}
        <div className="detail-actions">
          {detail.url && <a href={detail.url} target="_blank" rel="noopener noreferrer" className="btn primary">打开原文 ↗</a>}
          <button className="btn" onClick={async () => { await intel.addWatch(detail.title.slice(0, 12), '题材'); message.success('已把该题材加入关注'); setDetail(null); load(cat, true); }}>把标题关键词加入关注</button>
        </div>
      </div>}
    </Modal>

    <p className="disclaimer">资讯来自公开财经接口，仅用于辅助复盘与记录，不构成任何投资建议。决策与责任在人。</p>
  </>;
}
