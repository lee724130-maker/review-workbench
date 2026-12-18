import React, { useEffect, useState } from 'react';
import { api } from '../api';
import { NasdaqChart } from '../components/Charts';

export default function Overseas() {
  const [data, setData] = useState<{ indices: any[]; sectors: any[] }>({ indices: [], sectors: [] });
  useEffect(() => { api('/overseas').then(setData).catch(() => {}); }, []);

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
    <p className="disclaimer">数据来自公开接口，仅用于辅助复盘与记录，不构成任何投资建议。决策与责任在人。</p>
  </>;
}
