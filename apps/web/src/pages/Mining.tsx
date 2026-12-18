import React, { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { insights, intel } from '../api';
import { message, Modal, Tabs, Tag, Empty, Spin } from 'antd';

type TabKey = 'heat' | 'factors' | 'threads' | 'evidence' | 'brief' | 'diff' | 'risk';

function fmt(iso: string) {
  if (!iso) return '';
  const d = new Date(iso);
  return d.toLocaleString('zh-CN', { hour12: false, month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });
}

export default function Mining({ go }: { go: (id: string) => void }) {
  // 支持从 risk 页跳转过来时通过 ?tab=risk 直接定位
  const [searchParams, setSearchParams] = useSearchParams();
  const tabFromUrl = searchParams.get('tab') as TabKey | null;
  const validTabs: TabKey[] = ['heat', 'factors', 'threads', 'evidence', 'brief', 'diff', 'risk'];
  const [tab, setTab] = useState<TabKey>(tabFromUrl && validTabs.includes(tabFromUrl) ? tabFromUrl : 'heat');
  // 切换标签同步到 URL，刷新后仍停留在当前标签
  const changeTab = (k: TabKey) => {
    setTab(k);
    const next = new URLSearchParams(searchParams);
    next.set('tab', k);
    setSearchParams(next, { replace: true });
  };
  const [heat, setHeat] = useState<any>(null);
  const [factors, setFactors] = useState<any>(null);
  const [threads, setThreads] = useState<any>(null);
  const [evidence, setEvidence] = useState<any>(null);
  const [brief, setBrief] = useState<any>(null);
  const [diff, setDiff] = useState<any>(null);
  const [radar, setRadar] = useState<any>(null);
  const [detail, setDetail] = useState<any>(null);
  const [topicItems, setTopicItems] = useState<any>(null);
  const [loading, setLoading] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const [h, f, t, e, b, d, r] = await Promise.all([
        insights.topicHeat(), insights.newsFactors(), insights.eventThreads(),
        insights.attributionEvidence(), insights.dailyBrief(), insights.platformDiff(),
        insights.riskRadar(),
      ]);
      setHeat(h); setFactors(f); setThreads(t); setEvidence(e); setBrief(b); setDiff(d); setRadar(r);
    } catch (err: any) { message.error('分析加载失败：' + err.message); }
    setLoading(false);
  };
  useEffect(() => { load(); }, []);

  const openTopic = async (name: string) => {
    try {
      const r: any = await insights.topicEvidence(name);
      setTopicEvidenceName(name); setTopicItems(r);
    } catch (e: any) { message.error(e.message); }
  };
  const [topicEvidenceName, setTopicEvidenceName] = useState('');

  const applyToPage = (label: string, target: string) => {
    message.success(`已切换到「${label}」，可继续查看对应分析结果`);
    go(target);
  };

  const items = [
    { key: 'heat', label: '① 题材热度榜', desc: '把几百条资讯压成一张热度榜，看资金注意力在哪' },
    { key: 'factors', label: '② 因子突变', desc: '关键词按日频次环比，骤增/退潮提前显形' },
    { key: 'threads' as TabKey, label: '③ 事件演化', desc: '同一题材跨天叙事链，看它怎么一步步发酵' },
    { key: 'evidence', label: '④ 归因证据链', desc: '五档归因每档挂真实资讯，判断可回看可追溯' },
    { key: 'brief', label: '⑤ 盘前简报', desc: '近 24h 资讯按分类自动成稿，开盘前先看' },
    { key: 'diff', label: '⑥ 平台分歧', desc: '同一题材国内与海外报道口径差异' },
    { key: 'risk', label: '⑦ 风险雷达', desc: '负面信号按严重度聚合，点开看原文' },
  ];

  return <>
    <div className="vhead">
      <div className="crumb">afa 因子复盘工作台 / <b>资讯深挖</b></div>
      <h1>资讯深挖 · 让情报为我所用</h1>
      <p>14 个平台的原始资讯在这里被加工成三类产物：聚合（题材热度/平台分歧）、关联（归因证据/盘前简报）、挖掘（因子突变/事件演化）。每一条结论都能点开看到原始资讯证据。</p>
    </div>

    <Tabs activeKey={tab} onChange={k => changeTab(k as TabKey)} items={items.map(i => ({ key: i.key, label: <span>{i.label}</span> }))} />

    {loading && <div className="loading"><Spin size="small" /> 正在分析 {heat?.total || '…'} 条资讯…</div>}

    {!loading && tab === 'heat' && heat && <div className="mining-grid">
      <div className="panel">
        <h2>题材热度榜</h2>
        <p className="cap">热度 = 资讯条数 × 来源广度 × 近 24h 新鲜度。共分析 {heat.total} 条资讯（已剔除异常旧数据）。点题材名查看全部命中资讯。</p>
        <div className="barrow" style={{ gridTemplateColumns: '120px 1fr 50px 50px 46px', color: 'var(--muted)', fontSize: 10 }}>
          <span>题材</span><span>热度</span><span>条数</span><span>来源</span><span>24h</span>
        </div>
        {heat.topics.filter((t: any) => t.count > 0).map((t: any) => <div key={t.name}>
          <div className="barrow" style={{ gridTemplateColumns: '120px 1fr 50px 50px 46px' }}>
            <span className="lbl" style={{ cursor: 'pointer', color: 'var(--blue)' }} onClick={() => openTopic(t.name)}>{t.name}</span>
            <span className="track"><span className="fill" style={{ width: `${t.heat}%`, background: t.color }} /></span>
            <span className="pct">{t.heat}</span>
            <span className="num">{t.count}</span>
            <span className="num">{t.fresh}</span>
          </div>
          {t.latest?.[0] && <div style={{ margin: '-4px 0 10px 132px', fontSize: 10, color: 'var(--muted)' }}>
            最新：{t.latest[0].title.slice(0, 52)}
          </div>}
        </div>)}
        <div className="actions">
          <button className="btn" onClick={() => applyToPage('今日注意力', 'attention')}>把热度榜带到「今日注意力」→</button>
        </div>
      </div>
    </div>}

    {!loading && tab === 'factors' && factors && <div className="panel">
      <h2>资讯因子突变</h2>
      <p className="cap">{factors.recent} vs {factors.prev} 关键词提及频次环比。骤增意味着该题材的资讯密度突然放大，往往是资金注意力的领先信号。</p>
      <table className="tbl">
        <thead><tr><th>因子</th><th>今日</th><th>昨日</th><th>环比</th><th>信号</th><th style={{ width: '32%' }}>强度</th></tr></thead>
        <tbody>{factors.factors.map((f: any) => <tr key={f.name}>
          <td style={{ fontWeight: 500 }}>{f.name}</td>
          <td>{f.today}</td><td>{f.before}</td>
          <td style={{ color: f.delta >= 50 ? 'var(--red)' : f.delta <= -50 ? 'var(--green)' : 'var(--muted)' }}>{f.delta > 0 ? '+' : ''}{f.delta}%</td>
          <td><Tag color={f.signal === '骤增' ? 'red' : f.signal === '退潮' ? 'green' : 'default'}>{f.signal}</Tag></td>
          <td className="barcell"><div className="minibar"><i style={{ width: `${f.strength}%`, background: f.color }} /></div></td>
        </tr>)}</tbody>
      </table>
      <div className="actions">
        <button className="btn" onClick={() => applyToPage('因子挖掘组', 'factors')}>把突变因子带到「因子挖掘组」→</button>
      </div>
    </div>}

    {!loading && tab === 'threads' && threads && <div className="panel">
      <h2>事件演化线索</h2>
      <p className="cap">同一题材跨天出现的叙事链。连续多天发酵的题材，比单日脉冲更值得跟踪。</p>
      {threads.threads.length === 0 && <Empty description="暂无跨天事件线索" />}
      <div className="thread-list">
        {threads.threads.map((t: any) => <div className="thread-card" key={t.name}>
          <div className="thread-head">
            <span className="thread-name" style={{ color: t.color }}>{t.name}</span>
            <span className="thread-meta">跨 {t.span} 天 · {t.total} 条资讯</span>
          </div>
          <div className="thread-line">
            {t.timeline.map((node: any, i: number) => <div className="thread-node" key={i} onClick={() => setDetail({ title: node.headline, source: '事件线索', category: t.name, publishedAt: node.date })}>
              <span className="thread-dot" style={{ background: t.color }} />
              <span className="thread-date">{node.date.slice(5)}</span>
              <span className="thread-stage">{node.stage}</span>
              <span className="thread-count">{node.count} 条</span>
            </div>)}
          </div>
        </div>)}
      </div>
    </div>}

    {!loading && tab === 'evidence' && evidence && <div className="panel">
      <h2>归因证据链</h2>
      <p className="cap">复盘归因组的五档归因，每档挂接真实资讯作为证据。判断不再凭感觉，而是能回看的一条条原始信息。</p>
      <div className="evidence-grid">
        {evidence.buckets.map((b: any) => <div className="evidence-card" key={b.bucket}>
          <div className="evidence-head">
            <span className="evidence-name" style={{ borderLeftColor: b.color }}>{b.bucket}</span>
            <span className="evidence-count">{b.count} 条证据</span>
          </div>
          <div className="evidence-logic">{b.logic}</div>
          {b.evidence.length === 0 && <div style={{ fontSize: 11, color: 'var(--muted)', padding: '8px 0' }}>当前资讯中暂无明显证据</div>}
          {b.evidence.map((n: any) => <div className="evidence-item" key={n.id} onClick={() => setDetail(n)}>
            <span className="evidence-title">{n.title}</span>
            <span className="evidence-src">{n.source} · {fmt(n.publishedAt)}</span>
          </div>)}
        </div>)}
      </div>
      <div className="actions">
        <button className="btn" onClick={() => applyToPage('复盘归因组', 'overview')}>回到「复盘归因组」对照五档占比 →</button>
      </div>
    </div>}

    {!loading && tab === 'brief' && brief && <div className="panel">
      <h2>盘前简报 · {brief.window}</h2>
      <p className="cap">从 {brief.total} 条最新资讯自动生成，按分类归档。开盘前花两分钟扫一遍，知道隔夜发生了什么。</p>
      {brief.sections.map((s: any) => <div className="brief-section" key={s.category}>
        <div className="brief-title">{s.category} <span>{s.count} 条</span></div>
        {s.points.map((n: any) => <div className="brief-point" key={n.id} onClick={() => setDetail({ ...n, category: s.category })}>
          <span className="brief-dot" />{n.text}
          <span className="brief-src">{n.source}</span>
        </div>)}
      </div>)}
      <div className="actions">
        <button className="btn" onClick={() => applyToPage('盘前态势组', 'premarket')}>把简报带到「盘前态势组」→</button>
      </div>
    </div>}

    {!loading && tab === 'diff' && diff && <div className="panel">
      <h2>平台分歧度</h2>
      <p className="cap">同一题材在国内与海外平台的报道占比。海外占比明显偏高，说明该题材受外盘驱动；国内偏高则说明是本土事件驱动。</p>
      <table className="tbl">
        <thead><tr><th>题材</th><th>海外占比</th><th>国内</th><th>海外</th><th>判断</th></tr></thead>
        <tbody>{diff.topics.map((t: any) => <tr key={t.name}>
          <td style={{ fontWeight: 500 }}>{t.name}</td>
          <td className="barcell"><div className="minibar"><i style={{ width: `${t.overseasPct}%`, background: t.color }} /></div></td>
          <td>{t.domestic}</td><td>{t.overseas}</td>
          <td><Tag color={t.tag === '海外主导' ? 'blue' : t.tag === '国内主导' ? 'orange' : 'default'}>{t.tag}</Tag></td>
        </tr>)}</tbody>
      </table>
      <div className="actions">
        <button className="btn" onClick={() => applyToPage('海外观察员', 'overseas')}>对照「海外观察员」外盘数据 →</button>
      </div>
    </div>}

    {!loading && tab === 'risk' && radar && <div className="mining-grid">
      <div className="panel">
        <h2>资讯风险雷达</h2>
        <p className="cap">从最新资讯识别制裁、立案、监管、减持等负面信号，按严重度聚合。点开可直接看原文。</p>
        {radar.levels.map((lv: any) => <div key={lv.level} style={{ marginBottom: 18 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
            <span style={{ display: 'inline-block', width: 8, height: 8, borderRadius: 2, background: lv.color }} />
            <span style={{ fontSize: 13, fontWeight: 500, color: lv.color }}>{lv.level}风险</span>
            <span style={{ fontSize: 11, color: 'var(--muted)' }}>{lv.count} 条</span>
          </div>
          {lv.items.length === 0 && <div style={{ fontSize: 11, color: 'var(--muted)', padding: '6px 0' }}>暂无该级别信号</div>}
          {lv.items.map((n: any) => <div className="feed-item" key={n.id} onClick={() => setDetail(n)} style={{ padding: '9px 12px' }}>
            <div className="feed-title">{n.title}</div>
            <div className="feed-top" style={{ marginBottom: 0, marginTop: 4 }}>
              <span className="feed-time">{n.signal}</span>
              <span className="feed-src">{n.source} · {fmt(n.publishedAt)}</span>
            </div>
          </div>)}
        </div>)}
        <div className="actions">
          <button className="btn" onClick={() => applyToPage('一键风险扫描', 'risk')}>回到「一键风险扫描」→</button>
        </div>
      </div>
    </div>}

    <Modal open={!!detail} onCancel={() => setDetail(null)} footer={null} title="原始资讯" width={560}>
      {detail && <div className="detail-box">
        <h3>{detail.title}</h3>
        <div className="detail-meta">来源：{detail.source || '—'} · {fmt(detail.publishedAt)}</div>
        {detail.summary && <p className="detail-summary">{detail.summary}</p>}
        <div className="detail-actions">
          {detail.url && <a href={detail.url} target="_blank" rel="noopener noreferrer" className="btn primary">打开原文 ↗</a>}
        </div>
      </div>}
    </Modal>

    <Modal open={!!topicItems} onCancel={() => { setTopicItems(null); setTopicEvidenceName(''); }} footer={null} title={`「${topicEvidenceName}」命中资讯`} width={640}>
      <div className="feed-list" style={{ maxHeight: 480 }}>
        {topicItems?.items?.map((n: any) => <div className="feed-item" key={n.id} onClick={() => setDetail(n)}>
          <div className="feed-top"><span className="feed-time">{fmt(n.publishedAt)}</span><span className="feed-src">{n.source}</span></div>
          <div className="feed-title">{n.title}</div>
        </div>)}
      </div>
    </Modal>

    <p className="disclaimer">分析基于公开资讯的词频与规则匹配，仅用于辅助复盘，不构成任何投资建议。决策与责任在人。</p>
  </>;
}
