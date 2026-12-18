import React, { useEffect, useState } from 'react';
import { api } from '../api';
import { message } from 'antd';

export default function Ledger({ refreshKey }: { refreshKey: number }) {
  const [rows, setRows] = useState<any[]>([]);
  const [days, setDays] = useState<any[]>([]);
  const [filter, setFilter] = useState<'all' | 'done' | 'session'>('all');
  const [expanded, setExpanded] = useState<number | null>(null);

  useEffect(() => {
    api('/ledger').then(setRows).catch(e => message.error('账本加载失败：' + e.message));
    api('/days').then(setDays).catch(() => {});
  }, [refreshKey]);

  const shown = rows.filter(r => filter === 'all' || r.status === filter);
  const dayOf = (id: number) => days.find(d => d.id === id)?.date || '—';

  const summary = (r: any) => {
    try { return JSON.parse(r.summaryJson || '{}'); } catch { return {}; }
  };

  return <>
    <div className="vhead">
      <div className="crumb">afa 因子复盘工作台 / <b>复盘账本</b></div>
      <h1>复盘账本</h1>
      <p>涨跌不再是「感觉」，而是一份可以回看的账。这里汇总每一次一键复盘与会话录制，逐日归档、可回看。</p>
    </div>

    <div className="panel">
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 12 }}>
        <h2 style={{ margin: 0 }}>历史记录</h2>
        <span style={{ fontSize: 11, color: 'var(--muted)' }}>共 {rows.length} 条</span>
        <div style={{ marginLeft: 'auto', display: 'flex', gap: 6 }}>
          {([['all', '全部'], ['done', '一键复盘'], ['session', '会话录制']] as const).map(([k, label]) =>
            <span key={k} className={`chip ${filter === k ? 'on' : ''}`} onClick={() => setFilter(k)}>{label}</span>)}
        </div>
      </div>
      <div className="cap">账本记录来自 POST /api/run（复盘运行）与 POST /api/sessions（会话录制），存于 ledger_runs 表。</div>

      {shown.length === 0 && <div style={{ padding: '40px 0', textAlign: 'center', color: 'var(--muted)', fontSize: 12 }}>
        暂无记录。去「复盘归因组」点一键复盘，或点顶栏「录制」生成一条会话。
      </div>}

      <div className="timeline">
        {shown.map(r => {
          const s = summary(r);
          const isSession = r.status === 'session' || s.kind === 'session';
          const open = expanded === r.id;
          return <div className="tl-node" key={r.id}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <span className="tag" style={{ background: isSession ? 'var(--green-soft)' : 'var(--red-soft)', color: isSession ? 'var(--green)' : 'var(--red)' }}>
                {isSession ? '会话录制' : '一键复盘'}
              </span>
              <div className="t" style={{ margin: 0 }}>#{r.id} · {dayOf(r.tradeDayId)}</div>
              <span style={{ fontSize: 11, color: 'var(--muted)' }}>
                {r.startedAt ? new Date(r.startedAt).toLocaleString('zh-CN', { hour12: false }) : '—'}
              </span>
              <span className="exp" style={{ marginLeft: 'auto', color: 'var(--blue)', cursor: 'pointer', fontSize: 12 }}
                onClick={() => setExpanded(open ? null : r.id)}>{open ? '收起' : '展开详情 ›'}</span>
            </div>
            <div className="d">
              {isSession ? `本次时长 ${s.durationSec ?? '—'} 秒 · ${(s.events || []).length} 条操作事件`
                : `归因 ${s.attributions ?? '—'} · 题材 ${s.topics ?? '—'} · 新闻 ${s.news ?? '—'} · 因子 ${s.factors ?? '—'}`}
            </div>
            {open && <div style={{ marginTop: 10, background: 'var(--panel)', borderRadius: 8, padding: '10px 14px', fontSize: 11.5 }}>
              <div style={{ color: 'var(--ink2)', lineHeight: 1.8 }}>
                <div><b>状态：</b>{r.status}　<b>交易日：</b>{dayOf(r.tradeDayId)}</div>
                <div><b>开始：</b>{r.startedAt}　<b>结束：</b>{r.finishedAt || '—'}</div>
              </div>
              {isSession && (s.events || []).length > 0 && <div style={{ marginTop: 8, borderTop: '1px solid var(--line)', paddingTop: 8 }}>
                <b>操作轨迹：</b>
                {(s.events as any[]).map((e, i) => <div key={i} style={{ color: 'var(--muted)', padding: '2px 0' }}>
                  {e.t} · {e.action}「{e.page}」
                </div>)}
              </div>}
              {!isSession && <div style={{ marginTop: 8, color: 'var(--muted)' }}>
                摘要：{JSON.stringify(s)}
              </div>}
            </div>}
          </div>;
        })}
      </div>
    </div>

    <p className="disclaimer">账本仅用于辅助复盘与记录，不构成任何投资建议。决策与责任在人。</p>
  </>;
}
