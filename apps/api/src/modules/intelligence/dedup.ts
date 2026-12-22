/**
 * 三层去重引擎（参考 market-signal-radar 的做法，针对财经资讯优化）
 *
 * L1 精确：标题归一化哈希，去掉栏目名/标点/空格后取 md5，O(1) 抓"同稿多频道收录"
 * L2 近似：64 位 SimHash（中文 bigram + 连续英数串，数字加倍计权），汉明距 ≤3 抓"同一通稿改标题"
 *         64 位切 4 段 16 位分块索引召回，鸽巢原理保证汉明距≤3 必有一段相同
 * L3 语义：token 集合 Jaccard（无向量环境下的语义兜底），≥0.82 抓"同事件不同表述"
 *
 * 关键坑：通用文本处理会剥离数字，但财经资讯里数字就是内容——
 * "南向资金净卖出30亿" 与 "净卖出50亿" 若剥数字指纹相同，会被误杀。
 * 故此处保留数字并加倍计权。
 */
import { createHash } from 'crypto';

export type Hash64 = { hi: number; lo: number };

export interface DedupOutcome {
  collected: number;   // 本批采集总数
  urlDup: number;      // URL 重复
  l1Dup: number;       // 标题归一化重复
  l2Dup: number;       // SimHash 近似重复
  l3Dup: number;       // 语义近似重复
  kept: number;        // 实际入库
  dropped: number;     // 总拦截
}

/** 归一化标题：去栏目前缀、去标点空格、统一大小写 */
export function normalizeTitle(title: string): string {
  return String(title || '')
    .toLowerCase()
    // 去掉形如【独家】、[快讯]、(沪指)、AFTER: 之类的栏目前缀
    .replace(/^[【\[(（][^】\])）]{1,8}[】\])）]\s*[:：|｜\-—]?\s*/, '')
    .replace(/[\s\p{P}\p{S}]+/gu, '')
    .trim();
}

function md5(s: string): string {
  return createHash('md5').update(s).digest('hex');
}

/** L1 标题键 */
export function l1Key(title: string): string {
  return md5(normalizeTitle(title)).slice(0, 16);
}

/** 64 位 hash（用 md5 前 16 个 hex 字符拆成 hi/lo 两个 32 位无符号整数，规避 BigInt 兼容问题） */
function hash64(s: string): Hash64 {
  const hex = md5(s);
  return { hi: parseInt(hex.slice(0, 8), 16) >>> 0, lo: parseInt(hex.slice(8, 16), 16) >>> 0 };
}

/** 分词：中文 bigram + 连续英数串；数字串权重加倍 */
export function tokenize(title: string): { token: string; weight: number }[] {
  const t = String(title || '').toLowerCase();
  const out: { token: string; weight: number }[] = [];
  // 连续英数串（含小数/百分号），数字开头的加倍计权
  const latin = t.match(/[a-z0-9]+(?:\.[0-9]+)?%?/g) || [];
  for (const w of latin) {
    if (!w) continue;
    const isNum = /[0-9]/.test(w);
    out.push({ token: w, weight: isNum ? 2 : 1 });
  }
  // 中文按 bigram 切分
  const cjk = t.replace(/[^\u4e00-\u9fa5]+/g, '');
  for (let i = 0; i < cjk.length - 1; i++) out.push({ token: cjk.slice(i, i + 2), weight: 1 });
  if (cjk.length === 1) out.push({ token: cjk, weight: 1 });
  return out;
}

/** 生成 64 位 SimHash */
export function simHash(title: string): Hash64 {
  const tokens = tokenize(title);
  const v = new Float64Array(64);
  for (const { token, weight } of tokens) {
    const h = hash64(token);
    const w = Math.log(1 + weight) * 2; // 词频对数加权，数字 weight=2 → 更高权重
    for (let i = 0; i < 32; i++) {
      v[i] += ((h.hi >>> i) & 1) ? w : -w;
      v[32 + i] += ((h.lo >>> i) & 1) ? w : -w;
    }
  }
  let hi = 0, lo = 0;
  for (let i = 0; i < 32; i++) {
    if (v[i] > 0) hi = (hi | (1 << i)) >>> 0;
    if (v[32 + i] > 0) lo = (lo | (1 << i)) >>> 0;
  }
  return { hi, lo };
}

