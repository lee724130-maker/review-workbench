import React, { useEffect, useState } from 'react';
import { api } from '../api';

const ICON_COLORS = ['#d5343c', '#2f9fd0', '#c8871a', '#7b61c9', '#12924a', '#d9752b', '#3a8f8f', '#6b7a90'];

export default function Simple({ kind, agents = [], go }: { kind: string; agents?: any[]; go?: (id: string) => void }) {
  const [risks, setRisks] = useState<any[]>([]);
  useEffect(() => { if (kind === 'risk') api('/risk').then(setRisks).catch(() => {}); }, [kind]);

  if (kind === 'premarket') return <>
    <div className="vhead"><div className="crumb">afa 因子复盘工作台 / <b>盘前态势组</b></div><h1>盘前态势组</h1><p>开盘前把海外、情绪、注意力三件事一次性摆平。</p></div>
    <div className="cards">
      {[['海', '海外观察员', '隔夜外盘、三大指数与板块明细，开盘前先知道夜里发生过什么。', 'overseas'],
        ['温', '今日情绪天气数据', '早盘与全天两级测温，市场情绪冷热先给你一个数。', 'attention'],
        ['注', '今日注意力', '昨日发酵到今日预期差，一屏看完海内外市场注意力。', 'attention']].map((a, i) =>
        <div className="agent-card" key={i} onClick={() => go?.(a[3])}><div className="ai" style={{ background: ICON_COLORS[i % 8] }}>{a[0]}</div><div className="body"><div className="title">{a[1]}</div><div className="desc">{a[2]}</div></div><div className="go">›</div></div>)}
    </div>
  </>;

  if (kind === 'factors') return <>
    <div className="vhead"><div className="crumb">afa 因子复盘工作台 / <b>因子挖掘组</b></div><h1>因子挖掘组</h1><p>主动挖掘：从热点族与身位关系里找可复用的结构因子。</p></div>
    <div className="cards"><div className="agent-card" onClick={() => go?.('timeline')}><div className="ai" style={{ background: '#2f6fd0' }}>挖</div><div className="body"><div className="title">主动挖掘</div><div className="desc">从 11 日行情待征与多层交叉中，提取可回看、可对齐的因子。</div></div><div className="go">›</div></div></div>
  </>;

  if (kind === 'risk') return <>
    <div className="vhead"><div className="crumb">afa 因子复盘工作台 / <b>一键风险扫描</b></div><h1>一键风险扫描</h1><p>跟踪仓全量，立案 / 监管 / 公告风险集中提示。</p></div>
    <div className="panel"><h2>扫描结果</h2><div className="cap">全市场逐只过一遍，命中项按严重度排序。</div>
      {risks.map(r => <div className="barrow" key={r.id} style={{ gridTemplateColumns: '40px 160px 1fr' }}>
        <span className="pct" style={{ color: `var(--${r.color})` }}>{r.level}</span><span className="lbl">{r.title}</span><span>{r.detail}</span>
      </div>)}
    </div>
  </>;

  if (kind === 'company') return <>
    <div className="vhead"><div className="crumb">afa 因子复盘工作台 / <b>上市公司调研</b></div><h1>上市公司调研</h1><p>穿透到环节：产品、客户、产能与订单。</p></div>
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

  if (kind === 'agents') return <>
    <div className="vhead"><div className="crumb">afa 因子复盘工作台 / <b>agent 接入</b></div><h1>agent 接入</h1><p>每个功能模块就是一个 Skill，输入输出统一成 JSON，方便串联和回看。</p></div>
    <div className="panel"><h2>已接入 Agent</h2><div className="grid3">
      {agents.map((a, i) => <div className="news" key={a.code}><h3 style={{ color: 'var(--blue)' }}>{a.title || a.name}</h3><p>{a.desc}</p><div style={{ marginTop: 8 }}><span className="tag g">已接入</span></div></div>)}
    </div></div>
    <p className="disclaimer">数据来自公开接口，仅用于辅助复盘与记录，不构成任何投资建议。决策与责任在人。</p>
  </>;

  return null;
}
