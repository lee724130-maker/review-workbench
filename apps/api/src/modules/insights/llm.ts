/**
 * LLM 调用封装（阿里云百炼 OpenAI 兼容接口）
 * 凭证从环境变量读取：LLM_BASE_URL / LLM_API_KEY / LLM_MODEL
 * 未配置时返回 null，由调用方降级到规则版，不影响主流程。
 */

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
    const res = await fetch(`${cfg.baseUrl}/chat/completions`, {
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
    if (!res.ok) throw new Error(`LLM HTTP ${res.status}: ${text.slice(0, 200)}`);
    let data: any;
    try { data = JSON.parse(text); } catch { throw new Error('LLM 返回非 JSON'); }
    const choice = data?.choices?.[0];
    const content = String(choice?.message?.content || '').trim();
    if (!content) throw new Error('LLM 返回空正文');
    return { content, model: data?.model || cfg.model, latencyMs: Date.now() - started, usage: data?.usage };
  } finally {
    clearTimeout(timer);
  }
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
