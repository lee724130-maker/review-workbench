import React, { useEffect, useState } from 'react';
import { intel } from '../api';
import { message } from 'antd';

function fmt(iso?: string) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return iso;
  return d.toLocaleString('zh-CN', { hour12: false, month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });
}

/** 去重漏斗：采集 → URL → L1 → L2 → L3 → 入库 */
function Funnel({ dedup }: { dedup: any }) {
  const d = dedup || {};
  const collected = d.collected || 0;
  const stages = [
    { label: '原始采集', value: collected, color: '#2f6fd0' },
    { label: 'URL 去重', value: d.urlDup || 0, color: '#7b61c9' },
    { label: 'L1 标题哈希', value: d.l1Dup || 0, color: '#c8871a' },
    { label: 'L2 SimHash', value: d.l2Dup || 0, color: '#d9752b' },
    { label: 'L3 语义', value: d.l3Dup || 0, color: '#3a8f8f' },
    { label: '实际入库', value: d.kept || 0, color: '#12924a' },
  ];
  const max = Math.max(collected, 1);
  return (
    <div className="quality-funnel">
      {stages.map((s, i) => (
        <div className="funnel-row" key={s.label}>
          <span className="funnel-label">{s.label}</span>
          <div className="funnel-track">
            <div className="funnel-fill" style={{ width: `${(s.value / max) * 100}%`, background: s.color }} />
          </div>
          <span className="funnel-value">{s.value}</span>
          <span className="funnel-note">{i === 0 ? '条' : i === stages.length - 1 ? '条入库' : `拦截 ${s.value}`}</span>
        </div>
      ))}
      <div className="funnel-summary">
        本次共拦截 <b>{d.dropped || 0}</b> 条重复资讯，去重率 <b>{collected ? (((d.dropped || 0) / collected) * 100).toFixed(1) : '0.0'}%</b>
      </div>
    </div>
  );
}

/** 数据三态环形图（SVG） */
function KindDonut({ kinds, total }: { kinds: Record<string, number>; total: number }) {
  const entries = [
    { key: 'real', label: '真实抓取', color: '#12924a', value: kinds.real || 0 },
    { key: 'inferred', label: '推断结论', color: '#c8871a', value: kinds.inferred || 0 },
    { key: 'demo', label: '演示种子', color: '#9aa5b5', value: kinds.demo || 0 },
  ];
  const sum = entries.reduce((a, e) => a + e.value, 0) || total || 1;
  const r = 52, circ = 2 * Math.PI * r;
  let offset = 0;
  return (
    <div className="kind-wrap">
      <svg viewBox="0 0 140 140" className="kind-donut">
        <circle cx="70" cy="70" r={r} fill="none" stroke="#eef1f5" strokeWidth="18" />
        {entries.map(e => {
          const len = (e.value / sum) * circ;
          const dash = `${len} ${circ - len}`;
          const el = <circle key={e.key} cx="70" cy="70" r={r} fill="none" stroke={e.color} strokeWidth="18"
            strokeDasharray={dash} strokeDashoffset={-offset} transform="rotate(-90 70 70)" />;
          offset += len;
          return el;
        })}
        <text x="70" y="66" textAnchor="middle" className="donut-num">{total}</text>
        <text x="70" y="84" textAnchor="middle" className="donut-cap">条资讯</text>
      </svg>
      <div className="kind-legend">
        {entries.map(e => (
          <div className="kind-legend-row" key={e.key}>
            <span className="kind-dot" style={{ background: e.color }} />
            <span>{e.label}</span>
            <b>{e.value}</b>
            <span className="kind-pct">{((e.value / sum) * 100).toFixed(1)}%</span>
          </div>
        ))}
      </div>
    </div>
  );
}

