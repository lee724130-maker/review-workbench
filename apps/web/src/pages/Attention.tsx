import React, { useCallback, useEffect, useState } from 'react';
import { insights, intel, market } from '../api';

/** 时间展示：YYYY-MM-DD 直接取月日；ISO 转本地 MM-DD HH:mm:ss */
function fmtTime(v?: string | null) {
  if (!v) return '—';
  if (/^\d{4}-\d{2}-\d{2}$/.test(v)) return v.slice(5);
  const d = new Date(v);
  if (isNaN(d.getTime())) return v;
  const p = (n: number) => String(n).padStart(2, '0');
  return `${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

const ZONE_COLOR: Record<string, string> = {
  '冰点': '#2f6fd0', '偏冷': '#3a8f8f', '中性': '#6b7a90', '偏暖': '#c8871a', '过热': '#d5343c',
};

function MarketCell({ c }: { c: any }) {
  const tone = c.kind === 'gap' ? 'gap' : (c.tone || 'flat');
  const tip = `${c.source}${c.asOf ? ' · ' + fmtTime(c.asOf) : ''}${c.note ? ' · ' + c.note : ''}`;
  return (
    <div className={`mcell ${tone}`} title={tip}>
      <div className="mcell-top">
        <span className="mcell-label">{c.label}</span>
        <span className={`mcell-kind ${c.kind}`}>{c.kind === 'real' ? '真实' : c.kind === 'inferred' ? '合成' : '缺口'}</span>
      </div>
      <div className="mcell-value">{c.value}</div>
      <div className="mcell-sub">{c.sub}</div>
      <div className="mcell-src">{c.source}</div>
    </div>
  );
}

function CenterCell({ t }: { t: any }) {
  if (!t) {
    return (
      <div className="mcell mcenter gap">
        <div className="mcell-top"><span className="mcell-label">情绪温度</span><span className="mcell-kind gap">缺口</span></div>
        <div className="mcell-value">—</div>
        <div className="mcell-sub">行情数据暂不可用</div>
      </div>
    );
  }
  const color = ZONE_COLOR[t.zone] || '#6b7a90';
  const f = t.factors || {};
  return (
    <div className="mcell mcenter" style={{ borderColor: color }} title={`${t.source}`}>
      <div className="mcell-top">
        <span className="mcell-label">情绪温度</span>
        <span className="mcell-kind inferred">合成</span>
      </div>
      <div className="mtemp">
        <b style={{ color }}>{t.value}</b><span style={{ color }}>°</span>
        <em style={{ background: color }}>{t.zone}</em>
      </div>
      <div className="mtemp-verdict">{t.verdict}</div>
      <div className="mtemp-factors">
        <span>广度 <b>{f.breadth ?? '—'}</b></span>
        <span>封板 <b>{f.seal ?? '—'}</b></span>
        <span>涨跌停 <b>{f.limit ?? '—'}</b></span>
        <span>指数 <b>{f.index != null ? `${f.index >= 0 ? '+' : ''}${Number(f.index).toFixed(2)}%` : '—'}</b></span>
      </div>
      <div className="mcell-src">{t.source}</div>
    </div>
  );
}

export default function Attention({ go }: { go?: (r: string) => void }) {
  const [m, setM] = useState<any>(null);
  const [heat, setHeat] = useState<any>(null);
  const [news, setNews] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async (force = false) => {
    try {
      const [mm, h, n] = await Promise.all([
        force ? market.refresh() : market.state(),
        insights.topicHeat().catch(() => null),
        intel.feed(6).catch(() => []),
      ]);
      setM(mm);
      if (h) setHeat(h);
      setNews(Array.isArray(n) ? n : []);
    } catch { /* 保留上次数据 */ } finally {
      setLoading(false); setRefreshing(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const byKey: Record<string, any> = {};
  for (const c of (m?.cells || [])) byKey[c.key] = c;
  const cellKeys = ['sh', 'hs300', 'breadth', 'amount', 'seal', 'dt', 'board', 'margin'];
  const missing = (k: string) => ({
    key: k, label: k, value: '—', sub: '数据缺口', kind: 'gap', source: '加载中或数据源不可用', asOf: null,
  });

  return <>
    <div className="vhead">
      <div className="crumb">今日注意力 / <b>市场状态八宫格</b></div>
      <h1>市场状态八宫格</h1>
      <p>从公开行情接口实时聚合 8 个市场状态维度，中心为由真实数据合成的情绪温度。每个格子标注数据来源与口径，缺失值记为缺口而非 0。</p>
    </div>

    <div className="mkt-bar">
      <span className={`mkt-session ${m?.session === '交易中' ? 'live' : ''}`}>{m?.session || '—'}</span>
      <span className="mkt-meta">交易日 {m?.tradeDate || '—'} · 更新 {fmtTime(m?.asOf)}</span>
      <span style={{ flex: 1 }} />
      <button className="btn" disabled={refreshing} onClick={() => { setRefreshing(true); load(true); }}>
        {refreshing ? '刷新中…' : '刷新行情'}
      </button>
      <button className="btn" onClick={() => go?.('chat?ref=market&q=' + encodeURIComponent('请解读今日 A 股市场状态与沪深300估值：给我三段式要点（情绪与资金面、估值含义、明日需关注什么）。'))}>问 AI 解读 →</button>
      <button className="btn" onClick={() => go?.('mining?tab=heat')}>资讯深挖 →</button>
    </div>

    {m?.summary && <div className="mkt-summary">{m.summary}</div>}

    <div className="mgrid">
      <MarketCell c={byKey.sh || missing('sh')} />
      <MarketCell c={byKey.hs300 || missing('hs300')} />
      <MarketCell c={byKey.breadth || missing('breadth')} />
      <MarketCell c={byKey.amount || missing('amount')} />
      <CenterCell t={m?.temperature} />
      <MarketCell c={byKey.seal || missing('seal')} />
      <MarketCell c={byKey.dt || missing('dt')} />
      <MarketCell c={byKey.board || missing('board')} />
      <MarketCell c={byKey.margin || missing('margin')} />
    </div>

    {m?.valuation && (
      m.valuation.kind === 'gap' ? (
        <div className="mkt-val gap">
          <span className="mkt-val-title">沪深300 估值</span>
          <span className="mkt-val-gap">数据缺口：{m.valuation.note || '估值源暂不可用'}</span>
        </div>
      ) : (
        <div className="mkt-val" title={`${m.valuation.source}${m.valuation.asOf ? ' · ' + fmtTime(m.valuation.asOf) : ''}`}>
          <span className="mkt-val-title">沪深300 估值</span>
          <span className="mkt-val-item">PE <b>{Number(m.valuation.pe).toFixed(2)}</b><em>分位 {m.valuation.pePercentile}%</em></span>
          <span className="mkt-val-item">PB <b>{Number(m.valuation.pb).toFixed(2)}</b><em>分位 {m.valuation.pbPercentile}%</em></span>
          {m.valuation.roe != null && <span className="mkt-val-item">ROE <b>{m.valuation.roe}%</b></span>}
          {m.valuation.dividendYield != null && <span className="mkt-val-item">股息率 <b>{m.valuation.dividendYield}%</b></span>}
          <span className={`mkt-val-zone ${m.valuation.tone || 'flat'}`}>{m.valuation.zone}</span>
          <span className="mkt-val-src">{m.valuation.source} · {fmtTime(m.valuation.asOf)}</span>
        </div>
      )
    )}

    <div className="mkt-src-line">
      数据来源：{(m?.sources || []).join(' · ') || '腾讯行情 / 东方财富公开行情接口'}。行情为实时快照（60 秒缓存），两融为 T+1 披露；情绪温度由涨跌广度 35% + 封板率 25% + 涨跌停比 20% + 指数涨跌 20% 合成。
    </div>

    <div className="grid2" style={{ marginTop: 18 }}>
      <div className="panel">
        <h2>今日焦点资讯</h2>
        <p className="cap">来自各公开平台的最新资讯，按发布时间倒序。点击标题跳转原文。</p>
        {loading && news.length === 0 && <div className="muted-line">加载中…</div>}
        {!loading && news.length === 0 && <div className="muted-line">暂无资讯</div>}
        {news.map(n => (
          <div className="focus-item" key={n.id} onClick={() => n.url && window.open(n.url, '_blank', 'noopener')}>
            <span className="focus-time">{fmtTime(n.publishedAt || n.createdAt)}</span>
            <span className="focus-title">{n.title}</span>
            <span className="focus-src">{n.source}</span>
          </div>
        ))}
        <div className="actions">
          <button className="btn" onClick={() => go?.('intelligence')}>打开情报工作台 →</button>
        </div>
      </div>

      <div className="panel">
        <h2>实时题材热度榜</h2>
        <p className="cap">四因子动态权重计算（覆盖度 / 爆发 / 持续 / 媒体覆盖），与上方行情八宫格并列对照。</p>
        {!heat && <div className="muted-line">加载中…</div>}
        {heat?.topics?.filter((t: any) => t.count > 0).slice(0, 8).map((t: any) => (
          <div className="barrow" key={t.name} style={{ gridTemplateColumns: '112px 1fr 44px 54px' }}>
            <span className="lbl" style={{ cursor: 'pointer', color: 'var(--blue)' }}
              onClick={() => go?.(`report?topic=${encodeURIComponent(t.name)}`)}>{t.name}</span>
            <span className="track"><span className="fill" style={{ width: `${t.heat}%`, background: t.color }} /></span>
            <span className="pct">{t.heat}</span>
            <span className="num">{t.count} 条</span>
          </div>
        ))}
        <div className="actions">
          <button className="btn" onClick={() => go?.('mining?tab=heat')}>把热度榜带到「资讯深挖」→</button>
        </div>
      </div>
    </div>

    <p className="disclaimer">行情数据来自公开接口，仅用于辅助复盘与记录，不构成任何投资建议。决策与责任在人。</p>
  </>;
}
