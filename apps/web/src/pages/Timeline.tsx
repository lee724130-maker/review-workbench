import React, { useEffect, useState } from 'react';
import { api } from '../api';
import { SteppedChart } from '../components/Charts';

const CHIPS1 = ['活跃因子 53', '连板藤 9', '直连板 39', '补位层 14', '脉冲 0', '首板（不过滤）10', '非连板 53'];
const CHIPS2 = ['afaafa 18 10:30', '电科技 7 10:00', '可控核聚变 2 10:50', '锶傲AI 8 09:40', 'CPO算力硬件 8 13:05', 'AI应用 3 09:35', '锂矿 2 13:05', '网络安全 5 09:55', '量子密码/网络安全事件线 3 10:05'];
const CHIPS3 = ['时点相邻 0', '消息在前 0', '无配对 53', '主因', '叠加对比', '按指数分布', '按身位分布', '共因提取'];
const CHIPS4 = ['基准', '涨幅 0', '4.9%', '涨停炸板 12亿', '20日过闸 6次'];

function ChipRow({ items, initial, onPick }: { items: string[]; initial: number; onPick?: () => void }) {
  const [on, setOn] = useState(initial);
  return <div className="chips">{items.map((c, i) => <span key={i} className={`chip ${on === i ? 'on' : ''}`} onClick={() => { setOn(i); onPick?.(); }}>{c}</span>)}</div>;
}

export default function Timeline() {
  const [factors, setFactors] = useState<any[]>([]);
  useEffect(() => { api('/factors').then(setFactors).catch(() => {}); }, []);

  return <>
    <div className="vhead">
      <div className="crumb">因子复盘工作台 / <b>时序地位 · 主动挖掘</b></div>
      <h1>时序地位图</h1>
      <p>按指数 / 身位分布看各自的时序卡位；共因提取把科研、消息、盘面三条链对齐到同一张图上。</p>
    </div>
    <div className="panel">
      <h2>筛选</h2>
      <ChipRow items={CHIPS1} initial={0} />
      <ChipRow items={CHIPS2} initial={0} />
      <ChipRow items={CHIPS3} initial={4} />
      <SteppedChart />
      <div style={{ marginBottom: 0 }}><ChipRow items={CHIPS4} initial={3} /></div>
    </div>
    <div className="panel">
      <h2>11 日行情待征</h2>
      <div className="cap">首板一字 → 首板定调 → 最高板；无首板等级 ≤10，收板只留辨识度 ≤10。</div>
      <table className="tbl">
        <thead><tr><th>序列</th><th>题材 / 因子</th><th>行为特征</th><th>强度</th><th>末次</th></tr></thead>
        <tbody>
          {factors.map((f, i) => <tr key={f.id}>
            <td>{i + 1} 板</td><td>{f.factor}</td>
            <td className="barcell"><div className="minibar"><i style={{ width: `${f.strength}%`, background: i < 2 ? 'var(--red)' : 'var(--blue)' }} /></div></td>
            <td>{f.strength}</td><td>{f.lastTime}</td>
          </tr>)}
        </tbody>
      </table>
    </div>
    <p className="disclaimer">数据来自公开接口，仅用于辅助复盘与记录，不构成任何投资建议。决策与责任在人。</p>
  </>;
}
