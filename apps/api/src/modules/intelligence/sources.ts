// 资讯源适配器：统一输出 RawItem，新增源只需在此追加一条配置。
export type RawItem = { title: string; url: string; source: string; publishedAt: string; summary: string };
export type SourceDef = {
  id: string;
  name: string;
  region: '国内财经' | '海外' | '自媒体';
  kind: 'sina' | 'wallstreetcn' | 'rss' | 'atom';
  url: string;
  enabled: boolean;
};

export const SOURCES: SourceDef[] = [
  { id: 'sina-finance', name: '新浪财经', region: '国内财经', kind: 'sina', url: 'https://feed.mix.sina.com.cn/api/roll/get?pageid=153&lid=2516&num=40', enabled: true },
  { id: 'sina-stock', name: '新浪·A股公司', region: '国内财经', kind: 'sina', url: 'https://feed.mix.sina.com.cn/api/roll/get?pageid=153&lid=2517&num=40', enabled: true },
  { id: 'sina-market', name: '新浪·市场动态', region: '国内财经', kind: 'sina', url: 'https://feed.mix.sina.com.cn/api/roll/get?pageid=153&lid=2518&num=40', enabled: true },
  { id: 'wallstreetcn', name: '华尔街见闻', region: '国内财经', kind: 'wallstreetcn', url: 'https://api-one-wscn.awtmt.com/apiv1/content/lives?channel=global-channel&client=pc&limit=40', enabled: true },
  { id: 'cnbc', name: 'CNBC', region: '海外', kind: 'rss', url: 'https://www.cnbc.com/id/100003114/device/rss/rss.html', enabled: true },
  { id: 'marketwatch', name: 'MarketWatch', region: '海外', kind: 'rss', url: 'https://feeds.content.dowjones.io/public/rss/mw_topstories', enabled: true },
  { id: 'seekingalpha', name: 'Seeking Alpha', region: '海外', kind: 'rss', url: 'https://seekingalpha.com/feed.xml', enabled: true },
  { id: 'sspai', name: '少数派', region: '自媒体', kind: 'rss', url: 'https://sspai.com/feed', enabled: true },
  { id: 'infoq', name: 'InfoQ 中文', region: '自媒体', kind: 'rss', url: 'https://www.infoq.cn/feed', enabled: true },
  { id: 'sina-tech', name: '新浪科技', region: '国内财经', kind: 'rss', url: 'https://rss.sina.com.cn/tech/rollnews.xml', enabled: true },
  { id: 'theverge', name: 'The Verge', region: '海外', kind: 'atom', url: 'https://www.theverge.com/rss/index.xml', enabled: true },
  { id: 'arstechnica', name: 'Ars Technica', region: '海外', kind: 'rss', url: 'https://arstechnica.com/feed/', enabled: true },
  { id: 'wired', name: 'WIRED', region: '海外', kind: 'rss', url: 'https://www.wired.com/feed/rss', enabled: true },
  { id: 'juejin', name: '掘金', region: '自媒体', kind: 'rss', url: 'https://juejin.cn/rss', enabled: true },
];

function decodeEntities(s: string): string {
  return s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/<[^>]+>/g, '')
    .trim();
}
function tag(block: string, name: string): string {
  const m = block.match(new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${name}>`, 'i'));
  return m ? decodeEntities(m[1]) : '';
}

async function fetchText(url: string): Promise<string> {
  const res = await fetch(url, {
    headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36' },
    signal: AbortSignal.timeout(12000),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.text();
}

export async function fetchSource(src: SourceDef): Promise<RawItem[]> {
  const text = await fetchText(src.url);
  if (src.kind === 'sina') {
    const json: any = JSON.parse(text);
    return (json?.result?.data || []).map((x: any) => ({
      title: String(x.title || '').trim(),
      url: x.url || '',
      source: x.media_name || src.name,
      publishedAt: new Date(Number(x.ctime || x.intime || Date.now() / 1000) * 1000).toISOString(),
      summary: String(x.intro || x.summary || '').slice(0, 300),
    }));
  }
  if (src.kind === 'wallstreetcn') {
    const json: any = JSON.parse(text);
    return (json?.data?.items || []).map((x: any) => ({
      title: String(x.title || x.content_text || '').slice(0, 120).trim(),
      url: x.article?.uri ? `https://wallstreetcn.com/articles/${x.article.uri}` : '',
      source: '华尔街见闻',
      publishedAt: x.created_at ? new Date(Number(x.created_at) * 1000).toISOString() : new Date().toISOString(),
      summary: String(x.content_text || '').slice(0, 300),
    }));
  }
  if (src.kind === 'atom') {
    const entries = text.match(/<entry[\s\S]*?<\/entry>/gi) || [];
    return entries.map(block => {
      const links = [...block.matchAll(/<link\b[^>]*href=["']([^"']+)["'][^>]*>/gi)];
      const alt = links.find(m => /rel=["']alternate["']/i.test(m[0])) || links[0];
      const d = tag(block, 'published') || tag(block, 'updated');
      const t = Date.parse(d);
      return {
        title: tag(block, 'title'),
        url: alt ? alt[1] : '',
        source: src.name,
        publishedAt: isNaN(t) ? new Date().toISOString() : new Date(t).toISOString(),
        summary: (tag(block, 'summary') || tag(block, 'content')).slice(0, 300),
      };
    }).filter(x => x.title);
  }
  // RSS
  const items = text.match(/<item[\s\S]*?<\/item>/gi) || [];
  return items.map(block => ({
    title: tag(block, 'title'),
    url: tag(block, 'link'),
    source: src.name,
    publishedAt: (() => { const d = tag(block, 'pubDate'); const t = Date.parse(d); return isNaN(t) ? new Date().toISOString() : new Date(t).toISOString(); })(),
    summary: tag(block, 'description').slice(0, 300),
  })).filter(x => x.title);
}
