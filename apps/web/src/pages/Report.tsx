import React, { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { insights } from '../api';
import { message, Select, Spin, Empty, Modal, Tag } from 'antd';
import AiPanel from '../components/AiPanel';

type Claim = { value: string | number; label: string; verified: boolean; refs: number[] };
type Ref = { ref: number; title: string; source: string; url: string; publishedAt: string; dataKind: string };
type Report = {
  topic: string; color: string; generatedAt: string; window: string;
  summary: Record<string, Claim>; verdict: string;
  factors: Record<string, Claim>;
  timeline: { date: string; count: number; headline: string; ref: number }[];
  buckets: { bucket: string; color: string; count: number; refs: number[] }[];
  risks: { level: string; title: string; ref: number }[];
  references: Ref[]; unverified: boolean;
};

function fmt(iso: string) {
  if (!iso) return '';
  const d = new Date(iso);
  return d.toLocaleString('zh-CN', { hour12: false, month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });
}
const KIND_LABEL: Record<string, string> = { real: '真实', demo: '演示', inferred: '推断' };
const KIND_COLOR: Record<string, string> = { real: 'green', demo: 'orange', inferred: 'blue' };

/** 把结论段里的 [n] 渲染成可点击溯源角标 */
function Verdict({ text, refs, onRef }: { text: string; refs: Ref[]; onRef: (r: Ref) => void }) {
  const parts = text.split(/(\[\d+\])/g);
  return <p className="report-verdict">{parts.map((p, i) => {
    const m = p.match(/^\[(\d+)\]$/);
    if (!m) return <span key={i}>{p}</span>;
    const r = refs.find(x => x.ref === Number(m[1]));
    return r
      ? <sup key={i} className="ref-sup" onClick={() => onRef(r)} title="点击查看原始资讯">[{r.ref}]</sup>
      : <sup key={i} className="ref-sup unverified">[{m[1]}]</sup>;
  })}</p>;
}

/** 数字卡：数字 + label + 可点击溯源角标 */
function ClaimCard({ claim, refs, onRef }: { claim: Claim; refs: Ref[]; onRef: (r: Ref) => void }) {
  return <div className="claim-card">
    <div className="claim-value">
      {claim.value}
      {claim.verified && claim.refs[0] && <sup className="ref-sup" onClick={() => { const r = refs.find(x => x.ref === claim.refs[0]); if (r) onRef(r); }}>[{claim.refs[0]}]</sup>}
      {!claim.verified && <sup className="ref-sup unverified">?</sup>}
    </div>
    <div className="claim-label">{claim.label}</div>
    <div className="claim-refs">{claim.verified ? `${claim.refs.length} 条来源` : <span className="unverified">unverified</span>}</div>
  </div>;
}

export default function Report({ go }: { go?: (id: string) => void }) {
  const [searchParams] = useSearchParams();
  const topicFromUrl = searchParams.get('topic') || '';
  const [topics, setTopics] = useState<string[]>([]);
  const [topic, setTopic] = useState(topicFromUrl);
  const [report, setReport] = useState<Report | null>(null);
  const [loading, setLoading] = useState(false);
  const [detail, setDetail] = useState<Ref | null>(null);
  const [ai, setAi] = useState<any>(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);

  const loadAi = (t: string, refresh = false) => {
    if (!t) return;
    setAiLoading(true); setAiError(null);
    insights.topicAi(t, refresh)
      .then((r: any) => { if (r?.topic === t) setAi(r); })
      .catch((e: any) => setAiError('AI 研判生成失败：' + e.message))
      .finally(() => setAiLoading(false));
  };

  useEffect(() => {
    insights.topicHeat().then((h: any) => {
      const names = (h.topics || []).filter((t: any) => t.count > 0).map((t: any) => t.name);
      setTopics(names);
      if (!topic && names.length) setTopic(names[0]);
    }).catch(() => {});
  }, []);

  useEffect(() => {
    if (!topic) return;
    setLoading(true);
    setAi(null);
    insights.report(topic).then((r: any) => setReport(r))
      .catch((e: any) => message.error('研报生成失败：' + e.message))
      .finally(() => setLoading(false));
    // AI 研判不自动调用，仅当用户点击面板上的「生成 AI 解读」按钮后才请求模型
  }, [topic]);

  const openRef = (r: Ref) => setDetail(r);

  const exportHtml = () => {
    if (!report) return;
    const r = report;
    const refMap = new Map(r.references.map(x => [x.ref, x]));
    const sup = (n: number) => {
      const ref = refMap.get(n);
      return ref ? `<sup class="s">[${n}]</sup>` : `<sup class="s u">[${n}]</sup>`;
    };
    const claimCard = (c: Claim) => `<div class="c"><div class="cv">${c.value}${c.verified && c.refs[0] ? sup(c.refs[0]) : '<sup class="s u">?</sup>'}</div><div class="cl">${c.label}</div><div class="cr">${c.verified ? c.refs.length + ' 条来源' : 'unverified'}</div></div>`;
    const verdictHtml = r.verdict.split(/(\[\d+\])/g).map(p => {
      const m = p.match(/^\[(\d+)\]$/);
      return m ? sup(Number(m[1])) : p;
    }).join('');
    const aiHtml = ai?.ai
      ? `<h2>AI 综合研判</h2><div class="verdict" style="border-left-color:#7b61c9">${String(ai.ai).split(/\n{2,}/).map((p: string) => `<p style="margin:0 0 8px">${p.replace(/\[(\d+)\]/g, (m: string, n: string) => { const r = refMap.get(Number(n)); return r ? `<sup class="s">[${n}]</sup>` : m; })}</p>`).join('')}</div>` : '';
    const html = `<!DOCTYPE html><html lang="zh-CN"><head><meta charset="utf-8"><title>数字溯源研报 · ${r.topic}</title>
<style>
*{box-sizing:border-box}body{font-family:-apple-system,"PingFang SC","Microsoft YaHei",sans-serif;max-width:900px;margin:40px auto;padding:0 28px;color:#1a1d24;line-height:1.7}
h1{font-size:26px;margin:0 0 6px}h2{font-size:17px;margin:28px 0 10px;padding-bottom:6px;border-bottom:2px solid #eef0f4}
.meta{color:#8a91a1;font-size:12px;margin-bottom:20px}.verdict{background:#f7f8fa;border-left:3px solid #d5343c;padding:14px 18px;border-radius:0 8px 8px 0;font-size:14px}
.cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:10px}.c{border:1px solid #e6e9ef;border-radius:8px;padding:12px 14px}
.cv{font-size:22px;font-weight:600;color:#1a1d24}.cl{font-size:11px;color:#6b7280;margin-top:2px}.cr{font-size:10px;color:#9aa2b1;margin-top:4px}
.s{color:#2f6fd0;font-size:11px;cursor:pointer}.u{color:#d5343c}
table{width:100%;border-collapse:collapse;font-size:12px}th,td{text-align:left;padding:7px 9px;border-bottom:1px solid #eef0f4}th{color:#8a91a1;font-weight:500}
.ref{font-size:11px;padding:8px 0;border-bottom:1px solid #eef0f4}.ref b{color:#2f6fd0}.ref a{color:#2f6fd0;text-decoration:none}
.tag{display:inline-block;font-size:9px;padding:1px 5px;border-radius:3px;background:#eef0f4;color:#6b7280;margin-left:6px}
.foot{margin-top:36px;padding-top:14px;border-top:1px solid #e6e9ef;font-size:11px;color:#9aa2b1}
@media print{body{margin:0}.s{color:#2f6fd0}}
</style></head><body>
<h1>${r.topic} · 数字溯源研报</h1>
<div class="meta">生成时间 ${fmt(r.generatedAt)} · 窗口 ${r.window} · 共 ${r.references.length} 条可溯源引用 · ${r.unverified ? '⚠ 无证据支撑，结论 unverified' : '所有数字均可点击溯源'}</div>
<h2>核心结论</h2><div class="verdict">${verdictHtml}</div>
${aiHtml}
<h2>关键数字</h2><div class="cards">${Object.values(r.summary).map(claimCard).join('')}</div>
<h2>四因子</h2><div class="cards">${Object.values(r.factors).map(claimCard).join('')}</div>
<h2>事件时间线</h2><table><thead><tr><th>日期</th><th>条数</th><th>代表事件</th><th>引用</th></tr></thead><tbody>
${r.timeline.map(t => `<tr><td>${t.date}</td><td>${t.count}</td><td>${t.headline}</td><td>${sup(t.ref)}</td></tr>`).join('')}</tbody></table>
<h2>归因证据</h2><table><thead><tr><th>归因档位</th><th>证据条数</th><th>引用</th></tr></thead><tbody>
${r.buckets.map(b => `<tr><td>${b.bucket}</td><td>${b.count}</td><td>${b.refs.map(sup).join(' ')}</td></tr>`).join('')}</tbody></table>
${r.risks.length ? `<h2>风险信号</h2><table><thead><tr><th>等级</th><th>信号</th><th>引用</th></tr></thead><tbody>${r.risks.map(x => `<tr><td>${x.level}</td><td>${x.title}</td><td>${sup(x.ref)}</td></tr>`).join('')}</tbody></table>` : ''}
<h2>引用清单（每条可点开原文）</h2>
${r.references.map(x => `<div class="ref"><b>[${x.ref}]</b> ${x.title}<span class="tag">${x.dataKind}</span><br><span style="color:#9aa2b1">${x.source} · ${fmt(x.publishedAt)} · <a href="${x.url}" target="_blank">打开原文 ↗</a></span></div>`).join('')}
<div class="foot">本报告由实时资讯工作台自动生成，数字均可追溯到原始资讯；无法核实的标 unverified。仅供辅助复盘，不构成投资建议。</div>
</body></html>`;
    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = `数字溯源研报_${r.topic}_${r.generatedAt.slice(0, 10)}.html`;
    a.click(); URL.revokeObjectURL(url);
    message.success('研报已导出，可在浏览器打开并打印为 PDF');
  };

  return <>
    <div className="vhead">
      <div className="crumb">实时资讯工作台 / <b>数字溯源研报</b></div>
      <h1>数字溯源研报</h1>
      <p>研报里的每个数字都绑定支撑它的原始资讯，点角标 <sup className="ref-sup">[n]</sup> 即可查看来源、时间与数据三态；无证据支撑的数字标 unverified。一键导出可打印为 PDF 的完整研报。</p>
    </div>

    <div className="report-toolbar">
      <Select showSearch value={topic} onChange={setTopic} style={{ width: 260 }}
        placeholder="选择题材" options={topics.map(t => ({ value: t, label: t }))} />
      <button className="btn primary" onClick={exportHtml} disabled={!report}>导出研报 ↓</button>
      {go && <button className="btn" onClick={() => go('mining')}>返回深挖 →</button>}
      <span style={{ fontSize: 10, color: 'var(--muted)' }}>{report ? `生成于 ${fmt(report.generatedAt)} · ${report.references.length} 条引用` : ''}</span>
    </div>

    {loading && <div className="loading"><Spin size="small" /> 正在聚合研报…</div>}
    {!loading && !report && <Empty description="选择一个题材生成研报" />}
    {!loading && report && <div className="report-body">
      {report.unverified && <div className="report-warn">⚠ 当前窗口内无命中资讯，本报告结论均为 unverified，请勿作为决策依据。</div>}

      <div className="panel">
        <h2>核心结论</h2>
        <Verdict text={report.verdict} refs={report.references} onRef={openRef} />
        <div className="claim-grid">
          {Object.entries(report.summary).map(([k, c]) => <ClaimCard key={k} claim={c} refs={report.references} onRef={openRef} />)}
        </div>
      </div>

      <AiPanel
        title={`AI 综合研判 · ${report.topic}`}
        subtitle="基于上方已核验的真实数据与引用，由大模型补充驱动逻辑、持续性与风险提示；引用编号经校验，不会引用清单外来源。"
        data={ai}
        loading={aiLoading}
        error={aiError}
        onGenerate={(refresh) => loadAi(topic, refresh)}
        onAsk={go ? () => go(`chat?ref=report:${encodeURIComponent(report.topic)}`) : undefined}
        askLabel="就这份研报追问 AI →"
        emptyText="AI 研判暂不可用"
      />

      <div className="panel">
        <h2>四因子状态</h2>
        <p className="cap">覆盖度 / 爆发速度 / 持续时长 / 媒体覆盖，与上方关键数字同源可溯源。</p>
        <div className="claim-grid compact">
          {Object.entries(report.factors).map(([k, c]) => <ClaimCard key={k} claim={c} refs={report.references} onRef={openRef} />)}
        </div>
      </div>

      <div className="panel">
        <h2>事件时间线 · {report.timeline.length} 天</h2>
        {report.timeline.length === 0 && <Empty description="暂无跨日事件" />}
        <div className="report-timeline">
          {report.timeline.map((t, i) => <div className="rt-node" key={i} onClick={() => { const r = report.references.find(x => x.ref === t.ref); if (r) openRef(r); }}>
            <span className="rt-dot" style={{ background: report.color }} />
            <span className="rt-date">{t.date}</span>
            <span className="rt-count">{t.count} 条 <sup className="ref-sup">[{t.ref}]</sup></span>
            <span className="rt-headline">{t.headline}</span>
          </div>)}
        </div>
      </div>

      <div className="report-two-col">
        <div className="panel">
          <h2>归因证据</h2>
          {report.buckets.length === 0 && <Empty description="暂无归因证据" />}
          {report.buckets.map(b => <div className="report-bucket" key={b.bucket}>
            <span className="rb-name" style={{ borderLeftColor: b.color }}>{b.bucket}</span>
            <span className="rb-count">{b.count} 条 {b.refs.map(n => <sup className="ref-sup" key={n} onClick={() => { const r = report.references.find(x => x.ref === n); if (r) openRef(r); }}>[{n}]</sup>)}</span>
          </div>)}
        </div>
        <div className="panel">
          <h2>风险信号</h2>
          {report.risks.length === 0 && <div style={{ fontSize: 11, color: 'var(--muted)' }}>暂无风险信号</div>}
          {report.risks.map((x, i) => <div className="report-risk" key={i} onClick={() => { const r = report.references.find(y => y.ref === x.ref); if (r) openRef(r); }}>
            <Tag color={x.level === '高' ? 'red' : x.level === '中' ? 'orange' : 'default'}>{x.level}</Tag>
            <span className="rr-title">{x.title}</span><sup className="ref-sup">[{x.ref}]</sup>
          </div>)}
        </div>
      </div>

      <div className="panel">
        <h2>引用清单 · {report.references.length} 条</h2>
        <p className="cap">每条数字结论都可溯源到下列原始资讯，数据三态明确标注。</p>
        <div className="report-refs">
          {report.references.map(r => <div className="report-ref" key={r.ref} onClick={() => openRef(r)}>
            <span className="rr-num">[{r.ref}]</span>
            <span className="rr-body">
              <span className="rr-title">{r.title}</span>
              <span className="rr-meta">{r.source} · {fmt(r.publishedAt)} <Tag color={KIND_COLOR[r.dataKind] || 'default'}>{KIND_LABEL[r.dataKind] || r.dataKind}</Tag></span>
            </span>
          </div>)}
        </div>
      </div>
    </div>}

    <Modal open={!!detail} onCancel={() => setDetail(null)} footer={null} title={`引用 [${detail?.ref || ''}] · 原始资讯`} width={560}>
      {detail && <div className="detail-box">
        <h3>{detail.title}</h3>
        <div className="detail-meta">
          来源：{detail.source || '—'} · {fmt(detail.publishedAt)}
          <Tag color={KIND_COLOR[detail.dataKind] || 'default'} style={{ marginLeft: 8 }}>{KIND_LABEL[detail.dataKind] || detail.dataKind}</Tag>
        </div>
        <div className="detail-actions" style={{ marginTop: 14 }}>
          {detail.url && <a href={detail.url} target="_blank" rel="noopener noreferrer" className="btn primary">打开原文 ↗</a>}
        </div>
      </div>}
    </Modal>

    <p className="disclaimer">研报数字均可追溯到原始资讯；无法核实的标 unverified，仅供辅助复盘，不构成投资建议。决策与责任在人。</p>
  </>;
}
