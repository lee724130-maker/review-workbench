import React, { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { insights, intel } from '../api';
import { message, Modal, Tabs, Tag, Empty, Spin } from 'antd';
import AiPanel from '../components/AiPanel';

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
  const [clusters, setClusters] = useState<any>(null);
  const [evidence, setEvidence] = useState<any>(null);
  const [brief, setBrief] = useState<any>(null);
  const [diff, setDiff] = useState<any>(null);
  const [radar, setRadar] = useState<any>(null);
  const [detail, setDetail] = useState<any>(null);
  const [topicItems, setTopicItems] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [briefRefreshing, setBriefRefreshing] = useState(false);
  const [riskAi, setRiskAi] = useState<any>(null);
  const [riskAiLoading, setRiskAiLoading] = useState(false);
  const [riskAiError, setRiskAiError] = useState<string | null>(null);

  // AI 风险解读不自动调用，仅当用户点击面板上的「生成 AI 解读」按钮后才请求模型
  const loadRiskAi = (refresh = false) => {
    setRiskAiLoading(true); setRiskAiError(null);
    insights.riskAi(refresh)
      .then((r: any) => setRiskAi(r))
      .catch((e: any) => setRiskAiError('AI 风险解读生成失败：' + e.message))
      .finally(() => setRiskAiLoading(false));
  };

  // 盘前晨报不自动调用，仅当用户点击「生成 AI 解读」按钮后才请求：
  // refresh=false 走缓存/首次生成，refresh=true 强制重新生成（扣 token）
  const generateBrief = async (refresh = false) => {
    setBriefRefreshing(true);
    try {
      const b = await insights.dailyBrief(refresh);
      setBrief(b);
      if (b.generator === 'llm') message.success(`晨报已由 ${b.model} 生成`);
      else message.warning('LLM 不可用，已降级为规则版晨报');
    } catch (e: any) { message.error('晨报生成失败：' + e.message); }
    finally { setBriefRefreshing(false); }
  };

  const renderNarrative = (text: string) => {
    const citeMap: Record<number, any> = {};
    for (const c of (brief?.citations || [])) citeMap[c.ref] = c;
    const paras = String(text || '').split(/\n{2,}/).map(p => p.trim()).filter(Boolean);
    return paras.map((para, pi) => (
      <p key={pi}>{para.split(/(\[\d+\])/g).filter(Boolean).map((seg, si) => {
        const m = seg.match(/^\[(\d+)\]$/);
        if (m) {
          const c = citeMap[Number(m[1])];
          return <sup key={si} className="ref-sup" title={c ? `${c.title}（${c.source}）` : ''}
            onClick={(e) => { e.stopPropagation(); if (c) setDetail({ title: c.title, source: c.source, url: c.url }); }}>{seg}</sup>;
        }
        return <span key={si}>{seg}</span>;
      })}</p>
    ));
  };

  const load = async () => {
    setLoading(true);
    try {
      const [h, f, t, c, e, d, r] = await Promise.all([
        insights.topicHeat(), insights.newsFactors(), insights.eventThreads(), insights.eventCluster(),
        insights.attributionEvidence(), insights.platformDiff(), insights.riskRadar(),
      ]);
      setHeat(h); setFactors(f); setThreads(t); setClusters(c); setEvidence(e); setDiff(d); setRadar(r);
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
      <div className="crumb">实时资讯工作台 / <b>资讯深挖</b></div>
      <h1>资讯深挖 · 让情报为我所用</h1>
      <p>全平台原始资讯在这里被加工成三类产物：聚合（题材热度/平台分歧）、关联（归因证据/盘前简报）、挖掘（因子突变/事件演化）。每一条结论都能点开看到原始资讯证据。</p>
    </div>

    <Tabs activeKey={tab} onChange={k => changeTab(k as TabKey)} items={items.map(i => ({ key: i.key, label: <span>{i.label}</span> }))} />

    {loading && <div className="loading"><Spin size="small" /> 正在分析 {heat?.total || '…'} 条资讯…</div>}

    {!loading && tab === 'heat' && heat && <div className="mining-grid">
      <div className="panel heat-panel">
        <div className="panel-head">
          <div>
            <h2>题材热度榜 · 四因子动态权重</h2>
            <p className="cap">热度由覆盖度 / 爆发速度 / 持续时长 / 媒体覆盖四因子按动态权重合成（{heat.model}）。共分析 {heat.total} 条资讯（已剔除异常旧数据）。点题材名查看全部命中资讯。</p>
          </div>
        </div>
        {heat.weights && <div className="weightbar">
          <span className="wb-title">动态权重</span>
          <span className="wb-item"><i style={{ background: '#2f6fd0' }} />覆盖度 <b>{heat.weights.coverage}%</b></span>
          <span className="wb-item"><i style={{ background: '#c8871a' }} />爆发速度 <b>{heat.weights.burst}%</b></span>
          <span className="wb-item"><i style={{ background: '#12924a' }} />持续时长 <b>{heat.weights.persistence}%</b></span>
          <span className="wb-item"><i style={{ background: '#7b61c9' }} />媒体覆盖 <b>{heat.weights.breadth}%</b></span>
        </div>}
        <div className="heat-list">
          <div className="heat-row heat-row-head">
            <span>#</span>
            <span>题材</span>
            <span>热度分布</span>
            <span className="heat-score-col">热度</span>
            <span className="heat-factor-col">四因子</span>
            <span className="heat-num">条数</span>
            <span className="heat-num">24h</span>
          </div>
          {heat.topics.filter((t: any) => t.count > 0).map((t: any, idx: number) => <div className="heat-row" key={t.name}>
            <span className="heat-rank">{String(idx + 1).padStart(2, '0')}</span>
            <span className="heat-topic">
              <span className="lbl" style={{ cursor: 'pointer', color: 'var(--blue)' }} onClick={() => openTopic(t.name)}>{t.name}</span>
              <button className="report-mini" title="生成该题材的溯源研报" onClick={() => go(`report?topic=${encodeURIComponent(t.name)}`)}>研报</button>
            </span>
            <span className="heat-bar"><span className="heat-fill" style={{ width: `${t.heat}%`, background: t.color }} /></span>
            <span className="heat-score" style={{ color: t.color }}>{t.heat}</span>
            <span className="heat-factors" title={t.factors ? `覆盖度 ${t.factors.coverage} · 爆发 ${t.factors.burst} · 持续 ${t.factors.persistence} · 媒体 ${t.factors.breadth}` : ''}>
              {t.factors && (['coverage', 'burst', 'persistence', 'breadth'] as const).map((k, i) => (
                <i key={k} style={{ height: `${Math.max(16, t.factors[k])}%`, background: t.color, opacity: 0.4 + i * 0.18 }} />
              ))}
            </span>
            <span className="heat-num">{t.count}</span>
            <span className="heat-num">{t.fresh}</span>
          </div>)}
        </div>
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

    {!loading && tab === 'threads' && clusters && <div className="panel">
      <h2>事件演化 · 无 K 值聚类</h2>
      <p className="cap">
        标题语义近邻（Jaccard ≥ {clusters.threshold}）自动建边、连通合并成簇，簇数由数据决定，
        能发现词库外的新兴事件（当前模式：{clusters.mode === 'kless-cluster' ? '语义聚类' : '关键词降级'}，分析 {clusters.total} 条）。
        每簇自动归纳主体 / 动作 / 影响标的与跨日时间线。
      </p>
      {clusters.clusters.length === 0 && <Empty description="未发现可聚类的事件簇，以下为关键词降级线索" />}
      <div className="thread-list">
        {clusters.clusters.map((c: any, i: number) => <div className="thread-card" key={i}>
          <div className="thread-head">
            <span className="cluster-badge">簇 {i + 1}</span>
            <span className="thread-name" style={{ color: 'var(--blue)' }}>{c.subject}</span>
            <span className="thread-meta">{c.size} 条 · 跨 {c.span} 天 · 热度 {c.heat}</span>
          </div>
          <div className="cluster-summary">
            {c.verbs.length > 0 && <span><b>动作</b> {c.verbs.join('、')}</span>}
            {c.targets.length > 0 && <span><b>影响标的</b> {c.targets.join('、')}</span>}
            {c.verbs.length === 0 && c.targets.length === 0 && <span><b>关键词</b> {c.keywords.join(' / ')}</span>}
          </div>
          <div className="thread-line">
            {c.timeline.map((node: any, j: number) => <div className="thread-node" key={j} onClick={() => setDetail({ title: node.headline, source: '事件簇', category: c.subject, publishedAt: node.date })}>
              <span className="thread-dot" style={{ background: 'var(--blue)' }} />
              <span className="thread-date">{node.date.slice(5)}</span>
              <span className="thread-stage">{node.stage}</span>
              <span className="thread-count">{node.count} 条</span>
            </div>)}
          </div>
          <div className="cluster-evidence">
            {c.evidence.slice(0, 3).map((n: any) => <div className="cluster-ev" key={n.id} onClick={() => setDetail(n)}>
              <span className="feed-time">{fmt(n.publishedAt)}</span> {n.title.slice(0, 58)} <span className="feed-src">{n.source}</span>
            </div>)}
          </div>
        </div>)}
      </div>
      {clusters.fallbackThreads?.length > 0 && <div className="cluster-fallback">
        <h3>关键词降级线索（词库对照）</h3>
        <div className="thread-list">
          {clusters.fallbackThreads.map((t: any) => <div className="thread-card" key={t.name}>
            <div className="thread-head"><span className="thread-name" style={{ color: t.color }}>{t.name}</span>
              <span className="thread-meta">跨 {t.span} 天 · {t.total} 条</span></div>
          </div>)}
        </div>
      </div>}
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

    {!loading && tab === 'brief' && !brief && <div className="panel">
      <div className="brief-head">
        <h2>盘前晨报</h2>
        <button className="btn primary" onClick={() => generateBrief(false)} disabled={briefRefreshing}
          title="点击后才调用模型生成（会消耗 token）">
          {briefRefreshing ? '生成中…' : '✦ 生成 AI 解读'}
        </button>
      </div>
      <div className="ai-fallback">点击右上角「生成 AI 解读」后才会调用模型（未点击不消耗 token）</div>
    </div>}

    {!loading && tab === 'brief' && brief && <div className="brief-grid">
      <div className="panel">
        <div className="brief-head">
          <h2>盘前晨报 · {brief.window}</h2>
          <span className={`brief-gen ${brief.generator === 'llm' ? 'llm' : 'rule'}`}>
            {brief.generator === 'llm'
              ? `LLM 生成 · ${brief.model}${brief.llm?.latencyMs ? ` · ${(brief.llm.latencyMs / 1000).toFixed(1)}s` : ''}${brief.cached ? ' · 缓存' : ''}`
              : brief.llmReady
                ? `规则版降级${brief.llm?.fallbackReason ? ' · ' + brief.llm.fallbackReason.slice(0, 36) : ''}`
                : '规则版 · 未配置 LLM'}
          </span>
          <button className="btn" onClick={() => generateBrief(true)} disabled={briefRefreshing}
            title="重新调用模型生成（会消耗 token）">{briefRefreshing ? '生成中…' : '重新生成'}</button>
        </div>
        <p className="cap">从 {brief.total} 条最新资讯生成的可读晨报。引用编号 [n] 可点击，对应右侧引用清单；出处由检索层独立产出，LLM 正文中不存在的编号会被自动剔除，避免编造出处。</p>
        <div className="narrative">
          {renderNarrative(brief.narrative)}
        </div>
        <h3 style={{ fontSize: 12, margin: '16px 0 6px' }}>分类速览</h3>
        {brief.sections.map((s: any) => <div className="brief-section" key={s.category}>
          <div className="brief-title">{s.category} <span>{s.count} 条</span></div>
          {s.points.slice(0, 4).map((n: any) => <div className="brief-point" key={n.id} onClick={() => setDetail({ ...n, category: s.category })}>
            <span className="brief-dot" />{n.text}
            <span className="brief-src">{n.source}</span>
          </div>)}
        </div>)}
        <div className="actions">
          <button className="btn" onClick={() => applyToPage('盘前态势组', 'premarket')}>把简报带到「盘前态势组」→</button>
        </div>
      </div>
      <div className="panel">
        <h2>引用清单</h2>
        <p className="cap">与晨报并排展示，每条可点开看原文。编号与晨报中的 [n] 一一对应。</p>
        {brief.citations?.map((c: any) => <div className="citation" key={c.ref} onClick={() => setDetail({ title: c.title, source: c.source, url: c.url })}>
          <span className="citation-ref">[{c.ref}]</span>
          <span className="citation-body">
            <span className="citation-title">{c.title}</span>
            <span className="citation-src">{c.source} · {c.category}</span>
          </span>
        </div>)}
        {!brief.citations?.length && <Empty description="暂无引用" />}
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

    {!loading && tab === 'risk' && radar && <div className="mining-grid risk-grid">
      <AiPanel
        title="AI 风险解读"
        subtitle="由大模型基于右侧风险雷达的真实高风险/中风险资讯生成，给出风险面概述、重点信号与应对提示；引用编号经校验。"
        data={riskAi}
        loading={riskAiLoading}
        error={riskAiError}
        onGenerate={loadRiskAi}
        onAsk={() => applyToPage('AI 对话', 'chat?ref=risk')}
        askLabel="就风险追问 AI →"
        emptyText="AI 风险解读暂不可用"
      />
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
