import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Input, Select, InputNumber, Switch, message } from 'antd';
import { signals as sigApi } from '../api';
import AiPanel from '../components/AiPanel';

type Cond = { metric: string; op: string; value: number };

const OP_OPTIONS = [
  { value: '>=', label: '≥ 大于等于' },
  { value: '>', label: '> 大于' },
  { value: '<=', label: '≤ 小于等于' },
  { value: '<', label: '< 小于' },
  { value: '=', label: '= 等于' },
];
const OP_SIGN: Record<string, string> = { '>': '>', '>=': '≥', '<': '<', '<=': '≤', '=': '=' };

function fmtPct(v: number | null | undefined) {
  if (v == null) return '—';
  return `${v >= 0 ? '+' : ''}${Number(v).toFixed(2)}%`;
}

export default function Signals() {
  const nav = useNavigate();
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [ai, setAi] = useState<any>(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);

  const loadAi = async (refresh = false) => {
    setAiLoading(true); setAiError(null);
    try {
      const r = await sigApi.aiSummary(refresh);
      setAi(r);
    } catch (e: any) {
      setAiError('AI 点评生成失败：' + e.message);
    } finally {
      setAiLoading(false);
    }
  };

  // 新建信号表单
  const [name, setName] = useState('');
  const [desc, setDesc] = useState('');
  const [conds, setConds] = useState<Cond[]>([{ metric: 'mentions_24h', op: '>=', value: 5 }]);
  const [testResult, setTestResult] = useState<any>(null);
  const [testing, setTesting] = useState(false);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    try {
      const d = await sigApi.evaluate();
      setData(d);
      loadAi(); // AI 点评异步加载，不阻塞信号评估渲染
    } catch (e: any) {
      message.error('加载信号评估失败：' + e.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const metrics: any[] = data?.metrics || [];
  const metricMap = useMemo(() => Object.fromEntries(metrics.map(m => [m.key, m])), [metrics]);
  const metricOptions = useMemo(() => metrics.map(m => ({
    value: m.key,
    label: `${m.scope === 'global' ? '[大盘]' : '[题材]'} ${m.label}（${m.unit}）`,
  })), [metrics]);

  const labelOf = (k: string) => metricMap[k]?.label || k;
  const unitOf = (k: string) => metricMap[k]?.unit || '';

  // ---- 表单操作 ----
  const patchCond = (i: number, patch: Partial<Cond>) => {
    setConds(prev => prev.map((c, idx) => idx === i ? { ...c, ...patch } : c));
    setTestResult(null);
  };
  const addCond = () => {
    if (conds.length >= 6) { message.warning('条件最多 6 个'); return; }
    setConds(prev => [...prev, { metric: 'mentions_24h', op: '>=', value: 3 }]);
    setTestResult(null);
  };
  const removeCond = (i: number) => {
    setConds(prev => prev.filter((_, idx) => idx !== i));
    setTestResult(null);
  };

  const runTest = async () => {
    setTesting(true);
    try {
      const r = await sigApi.test(conds);
      setTestResult(r);
    } catch (e: any) {
      message.error('试算失败：' + e.message);
    } finally {
      setTesting(false);
    }
  };

  const saveSignal = async () => {
    if (!name.trim()) { message.warning('请填写信号名称'); return; }
    if (conds.length === 0) { message.warning('至少需要一个条件'); return; }
    setSaving(true);
    try {
      await sigApi.create({ name: name.trim(), description: desc.trim(), conditions: conds });
      message.success('信号已保存');
      setName(''); setDesc('');
      setConds([{ metric: 'mentions_24h', op: '>=', value: 5 }]);
      setTestResult(null);
      await load();
    } catch (e: any) {
      message.error('保存失败：' + e.message);
    } finally {
      setSaving(false);
    }
  };

  const toggleSignal = async (id: number, enabled: boolean) => {
    try {
      await sigApi.toggle(id, enabled);
      message.success(enabled ? '信号已启用' : '信号已停用');
      await load();
    } catch (e: any) { message.error(e.message); }
  };

  const removeSignal = async (id: number, sname: string) => {
    try {
      await sigApi.remove(id);
      message.success(`已删除「${sname}」`);
      await load();
    } catch (e: any) { message.error(e.message); }
  };

  const s = data?.summary;
  const g = data?.globals || {};

  return <>
    <div className="vhead">
      <div className="crumb">自定义信号 / <b>规则配置与命中验证</b></div>
      <h1>自定义信号</h1>
      <p>用「指标 + 比较符 + 阈值」组合出自己的交易信号（如：某题材 24h 提及量 ≥ 5 且海外领先 ≥ 6 小时）。系统用现有资讯与行情数据实时求值，并把规则在过去 7 天逐日滚动验证命中情况——每天只看当日时点之前的数据，不使用未来信息。</p>
    </div>

    {/* 概览条 */}
    <div className="sig-stats">
      <div className="sig-stat"><b>{s?.enabled ?? '—'}</b><span>启用信号</span></div>
      <div className="sig-stat"><b className={s?.hitSignals ? 'hot' : ''}>{s?.hitSignals ?? '—'}</b><span>今日命中信号</span></div>
      <div className="sig-stat"><b>{s?.hitTopics ?? '—'}</b><span>命中题材次数</span></div>
      <div className="sig-stat"><b>{data?.newsCount ?? '—'}</b><span>参与评估资讯</span></div>
      <div className="sig-globals">
        大盘：情绪温度 <b>{g.market_temp ?? '—'}°</b> · 涨跌广度 <b>{g.market_breadth ?? '—'}%</b> · 封板率 <b>{g.market_seal ?? '—'}%</b> · 上证 <b>{fmtPct(g.index_pct)}</b>
      </div>
      <button className="btn" onClick={load} disabled={loading}>{loading ? '评估中…' : '刷新评估'}</button>
    </div>

    {/* AI 点评 */}
    <AiPanel
      title="AI 信号点评"
      subtitle="由大模型基于上方信号规则、命中题材与指标值生成：归纳今日信号共振主线，并给出需验证的风险点；引用编号经校验。"
      data={ai}
      loading={aiLoading}
      error={aiError}
      onRefresh={() => loadAi(true)}
      onAsk={() => nav('/chat?ref=signals')}
      askLabel="就信号追问 AI →"
      emptyText="AI 点评暂不可用"
    />

    {/* 新建信号 */}
    <div className="panel">
      <h2>新建信号</h2>
      <p className="cap">多个条件之间为「且」关系。条件缺失值（如海外领先无法计算）不当作 0，直接判不命中。可先「试算」看当前命中再保存。</p>
      <div className="sig-form-row">
        <Input placeholder="信号名称（如：AI 题材海外领先）" value={name} maxLength={40}
          onChange={e => setName(e.target.value)} style={{ width: 260 }} />
        <Input placeholder="说明（可选，一句话讲清这个信号想捕捉什么）" value={desc} maxLength={200}
          onChange={e => setDesc(e.target.value)} style={{ flex: 1, minWidth: 240 }} />
      </div>

      <div className="sig-conds">
        {conds.map((c, i) => (
          <div className="sig-cond" key={i}>
            <span className="sig-cond-idx">{i + 1}</span>
            <Select value={c.metric} options={metricOptions} style={{ width: 240 }}
              onChange={v => patchCond(i, { metric: v })} />
            <Select value={c.op} options={OP_OPTIONS} style={{ width: 132 }}
              onChange={v => patchCond(i, { op: v })} />
            <InputNumber value={c.value} style={{ width: 100 }}
              onChange={v => patchCond(i, { value: Number(v ?? 0) })} />
            <span className="sig-cond-unit">{unitOf(c.metric)}</span>
            <span className="sig-cond-desc">{metricMap[c.metric]?.desc || ''}</span>
            {conds.length > 1 && <button className="sig-cond-del" title="删除条件" onClick={() => removeCond(i)}>×</button>}
          </div>
        ))}
      </div>

      <div className="actions">
        <button className="btn" onClick={addCond}>+ 添加条件</button>
        <button className="btn" onClick={runTest} disabled={testing}>{testing ? '试算中…' : '试算规则'}</button>
        <button className="btn primary" onClick={saveSignal} disabled={saving}>{saving ? '保存中…' : '保存信号'}</button>
      </div>

      {testResult && (
        <div className="sig-test">
          <div className="sig-test-head">
            试算结果：<b>{testResult.text}</b> · 当前命中 <b>{testResult.hitCount}</b> 个题材 · 近 7 日命中 <b>{testResult.backtest.hitDays}/7</b> 天
            {testResult.backtest.globalApproximated && <em>（含大盘条件，历史日期以当前大盘值近似）</em>}
          </div>
          {testResult.hits.length === 0 && <div className="sig-empty">当前条件下没有任何题材命中，可放宽阈值再试。</div>}
          <div className="sig-chips">
            {testResult.hits.map((h: any) => (
              <span className="sig-chip" key={h.topic}>
                <i style={{ background: h.color }} />{h.topic}
                <em>{testResult.conditions.map((c: any) => `${labelOf(c.metric)} ${h.values[c.metric] ?? '缺口'}${unitOf(c.metric)}`).join(' · ')}</em>
              </span>
            ))}
          </div>
        </div>
      )}
    </div>

    {/* 信号列表 */}
    {loading && !data && <div className="panel"><div className="muted-line">加载中…</div></div>}
    {!loading && data && data.signals.length === 0 && (
      <div className="panel"><div className="muted-line">还没有信号，用上方表单创建第一个。</div></div>
    )}
    {data?.signals.map((sig: any) => (
      <div className={`panel sig-card ${sig.enabled ? '' : 'off'}`} key={sig.id}>
        <div className="sig-head">
          <div className="sig-title">
            <span className="sig-name">{sig.name}</span>
            {sig.enabled
              ? (sig.hitCount > 0
                ? <span className="sig-badge hit">命中 {sig.hitCount} 个题材</span>
                : <span className="sig-badge">未命中</span>)
              : <span className="sig-badge off">已停用</span>}
          </div>
          <div className="sig-actions">
            <span className="sig-switch-label">{sig.enabled ? '启用' : '停用'}</span>
            <Switch size="small" checked={sig.enabled} onChange={v => toggleSignal(sig.id, v)} />
            <button className="btn" onClick={() => removeSignal(sig.id, sig.name)}>删除</button>
          </div>
        </div>
        {sig.description && <p className="sig-desc">{sig.description}</p>}
        <div className="sig-rule">规则：{sig.text}</div>

        {sig.enabled && sig.hits?.length > 0 && (
          <div className="sig-hits">
            {sig.hits.map((h: any) => (
              <div className="sig-hit" key={h.topic}>
                <div className="sig-hit-head">
                  <span className="sig-dot" style={{ background: h.color }} />
                  <span className="sig-topic">{h.topic}</span>
                  <span className="sig-vals">
                    {sig.conditions.map((c: any, i: number) => (
                      <span className="sig-val" key={i}>
                        {labelOf(c.metric)} <b>{h.values[c.metric] ?? '缺口'}{unitOf(c.metric)}</b>
                      </span>
                    ))}
                  </span>
                </div>
                {h.topNews?.length > 0 && (
                  <div className="sig-news">
                    {h.topNews.slice(0, 2).map((n: any) => (
                      <a className="sig-news-item" key={n.id} href={n.url} target="_blank" rel="noreferrer" title={n.title}>
                        {n.title}<em>{n.source}</em>
                      </a>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}

        {sig.enabled && sig.backtest && (
          <div className="sig-bt">
            <span className="sig-bt-label">近 7 日命中 <b>{sig.backtest.hitDays}/7</b> 天 · 共 {sig.backtest.totalHits} 次</span>
            <span className="sig-bt-days">
              {sig.backtest.daily.map((d: any) => (
                <span key={d.date} className={`sig-bt-day ${d.hits.length ? 'on' : ''}`}
                  title={`${d.date}：${d.hits.length ? d.hits.join('、') : '未命中'}`}>{d.date.slice(5)}</span>
              ))}
            </span>
            {sig.backtest.globalApproximated && <span className="sig-bt-note">含大盘条件，历史日期以当前大盘值近似</span>}
          </div>
        )}
      </div>
    ))}

    {/* 指标说明 */}
    <div className="panel">
      <h2>可用指标</h2>
      <p className="cap">题材指标对每个题材分别求值；大盘指标全局求值一次后与题材指标组合判断。</p>
      <div className="sig-metrics">
        {metrics.map((m: any) => (
          <div className="sig-metric" key={m.key}>
            <div className="sig-metric-top">
              <span className={`sig-metric-scope ${m.scope}`}>{m.scope === 'global' ? '大盘' : '题材'}</span>
              <span className="sig-metric-label">{m.label}</span>
              <span className="sig-metric-unit">{m.unit}</span>
            </div>
            <div className="sig-metric-desc">{m.desc}</div>
          </div>
        ))}
      </div>
    </div>

    <p className="disclaimer">信号为规则计算结果，仅用于辅助复盘与记录，不构成任何投资建议。回测为规则命中验证，未包含交易成本与收益归因。</p>
  </>;
}
