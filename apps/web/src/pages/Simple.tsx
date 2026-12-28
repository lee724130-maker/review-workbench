import React, { useEffect, useState } from 'react';
import { api, insights } from '../api';
import { Tag } from 'antd';

const ICON_COLORS = ['#d5343c', '#2f9fd0', '#c8871a', '#7b61c9', '#12924a', '#d9752b', '#3a8f8f', '#6b7a90'];

export default function Simple({ kind, agents = [], go }: { kind: string; agents?: any[]; go?: (id: string) => void }) {
  const [risks, setRisks] = useState<any[]>([]);
  const [factors, setFactors] = useState<any>(null);
  const [radar, setRadar] = useState<any>(null);
  useEffect(() => {
    if (kind === 'risk') api('/risk').then(setRisks).catch(() => {});
    if (kind === 'risk') insights.riskRadar().then(setRadar).catch(() => {});
    if (kind === 'factors') insights.newsFactors().then(setFactors).catch(() => {});
  }, [kind]);

  if (kind === 'factors') return <>
    <div className="vhead"><div className="crumb">实时资讯工作台 / <b>因子挖掘组</b></div><h1>因子挖掘组</h1><p>主动挖掘：从热点族与身位关系里找可复用的结构因子。下方接入全平台资讯的关键词频次突变，作为因子的领先输入。</p></div>
    <div className="cards"><div className="agent-card" onClick={() => go?.('timeline')}><div className="ai" style={{ background: '#2f6fd0' }}>挖</div><div className="body"><div className="title">主动挖掘 · 时序地位图</div><div className="desc">从行情待征与多层交叉中，提取可回看、可对齐的因子。</div></div><div className="go">›</div></div></div>
    <div className="panel" style={{ marginTop: 16 }}>
      <h2>资讯因子突变</h2>
      <p className="cap">{factors ? `${factors.recent} vs ${factors.prev} 的关键词提及频次环比。骤增题材往往是资金注意力的领先信号。` : '正在读取资讯因子…'}</p>
      {factors && <table className="tbl">
        <thead><tr><th>因子</th><th>今日</th><th>昨日</th><th>环比</th><th>信号</th><th style={{ width: '28%' }}>强度</th></tr></thead>
        <tbody>{factors.factors.slice(0, 8).map((f: any) => <tr key={f.name}>
          <td style={{ fontWeight: 500 }}>{f.name}</td><td>{f.today}</td><td>{f.before}</td>
          <td style={{ color: f.delta >= 50 ? 'var(--red)' : f.delta <= -50 ? 'var(--green)' : 'var(--muted)' }}>{f.delta > 0 ? '+' : ''}{f.delta}%</td>
          <td><Tag color={f.signal === '骤增' ? 'red' : f.signal === '退潮' ? 'green' : 'default'}>{f.signal}</Tag></td>
          <td className="barcell"><div className="minibar"><i style={{ width: `${f.strength}%`, background: f.color }} /></div></td>
        </tr>)}</tbody>
      </table>}
      <div className="actions"><button className="btn" onClick={() => go?.('mining?tab=factors')}>查看完整深挖分析 →</button></div>
    </div>
  </>;

  if (kind === 'risk') return <>
    <div className="vhead"><div className="crumb">实时资讯工作台 / <b>一键风险扫描</b></div><h1>一键风险扫描</h1><p>两层扫描：持仓侧的立案/监管/公告风险 + 资讯侧的负面信号雷达，后者来自全平台实时资讯。</p></div>
    <div className="panel"><h2>持仓风险 · 扫描结果</h2><div className="cap">全市场逐只过一遍，命中项按严重度排序。</div>
      {risks.map(r => <div className="barrow" key={r.id} style={{ gridTemplateColumns: '40px 160px 1fr' }}>
        <span className="pct" style={{ color: `var(--${r.color})` }}>{r.level}</span><span className="lbl">{r.title}</span><span>{r.detail}</span>
      </div>)}
    </div>
    <div className="panel">
      <h2>资讯风险雷达</h2>
      <div className="cap">从最新资讯里识别制裁、立案、监管、减持等负面信号，按严重度聚合。点开可看原文。</div>
      {radar && radar.levels.map((lv: any) => lv.count > 0 && <div key={lv.level} style={{ marginBottom: 14 }}>
        <div style={{ fontSize: 12.5, fontWeight: 500, color: lv.color, marginBottom: 6 }}>{lv.level}风险 · {lv.count} 条</div>
        {lv.items.slice(0, 5).map((n: any) => <div key={n.id} style={{ padding: '7px 0', borderBottom: '1px solid var(--line2)' }}>
          {n.url ? <a href={n.url} target="_blank" rel="noopener noreferrer" style={{ color: 'var(--ink)', fontSize: 11.5, textDecoration: 'none', display: 'inline-block', lineHeight: '24px' }}>{n.title} ↗</a>
            : <span style={{ color: 'var(--ink)', fontSize: 11.5 }}>{n.title}</span>}
          <div style={{ fontSize: 9.5, color: 'var(--muted)', marginTop: 2 }}>{n.signal} · {n.source}</div>
        </div>)}
      </div>)}
      <div className="actions"><button className="btn" onClick={() => go?.('mining?tab=risk')}>查看完整风险分析 →</button></div>
    </div>
  </>;

  if (kind === 'company') return <>
    <div className="vhead"><div className="crumb">实时资讯工作台 / <b>上市公司调研</b></div><h1>上市公司调研</h1><p>穿透到环节：产品、客户、产能与订单。</p></div>
    <div className="panel"><h2>调研提纲（自动生成）</h2><div className="timeline">
      {[['产品', '公司在产业链中的位置与核心产品'], ['客户', '前五大客户占比与集中度变化'], ['产能', '在建产能、投产节奏与利用率'], ['订单', '在手订单与长协锁价情况']].map((x, i) => <div className="tl-node" key={i}><div className="t">{x[0]}</div><div className="d">{x[1]}</div></div>)}
    </div></div>
  </>;

  if (kind === 'chain') return <>
    <div className="vhead"><div className="crumb">复盘归因组 / <b>共同传导推理师</b></div><h1>产业链传导</h1><p>从一条共因出发，跨产业链推出受影响环节。</p></div>
    <div className="panel"><h2>传导路径 · 物理 AI</h2><div className="cap">共因 → 上游 → 中游 → 下游，逐环节列出受影响标的。</div><div className="timeline">
      {[['共因', '物理 AI 模型 pi1 发布，动作直接进预制训练'], ['上游', '减速器 / 丝杠：T链丝红减速器、灵巧手零部件'], ['中游', '模组与控制器：汇源通信、鸣志电器'], ['下游', '整机与应用：人形机器人整机、具身智能场景']].map((x, i) => <div className="tl-node" key={i}><div className="t">{x[0]}</div><div className="d">{x[1]}</div></div>)}
    </div></div>
  </>;

  const CATALOG: { group: string; items: { code: string; name: string; role: string; api: string; status: string; color: string }[] }[] = [
    {
      group: '盘前态势组（3）', items: [
        { code: 'overseas', name: '海外观察员', role: '隔夜外盘、三大指数与板块明细，开盘前先看夜里发生什么', api: 'GET /api/overseas', status: '已接入', color: '#c8871a' },
        { code: 'sentiment', name: '今日情绪天气数据', role: '早盘与全天两级测温，给市场冷热一个量化读数', api: '前端页面', status: '已接入', color: '#d5343c' },
        { code: 'attention', name: '今日注意力', role: '海内外市场注意力清单，昨日发酵到今日预期差', api: 'GET /api/attention', status: '已接入', color: '#2f6fd0' },
      ],
    },
    {
      group: '复盘归因组（7）', items: [
        { code: 'source', name: '信源 · 传播脉络', role: '首发信源与传播脉络', api: '前端页面', status: '已接入', color: '#d5343c' },
        { code: 'aesthetic', name: '波动审美师', role: '全市场初筛，留下「长得对」的样本池', api: 'GET /api/attributions', status: '已接入', color: '#2f9fd0' },
        { code: 'overseas2', name: '海外观察员', role: '隔夜海外市场盯盘', api: 'GET /api/overseas', status: '已接入', color: '#c8871a' },
        { code: 'conduct', name: '共同传导推理师', role: '从一条共因跨产业链推出受影响环节', api: '前端页面', status: '已接入', color: '#7b61c9' },
        { code: 'leader', name: '组长归因', role: '四链七链交叉归因，形成可回看的账', api: 'GET /api/topics', status: '已接入', color: '#12924a' },
        { code: 'sentiment2', name: '今日情绪天气数据', role: '早盘与全天两级测温', api: '前端页面', status: '已接入', color: '#d9752b' },
        { code: 'factor', name: '因子复盘工作台', role: '当日因子与簇库逐日对齐，规律逐日累积', api: 'GET /api/factors', status: '已接入', color: '#3a8f8f' },
      ],
    },
    {
      group: '因子挖掘组（1）', items: [
        { code: 'mine', name: '主动挖掘', role: '从时序地位与多层交叉中提取可复用因子', api: 'GET /api/timeline', status: '已接入', color: '#2f6fd0' },
      ],
    },
  ];

  if (kind === 'agents') return <>
    <div className="vhead"><div className="crumb">实时资讯工作台 / <b>agent 接入</b></div><h1>agent 接入</h1>
      <p>每个功能模块就是一个 Agent，输入输出统一成 JSON，方便串联和回看。共接入 <b style={{ color: 'var(--red)' }}>{agents.length || 7}</b> 个后端注册 Agent，覆盖下表全部功能。</p></div>
    <div className="panel">
      <h2>Agent 接入清单</h2>
      <div className="cap">状态「已接入」= 页面与数据链路已打通；API 列标注数据来源，前端页面表示该模块以自绘图表呈现。</div>
      <table className="tbl">
        <thead><tr><th>Agent</th><th>职责</th><th>数据来源 / API</th><th>状态</th></tr></thead>
        <tbody>
          {CATALOG.flatMap(g => [
            <tr key={'g-' + g.group}><td colSpan={4} style={{ background: 'var(--panel)', fontWeight: 500, color: 'var(--ink2)' }}>{g.group}</td></tr>,
            ...g.items.map(a => <tr key={a.code}>
              <td><span style={{ display: 'inline-block', width: 8, height: 8, borderRadius: 2, background: a.color, marginRight: 7 }} />{a.name}</td>
              <td>{a.role}</td>
              <td style={{ color: 'var(--muted)', fontFamily: 'monospace', fontSize: 11 }}>{a.api}</td>
              <td><span className="tag g">{a.status}</span></td>
            </tr>),
          ])}
        </tbody>
      </table>
    </div>
    <div className="panel">
      <h2>接入方式</h2>
      <div className="cap">后端 NestJS 提供统一 REST API，Agent 结论落库 MySQL（review_workbench），前端 React 消费 API 渲染。</div>
      <div className="grid3">
        {[['① 数据层', 'MySQL 12 张表 + 种子数据，作为唯一事实来源'],
          ['② 服务层', 'NestJS 模块化 REST API，Module/Service/Controller 分层'],
          ['③ 呈现层', 'React 页面 + 手写 SVG 图表，逐 Agent 展示结论']].map((x, i) =>
          <div className="news" key={i}><h3>{x[0]}</h3><p>{x[1]}</p></div>)}
      </div>
    </div>
    <p className="disclaimer">数据来自公开接口，仅用于辅助复盘与记录，不构成任何投资建议。决策与责任在人。</p>
  </>;

  return null;
}
