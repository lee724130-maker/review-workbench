import React, { useState } from 'react';
import { insights } from '../api';
import { message } from 'antd';

const MODULES = [
  {
    icon: '海', color: '#c8871a', title: '海外观察员', route: 'overseas',
    desc: '隔夜的海外市场它替你守着，开盘前你已知道夜里发生过什么。',
    points: ['三大指数收盘与涨跌分布', '板块明细：涨幅前 10 / 跌幅前 4', '纳指近 67 个交易日走势'],
  },
  {
    icon: '温', color: '#d5343c', title: '今日情绪天气数据', route: 'sentiment',
    desc: '早盘与全天两级测温，市场情绪冷热先给你一个数。',
    points: ['早盘温度与全天温度双口径', '全天温度分时走势', '涨停/跌停/连板高度/炸板率'],
  },
  {
    icon: '注', color: '#2f6fd0', title: '今日注意力', route: 'attention',
    desc: '昨日发酵到今日预期差，一屏看完海内外市场注意力。',
    points: ['海内外市场注意力清单', '事件热度与传播轨迹', '昨日发酵 → 今日预期差'],
  },
];

export default function Premarket({ go }: { go: (id: string) => void }) {
  const [brief, setBrief] = useState<any>(null);
  const [generating, setGenerating] = useState(false);
  // 晨报不自动调用，仅当用户点击「生成 AI 解读」按钮后才请求模型：
  // refresh=false 走缓存/首次生成，refresh=true 强制重新生成（扣 token）
  const generateBrief = async (refresh = false) => {
    setGenerating(true);
    try {
      const b = await insights.dailyBrief(refresh);
      setBrief(b);
      if (b.generator === 'llm') message.success(`晨报已由 ${b.model} 生成`);
      else message.warning('LLM 不可用，已降级为规则版晨报');
    } catch (e: any) { message.error('晨报生成失败：' + e.message); }
    finally { setGenerating(false); }
  };
  return <>
    <div className="vhead">
      <div className="crumb">实时资讯工作台 / <b>盘前态势组</b></div>
      <h1>盘前态势组</h1>
      <p>开盘前把海外、情绪、注意力三件事一次性摆平。每个模块由独立 Agent 负责，点卡片进入对应页面。</p>
    </div>
    <div className="grid3">
      {MODULES.map((m, i) => <div className="panel" key={i}
        style={{ cursor: 'pointer', borderTop: `3px solid ${m.color}`, transition: 'transform .18s' }}
        onClick={() => go(m.route)}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 10 }}>
          <div className="ai" style={{ background: m.color, width: 34, height: 34, borderRadius: 10, display: 'grid', placeItems: 'center', color: '#fff', fontSize: 15, fontWeight: 500 }}>{m.icon}</div>
          <div style={{ fontSize: 14, fontWeight: 500 }}>{m.title}</div>
        </div>
        <p style={{ fontSize: 11.5, color: 'var(--ink2)', lineHeight: 1.65, minHeight: 52 }}>{m.desc}</p>
        <div style={{ marginTop: 10, borderTop: '1px solid var(--line2)', paddingTop: 8 }}>
          {m.points.map((pt, j) => <div key={j} style={{ fontSize: 11, color: 'var(--muted)', padding: '2px 0' }}>· {pt}</div>)}
        </div>
        <div style={{ marginTop: 10, color: m.color, fontSize: 12 }}>进入页面 ›</div>
      </div>)}
    </div>

    <div className="panel" style={{ marginTop: 18 }}>
      <div className="brief-head">
        <h2>隔夜资讯速览</h2>
        {brief && <span className={`brief-gen ${brief.generator === 'llm' ? 'llm' : 'rule'}`}>
          {brief.generator === 'llm' ? `LLM 生成 · ${brief.model}${brief.cached ? ' · 缓存' : ''}` : '规则版'}
        </span>}
        <button className={`btn ${brief ? '' : 'primary'}`} onClick={() => generateBrief(!!brief)} disabled={generating}
          title={brief ? '重新调用模型生成（会消耗 token）' : '点击后才调用模型生成（会消耗 token）'}>
          {generating ? '生成中…' : brief ? '重新生成' : '✦ 生成 AI 解读'}
        </button>
      </div>
      <p className="cap">{brief
        ? `由 ${brief.total} 条近 24 小时资讯成稿，按分类归档。开盘前两分钟扫一遍，知道夜里发生了什么。`
        : '点击右上角「生成 AI 解读」后才会调用模型（未点击不消耗 token）。'}</p>
      <div className="grid3">
        {brief?.sections?.slice(0, 6).map((s: any) => <div key={s.category} className="brief-section" style={{ margin: 0 }}>
          <div className="brief-title">{s.category} <span>{s.count} 条</span></div>
          {s.points.slice(0, 3).map((n: any) => <div key={n.id} className="brief-point" style={{ fontSize: 11 }}>
            <span className="brief-dot" />
            {n.url ? <a href={n.url} target="_blank" rel="noopener noreferrer" style={{ color: 'inherit', textDecoration: 'none' }}>{n.text.slice(0, 42)}</a> : n.text.slice(0, 42)}
          </div>)}
        </div>)}
      </div>
      <div className="actions"><button className="btn" onClick={() => go('mining?tab=brief')}>查看完整盘前简报 →</button></div>
    </div>

    <p className="disclaimer">数据来自公开接口，仅用于辅助复盘与记录，不构成任何投资建议。决策与责任在人。</p>
  </>;
}
