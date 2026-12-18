import React, { useEffect, useState } from 'react';
import { api, insights } from '../api';
import { NasdaqChart } from '../components/Charts';

export default function Overseas() {
  const [data, setData] = useState<{ indices: any[]; sectors: any[] }>({ indices: [], sectors: [] });
  const [diff, setDiff] = useState<any>(null);
  const [lead, setLead] = useState<any>(null);
  useEffect(() => {
    api('/overseas').then(setData).catch(() => {});
    insights.platformDiff().then(setDiff).catch(() => {});
    insights.leadLag().then(setLead).catch(() => {});
  }, []);

  return <>
    <div className="vhead">
      <div className="crumb">盘前态势组 / <b>海外观察员</b></div>
      <h1>隔夜外盘 · 三大指数与板块</h1>
      <p>有盯着海外市场的——开盘前你已知道夜里发生过什么。</p>
    </div>
    <div className="panel">
      <h2>② 三大指数 <span style={{ fontSize: 11, color: 'var(--muted)', fontWeight: 400 }}>INDICES</span></h2>
      <div className="grid2">
        <div>
          {data.indices.map(x => <div className="barrow" key={x.id} style={{ gridTemplateColumns: '74px 1fr 58px 66px' }}>
            <span className="lbl">{x.name}</span>
            <span className="track"><span className="fill" style={{ width: `${x.width}%`, background: 'var(--red)' }} /></span>
            <span className="pct" style={{ color: 'var(--red)' }}>{x.pct}</span>
            <span className="num">{x.value}</span>
          </div>)}
          <p style={{ fontSize: 11, color: 'var(--ink2)', marginTop: 14, lineHeight: 1.7 }}>谷歌+0.43% 报 47,916.42 · 纳指 +1.48% 报 23,448.50；三指数同步收涨，权重股窄幅收敛，美股宽基延续上行。</p>
        </div>
        <div>
          <div style={{ fontSize: 12, fontWeight: 500, marginBottom: 6 }}>纳斯达克综合 · 近 67 个交易日</div>
          <NasdaqChart />
          <p style={{ fontSize: 10.5, color: 'var(--muted)', marginTop: 4 }}>收 23,448.50　区间 22,519 ~ 27,723</p>
        </div>
      </div>
    </div>
    <div className="panel">
      <h2>③ 板块明细 <span style={{ fontSize: 11, color: 'var(--muted)', fontWeight: 400 }}>BY SECTOR</span></h2>
      <div className="cap">涨幅居前 10 个板块 / 跌幅居前 4 个板块</div>
      {data.sectors.map(s => <div className="barrow" key={s.id}>
        <span className="lbl">{s.name}</span>
        <span className="track"><span className="fill" style={{ width: `${s.width}%`, background: s.up ? 'var(--red)' : 'var(--green)' }} /></span>
        <span className="pct" style={{ color: s.up ? 'var(--red)' : 'var(--green)' }}>{s.pct}</span>
        <span className="num">{s.code}</span>
      </div>)}
    </div>
    <div className="panel" style={{ marginTop: 18 }}>
      <h2>海内外报道口径差 <span style={{ fontSize: 11, color: 'var(--muted)', fontWeight: 400 }}>跨平台对齐</span></h2>
      <div className="cap">同一题材在海外平台与国内平台的报道占比。海外主导的题材，往往受外盘驱动更明显。</div>
      <table className="tbl">
        <thead><tr><th>题材</th><th>海外占比</th><th>国内</th><th>海外</th><th>判断</th></tr></thead>
        <tbody>{diff?.topics?.slice(0, 8).map((t: any) => <tr key={t.name}>
          <td style={{ fontWeight: 500 }}>{t.name}</td>
          <td className="barcell"><div className="minibar"><i style={{ width: `${t.overseasPct}%`, background: t.color }} /></div></td>
          <td>{t.domestic}</td><td>{t.overseas}</td><td>{t.tag}</td>
        </tr>)}</tbody>
      </table>
    </div>

    <div className="panel">
      <h2>海外领先滞后 <span style={{ fontSize: 11, color: 'var(--muted)', fontWeight: 400 }}>谁先说话</span></h2>
      <div className="cap">同一题材海外源与国内源最早资讯的时间差。海外领先，意味着国内开盘前已有可参考的先行信号。</div>
      <table className="tbl">
        <thead><tr><th>题材</th><th>海外首发</th><th>国内首发</th><th>时差</th><th>结论</th></tr></thead>
        <tbody>{lead?.rows?.slice(0, 8).map((r: any) => <tr key={r.name}>
          <td style={{ fontWeight: 500 }}>{r.name}</td>
          <td style={{ fontSize: 10.5, color: 'var(--muted)' }}>{r.overseasFirst?.slice(5, 16).replace('T', ' ')}</td>
          <td style={{ fontSize: 10.5, color: 'var(--muted)' }}>{r.domesticFirst?.slice(5, 16).replace('T', ' ')}</td>
          <td>{r.lagHours > 0 ? '+' : ''}{r.lagHours} h</td>
          <td style={{ color: r.verdict === '海外领先' ? 'var(--blue)' : 'var(--ink2)' }}>{r.verdict}</td>
        </tr>)}</tbody>
      </table>
    </div>

    <p className="disclaimer">数据来自公开接口，仅用于辅助复盘与记录，不构成任何投资建议。决策与责任在人。</p>
  </>;
}
