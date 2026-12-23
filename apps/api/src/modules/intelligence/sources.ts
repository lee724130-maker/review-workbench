// 资讯源适配器：统一输出 RawItem，新增源只需在此追加一条配置。
// 支持类型：
//  - sina / wallstreetcn：新浪滚动、华尔街见闻快讯（JSON）
//  - em724 / sina724：东方财富 7×24、新浪财经 7×24 快讯（JSON，直连公开接口）
//  - weibo / bili：微博热搜、B站热门（JSON 热榜，直连公开接口）
//  - rss / atom：标准订阅源
//  - rsshub：RSSHub 路由（需配置环境变量 RSSHUB_BASE，未配置时不启用）
export type RawItem = { title: string; url: string; source: string; publishedAt: string; summary: string };
export type SourceKind = 'sina' | 'wallstreetcn' | 'rss' | 'atom' | 'em724' | 'sina724' | 'weibo' | 'bili' | 'rsshub';
export type SourceDef = {
  id: string;
  name: string;
  region: '国内财经' | '海外' | '自媒体';
  kind: SourceKind;
  url: string;
  enabled: boolean;
};

export const SOURCES: SourceDef[] = [
  { id: 'sina-finance', name: '新浪财经', region: '国内财经', kind: 'sina', url: 'https://feed.mix.sina.com.cn/api/roll/get?pageid=153&lid=2516&num=40', enabled: true },
  { id: 'sina-stock', name: '新浪·A股公司', region: '国内财经', kind: 'sina', url: 'https://feed.mix.sina.com.cn/api/roll/get?pageid=153&lid=2517&num=40', enabled: true },
  { id: 'sina-market', name: '新浪·市场动态', region: '国内财经', kind: 'sina', url: 'https://feed.mix.sina.com.cn/api/roll/get?pageid=153&lid=2518&num=40', enabled: true },
  { id: 'wallstreetcn', name: '华尔街见闻', region: '国内财经', kind: 'wallstreetcn', url: 'https://api-one-wscn.awtmt.com/apiv1/content/lives?channel=global-channel&client=pc&limit=40', enabled: true },
  { id: 'em-724', name: '东方财富·7×24', region: '国内财经', kind: 'em724', url: 'https://np-listapi.eastmoney.com/comm/web/getFastNewsList?client=web&biz=web_724&fastColumn=102&sortEnd=&pageSize=30&req_trace=1', enabled: true },
  { id: 'sina-724', name: '新浪财经·7×24', region: '国内财经', kind: 'sina724', url: 'https://zhibo.sina.com.cn/api/zhibo/feed?page=1&page_size=30&zhibo_id=152&tag_id=0&dire=f&dpc=1', enabled: true },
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
  { id: 'weibo-hot', name: '微博热搜', region: '自媒体', kind: 'weibo', url: 'https://weibo.com/ajax/side/hotSearch', enabled: true },
  { id: 'bili-popular', name: 'B站热门', region: '自媒体', kind: 'bili', url: 'https://api.bilibili.com/x/web-interface/popular?ps=15&pn=1', enabled: true },
];

// ── RSSHub 适配预留 ────────────────────────────────────────────────
// 配置环境变量 RSSHUB_BASE（如 http://127.0.0.1:1200 或自建 https://rsshub.example.com）后，
// 以下路由自动作为 rsshub 类型源启用；未配置时不加入源列表，不影响现有抓取。
export const RSSHUB_BASE = (process.env.RSSHUB_BASE || '').trim().replace(/\/+$/, '');
export const RSSHUB_ROUTES: { id: string; name: string; region: SourceDef['region']; route: string }[] = [
  { id: 'rsshub-cls-telegraph', name: '财联社·电报（RSSHub）', region: '国内财经', route: '/cls/telegraph' },
  { id: 'rsshub-jin10', name: '金十数据（RSSHub）', region: '国内财经', route: '/jin10' },
  { id: 'rsshub-36kr', name: '36氪·快讯（RSSHub）', region: '国内财经', route: '/36kr/newsflashes' },
  { id: 'rsshub-yicai', name: '第一财经（RSSHub）', region: '国内财经', route: '/yicai/latest' },
  { id: 'rsshub-caixin', name: '财新（RSSHub）', region: '国内财经', route: '/caixin/latest' },
  { id: 'rsshub-xueqiu-hotstock', name: '雪球·热股（RSSHub）', region: '国内财经', route: '/xueqiu/hots' },
];

export function getSources(): SourceDef[] {
  if (!RSSHUB_BASE) return SOURCES;
  return [
    ...SOURCES,
    ...RSSHUB_ROUTES.map(r => ({ id: r.id, name: r.name, region: r.region, kind: 'rsshub' as const, url: r.route, enabled: true })),
  ];
}

export function rsshubStatus() {
  return {
    configured: !!RSSHUB_BASE,
    base: RSSHUB_BASE || null,
    hint: RSSHUB_BASE ? undefined : '设置环境变量 RSSHUB_BASE（如 http://127.0.0.1:1200）后重启后端，即可启用预置 RSSHub 路由',
    routes: RSSHUB_ROUTES,
  };
}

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

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36';

