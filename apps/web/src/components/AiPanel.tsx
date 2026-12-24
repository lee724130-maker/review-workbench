import React, { useState } from 'react';
import { Modal, message } from 'antd';

type AiRef = { ref: number; title: string; source?: string; url?: string; publishedAt?: string };
type AiData = {
  ai?: string | null;
  generator?: string;
  model?: string;
  latencyMs?: number;
  cached?: boolean;
  fallbackReason?: string;
  refs?: AiRef[];
  generatedAt?: string;
};

function fmt(iso?: string) {
  if (!iso) return '';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '';
  return d.toLocaleString('zh-CN', { hour12: false, month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });
}

/** LLM 生成段落面板：题材研判 / 风险解读 / 信号点评 共用
 *  正文中的 [n] 可点击查看对应引用资讯；生成失败/未配置时展示降级原因，不影响页面其它内容。 */
export default function AiPanel({
  title, subtitle, data, loading, error, onGenerate, onAsk, askLabel = '继续追问 AI →', emptyText,
}: {
  title: string;
  subtitle?: string;
  data: AiData | null;
  loading: boolean;
  error?: string | null;
  /** 仅点击按钮时调用（refresh=false 走缓存/首次生成，refresh=true 强制重新生成）；组件绝不自动触发 */
  onGenerate?: (refresh: boolean) => void;
  onAsk?: () => void;
  askLabel?: string;
  emptyText?: string;
}) {
  const [detail, setDetail] = useState<AiRef | null>(null);
  const refs = data?.refs || [];
  const refMap = new Map(refs.map(r => [r.ref, r]));
  const paragraphs = String(data?.ai || '').split(/\n{2,}/).map(p => p.trim()).filter(Boolean);
  const isLlm = data?.generator === 'llm';

  const renderPara = (para: string, pi: number) => (
    <p key={pi}>{para.split(/(\[\d+\])/g).filter(Boolean).map((seg, si) => {
      const m = seg.match(/^\[(\d+)\]$/);
      if (!m) return <span key={si}>{seg}</span>;
      const r = refMap.get(Number(m[1]));
      return <sup key={si} className={`ref-sup ${r ? '' : 'unverified'}`} title={r ? `${r.title}${r.source ? '（' + r.source + '）' : ''}` : '引用不存在'}
        onClick={(e) => { e.stopPropagation(); if (r) setDetail(r); }}>{seg}</sup>;
    })}</p>
  );

  return (
    <div className={`panel ai-panel ${isLlm ? 'is-llm' : ''}`}>
      <div className="ai-panel-head">
        <span className="ai-spark">✦</span>
        <div className="ai-panel-titles">
          <h2>{title}</h2>
          {subtitle && <div className="ai-panel-sub">{subtitle}</div>}
        </div>
        {isLlm && (
          <span className="ai-badge" title="由大模型基于工作台真实资料生成，引用编号经校验">
            AI · {data?.model || 'LLM'}{data?.latencyMs ? ` · ${(data.latencyMs / 1000).toFixed(1)}s` : ''}{data?.cached ? ' · 缓存' : ''}
          </span>
        )}
        {!isLlm && data && !loading && (
          <span className="ai-badge rule" title={data.fallbackReason || ''}>规则版{data.fallbackReason ? ` · ${data.fallbackReason.slice(0, 28)}` : ''}</span>
        )}
        <span style={{ flex: 1 }} />
        {onGenerate && (
          <button className={`btn ${data ? '' : 'primary'}`} onClick={() => onGenerate(!!data)} disabled={loading}
            title={data ? '重新调用模型生成（会消耗 token）' : '点击后才调用模型生成（会消耗 token）'}>
            {loading ? '生成中…' : data ? '重新生成' : '✦ 生成 AI 解读'}
          </button>
        )}
        {onAsk && <button className="btn primary" onClick={onAsk}>{askLabel}</button>}
      </div>
      <div className="ai-panel-body">
        {loading && <div className="ai-loading"><span className="ai-orb" aria-hidden="true"><i /><i /><i /></span><span>AI 正在研读工作台资料并撰写…（约 10~20 秒）</span></div>}
        {!loading && error && <div className="ai-error">⚠ {error}</div>}
        {!loading && !error && data?.ai && <div className="ai-narrative">{paragraphs.map(renderPara)}</div>}
        {!loading && !error && data && !data.ai && (
          <div className="ai-fallback">{emptyText || '暂时无法生成 AI 内容'}：{data.fallbackReason || '模型未返回内容'}</div>
        )}
        {!loading && !error && !data && <div className="ai-fallback">{onGenerate ? '点击右上角「生成 AI 解读」后才会调用模型（未点击不消耗 token）' : (emptyText || '暂无内容')}</div>}
        {!loading && data?.ai && (
          <div className="ai-panel-foot">
            <span>{data.generatedAt ? `生成于 ${fmt(data.generatedAt)}` : ''} · 共 {refs.length} 条引用可溯源 · 不构成投资建议</span>
          </div>
        )}
      </div>
      <Modal open={!!detail} onCancel={() => setDetail(null)} footer={null} title={`引用 [${detail?.ref ?? ''}] · 原始资讯`} width={540}>
        {detail && <div className="detail-box">
          <h3>{detail.title}</h3>
          <div className="detail-meta">来源：{detail.source || '—'} · {fmt(detail.publishedAt)}</div>
          <div className="detail-actions" style={{ marginTop: 14 }}>
            {detail.url && <a href={detail.url} target="_blank" rel="noopener noreferrer" className="btn primary">打开原文 ↗</a>}
            <button className="btn" onClick={() => { navigator.clipboard?.writeText(detail.url || detail.title); message.success('链接已复制'); }}>复制链接</button>
          </div>
        </div>}
      </Modal>
    </div>
  );
}
