// API 基址：开发环境直连本地后端 3001；生产环境走同域 /api（Nginx 反向代理到后端容器）。
// 也可通过 VITE_API_BASE 显式覆盖（例如前后端分离部署时填 https://api.example.com）。
const fromEnv = (import.meta as any).env?.VITE_API_BASE as string | undefined;
const BASE: string = fromEnv
  ? fromEnv.replace(/\/$/, '')
  : (import.meta.env && import.meta.env.PROD ? '' : 'http://127.0.0.1:3001');

let globalDate: string | null = null;
export function setApiDate(date: string | null) { globalDate = date; }
export function getApiDate() { return globalDate; }

function withDate(path: string) {
  if (!globalDate) return path;
  return path + (path.includes('?') ? '&' : '?') + 'date=' + encodeURIComponent(globalDate);
}

export async function api<T = any>(path: string): Promise<T> {
  const res = await fetch(`${BASE}/api${withDate(path)}`);
  if (!res.ok) throw new Error(`API ${path} failed: ${res.status}`);
  return res.json();
}

export async function runPipeline() {
  const res = await fetch(`${BASE}/api/run`, { method: 'POST' });
  return res.json();
}

export async function saveSession(payload: { startedAt: string; finishedAt: string; events: any[] }) {
  const res = await fetch(`${BASE}/api/sessions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return res.json();
}

export const intel = {
  feed: (limit = 60, category?: string, source?: string) => api(`/intel/feed?limit=${limit}${category ? '&category=' + encodeURIComponent(category) : ''}${source ? '&source=' + encodeURIComponent(source) : ''}`),
  sources: () => api('/intel/sources'),
  rsshub: () => api('/intel/rsshub'),
  newsById: (id: number) => api(`/intel/news/${id}`),
  toggleSource: (id: string, enabled: boolean) => fetch(`${BASE}/api/intel/source/${encodeURIComponent(id)}/toggle`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ enabled }),
  }).then(r => r.json()),
  fetch: () => fetch(`${BASE}/api/intel/fetch`, { method: 'POST' }).then(r => r.json()),
  quality: () => api('/intel/quality'),
  dedupTest: () => api('/intel/dedup-test'),
  watchlist: () => api('/intel/watchlist'),
  addWatch: (keyword: string, type = '题材', note = '') => fetch(`${BASE}/api/intel/watch`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ keyword, type, note }),
  }).then(r => r.json()),
  toggleWatch: (id: number, enabled: boolean) => fetch(`${BASE}/api/intel/watch/${id}/toggle`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ enabled }),
  }).then(r => r.json()),
  removeWatch: (id: number) => fetch(`${BASE}/api/intel/watch/${id}/remove`, { method: 'POST' }).then(r => r.json()),
  alerts: (limit = 50) => api(`/intel/alerts?limit=${limit}`),
  unread: () => api('/intel/alerts/unread'),
  readAlert: (id: number) => fetch(`${BASE}/api/intel/alerts/${id}/read`, { method: 'POST' }).then(r => r.json()),
  readAll: () => fetch(`${BASE}/api/intel/alerts/read-all`, { method: 'POST' }).then(r => r.json()),
};

export const notify = {
  channels: () => api('/notify/channels'),
  addChannel: (name: string, type: string, webhook: string, keywords: string[]) => fetch(`${BASE}/api/notify/channel`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name, type, webhook, keywords }),
  }).then(r => r.json()),
  toggleChannel: (id: number, enabled: boolean) => fetch(`${BASE}/api/notify/channel/${id}/toggle`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ enabled }),
  }).then(r => r.json()),
  removeChannel: (id: number) => fetch(`${BASE}/api/notify/channel/${id}/remove`, { method: 'POST' }).then(r => r.json()),
  testChannel: (id: number) => fetch(`${BASE}/api/notify/channel/${id}/test`, { method: 'POST' }).then(r => r.json()),
  logs: () => api('/notify/logs'),
};

async function postJson(path: string, body?: any) {
  const res = await fetch(`${BASE}/api${path}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body ?? {}),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const m = data?.message;
    throw new Error(Array.isArray(m) ? m.join('；') : (m || `API ${path} failed: ${res.status}`));
  }
  return data;
}

