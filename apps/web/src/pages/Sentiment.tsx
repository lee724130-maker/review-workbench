import React, { useState } from 'react';
import { market } from '../api';
import { message, Spin } from 'antd';

const MINUTES = ['09:30', '10:00', '10:30', '11:00', '11:30', '13:00', '13:30', '14:00', '14:30', '15:00'];
const EARLY = [28, 34, 41, 38, 46, 52, 49, 55, 58, 61];
const FULL = [30, 36, 45, 42, 50, 58, 55, 63, 67, 72];

function TempChart() {
  const W = 720, H = 260, L = 40, R = 16, T = 16, B = 30;
  const x = (i: number) => L + i * (W - L - R) / (MINUTES.length - 1);
  const y = (v: number) => H - B - v / 100 * (H - T - B);
  const path = (arr: number[]) => arr.map((v, i) => (i ? 'L' : 'M') + x(i).toFixed(1) + ' ' + y(v).toFixed(1)).join(' ');
  const early = path(EARLY), full = path(FULL);
  const area = full + ` L ${x(MINUTES.length - 1).toFixed(1)} ${H - B} L ${L} ${H - B} Z`;
  const xt = MINUTES.map((m, i) => <text key={i} x={x(i)} y={H - 10} fontSize="9" fill="#9aa2b1" textAnchor="middle">{m}</text>);
  const band = [
    { from: 70, to: 100, label: '过热', color: '#fdecec' },
    { from: 40, to: 70, label: '温和', color: '#eef6f0' },
    { from: 0, to: 40, label: '偏冷', color: '#eef2f9' },
  ].map((b, i) => <rect key={i} x={L} y={y(b.to)} width={W - L - R} height={y(b.from) - y(b.to)} fill={b.color} opacity=".5" />);
  const dots = (arr: number[], color: string) => arr.map((v, i) => <circle key={i} cx={x(i)} cy={y(v)} r="2.2" fill={color} />);
  return <div className="chart-wrap">
    <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="全天情绪温度曲线">
      {band}{xt}
      <path d={area} fill="#2f6fd0" opacity=".06" />
      <path d={early} fill="none" stroke="#c8871a" strokeWidth="1.6" strokeDasharray="5 4" strokeLinejoin="round" />
      <path d={full} fill="none" stroke="#2f6fd0" strokeWidth="2" strokeLinejoin="round" />
      {dots(EARLY, '#c8871a')}{dots(FULL, '#2f6fd0')}
    </svg>
    <div className="legend">
      <span><i style={{ background: '#c8871a' }} />早盘温度</span>
      <span><i style={{ background: '#2f6fd0' }} />全天温度</span>
    </div>
  </div>;
}

const METRICS = [
  { k: '涨停家数', v: '49', d: '较昨日 +12', up: true },
  { k: '跌停家数', v: '3', d: '较昨日 -5', up: true },
  { k: '最高连板', v: '4 板', d: '首开股份', up: true },
  { k: '炸板率', v: '21.3%', d: '较昨日 +3.1%', up: false },
];

function fmtYi(v: any) {
  if (v == null || !isFinite(Number(v))) return '—';
  const n = Number(v) / 1e8;
  return (n >= 0 ? '+' : '') + n.toFixed(2) + ' 亿';
}

type CapitalData = {
  asOf: string; sources: string[]; errors: string[]; generatedAt: string; cached?: boolean;
  industry?: { top: any[]; bottom: any[]; total: number };
  concept?: { top: any[]; total: number };
  lhb?: { top: any[]; total: number };
};

