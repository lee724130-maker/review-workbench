// 站点配置：顶部地址栏链接 + 分享链接都读取这里。
// 生产环境在构建时设置 VITE_SITE_URL 即可，例如：
//   VITE_SITE_URL=https://review.example.com npm run build
// 未设置时回退到当前访问地址（本地开发）。

const fromEnv = (import.meta as any).env?.VITE_SITE_URL as string | undefined;

function normalize(raw?: string): string {
  if (!raw) return '';
  const s = raw.trim();
  return /^https?:\/\//i.test(s) ? s : `https://${s}`;
}

// 运行时的实际站点地址：生产用配置值，本地用当前 origin
export const SITE_URL: string = normalize(fromEnv) || (typeof window !== 'undefined' ? window.location.origin : 'http://127.0.0.1:5173');

// 地址栏展示文字：去掉协议，保留域名/主机
export function displayHost(url: string): string {
  try { return new URL(url).host; } catch { return url; }
}

export const SITE_HOST = displayHost(SITE_URL);
