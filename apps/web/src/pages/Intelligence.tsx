import React, { useEffect, useState, useCallback, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';
import { intel, notify } from '../api';
import { message, Modal, Input, Select, Button } from 'antd';

const CATS = ['全部', '综合', '政策', '海外', '科技', '公司', '新能源'];
const CAT_COLOR: Record<string, string> = {
  政策: '#7b61c9', 海外: '#d9752b', 科技: '#2f6fd0', 公司: '#12924a', 新能源: '#c8871a', 综合: '#9aa2b1',
};
const REGIONS = ['国内财经', '海外', '自媒体'];
const REGION_COLOR: Record<string, string> = {
  国内财经: '#d5343c', 海外: '#2f6fd0', 自媒体: '#7b61c9',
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

export default function Intelligence({ go }: { go?: (id: string) => void }) {
  const [feed, setFeed] = useState<any[]>([]);
  const [watch, setWatch] = useState<any[]>([]);
  const [alerts, setAlerts] = useState<any[]>([]);
  const [unread, setUnread] = useState(0);
  const [sources, setSources] = useState<any[]>([]);
  const [rsshub, setRsshub] = useState<any>(null);
  const [cat, setCat] = useState('全部');
  const [src, setSrc] = useState('全部来源');
  const [auto, setAuto] = useState(true);
  const [fetching, setFetching] = useState(false);
  const [kw, setKw] = useState('');
  const [detail, setDetail] = useState<any>(null);
  const [lastFetch, setLastFetch] = useState('');
  const [lastBySource, setLastBySource] = useState<Record<string, number>>({});
  const [searchParams] = useSearchParams(); // hash 路由下用 react-router 读 query（window.location.search 为空）
  const [showSources, setShowSources] = useState(() => new URLSearchParams(window.location.search).has('sources') || searchParams.has('sources'));
  const [showNotify, setShowNotify] = useState(() => searchParams.has('notify'));
  const [channels, setChannels] = useState<any[]>([]);
  const [notifyLogs, setNotifyLogs] = useState<any[]>([]);
  const [chForm, setChForm] = useState({ name: '', type: 'wecom', webhook: '', keywords: '' });
  const [addingCh, setAddingCh] = useState(false);
  const [testingCh, setTestingCh] = useState<number | null>(null);
  const alertReq = useRef(0);

  const load = useCallback(async (category = cat, source = src, silent = false) => {
    try {
      const [f, w, a, u, s, r] = await Promise.all([
        intel.feed(80, category, source === '全部来源' ? undefined : source),
        intel.watchlist(), intel.alerts(40), intel.unread(), intel.sources(), intel.rsshub(),
      ]);
      setFeed(f); setWatch(w); setAlerts(a); setUnread(u.count); setSources(s); setRsshub(r);
      if (!silent) setLastFetch(new Date().toLocaleTimeString('zh-CN', { hour12: false }));
    } catch (e: any) { if (!silent) message.error('加载失败：' + e.message); }
  }, [cat, src]);

  useEffect(() => { load(cat, src); }, [cat, src, load]);
  useEffect(() => {
    if (!auto) return;
    const t = setInterval(() => {
      intel.fetch().then(() => load(cat, src, true)).catch(() => {});
    }, 60_000);
    return () => clearInterval(t);
  }, [auto, cat, src, load]);

  const manualFetch = async () => {
    setFetching(true);
    try {
      const r: any = await intel.fetch();
      await load(cat, src, true);
      setLastBySource(r.bySource || {});
      message.success(`抓取完成：新增 ${r.added} 条，命中关注 ${r.alerts} 条，覆盖 ${Object.keys(r.bySource || {}).length} 个平台`);
      setLastFetch(new Date().toLocaleTimeString('zh-CN', { hour12: false }));
    } catch (e: any) { message.error('抓取失败：' + e.message); }
    setFetching(false);
  };

  const toggleSource = async (id: string, enabled: boolean) => {
    await intel.toggleSource(id, enabled);
    await load(cat, src, true);
    message.success(enabled ? '已启用该来源，下次抓取生效' : '已暂停该来源');
  };

  const loadNotify = useCallback(async () => {
    try {
      const [c, l] = await Promise.all([notify.channels(), notify.logs()]);
      setChannels(c); setNotifyLogs(l);
    } catch { /* 静默：推送面板非主流程 */ }
  }, []);
  useEffect(() => { loadNotify(); }, [loadNotify]);

  const openNotify = () => {
    setShowNotify(v => !v);
    if (!showNotify) loadNotify();
  };
  const addChannel = async () => {
    if (!chForm.webhook.trim()) return message.warning('请填写群机器人 webhook 地址');
    const kws = chForm.keywords.split(/[,，\s]+/).map(s => s.trim()).filter(Boolean);
    try {
      await notify.addChannel(chForm.name || chForm.type, chForm.type, chForm.webhook.trim(), kws);
      setChForm({ name: '', type: 'wecom', webhook: '', keywords: '' });
      setAddingCh(false); await loadNotify(); message.success('推送渠道已添加');
    } catch (e: any) { message.error(e.message); }
  };
  const testChannel = async (id: number) => {
    setTestingCh(id);
    try {
      const r: any = await notify.testChannel(id);
      if (r.ok) message.success('测试消息已发送，请查看群聊');
      else message.error(r.error || '测试失败');
      await loadNotify();
    } catch (e: any) { message.error(e.message); }
    setTestingCh(null);
  };

  const addWatch = async () => {
    const k = kw.trim();
    if (!k) return message.warning('请输入要关注的关键词');
    try { await intel.addWatch(k, '关键词'); setKw(''); await load(cat, src, true); message.success(`已关注「${k}」，新资讯命中会提醒`); }
    catch (e: any) { message.error(e.message); }
  };

  const toggleWatch = async (id: number, enabled: boolean) => { await intel.toggleWatch(id, enabled); await load(cat, src, true); };
  const removeWatch = async (id: number) => { await intel.removeWatch(id); await load(cat, src, true); message.success('已取消关注'); };
  // 标记已读只更新数据，不关闭详情弹窗（弹窗由 Modal 的 onCancel 统一关闭）
  const markAlertRead = async (id: number) => { await intel.readAlert(id); await load(cat, src, true); };

  const openAlert = (a: any) => {
    // 先立即展示提醒自带信息，避免等待网络时弹窗空白
    const full = feed.find(n => n.id === a.newsId);
    setDetail(full || {
      title: a.title,
      source: '关注命中',
      category: '提醒',
      matchedWatch: JSON.stringify([a.keyword]),
      publishedAt: a.createdAt,
    });
    // 当前列表未包含该资讯时，按 newsId 异步补全完整内容（原文链接等）
    if (!full && a.newsId) {
      const req = ++alertReq.current;
      intel.newsById(a.newsId)
        .then((n: any) => { if (req === alertReq.current && n) setDetail(n); })
        .catch(() => {});
    } else {
      alertReq.current++;
    }
    if (!a.isRead) markAlertRead(a.id);
  };

  const activeWatch = watch.filter(w => w.enabled);
  const enabledSources = sources.filter(s => s.enabled);
  const topSources = Object.entries(lastBySource).sort((a, b) => b[1] - a[1]).slice(0, 4);

  return <>
    <div className="vhead">
      <div className="crumb">实时资讯工作台 / <b>情报工作台</b></div>
      <h1>情报工作台</h1>
      <p>让资讯为你所用：{sources.length || 14} 个平台实时抓取 → 自动分类打标 → 命中你的关注词即提醒 → 点开原文、加入关注、持续追踪。此刻的资讯是决策的起点，不是噪音。</p>
    </div>

    <div className="intel-stats">
      <div className="stat"><span className="stat-n">{feed.length}</span><span className="stat-l">当前资讯（本次筛选）</span></div>
      <div className="stat"><span className="stat-n" style={{ color: 'var(--blue)' }}>{activeWatch.length}</span><span className="stat-l">关注中的关键词</span></div>
      <div className="stat"><span className="stat-n" style={{ color: 'var(--red)' }}>{unread}</span><span className="stat-l">未读命中提醒</span></div>
      <div className="stat"><span className="stat-n" style={{ color: 'var(--amber)' }}>{enabledSources.length}<span style={{ fontSize: 14, color: 'var(--muted)' }}>/{sources.length}</span></span><span className="stat-l">在线资讯平台</span></div>
      <div className="stat" style={{ marginLeft: 'auto', alignItems: 'flex-end' }}>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <span className="chip" onClick={() => setAuto(a => !a)} style={{ borderColor: auto ? 'var(--green)' : 'var(--line)', color: auto ? 'var(--green)' : 'var(--muted)' }}>
            <span style={{ display: 'inline-block', width: 6, height: 6, borderRadius: '50%', background: auto ? 'var(--green)' : 'var(--muted)', marginRight: 5 }} />
            {auto ? '自动刷新 每60秒' : '自动刷新已关'}
          </span>
          <button className="btn" onClick={manualFetch} disabled={fetching}>{fetching ? '抓取中…' : '立即抓取'}</button>
          <button className="btn" onClick={openNotify}>推送设置</button>
          <button className="btn" onClick={() => go?.('quality')}>数据质量</button>
          <button className="btn primary" onClick={() => go?.('mining')}>深挖分析 →</button>
        </div>
        <span className="stat-l">最近更新 {lastFetch || '—'} · 后端每 5 分钟自动抓取{topSources.length ? ' · ' + topSources.map(([k, v]) => `${k} ${v}`).join(' / ') : ''}</span>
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
        <div className="source-head" onClick={openNotify}>
          <span>推送渠道 <b>{channels.filter(c => c.enabled).length}/{channels.length}</b></span>
          <span style={{ color: 'var(--muted)', fontSize: 10 }}>{showNotify ? '收起 ▲' : '配置 ▼'}</span>
        </div>
        {showNotify && <div className="notify-panel">
          <p className="notify-tip">命中关注词时即时推送到群机器人，无需开着页面。支持企业微信 / 钉钉 / 飞书。</p>
          {channels.length === 0 && <div className="intel-empty" style={{ padding: '12px 6px' }}>还没有渠道。<br />添加一个群机器人，命中即推。</div>}
          {channels.map(c => <div className={`notify-item ${c.enabled ? '' : 'off'}`} key={c.id}>
            <div className="notify-row">
              <span className="notify-type" data-type={c.type}>{c.type === 'wecom' ? '企微' : c.type === 'dingtalk' ? '钉钉' : '飞书'}</span>
              <span className="notify-name">{c.name}</span>
              <span className="notify-actions">
                <span title={c.enabled ? '暂停' : '启用'} onClick={() => notify.toggleChannel(c.id, !c.enabled).then(loadNotify)}>{c.enabled ? '◉' : '○'}</span>
                <span title="测试推送" onClick={() => testChannel(c.id)}>{testingCh === c.id ? '…' : '试'}</span>
                <span title="删除" onClick={() => notify.removeChannel(c.id).then(loadNotify)}>×</span>
              </span>
            </div>
            <div className="notify-webhook">{c.webhook}{c.keywords ? ` · 仅推：${JSON.parse(c.keywords).join('/')}` : ' · 全部命中'}</div>
          </div>)}
          {!addingCh && <button className="btn" style={{ width: '100%', marginTop: 6 }} onClick={() => setAddingCh(true)}>+ 添加渠道</button>}
          {addingCh && <div className="notify-form">
            <Select size="small" value={chForm.type} onChange={v => setChForm(f => ({ ...f, type: v }))} style={{ width: '100%', marginBottom: 6 }}
              options={[{ value: 'wecom', label: '企业微信' }, { value: 'dingtalk', label: '钉钉' }, { value: '飞书', label: '飞书' }]} />
            <Input size="small" placeholder="渠道名称（可选）" value={chForm.name} onChange={e => setChForm(f => ({ ...f, name: e.target.value }))} style={{ marginBottom: 6 }} />
            <Input size="small" placeholder="群机器人 Webhook 地址" value={chForm.webhook} onChange={e => setChForm(f => ({ ...f, webhook: e.target.value }))} style={{ marginBottom: 6 }} />
            <Input size="small" placeholder="仅推关键词，逗号分隔（留空=全部）" value={chForm.keywords} onChange={e => setChForm(f => ({ ...f, keywords: e.target.value }))} style={{ marginBottom: 6 }} />
            <div style={{ display: 'flex', gap: 6 }}>
              <Button type="primary" size="small" onClick={addChannel}>保存</Button>
              <Button size="small" onClick={() => setAddingCh(false)}>取消</Button>
            </div>
          </div>}
          {notifyLogs.length > 0 && <div className="notify-logs">
            <div className="notify-logs-head">最近推送</div>
            {notifyLogs.slice(0, 5).map(l => <div className="notify-log" key={l.id}>
              <span className={`notify-log-status ${l.status}`}>{l.status === 'ok' ? '✓' : '✕'}</span>
              <span className="notify-log-title">{l.keyword} · {l.title.slice(0, 22)}</span>
              <span className="notify-log-time">{l.channel}</span>
            </div>)}
          </div>}
        </div>}

        <div className="source-head" onClick={() => setShowSources(v => !v)}>
          <span>来源平台 <b>{enabledSources.length}/{sources.length}</b></span>
          <span style={{ color: 'var(--muted)', fontSize: 10 }}>{showSources ? '收起 ▲' : '管理 ▼'}</span>
        </div>
        {showSources && <div className="source-list">
          {rsshub && <div className={`rsshub-status ${rsshub.configured ? 'on' : ''}`} title={rsshub.hint || ''}>
            <span className="rsshub-dot" />RSSHub 实例：{rsshub.configured
              ? <b>{rsshub.base}</b>
              : <span className="rsshub-off">未配置</span>}
            <span className="rsshub-routes">{rsshub.routes?.length || 0} 条路由</span>
          </div>}
          {REGIONS.map(region => {
            const group = sources.filter(s => s.region === region);
            if (!group.length) return null;
            return <div className="source-group" key={region}>
              <div className="source-group-title"><i style={{ background: REGION_COLOR[region] }} />{region}</div>
              {group.map(s => <div className={`source-item ${s.enabled ? '' : 'off'}`} key={s.id} onClick={() => toggleSource(s.id, !s.enabled)} title={s.url}>
                <span className="source-dot" style={{ background: s.enabled ? 'var(--green)' : 'var(--muted)' }} />
                <span className="source-name">{s.name}</span>
                <span className="source-kind">{s.kind.toUpperCase()}</span>
              </div>)}
            </div>;
          })}
        </div>}
      </aside>

      <section className="intel-col intel-feed">
        <div className="intel-col-head">
          <b>实时资讯流</b>
          <div className="intel-cats">
            {CATS.map(c => <span key={c} className={`chip ${cat === c ? 'on' : ''}`} onClick={() => setCat(c)}>{c}</span>)}
          </div>
        </div>
        <div className="intel-source-filter">
          <span>来源</span>
          <Select size="small" value={src} onChange={v => setSrc(v)} style={{ width: 150 }}
            options={[{ value: '全部来源', label: '全部来源' }, ...enabledSources.map(s => ({ value: s.name, label: s.name }))]} />
          <span className="filter-hint">覆盖国内财经 · 海外 · 自媒体</span>
        </div>
        <div className="feed-list">
          {feed.length === 0 && <div className="intel-empty">该来源暂无资讯或尚未抓取，点「立即抓取」试试。</div>}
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
          {unread > 0 && <button className="btn" style={{ padding: '2px 8px', fontSize: 10 }} onClick={async () => { await intel.readAll(); await load(cat, src, true); }}>全部已读</button>}
        </div>
        <div className="alert-list">
          {alerts.length === 0 && <div className="intel-empty">关注词命中的资讯会出现在这里。<br />这是把资讯变成行动的第一步。</div>}
          {alerts.map(a => <div className={`alert-item ${a.isRead ? 'read' : ''}`} key={a.id}
            onClick={() => openAlert(a)}>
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
          <button className="btn" onClick={async () => { await intel.addWatch(detail.title.slice(0, 12), '题材'); message.success('已把该题材加入关注'); setDetail(null); load(cat, src, true); }}>把标题关键词加入关注</button>
        </div>
      </div>}
    </Modal>

    <p className="disclaimer">资讯来自公开财经接口与公开 RSS，仅用于辅助复盘与记录，不构成任何投资建议。决策与责任在人。</p>
  </>;
}