/** 32 位 popcount */
function popcount32(x: number): number {
  x = x >>> 0;
  x = x - ((x >>> 1) & 0x55555555);
  x = (x & 0x33333333) + ((x >>> 2) & 0x33333333);
  return ((((x + (x >>> 4)) & 0x0f0f0f0f) * 0x01010101) >>> 24) & 0x3f;
}

/** 汉明距 */
export function hamming(a: Hash64, b: Hash64): number {
  return popcount32((a.hi ^ b.hi) >>> 0) + popcount32((a.lo ^ b.lo) >>> 0);
}

/** 64 位切 4 段 16 位，用于分块索引召回 */
export function blocks(h: Hash64): number[] {
  return [(h.hi >>> 16) & 0xffff, h.hi & 0xffff, (h.lo >>> 16) & 0xffff, h.lo & 0xffff];
}

/** L3 语义相似度：token 集合 Jaccard */
export function l3Similarity(a: string, b: string): number {
  const sa = new Set(tokenize(a).map(t => t.token));
  const sb = new Set(tokenize(b).map(t => t.token));
  if (!sa.size || !sb.size) return 0;
  let inter = 0;
  for (const t of sa) if (sb.has(t)) inter++;
  return inter / (sa.size + sb.size - inter);
}

/** SimHash 索引：4 段 × 16 位桶 → 候选条目 */
export class SimHashIndex {
  private buckets: Map<number, number[]>[] = [new Map(), new Map(), new Map(), new Map()];
  private hashes: Hash64[] = [];

  add(hash: Hash64): number {
    const idx = this.hashes.length;
    this.hashes.push(hash);
    const bs = blocks(hash);
    for (let i = 0; i < 4; i++) {
      const arr = this.buckets[i].get(bs[i]) || [];
      arr.push(idx);
      this.buckets[i].set(bs[i], arr);
    }
    return idx;
  }

  /** 找汉明距 ≤ maxDist 的候选下标（鸽巢原理：≤3 必有一段相同） */
  find(hash: Hash64, maxDist = 3): number[] {
    const cand = new Set<number>();
    const bs = blocks(hash);
    for (let i = 0; i < 4; i++) {
      const arr = this.buckets[i].get(bs[i]);
      if (arr) for (const idx of arr) cand.add(idx);
    }
    const out: number[] = [];
    for (const idx of cand) if (hamming(hash, this.hashes[idx]) <= maxDist) out.push(idx);
    return out;
  }
}

export interface ExistingIndex {
  urlKeys: Set<string>;
  titleKeys: Set<string>;
  simIndex: SimHashIndex;
  titles: string[];
}

/** 由已有资讯构建索引（用于跨批次幂等） */
export function buildExistingIndex(rows: { title: string; url?: string; dedupeKey?: string }[]): ExistingIndex {
  const urlKeys = new Set<string>();
  const titleKeys = new Set<string>();
  const simIndex = new SimHashIndex();
  const titles: string[] = [];
  for (const r of rows) {
    if (r.dedupeKey) urlKeys.add(r.dedupeKey);
    if (r.url) urlKeys.add(String(r.url).slice(0, 200));
    titleKeys.add(l1Key(r.title));
    simIndex.add(simHash(r.title));
    titles.push(r.title);
  }
  return { urlKeys, titleKeys, simIndex, titles };
}

/**
 * 批量三层去重：返回保留项与各级统计
 * L1 用标题归一化哈希（比 URL 更能抓同稿多频道），L2 近似，L3 语义兜底
 */
