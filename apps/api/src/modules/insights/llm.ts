/**
 * LLM 调用封装（OpenAI 兼容接口，当前接入 Agnes 国际站 agnes-3.0-flash）
 * 凭证从环境变量读取：LLM_BASE_URL / LLM_API_KEY / LLM_MODEL；可选 LLM_PROXY（如 http://127.0.0.1:7890）
 * 未配置时返回 null，由调用方降级到规则版，不影响主流程。
 * 每次调用的成功/失败与额度错误会记录到 llm-status.ts，供定时任务检查告警。
 */
import { ProxyAgent, fetch as undiciFetch } from 'undici';
import { recordLlmSuccess, recordLlmFailure } from './llm-status';

let _proxyAgent: ProxyAgent | null = null;
let _proxyUrl = '';

/** 按 LLM_PROXY 决定是否走代理（国际站模型在部分网络环境下需代理）；未配置时直连 */
function llmFetch(url: string, init: any): Promise<any> {
  const proxy = (process.env.LLM_PROXY || '').trim();
  if (!proxy) return fetch(url, init);
  if (!_proxyAgent || _proxyUrl !== proxy) {
    _proxyAgent = new ProxyAgent(proxy);
    _proxyUrl = proxy;
  }
  return undiciFetch(url, { ...init, dispatcher: _proxyAgent }) as any;
}

export type LlmConfig = { baseUrl: string; apiKey: string; model: string };

export function getLlmConfig(): LlmConfig | null {
  const baseUrl = process.env.LLM_BASE_URL;
  const apiKey = process.env.LLM_API_KEY;
  const model = process.env.LLM_MODEL;
  if (!baseUrl || !apiKey || !model) return null;
  return { baseUrl: baseUrl.replace(/\/$/, ''), apiKey, model };
}

export type ChatMessage = { role: 'system' | 'user' | 'assistant'; content: string };