export const signals = {
  list: () => api('/signals'),
  evaluate: () => api('/signals/evaluate'),
  test: (conditions: any[]) => postJson('/signals/test', { conditions }),
  create: (payload: { name: string; description?: string; conditions: any[] }) => postJson('/signals', payload),
  toggle: (id: number, enabled: boolean) => postJson(`/signals/${id}/toggle`, { enabled }),
  remove: (id: number) => postJson(`/signals/${id}/remove`),
  aiSummary: (refresh = false) => api('/signals/ai-summary' + (refresh ? '?refresh=1' : '')),
};

export const market = {
  state: () => api('/market/state'),
  refresh: () => api('/market/state/refresh'),
  capitalFlow: (refresh = false) => api(`/market/capital-flow${refresh ? '/refresh' : ''}`),
};

export const insights = {
  overview: () => api('/insights/overview'),
  topicHeat: () => api('/insights/topic-heat'),
  riskRadar: () => api('/insights/risk-radar'),
  platformDiff: () => api('/insights/platform-diff'),
  attributionEvidence: (date?: string) => api(`/insights/attribution-evidence${date ? '?date=' + encodeURIComponent(date) : ''}`),
  dailyBrief: (refresh = false) => api(`/insights/daily-brief${refresh ? '?refresh=1' : ''}`),
  topicEvidence: (topic: string) => api(`/insights/topic-evidence?topic=${encodeURIComponent(topic)}`),
  newsFactors: () => api('/insights/news-factors'),
  eventThreads: () => api('/insights/event-threads'),
  eventCluster: () => api('/insights/event-cluster'),
  leadLag: () => api('/insights/lead-lag'),
  report: (topic: string) => api(`/insights/report?topic=${encodeURIComponent(topic)}`),
  topicAi: (topic: string, refresh = false) => api(`/insights/topic-ai?topic=${encodeURIComponent(topic)}${refresh ? '&refresh=1' : ''}`),
  riskAi: (refresh = false) => api('/insights/risk-ai' + (refresh ? '?refresh=1' : '')),
};

export type ChatRef = { type: string; id?: number; topic?: string; page?: string; label?: string };

export const chat = {
  sessions: () => api('/chat/sessions'),
  session: (id: number) => api(`/chat/sessions/${id}`),
  refOptions: () => api('/chat/ref-options'),
  rename: (id: number, title: string) => postJson(`/chat/sessions/${id}/rename`, { title }),
  remove: (id: number) => postJson(`/chat/sessions/${id}/remove`),
};

/** 流式对话：POST /api/chat/stream（SSE），按事件回调增量 */
export async function streamChat(
  body: { sessionId?: number | null; content: string; refs?: ChatRef[] },
  handlers: {
    onMeta?: (m: any) => void;
    onReasoning?: (d: string) => void;
    onContent?: (d: string) => void;
    onDone?: (d: any) => void;
    onError?: (msg: string) => void;
  },
  signal?: AbortSignal,
) {
  const res = await fetch(`${BASE}/api/chat/stream`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal,
  });
  if (!res.ok || !res.body) {
    const data = await res.json().catch(() => ({}));
    const m = data?.message;
    throw new Error(Array.isArray(m) ? m.join('；') : (m || `对话接口失败：${res.status}`));
  }
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buf = '';
  const handle = (block: string) => {
    const ev = (block.match(/^event: (.+)$/m) || [])[1];
    const dataLine = (block.match(/^data: (.*)$/m) || [])[1];
    if (!ev || !dataLine) return;
    let j: any;
    try { j = JSON.parse(dataLine); } catch { return; }
    if (ev === 'meta') handlers.onMeta?.(j);
    else if (ev === 'reasoning') handlers.onReasoning?.(j.d || '');
    else if (ev === 'content') handlers.onContent?.(j.d || '');
    else if (ev === 'done') handlers.onDone?.(j);
    else if (ev === 'error') handlers.onError?.(j.message || '生成失败');
  };
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += decoder.decode(value, { stream: true });
    let idx: number;
    while ((idx = buf.indexOf('\n\n')) >= 0) {
      handle(buf.slice(0, idx));
      buf = buf.slice(idx + 2);
    }
  }
  if (buf.trim()) handle(buf);
}

export const endpoints = {
  days: '/days', overview: '/overview', agents: '/agents',
  attributions: '/attributions', topics: '/topics', timeline: '/timeline',
  attention: '/attention', overseas: '/overseas', risk: '/risk',
  factors: '/factors', ledger: '/ledger',
};