/** 资金流向面板：按钮触发，绝不自动调用（纯 akshare 公开数据，零 LLM/零 token） */
function CapitalFlow() {
  const [data, setData] = useState<CapitalData | null>(null);
  const [loading, setLoading] = useState(false);

  const load = async (refresh = false) => {
    setLoading(true);
    try {
      setData(await market.capitalFlow(refresh));
    } catch (e: any) {
      message.error('资金流向加载失败：' + e.message);
    } finally { setLoading(false); }
  };

  return <div className="panel">
    <div className="brief-head">
      <h2>资金流向 · 钱往哪去</h2>
      <button className={`btn ${data ? '' : 'primary'}`} onClick={() => load(!!data)} disabled={loading}
        title={data ? '重新拉取最新资金数据（纯公开数据，不消耗 token）' : '点击后才拉取资金数据（不消耗 token）'}>
        {loading ? '拉取中…' : data ? '刷新资金数据' : '✦ 加载资金流向'}
      </button>
    </div>
    <p className="cap">同花顺行业/概念资金净额（亿元）与东方财富龙虎榜净买额，和「题材热度榜」对照可验证资讯热度是否有真金白银承接。全部为公开数据，不调用大模型、不消耗 token。</p>
    {!loading && !data && <div className="ai-fallback">点击右上角「✦ 加载资金流向」后才会拉取数据（不自动调用）。</div>}
    {loading && <div className="loading"><Spin size="small" /> 正在拉取行业/概念资金流与龙虎榜…</div>}
    {data && <>
      {(data.errors || []).length > 0 && <div className="report-warn">部分数据源暂不可用：{data.errors.join('；')}</div>}
      <div className="capflow-grid">
        <div>
          <h3 style={{ fontSize: 12, margin: '4px 0 8px' }}>行业资金净流入 TOP</h3>
          {data.industry?.top?.map((r, i) => <div className="capflow-row" key={i}>
            <span className="cf-idx">{i + 1}</span>
            <span className="cf-name">{r.name}</span>
            <span className="cf-chg" style={{ color: Number(r.chg) >= 0 ? 'var(--red)' : 'var(--green)' }}>{r.chg >= 0 ? '+' : ''}{r.chg}%</span>
            <span className="cf-net" style={{ color: Number(r.net) >= 0 ? 'var(--red)' : 'var(--green)' }}>{r.net >= 0 ? '+' : ''}{r.net} 亿</span>
            <span className="cf-leader" title={`领涨股 ${r.leader || ''}`}>{r.leader || ''}</span>
          </div>)}
          {!data.industry?.top?.length && <div className="muted-line">暂无行业数据</div>}
        </div>
        <div>
          <h3 style={{ fontSize: 12, margin: '4px 0 8px' }}>概念资金净流入 TOP</h3>
          {data.concept?.top?.map((r, i) => <div className="capflow-row" key={i}>
            <span className="cf-idx">{i + 1}</span>
            <span className="cf-name">{r.name}</span>
            <span className="cf-chg" style={{ color: Number(r.chg) >= 0 ? 'var(--red)' : 'var(--green)' }}>{r.chg >= 0 ? '+' : ''}{r.chg}%</span>
            <span className="cf-net" style={{ color: Number(r.net) >= 0 ? 'var(--red)' : 'var(--green)' }}>{r.net >= 0 ? '+' : ''}{r.net} 亿</span>
            <span className="cf-leader" title={`领涨股 ${r.leader || ''}`}>{r.leader || ''}</span>
          </div>)}
          {!data.concept?.top?.length && <div className="muted-line">暂无概念数据</div>}
        </div>
      </div>
      <h3 style={{ fontSize: 12, margin: '16px 0 8px' }}>龙虎榜净买额 TOP · 近 7 日</h3>
      <table className="tbl">
        <thead><tr><th>代码</th><th>名称</th><th>上榜日</th><th>涨跌幅</th><th>净买额</th><th>解读</th><th>上榜原因</th></tr></thead>
        <tbody>{data.lhb?.top?.map((r, i) => <tr key={i}>
          <td>{r.code}</td><td style={{ fontWeight: 500 }}>{r.name}</td><td>{r.date}</td>
          <td style={{ color: Number(r.chg) >= 0 ? 'var(--red)' : 'var(--green)' }}>{r.chg >= 0 ? '+' : ''}{r.chg}%</td>
          <td style={{ color: Number(r.netBuy) >= 0 ? 'var(--red)' : 'var(--green)' }}>{fmtYi(r.netBuy)}</td>
          <td style={{ color: 'var(--muted)' }}>{r.interpret}</td>
          <td style={{ color: 'var(--muted)' }}>{(r.reason || '').slice(0, 20)}</td>
        </tr>)}</tbody>
      </table>
      <div className="cap" style={{ marginTop: 8 }}>数据源：{(data.sources || []).join(' / ')} · 截至 {data.asOf}{data.cached ? ' · 缓存' : ''}。资金净额单位为亿元，龙虎榜净买额单位为元。</div>
    </>}
  </div>;
}

export default function Sentiment() {
  return <>
    <div className="vhead">
      <div className="crumb">盘前态势组 / <b>今日情绪天气数据</b></div>
      <h1>今日情绪天气数据</h1>
      <p>早盘与全天两级测温，市场情绪冷热先给你一个数。温度分区：0-40 偏冷 / 40-70 温和 / 70-100 过热。</p>
    </div>
    <div className="grid2">
      <div className="panel" style={{ borderLeft: '3px solid var(--amber)' }}>
        <h2>早盘温度 <span style={{ fontSize: 11, color: 'var(--muted)', fontWeight: 400 }}>09:30-11:30</span></h2>
        <div style={{ fontSize: 40, fontWeight: 500, color: 'var(--amber)', lineHeight: 1.1 }}>46<span style={{ fontSize: 15, color: 'var(--muted)' }}>°</span></div>
        <p style={{ fontSize: 11.5, color: 'var(--ink2)', marginTop: 6 }}>温和偏暖 · 开盘情绪修复，题材承接尚可</p>
      </div>
      <div className="panel" style={{ borderLeft: '3px solid var(--blue)' }}>
        <h2>全天温度 <span style={{ fontSize: 11, color: 'var(--muted)', fontWeight: 400 }}>收盘定格</span></h2>
        <div style={{ fontSize: 40, fontWeight: 500, color: 'var(--blue)', lineHeight: 1.1 }}>72<span style={{ fontSize: 15, color: 'var(--muted)' }}>°</span></div>
        <p style={{ fontSize: 11.5, color: 'var(--ink2)', marginTop: 6 }}>进入过热区 · 午后情绪升温，注意高位分歧</p>
      </div>
    </div>
    <div className="panel">
      <h2>全天温度走势</h2>
      <div className="cap">两条曲线分别为早盘与全天口径；浅色带为背景温度分区。</div>
      <TempChart />
    </div>
    <div className="panel">
      <h2>情绪构成指标</h2>
      <div className="grid2">
        {METRICS.map((m, i) => <div className="barrow" key={i} style={{ gridTemplateColumns: '90px 1fr 70px' }}>
          <span className="lbl">{m.k}</span>
          <span style={{ color: m.up ? 'var(--red)' : 'var(--green)', fontSize: 12 }}>{m.v}</span>
          <span style={{ textAlign: 'right', color: 'var(--muted)', fontSize: 11 }}>{m.d}</span>
        </div>)}
      </div>
    </div>
    <CapitalFlow />
    <p className="disclaimer">数据来自公开接口，仅用于辅助复盘与记录，不构成任何投资建议。决策与责任在人。</p>
  </>;
}