export async function chatCompletion(
  cfg: LlmConfig,
  messages: ChatMessage[],
  opts: { temperature?: number; maxTokens?: number; timeoutMs?: number } = {},
): Promise<{ content: string; model: string; latencyMs: number; usage?: any }> {
  const ctl = new AbortController();
  const timeoutMs = opts.timeoutMs ?? 45000;
  const timer = setTimeout(() => ctl.abort(), timeoutMs);
  const started = Date.now();
  try {
    const res = await llmFetch(`${cfg.baseUrl}/chat/completions`, {
      method: 'POST',
      signal: ctl.signal,
      headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${cfg.apiKey}` },
      body: JSON.stringify({
        model: cfg.model,
        messages,
        temperature: opts.temperature ?? 0.3,
        max_tokens: opts.maxTokens ?? 1800,
      }),
    });
    const text = await res.text();
    if (!res.ok) {
      recordLlmFailure(res.status, text);
      throw new Error(`LLM HTTP ${res.status}: ${text.slice(0, 200)}`);
    }
    let data: any;
    try { data = JSON.parse(text); } catch {
      recordLlmFailure(res.status, 'LLM 返回非 JSON');
      throw new Error('LLM 返回非 JSON');
    }
    const choice = data?.choices?.[0];
    const content = String(choice?.message?.content || '').trim();
    if (!content) {
      recordLlmFailure(res.status, 'LLM 返回空正文');
      throw new Error('LLM 返回空正文');
    }
    recordLlmSuccess(data?.usage);
    return { content, model: data?.model || cfg.model, latencyMs: Date.now() - started, usage: data?.usage };
  } catch (e: any) {
    if (ctl.signal.aborted && !(e instanceof Error && /超时/.test(e.message))) {
      recordLlmFailure(null, 'LLM 请求超时/中断');
    } else if (!String(e?.message || '').startsWith('LLM HTTP') && !/返回非 JSON|返回空正文/.test(String(e?.message || ''))) {
      recordLlmFailure(null, String(e?.message || e));
    }
    throw e;
  } finally {
    clearTimeout(timer);
  }
}

export type StreamResult = {
  content: string;
  reasoning: string;
  model: string;
  latencyMs: number;
  usage?: any;
  aborted?: boolean;
};

/**
 * 流式调用（SSE）：边收边通过 onDelta 回调推送 reasoning / content 增量。
 * 推理型模型的 delta 里可能同时有 reasoning_content 与 content；两者都转发，由前端决定是否展示思考过程。
 */
export async function streamChatCompletion(
  cfg: LlmConfig,
  messages: ChatMessage[],
  opts: {
    temperature?: number;
    maxTokens?: number;
    timeoutMs?: number;
    signal?: AbortSignal;
    onDelta?: (chunk: { type: 'reasoning' | 'content'; delta: string }) => void;
  } = {},
): Promise<StreamResult> {
  const ctl = new AbortController();
  const timeoutMs = opts.timeoutMs ?? 120000;
  const timer = setTimeout(() => ctl.abort(), timeoutMs);
  const onOuterAbort = () => ctl.abort();
  if (opts.signal) {
    if (opts.signal.aborted) ctl.abort();
    else opts.signal.addEventListener('abort', onOuterAbort, { once: true });
  }
  const started = Date.now();
  let content = '';
  let reasoning = '';
  let model = cfg.model;
  let usage: any = undefined;
  try {
    const res = await llmFetch(`${cfg.baseUrl}/chat/completions`, {
      method: 'POST',
      signal: ctl.signal,
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${cfg.apiKey}`,
        'Accept': 'text/event-stream',
      },
      body: JSON.stringify({
        model: cfg.model,
        messages,
        temperature: opts.temperature ?? 0.4,
        max_tokens: opts.maxTokens ?? 2400,
        stream: true,
        stream_options: { include_usage: true },
      }),
    });
    if (!res.ok || !res.body) {
      const text = await res.text().catch(() => '');
      recordLlmFailure(res.status, text);
      throw new Error(`LLM HTTP ${res.status}: ${text.slice(0, 200)}`);
    }
    const reader = res.body.getReader();
    const decoder = new TextDecoder('utf-8');
    let buf = '';
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buf += decoder.decode(value, { stream: true });
      let idx: number;
      while ((idx = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, idx).trim();
        buf = buf.slice(idx + 1);
        if (!line.startsWith('data:')) continue;
        const payload = line.slice(5).trim();
        if (!payload || payload === '[DONE]') continue;
        let json: any;
        try { json = JSON.parse(payload); } catch { continue; }
        if (json.model) model = json.model;
        if (json.usage) usage = json.usage;
        const delta = json.choices?.[0]?.delta || {};
        const rc = typeof delta.reasoning_content === 'string' ? delta.reasoning_content : '';
        const cc = typeof delta.content === 'string' ? delta.content : '';
        if (rc) { reasoning += rc; opts.onDelta?.({ type: 'reasoning', delta: rc }); }
        if (cc) { content += cc; opts.onDelta?.({ type: 'content', delta: cc }); }
      }
    }
    recordLlmSuccess(usage);
    return { content, reasoning, model, latencyMs: Date.now() - started, usage };
  } catch (e: any) {
    if (ctl.signal.aborted && opts.signal?.aborted) {
      return { content, reasoning, model, latencyMs: Date.now() - started, usage, aborted: true };
    }
    if (ctl.signal.aborted) {
      recordLlmFailure(null, `LLM 流式调用超时（${timeoutMs}ms）`);
      throw new Error(`LLM 流式调用超时（${timeoutMs}ms）`);
    }
    const msg = String(e?.message || '');
    // HTTP 状态错误已在上方记录，避免重复；其余网络/解析异常补记一次
    if (!msg.startsWith('LLM HTTP')) recordLlmFailure(null, msg || String(e));
    throw e;
  } finally {
    clearTimeout(timer);
    opts.signal?.removeEventListener('abort', onOuterAbort);
  }
}

/** 仅剔除引用清单外的 [n]（保留 Markdown 与正文结构，用于对话场景） */
export function stripInvalidRefs(raw: string, validRefs: Set<number>): string {
  return String(raw || '').replace(/\[(\d+)\]/g, (m, n) => (validRefs.has(Number(n)) ? m : ''));
}

/**
 * 清洗 LLM 输出：
 *  - 去掉代码块、Markdown 标题/加粗/列表符号
 *  - 校验 [n] 引用编号：引用清单里不存在的编号直接剔除，避免"编造出处"
 *  - 规整空行
 */
export function sanitizeLlmNarrative(raw: string, validRefs: Set<number>): string {
  let t = String(raw || '');
  t = t.replace(/```[\s\S]*?```/g, ' ');
  t = t.replace(/\*\*(.*?)\*\*/g, '$1').replace(/^#+\s*/gm, '').replace(/^[-*]\s+/gm, '');
  t = t.replace(/\[(\d+)\]/g, (m, n) => (validRefs.has(Number(n)) ? m : ''));
  t = t.replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  return t;
}
