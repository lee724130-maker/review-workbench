// 分析词库：把扁平资讯映射到题材 / 归因档位 / 风险等级。
// 词库与复盘页的题材名、五档归因名保持一致，便于跨页对齐。

export type TopicDef = { name: string; words: string[]; color: string };

export const TOPIC_DICT: TopicDef[] = [
  { name: '人形机器人', words: ['机器人', '人形', '灵巧手', '减速器', '特斯拉', 'optimus'], color: '#12924a' },
  // 不收裸 'agent'：英文 agent 多为"特工/代理人"，会误命中；AI 智能体由 ai / 智能体 / ai agent 覆盖
  { name: 'AI 与大模型', words: ['ai', '人工智能', '大模型', '模型', 'openai', 'gemini', 'chatgpt', '智能体', 'ai agent'], color: '#2f6fd0' },
  { name: '算力与 CPO', words: ['算力', 'cpo', '光模块', '数据中心', 'gpu', '英伟达', 'nvidia', '服务器'], color: '#7b61c9' },
  { name: '存储芯片', words: ['存储', 'nand', '闪存', '芯片', '半导体', 'dram', '内存'], color: '#d9752b' },
  { name: '网络安全', words: ['网络安全', '漏洞', '黑客', '安全模型', '漏洞发现'], color: '#12924a' },
  { name: '新能源与锂电', words: ['光伏', '锂电', '储能', '风电', '电动车', '电池', '新能源'], color: '#c8871a' },
  { name: '核聚变', words: ['核聚变', '聚变', 'cfedr', 'tokamak', 'iter'], color: '#7b61c9' },
  { name: '原油与能源', words: ['原油', '布伦特', '油价', '霍尔木兹', '油轮', 'opec'], color: '#d9752b' },
  { name: '美股与美联储', words: ['美股', '美联储', '纳指', '道指', '标普', '降息', '加息', '通胀', 'feds'], color: '#2f6fd0' },
  { name: '政策与监管', words: ['政策', '监管', '国务院', '央行', '证监会', '发改委', '法案', '关税', 'sanctions'], color: '#c8871a' },
  { name: '地缘与贸易', words: ['特朗普', 'tariff', '贸易', '制裁', '中国', 'china', 'congress', 'senate'], color: '#d5343c' },
];

// 五档归因的识别规则，与 attributions.bucket 名称一一对应
export const BUCKET_RULES: { bucket: string; words: string[]; color: string; logic: string }[] = [
  {
    bucket: '海外映射', color: '#9aa2b1',
    words: ['美股', '美联储', '纳指', '道指', '标普', '海外', '美国', '特朗普', '关税', '英伟达', 'nvidia', '纳斯达克', '华尔街', 'fed', 'inflation', 'congress', 'senate'],
    logic: '隔夜海外信源 → 次日 A 股对应环节的映射定价',
  },
  {
    bucket: '热点驱动', color: '#12924a',
    words: ['发布', '模型', 'ai', '人工智能', '机器人', '算力', '新品', '突破', 'launch', '模型发布'],
    logic: '题材级事件驱动，消息在前、资金跟随',
  },
  {
    bucket: '连板', color: '#c8871a',
    words: ['连板', '涨停', '封板', '首板', '收板', '强势', '领涨'],
    logic: '日内高度板延续，情绪接力形成的连板梯队',
  },
  {
    bucket: '独立', color: '#9aa2b1',
    words: ['公告', '业绩', '重组', '收购', '中标', '回购', '减持', 'ipo', '财报'],
    logic: '个股独立事件，与主线相关性弱的个体行为',
  },
  {
    bucket: '活跃子', color: '#2f6fd0',
    words: ['题材', '概念', '异动', '活跃', '板块', '资金', '脉冲', '补位'],
    logic: '主线之外的活跃分支，脉冲式轮动',
  },
];

export type RiskDef = { level: '高' | '中' | '低'; words: string[]; title: string };

export const RISK_DICT: RiskDef[] = [
  { level: '高', words: ['制裁', '退市', '立案', '调查', '暴跌', '爆雷', '违约', 'sanctions', 'ban', 'hack', 'accused'], title: '重大风险信号' },
  { level: '中', words: ['监管', '问询', '处罚', '减持', '亏损', '风险警示', '下滑', 'probe', 'lawsuit'], title: '监管与经营风险' },
  { level: '低', words: ['波动', '回调', '分歧', '谨慎', '承压', '担忧'], title: '情绪与波动提示' },
];

// 海外源识别：source 名或 URL 命中即视为海外信源
export const OVERSEAS_HINTS = [
  'cnbc', 'marketwatch', 'seeking alpha', 'the verge', 'ars technica', 'wired',
  'bloomberg', 'reuters', 'wsj', 'ft', '环球市场播报',
];

export function isOverseas(source?: string): boolean {
  if (!source) return false;
  const s = source.toLowerCase();
  return OVERSEAS_HINTS.some(h => s.includes(h));
}

// 事件动作词库：用于无 K 值聚类簇的「主体-动作-影响」结构化摘要
export const ACTION_DICT: { word: string; label: string }[] = [
  { word: '发布', label: '发布' }, { word: '推出', label: '推出' }, { word: '上线', label: '上线' },
  { word: '涨价', label: '提价' }, { word: '降价', label: '降价' }, { word: '降息', label: '降息' },
  { word: '加息', label: '加息' }, { word: '制裁', label: '制裁' }, { word: '收购', label: '收购' },
  { word: '减持', label: '减持' }, { word: '突破', label: '突破' }, { word: '中标', label: '中标' },
  { word: '获批', label: '获批' }, { word: '立案', label: '立案' }, { word: '调查', label: '调查' },
  { word: '合作', label: '合作' }, { word: '融资', label: '融资' }, { word: '上市', label: '上市' },
  { word: '暂停', label: '暂停' }, { word: '限制', label: '限制' }, { word: '警告', label: '警告' },
];

/** 单词命中：中文按子串，英文/数字按词边界，避免 ai 命中 "chair"、fed 命中 "federal" 之外的
 *  误伤（如 "air" 含 ai）。纯英文短词（≤3）尤其需要边界。 */
export function hitWord(text: string, word: string): boolean {
  const t = text.toLowerCase();
  const w = word.toLowerCase();
  if (!w) return false;
  if (/[\u4e00-\u9fa5]/.test(w)) return t.includes(w); // 中文子串
  // 英文/数字：词边界匹配（字母数字下划线为词字符）
  const escaped = w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(^|[^a-z0-9])${escaped}([^a-z0-9]|$)`).test(t);
}

export function matchAction(text: string): string[] {
  return ACTION_DICT.filter(a => hitWord(text, a.word)).map(a => a.label);
}

export function matchTopic(title: string): string[] {
  return TOPIC_DICT.filter(d => d.words.some(w => hitWord(title, w))).map(d => d.name);
}

export function matchBucket(title: string): string[] {
  return BUCKET_RULES.filter(r => r.words.some(w => hitWord(title, w))).map(r => r.bucket);
}

export function matchRisk(title: string): { level: '高' | '中' | '低'; title: string } | null {
  // 高优先，避免同一条被低级覆盖
  for (const r of RISK_DICT) {
    if (r.words.some(w => hitWord(title, w))) return { level: r.level, title: r.title };
  }
  return null;
}