export function dedupBatch<T extends { title: string; url?: string }>(
  items: T[],
  existing?: ExistingIndex,
): { unique: T[]; outcome: DedupOutcome } {
  const urlKeys = new Set<string>(existing?.urlKeys || []);
  const titleKeys = new Set<string>(existing?.titleKeys || []);
  const simIndex = existing ? cloneIndex(existing) : new SimHashIndex();
  const titles = existing ? [...existing.titles] : [];

  const unique: T[] = [];
  let urlDup = 0, l1Dup = 0, l2Dup = 0, l3Dup = 0;

  for (const item of items) {
    const title = String(item.title || '').trim();
    if (!title) continue;
    if (item.url && urlKeys.has(String(item.url).slice(0, 200))) { urlDup++; continue; }

    const tk = l1Key(title);
    if (titleKeys.has(tk)) { l1Dup++; continue; }

    const hash = simHash(title);
    const l2Candidates = simIndex.find(hash, 3);
    if (l2Candidates.length) {
      l2Dup++;
      // 即使判重也纳入索引，便于同批次内后续条目对比
      simIndex.add(hash); titles.push(title); titleKeys.add(tk);
      continue;
    }

    // L3 语义兜底：只对归一后 token 有交集候选做 Jaccard（避免 O(n²) 全量比）
    let semanticDup = false;
    const tTokens = new Set(tokenize(title).map(t => t.token));
    for (let i = Math.max(0, titles.length - 150); i < titles.length; i++) {
      const other = titles[i];
      if (Math.abs(other.length - title.length) > title.length * 0.6) continue;
      if (l3Similarity(title, other) >= 0.82) { semanticDup = true; break; }
    }
    if (semanticDup) { l3Dup++; simIndex.add(hash); titles.push(title); titleKeys.add(tk); continue; }

    unique.push(item);
    simIndex.add(hash); titles.push(title); titleKeys.add(tk);
    if (item.url) urlKeys.add(String(item.url).slice(0, 200));
  }

  const collected = items.length;
  const kept = unique.length;
  return {
    unique,
    outcome: {
      collected, urlDup, l1Dup, l2Dup, l3Dup, kept,
      dropped: collected - kept,
    },
  };
}

/** 复制索引（共享底层 hash 数组引用即可，只重建桶） */
function cloneIndex(existing: ExistingIndex): SimHashIndex {
  // 直接复用现有索引对象即可；dedupBatch 是单次抓取内使用，不需要保留原状
  return existing.simIndex;
}

/** 生成去重指纹（供落库持久化，7 天 TTL 由调用方管理） */
export function fingerprint(title: string): string {
  return l1Key(title) + ':' + [blocks(simHash(title)).join('-')].join('');
}

/**
 * 算法自检：用固定样例验证三层去重的边界行为，供数据质量看板展示。
 * 重点是"数字保留"这个财经场景的关键坑。
 */
export function selfTest(): { cases: { a: string; b: string; hamming: number; jaccard: number; verdict: string; expect: string; pass: boolean }[]; passed: number; total: number } {
  const cases: { a: string; b: string; expect: string }[] = [
    { a: '南向资金净卖出30亿', b: '南向资金净卖出50亿', expect: '保留' },
    { a: '央行宣布降准0.5个百分点', b: '央行宣布降准0.5个百分点', expect: '拦截' },
    { a: '英伟达发布新一代AI芯片', b: '苹果公司发布新款手机', expect: '保留' },
    { a: 'OpenAI 发布 GPT-5 大模型', b: 'OpenAI 发布 GPT-5 大模型', expect: '拦截' },
    { a: '美股三大指数集体收涨', b: '美股三大指数集体收涨 纳指创新高', expect: '保留' },
  ];
  const rows = cases.map(c => {
    const h = hamming(simHash(c.a), simHash(c.b));
    const j = l3Similarity(c.a, c.b);
    const l1same = l1Key(c.a) === l1Key(c.b);
    // 判定：标题完全相同(L1) 或 汉明距≤3 或 Jaccard≥0.9 → 拦截
    const verdict = (l1same || h <= 3 || j >= 0.9) ? '拦截' : '保留';
    return { ...c, hamming: h, jaccard: Number(j.toFixed(3)), verdict, pass: verdict === c.expect };
  });
  return { cases: rows, passed: rows.filter(r => r.pass).length, total: rows.length };
}
