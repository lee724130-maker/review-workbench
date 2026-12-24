import React, { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../api';

type LlmStatus = {
  calls: number;
  totalTokens: number;
  quotaErrors: number;
  quotaExhausted: boolean;
  lastQuotaError: { at: string; httpStatus: number | null; code: string; message: string } | null;
  updatedAt: string | null;
};

const NO_TIP_KEY = 'llm_quota_notip_date';
const CHECK_INTERVAL = 8000; // 只读本地状态文件，不调用模型、不消耗 token

function todayStr() { return new Date().toLocaleDateString('zh-CN'); }

/** 站内即时 429 / 额度耗尽提醒条：
 *  低频轮询 GET /api/llm/status（仅读本地 output/llm-status.json，零模型调用/零 token），
 *  一旦 quotaExhausted 变为 true 立即在当前页面顶部醒目提醒；支持今日不再提示与手动重检。 */
export default function QuotaBanner() {
  const [status, setStatus] = useState<LlmStatus | null>(null);
  const [dismissed, setDismissed] = useState(false);
  const [noTipToday, setNoTipToday] = useState(false);
  const seenQuotaErrors = useRef<number>(0);
  const initialized = useRef(false);

  const check = useCallback(async () => {
    try {
      const s: LlmStatus = await api('/llm/status');
      setStatus(s);
      const quotaErr = Number(s.quotaErrors || 0);
      // 首次加载时若已处于额度耗尽状态，但用户今日已勾选不再提示，则保持静默
      if (!initialized.current) {
        initialized.current = true;
        seenQuotaErrors.current = quotaErr;
        if (localStorage.getItem(NO_TIP_KEY) === todayStr()) setNoTipToday(true);
        if (s.quotaExhausted && localStorage.getItem(NO_TIP_KEY) !== todayStr()) setDismissed(false);
        return;
      }
      // 一旦出现新的额度错误（429 次数增加），即使之前关闭过也重新提醒
      if (quotaErr > seenQuotaErrors.current && s.quotaExhausted) {
        seenQuotaErrors.current = quotaErr;
        if (localStorage.getItem(NO_TIP_KEY) !== todayStr()) setDismissed(false);
      }
    } catch { /* 后端不可达时静默，不影响页面 */ }
  }, []);

  useEffect(() => {
    check();
    const timer = setInterval(check, CHECK_INTERVAL);
    const onEvent = () => check();
    window.addEventListener('llm-status-refresh', onEvent);
    return () => { clearInterval(timer); window.removeEventListener('llm-status-refresh', onEvent); };
  }, [check]);

  const dismiss = (today: boolean) => {
    if (today) { localStorage.setItem(NO_TIP_KEY, todayStr()); setNoTipToday(true); }
    setDismissed(true);
  };

  if (!status?.quotaExhausted || dismissed || noTipToday) return null;

  const err = status.lastQuotaError;
  const when = err?.at ? new Date(err.at).toLocaleString('zh-CN', { hour12: false, month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }) : '';

  return <div className="quota-banner" role="alert">
    <span className="quota-icon">⚠</span>
    <div className="quota-body">
      <div className="quota-title">模型额度已耗尽 / 触发限流（429），AI 功能暂时不可用</div>
      <div className="quota-detail">
        共 {status.quotaErrors} 次额度错误{err?.code ? ` · 错误码 ${err.code}` : ''}{when ? ` · 最近 ${when}` : ''}
        {' · '}累计用量 {status.totalTokens.toLocaleString()} tokens。
        请前往阿里云百炼更换模型或充值后继续；充值完成可点「重新检测」清除提醒。
      </div>
    </div>
    <div className="quota-actions">
      <button className="quota-btn" onClick={check}>重新检测</button>
      <button className="quota-btn" onClick={() => dismiss(false)}>本次关闭</button>
      <button className="quota-btn subtle" onClick={() => dismiss(true)}>今日不再提示</button>
    </div>
  </div>;
}
