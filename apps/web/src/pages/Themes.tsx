import React, { useEffect, useState } from 'react';
import { message } from 'antd';
import { api } from '../api';

const COLOR: Record<string, string> = { muted: '#c9ced8', green: '#12924a', amber: '#c8871a', blue: '#2f6fd0' };
const CHIPS = ['母题 8 层（全量）', '独立硬事件 0 0.0%', '海外映射 0 0.0%', '热点驱动 8 100.0%', '连板题材 0 0.0%', '活跃 2 族'];

export default function Themes() {
  const [attrs, setAttrs] = useState<any[]>([]);
  const [topics, setTopics] = useState<any[]>([]);
  const [chip, setChip] = useState(3);

  useEffect(() => {
    api('/attributions').then(setAttrs).catch(() => {});
    api('/topics').then(setTopics).catch(() => {});
  }, []);

  return <>
    <div className="vhead">
      <div className="crumb">复盘归因组 / <b>波动审美师 · 五档归因</b></div>
      <h1>五档归因占比</h1>
      <p>归因基数 110 只 · 五档是结构单位、占比是统计口径。五档互斥，相加 100.00% · 顺序定档 海外 &gt; 热点 &gt; 连板 &gt; 独立 &gt; 活跃因子（2026-12-17）</p>
    </div>
    <div className="panel">
      <h2>归因结构</h2>
      <div className="cap">五档互斥不重复 0+49+8+0+53=110（100.00%）；热点驱动是当日主结构，活跃子为次级承接。</div>
      {attrs.map(a => <div className="barrow" key={a.id}>
        <span className="lbl">{a.bucket}</span>
        <span className="track"><span className="fill" style={{ width: `${a.pct}%`, background: COLOR[a.color] || '#12924a' }} /></span>
        <span className="pct">{a.pct.toFixed(2)}%</span>
        <span className="num">{a.count} 只</span>
      </div>)}
    </div>
    <div className="panel">
      <h2>题材卡池</h2>
      <div className="cap">族卡看概览 · 时序看卡位 · 身位看梯队。点卡片展开消息链与推理链。</div>
      <div className="chips">{CHIPS.map((c, i) => <span key={i} className={`chip ${chip === i ? 'on' : ''}`} onClick={() => setChip(i)}>{c}</span>)}</div>
      <div className="grid2">
        {topics.map((t, i) => <div className="topic" key={t.id} onClick={() => message.info(`展开「${t.name}」的消息链与推理链`)}>
          <div className="th">
            <span className="no">{i + 1}</span><span className="nm">{t.name}</span>
            <span className="tabs"><span className="on">族卡</span><span>时序</span><span>身位</span></span>
          </div>
          <div className="row"><span className="k">消息链</span><span>{t.chain}</span><span className="exp">展开 ›</span></div>
          <div className="row"><span className="k">推理链</span><span>{t.tag1} · 跨环节传导已对齐</span><span className="exp">展开 ›</span></div>
          <div className="row" style={{ border: 'none' }}><span className="tag g">{t.tag1}</span><span className="tag">{t.tag2}</span></div>
        </div>)}
      </div>
    </div>
    <p className="disclaimer">数据来自公开接口，仅用于辅助复盘与记录，不构成任何投资建议。决策与责任在人。</p>
  </>;
}
