import React, { useEffect, useState } from 'react';
import { api } from '../api';
import { Spark } from '../components/Charts';

export default function Attention() {
  const [news, setNews] = useState<any[]>([]);
  useEffect(() => { api('/attention').then(setNews).catch(() => {}); }, []);

  return <>
    <div className="vhead"><div className="crumb">今日注意力 / <b>海内外市场注意力</b></div></div>
    <div className="attention-head">
      <div className="big-date">12.17</div>
      <div style={{ fontSize: 14, fontWeight: 500 }}>海内外市场注意力 <span style={{ color: 'var(--muted)', fontWeight: 400 }}>afaafa</span></div>
      <div className="side-notes">
        四通起诉九家公司<span>12:17</span><br />
        Google 与 FTC 和解10亿美元<span>12:17</span><br />
        Anthropic 智能体团队规模化<span>12:16</span>
      </div>
    </div>
    <div className="grid3">
      {news.map((n, i) => <div className="news" key={n.id}>
        <h3>{n.title}</h3>
        <p>{n.content}</p>
        <div className="spark"><Spark seed={100 + i} k={n.heat} /></div>
      </div>)}
    </div>
    <p style={{ textAlign: 'center', fontSize: 11, color: 'var(--muted)', marginTop: 18 }}>输入给它一个事件点，afaafa，传播轨迹，影响力热度，整件事的来龙去脉</p>
    <p style={{ textAlign: 'center', fontSize: 12, color: 'var(--ink2)', marginTop: 4 }}>溯源脉络智能体</p>
    <p className="disclaimer">数据来自公开接口，仅用于辅助复盘与记录，不构成任何投资建议。决策与责任在人。</p>
  </>;
}