/** 去重算法自检表 */
function SelfTest({ test }: { test: any }) {
  if (!test) return null;
  return (
    <div className="panel quality-panel quality-wide">
      <h2>④ 去重算法自检 <span className="selftest-score">{test.passed}/{test.total} 通过</span></h2>
      <div className="cap">用固定样例验证边界行为，尤其是财经场景的关键坑：数字是内容，不能当噪声剥离</div>
      <div className="qtable-wrap">
        <table className="qtable selftest-table">
          <thead><tr><th>样例 A</th><th>样例 B</th><th>汉明距</th><th>语义相似度</th><th>判定</th><th>预期</th><th>结果</th></tr></thead>
          <tbody>
            {test.cases.map((c: any, i: number) => (
              <tr key={i}>
                <td>{c.a}</td><td>{c.b}</td>
                <td>{c.hamming}</td><td>{c.jaccard}</td>
                <td>{c.verdict}</td><td>{c.expect}</td>
                <td><span className={`selftest-badge ${c.pass ? 'pass' : 'fail'}`}>{c.pass ? '✓ 通过' : '✗ 未过'}</span></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="selftest-note">规则：标题完全相同 / 汉明距 ≤3 / 语义相似度 ≥0.9 → 拦截；否则保留。第一行验证"30亿与50亿"不会被误判为同一条。</div>
    </div>
  );
}

export default function Quality() {
  const [data, setData] = useState<any>(null);
  const [test, setTest] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [fetching, setFetching] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const [q, t] = await Promise.all([intel.quality(), intel.dedupTest()]);
      setData(q); setTest(t);
    }
    catch (err: any) { message.error('数据质量加载失败：' + err.message); }
    setLoading(false);
  };
  useEffect(() => { load(); }, []);

  const manualFetch = async () => {
    setFetching(true);
    try {
      const r = await intel.fetch();
      message.success(`抓取完成：新增 ${r.added} 条，拦截重复 ${r.dedup?.dropped || 0} 条`);
      await load();
    } catch (err: any) { message.error('抓取失败：' + err.message); }
    setFetching(false);
  };

  const s = data?.summary || {};
  const sources = data?.sources || [];

  return (
    <>
      <div className="vhead">
        <div className="crumb">实时资讯工作台 / <b>数据质量</b></div>
        <h1>数据质量</h1>
        <p>让每条结论都可追溯：三层去重、源健康度、数据三态，一眼看清资讯的可信度。</p>
      </div>

      <div className="quality-stats">
        <div className="qstat"><div className="qnum">{data?.total ?? '—'}</div><div className="qlabel">资讯总量</div></div>
        <div className="qstat"><div className="qnum">{s.healthySources ?? '—'}<small>/{s.totalSources ?? '—'}</small></div><div className="qlabel">健康源</div></div>
        <div className="qstat"><div className="qnum" style={{ color: s.failingSources ? '#d5343c' : undefined }}>{s.failingSources ?? '—'}</div><div className="qlabel">异常源</div></div>
        <div className="qstat"><div className="qnum">{data?.dedup?.dropped ?? '—'}</div><div className="qlabel">已拦截重复</div></div>
        <div className="qstat"><div className="qlabel qfetch">最近抓取 <b>{fmt(data?.lastFetchAt)}</b></div>
          <button className="btn" onClick={manualFetch} disabled={fetching}>{fetching ? '抓取中…' : '立即抓取并去重'}</button>
        </div>
      </div>

      {loading && !data ? <div className="qloading">加载中…</div> : data && (
        <div className="quality-grid">
          <div className="panel quality-panel">
            <h2>① 三层去重漏斗</h2>
            <div className="cap">同稿多频道 → 通稿改写 → 同事件异表述，逐层拦截（最近一次抓取）</div>
            <Funnel dedup={data.dedup} />
          </div>

          <div className="panel quality-panel">
            <h2>② 数据三态分布</h2>
            <div className="cap">明确区分真实抓取、推断结论与演示种子，杜绝把演示数字当真</div>
            <KindDonut kinds={data.dataKinds} total={data.total} />
          </div>

          <div className="panel quality-panel quality-wide">
            <h2>③ 源健康度</h2>
            <div className="cap">各平台最近抓取时间、条目数、成功/失败次数，异常源一目了然</div>
            <div className="qtable-wrap">
              <table className="qtable">
                <thead><tr><th>状态</th><th>平台</th><th>上次抓取</th><th>上次条数</th><th>成功</th><th>失败</th><th>累计条数</th><th>错误</th></tr></thead>
                <tbody>
                  {sources.map((src: any) => (
                    <tr key={src.source}>
                      <td><span className={`qbadge ${src.status}`}>{src.status === 'ok' ? '正常' : src.status === 'empty' ? '空' : '异常'}</span></td>
                      <td><b>{src.source}</b></td>
                      <td>{fmt(src.lastFetchAt)}</td>
                      <td>{src.lastCount}</td>
                      <td>{src.successCount}</td>
                      <td style={{ color: src.failCount ? '#d5343c' : undefined }}>{src.failCount}</td>
                      <td>{src.totalItems}</td>
                      <td className="qerr" title={src.lastError || ''}>{src.lastError ? String(src.lastError).slice(0, 30) : '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <SelfTest test={test} />
        </div>
      )}
      {(data?.warnings || []).length > 0 && (
        <div className="qwarn">
          <b>采集告警：</b>{data.warnings.join('；')}
        </div>
      )}
      <p className="disclaimer">数据来自公开接口与公开 RSS，三层去重为规则+指纹实现，仅用于辅助复盘与记录，不构成任何投资建议。</p>
    </>
  );
}
