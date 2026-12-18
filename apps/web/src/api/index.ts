const BASE = 'http://127.0.0.1:3001';

export async function api<T = any>(path: string): Promise<T> {
  const res = await fetch(`${BASE}/api${path}`);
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

export const endpoints = {
  overview: '/overview',
  agents: '/agents',
  attributions: '/attributions',
  topics: '/topics',
  timeline: '/timeline',
  attention: '/attention',
  overseas: '/overseas',
  risk: '/risk',
  factors: '/factors',
  ledger: '/ledger',
};
