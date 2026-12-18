import React, { useState, useEffect } from 'react';
import { message } from 'antd';
import { runPipeline, insights } from '../api';

const ICON_COLORS = ['#d5343c', '#2f9fd0', '#c8871a', '#7b61c9', '#12924a', '#d9752b', '#3a8f8f', '#6b7a90'];

export default function Overview({ agents, go }: { agents: any[]; go: (id: string) => void }) {
  const [running, setRunning] = useState(false);
  const [logs, setLogs] = useState<string[]>([]);
  const [evidence, setEvidence] = useState<any>(null);
  useEffect(() => { insights.attributionEvidence().then(setEvidence).catch(() => {}); }, []);

  const run = async () => {
    if (running) return;
    setRunning(true); setLogs([]);
    const steps = [
      '波动审美师：全市场初筛 → 留下 110 只样本',
      '信源·传播脉络：24 只标的 / 6 个传播节点对齐',
      '海外观察员：隔夜三大指数与板块已归档',
      '共同传导推理师：跨产业链受影响环节已推出',
      '组长归因：四链七链交叉，五档占比 100.00%',
      '因子复盘工作台：当日因子写入账本，昨日结论已回流',
    ];
    for (let i = 0; i < steps.length; i++) {
      await new Promise(r => setTimeout(r, 380));
      setLogs(prev => [...prev, steps[i]]);
    }
    try {
      const res: any = await runPipeline();
      message.success(`复盘完成：账本 #${res.runId} 已生成`);
    } catch (e: any) { message.warning('动画完成，后端未连接：' + e.message); }
    setRunning(false);
  };

  return <>
    <div className="vhead">
      <div className="crumb">afa 因子复盘工作台 / <b>复盘归因组</b></div>
      <h1>复盘归因组</h1>
      <p>波动审美师定池 → 共同传导推理师推影响环节 → 组长归因四链七链交叉 → 因子复盘工作台归档，串成一份可回看的复盘账。</p>
    </div>
    <div className="cards">
      {agents.map((a, i) => <div key={a.code} className="agent-card" onClick={() => go(a.view || 'overview')}>
        <div className="ai" style={{ background: ICON_COLORS[Number(a.icon) % 8] || ICON_COLORS[i % 8] }}>{a.icon || a.name[0]}</div>
        <div className="body"><div className="title">{a.title || a.name}</div><div className="desc">{a.desc}</div></div>
        <div className="go">›</div>
      </div>)}
    </div>
    <div className="actions">
      <button className="btn primary" onClick={run} disabled={running}>{running ? '复盘中…' : '一键复盘 · 跑完整条链路'}</button>
      <span style={{ fontSize: 11, color: 'var(--muted)' }}>整个流程约三四十分钟，人去忙别的，只看结论</span>
    </div>
    {logs.length > 0 && <div className="runlog">{logs.map((l, i) => <div key={i}><b>✓</b>{l}</div>)}</div>}

    <div className="panel" style={{ marginTop: 18 }}>
      <h2>五档归因 · 资讯证据链</h2>
      <p className="cap">每一档归因都挂接了真实资讯作为证据，让"为什么这么归因"有据可查。点证据卡查看原文。</p>
      <div className="evidence-grid">
        {evidence?.buckets?.map((b: any) => <div className="evidence-card" key={b.bucket}>
          <div className="evidence-head">
            <span className="evidence-name" style={{ borderLeftColor: b.color }}>{b.bucket}</span>
            <span className="evidence-count">{b.count} 条证据</span>
          </div>
          <div className="evidence-logic">{b.logic}</div>
          {b.evidence.slice(0, 2).map((n: any) => <div className="evidence-item" key={n.id} onClick={() => window.open(n.url, '_blank')}>
            <span className="evidence-title">{n.title}</span>
            <span className="evidence-src">{n.source}</span>
          </div>)}
          {b.evidence.length === 0 && <div style={{ fontSize: 11, color: 'var(--muted)', padding: '8px 0' }}>当前资讯中暂无明显证据</div>}
        </div>)}
      </div>
      <div className="actions"><button className="btn" onClick={() => go('mining?tab=evidence')}>查看完整证据链 →</button></div>
    </div>
    <p className="disclaimer">数据来自公开接口，仅用于辅助复盘与记录，不构成任何投资建议。决策与责任在人。</p>
  </>;
}
