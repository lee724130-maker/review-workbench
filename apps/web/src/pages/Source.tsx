import React from 'react';

const NODES = [
  { t: '源头 · 首发', d: 'OpenAI 实时多模态推理发布（出处：产品发布）→ 物理AI大会预热' },
  { t: '媒体 · 转载解读', d: '财联社 12/17：机器人概念股集体异动，鸣志电器、北特科技、鹿山新材（出处：财经媒体）' },
  { t: '盘面 · 社群放大', d: '09:35 首板集中 → 10:40 襄阳轴承跟进 → 尾盘封板播报（出处：行情数据）' },
];

export default function Source() {
  return <>
    <div className="vhead">
      <div className="crumb">复盘归因组 / <b>信源 · 传播脉络</b></div>
      <h1 style={{ fontSize: 18 }}>人形机器人 · 物理AI大会 + Skydive + T链丝红减速器灵巧手</h1>
      <p>24 只标的 · 传播节点 6 — 有根据题材找信源的。</p>
    </div>
    <div className="panel">
      <h2>引擎事件</h2>
      <div className="cap">FORCE 原动力大会（12/16-18）+ OpenAI Skydive 实时多模态推理发布（12/16）——人形机器人族产业大会与产品双源。</div>
      <div className="grid2">
        <div><div style={{ fontSize: 12, fontWeight: 500, marginBottom: 6 }}>成因</div>
          <p style={{ fontSize: 11.5, color: 'var(--ink2)', lineHeight: 1.75 }}>人形机器人 · 物理AI模型突破 + T链丝红减速器 + 灵巧手；OpenAI 新模型具身能力突破 + Physical Intelligence 发布 rt1 长程模型，物理 AI / 具身智能延续最强主线。</p></div>
        <div><div style={{ fontSize: 12, fontWeight: 500, marginBottom: 6 }}>时点</div>
          <p style={{ fontSize: 11.5, color: 'var(--ink2)', lineHeight: 1.75 }}>09:35 机器人首板集中（首开股份4连板/鸣志电器2连板）；09:35 瑞芯微 10:40；10:55 中大力德冲高；10:40 襄阳轴承跟进，非开盘立脉冲。</p></div>
      </div>
    </div>
    <div className="panel">
      <h2>传播链</h2>
      <div className="cap">从首发到盘面，按时间顺序还原一条题材的传播路径。</div>
      <div className="timeline">
        {NODES.map((n, i) => <div className="tl-node" key={i}><div className="t">{n.t}</div><div className="d">{n.d}</div></div>)}
      </div>
    </div>
    <p className="disclaimer">数据来自公开接口，仅用于辅助复盘与记录，不构成任何投资建议。决策与责任在人。</p>
  </>;
}