async function fetchText(url: string, extraHeaders: Record<string, string> = {}): Promise<string> {
  const res = await fetch(url, {
    headers: { 'User-Agent': UA, ...extraHeaders },
    signal: AbortSignal.timeout(12000),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.text();
}

/** 解析北京时间字符串（如 "2026-12-23 15:57:18"）为 ISO 时间 */
function bjTime(s: string): string {
  if (!s) return new Date().toISOString();
  const t = Date.parse(s.replace(' ', 'T') + '+08:00');
  return isNaN(t) ? new Date().toISOString() : new Date(t).toISOString();
}

/** 拆出「【标题】正文」结构：返回 [标题, 正文] */
function splitBracketTitle(text: string): [string, string] {
  const m = text.match(/^【([^】]{4,90})】\s*([\s\S]*)$/);
  if (m) return [m[1].trim(), m[2].trim()];
  return [text.slice(0, 60).trim(), text];
}

function parseAtom(text: string, src: SourceDef): RawItem[] {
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

function parseRss(text: string, src: SourceDef): RawItem[] {
  const items = text.match(/<item[\s\S]*?<\/item>/gi) || [];
  return items.map(block => ({
    title: tag(block, 'title'),
    url: tag(block, 'link'),
    source: src.name,
    publishedAt: (() => { const d = tag(block, 'pubDate'); const t = Date.parse(d); return isNaN(t) ? new Date().toISOString() : new Date(t).toISOString(); })(),
    summary: tag(block, 'description').slice(0, 300),
  })).filter(x => x.title);
}

export async function fetchSource(src: SourceDef): Promise<RawItem[]> {
  if (src.kind === 'rsshub') {
    if (!RSSHUB_BASE) throw new Error('未配置 RSSHUB_BASE，RSSHub 源未启用');
    const text = await fetchText(RSSHUB_BASE + src.url);
    return /<entry[\s\S]*?<\/entry>/i.test(text) ? parseAtom(text, src) : parseRss(text, src);
  }

  if (src.kind === 'weibo') {
    const text = await fetchText(src.url, { Referer: 'https://weibo.com/', Accept: 'application/json, text/plain, */*' });
    const json: any = JSON.parse(text);
    const list: any[] = json?.data?.realtime || [];
    const now = new Date().toISOString();
    return list
      .filter((x: any) => x && x.word && !x.is_ad && !x.promotion)
      .map((x: any) => {
        const word = String(x.word || '').trim();
        const label = x.label_name ? ` [${x.label_name}]` : '';
        const note = x.note && x.note !== word ? ` ${x.note}` : '';
        return {
          title: `${word}${label}`,
          url: `https://s.weibo.com/weibo?q=${encodeURIComponent('#' + word + '#')}`,
          source: src.name,
          publishedAt: now,
          summary: `微博热搜${x.realpos ? ' #' + x.realpos : ''}${note}${x.num ? ` · 热度 ${x.num}` : ''}`.slice(0, 300),
        };
      });
  }

  if (src.kind === 'bili') {
    const text = await fetchText(src.url, { Referer: 'https://www.bilibili.com/' });
    const json: any = JSON.parse(text);
    const list: any[] = json?.data?.list || [];
    return list.map((x: any) => {
      const t = Number(x.pubdate) ? new Date(Number(x.pubdate) * 1000).toISOString() : new Date().toISOString();
      const view = x.stat?.view != null ? `播放 ${x.stat.view}` : '';
      const desc = String(x.desc || '').replace(/\s+/g, ' ').trim();
      return {
        title: String(x.title || '').trim(),
        url: x.short_link_v2 || (x.bvid ? `https://www.bilibili.com/video/${x.bvid}` : ''),
        source: src.name,
        publishedAt: t,
        summary: `${x.tname ? '[' + x.tname + '] ' : ''}${desc || x.title || ''}${x.owner?.name ? ` · UP主 ${x.owner.name}` : ''}${view ? ` · ${view}` : ''}`.slice(0, 300),
      };
    }).filter((x: RawItem) => x.title);
  }

  if (src.kind === 'em724') {
    const text = await fetchText(src.url, { Referer: 'https://kuaixun.eastmoney.com/' });
    const json: any = JSON.parse(text);
    const list: any[] = json?.data?.fastNewsList || [];
    return list.map((x: any) => {
      const [t, body] = splitBracketTitle(String(x.title || x.summary || '').trim());
      const summary = String(x.summary || body || '').replace(/\s+/g, ' ').trim();
      return {
        title: t || summary.slice(0, 60),
        url: x.code ? `https://kuaixun.eastmoney.com/7x24.html?code=${encodeURIComponent(x.code)}` : '',
        source: src.name,
        publishedAt: bjTime(String(x.showTime || '')),
        summary: (summary || body).slice(0, 300),
      };
    }).filter((x: RawItem) => x.title);
  }

  if (src.kind === 'sina724') {
    const text = await fetchText(src.url, { Referer: 'https://finance.sina.com.cn/' });
    const json: any = JSON.parse(text);
    const list: any[] = json?.result?.data?.feed?.list || [];
    return list.map((x: any) => {
      const raw = String(x.rich_text || '').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
      const [t, body] = splitBracketTitle(raw);
      const tagName = x.tag?.[0]?.name ? `[${x.tag[0].name}] ` : '';
      return {
        title: t,
        url: x.docurl || (x.id ? `https://finance.sina.com.cn/7x24/?id=${x.id}` : ''),
        source: src.name,
        publishedAt: bjTime(String(x.create_time || '')),
        summary: `${tagName}${body || raw}`.slice(0, 300),
      };
    }).filter((x: RawItem) => x.title);
  }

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
  if (src.kind === 'atom') return parseAtom(text, src);
  return parseRss(text, src);
}
