/**
 * LLM 用量与额度状态记录（本地文件持久化，供定时任务检查）
 * 百炼 OpenAI 兼容接口只返回每次调用的 usage，不暴露账户余额；
 * 因此「额度不足」以 HTTP 429 / 额度耗尽类错误码为硬信号，同时累计 token 供查看。
 */
import * as fs from 'fs';
import * as path from 'path';
import { repoRoot } from '../../paths';

export type LlmQuotaError = {
  at: string;
  httpStatus: number | null;
  code: string;
  message: string;
};

export type LlmStatus = {
  calls: number;
  totalTokens: number;
  promptTokens: number;
  completionTokens: number;
  quotaErrors: number;
  quotaExhausted: boolean;
  lastQuotaError: LlmQuotaError | null;
  lastError: { at: string; httpStatus: number | null; message: string } | null;
  updatedAt: string | null;
};

const STATUS_FILE = path.join(repoRoot(__dirname), 'output', 'llm-status.json');

const EMPTY: LlmStatus = {
  calls: 0, totalTokens: 0, promptTokens: 0, completionTokens: 0,
  quotaErrors: 0, quotaExhausted: false, lastQuotaError: null, lastError: null, updatedAt: null,
};

export function getLlmStatus(): LlmStatus {
  try {
    if (!fs.existsSync(STATUS_FILE)) return { ...EMPTY };
    const data = JSON.parse(fs.readFileSync(STATUS_FILE, 'utf8'));
    return { ...EMPTY, ...data };
  } catch {
    return { ...EMPTY };
  }
}

function saveLlmStatus(s: LlmStatus) {
  s.updatedAt = new Date().toISOString();
  try {
    fs.mkdirSync(path.dirname(STATUS_FILE), { recursive: true });
    fs.writeFileSync(STATUS_FILE, JSON.stringify(s, null, 2), 'utf8');
  } catch {
    // 状态落盘失败不影响主流程
  }
}

const QUOTA_RE = /(Throttling\.AllocationQuota|AllocationQuota|InsufficientBalance|Insufficient\s*Balance|QuotaExceeded|quota|429|额度|余额|欠费|配额|免费额度|free\s*tier)/i;

export function isQuotaError(httpStatus: number | null, text: string): boolean {
  if (httpStatus === 429) return true;
  return QUOTA_RE.test(String(text || ''));
}

function extractCode(text: string): string {
  const m = String(text || '').match(/"?code"?\s*[:=]\s*"?([A-Za-z0-9_.]+)"?/i);
  if (m) return m[1];
  if (/\b429\b/.test(text)) return 'HTTP_429';
  return 'UNKNOWN';
}

export function recordLlmSuccess(usage?: any) {
  const s = getLlmStatus();
  s.calls += 1;
  const p = Number(usage?.prompt_tokens || 0);
  const c = Number(usage?.completion_tokens || 0);
  const t = Number(usage?.total_tokens || p + c);
  s.promptTokens += p;
  s.completionTokens += c;
  s.totalTokens += t;
  saveLlmStatus(s);
}

export function recordLlmFailure(httpStatus: number | null, text: string) {
  const s = getLlmStatus();
  s.calls += 1;
  const now = new Date().toISOString();
  const snippet = String(text || '').slice(0, 400);
  s.lastError = { at: now, httpStatus, message: snippet };
  if (isQuotaError(httpStatus, snippet)) {
    s.quotaErrors += 1;
    s.quotaExhausted = true;
    s.lastQuotaError = { at: now, httpStatus, code: extractCode(snippet), message: snippet };
  }
  saveLlmStatus(s);
}

export function resetLlmStatus(): LlmStatus {
  saveLlmStatus({ ...EMPTY });
  return getLlmStatus();
}
