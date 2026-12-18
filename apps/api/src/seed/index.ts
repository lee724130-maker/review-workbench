import { DataSource } from 'typeorm';
import {
  Agent, TradeDay, Stock, Attribution, Topic, TopicTimeline,
  NewsItem, OverseasIndex, Sector, RiskItem, FactorRecord,
} from '../entities';

const AGENTS = [
  { code:'source', name:'信源 · 传播脉络', group:'复盘归因组', icon:'信', color:0, title:'信源 · 传播脉络', desc:'首发信源与传播脉络。', view:'source' },
  { code:'aesthetic', name:'波动审美师', group:'复盘归因组', icon:'审', color:1, title:'波动审美师', desc:'全市场几千只，它每天只留那一小池子「长得对」的样本——审美前置，后面的人不用重新看一遍。', view:'themes' },
  { code:'overseas', name:'海外观察员', group:'复盘归因组', icon:'海', color:2, title:'海外观察员', desc:'隔夜的海外市场它替你守着，开盘前你已知道夜里发生过什么。', view:'overseas' },
  { code:'conduct', name:'共同传导推理师', group:'复盘归因组', icon:'传', color:3, title:'共同传导推理师', desc:'从一条共因出发，跨产业链播出受影响环节', view:'chain' },
  { code:'leader', name:'组长归因', group:'复盘归因组', icon:'因', color:4, title:'组长归因', desc:'四链七链交叉归因，涨跌不再是「感觉」，而是一份可以回看的账。', view:'themes' },
  { code:'sentiment', name:'今日情绪天气数据', group:'复盘归因组', icon:'温', color:5, title:'今日情绪天气数据', desc:'早盘与全天两级测温，市场情绪冷热先给你一个数。', view:'sentiment' },
  { code:'factor', name:'因子复盘工作台', group:'复盘归因组', icon:'盘', color:6, title:'因子复盘工作台', desc:'因子复盘成品入口。当日因子与簇库逐日对齐，afa—规律是攒出来的，不是灵感。', view:'timeline' },
];

const NEWS_BASE = [
  { title:'Meta发布MuseVideo2与MuseImage2', content:'最长30秒带声视频、720p，视频每秒0.08美元，图像每张0.01美元', source:'Meta' },
  { title:'可控核聚变BEST馈线公示与CFEDR评审', content:'BEST馈线7套引线罐总价1344.5万元，CFEDR评审参数Q15到30', source:'产业链' },
  { title:'物理AI模型pi1发布与FORCE大会', content:'afaafa39秒到接近7分钟，动作直接进预制训练', source:'FORCE' },
  { title:'油价跳涨与霍尔木兹油轮遇袭', content:'原油库存减210万桶、四艘油轮起火，布伦特收86.45美元涨3.81%', source:'财联社' },
  { title:'NAND长协锁定与存储链暴涨', content:'长协锁住2027-2028产能过半，闪迪8客户最低合同收入939亿美元', source:'产业链' },
  { title:'GeminiTitanium网络安全模型', content:'Chrome测试漏洞发现量5倍、含140个新漏洞，只给合作伙伴用', source:'Google' },
];

const TOPICS_BASE = [
  { name:'人形机器人', stockCount:18, tag1:'18 只', tag2:'尚志电子', chain:'FORCE 原动力大会 → T链减速器 → 灵巧手',
    timelines:[{timePoint:'09:35',position:12,strength:60,kind:'首板'},{timePoint:'10:40',position:22,strength:74,kind:'补位'},{timePoint:'14:00',position:34,strength:82,kind:'收板'}] },
  { name:'网络安全', stockCount:8, tag1:'8 只', tag2:'二大三', chain:'Gemini Titanium 模型 → 漏洞发现 → 合作伙伴',
    timelines:[{timePoint:'09:55',position:15,strength:55,kind:'首板'},{timePoint:'11:20',position:20,strength:70,kind:'主因'}] },
  { name:'锶傲AI', stockCount:8, tag1:'8 只', tag2:'国光电气', chain:'物理 AI pi1 → 动作进预制训练',
    timelines:[{timePoint:'09:40',position:18,strength:66,kind:'首板'},{timePoint:'13:50',position:30,strength:78,kind:'收板'}] },
  { name:'CPO算力硬件', stockCount:8, tag1:'8 只', tag2:'汇源通信', chain:'BEST 馈线公示 → CPO 光模块',
    timelines:[{timePoint:'10:05',position:14,strength:58,kind:'直连'},{timePoint:'13:05',position:28,strength:72,kind:'补位'}] },
];

const FACTORS_BASE = [
  { factor:'人形机器人', behavior:'热点驱动 · 全身位', strength:82, lastTime:'10:30' },
  { factor:'网络安全', behavior:'消息在前 · 共因', strength:74, lastTime:'09:55' },
  { factor:'锶傲AI', behavior:'连板藤 · 补位', strength:61, lastTime:'09:40' },
  { factor:'CPO算力硬件', behavior:'海外映射 · 直连', strength:55, lastTime:'13:05' },
  { factor:'锂矿', behavior:'活跃子 · 脉冲', strength:38, lastTime:'13:05' },
];

// 三个交易日及各自的口径差异，体现"逐日对齐、规律累积"
const DAYS = [
  { date:'2026-12-15', sentiment:48, note:'情绪偏冷，题材散乱',
    attr:[0,38.5,9.1,2.2,50.2], counts:[0,35,8,2,46],
    news:[0,1,2,3,4,5], heat:[0.6,1.1,0.5,1.5,0.9,0.7],
    idx:[['+0.21%','47,600.10'],['+0.55%','6,940.22'],['+0.72%','23,180.44']],
    sector:[['存储 · 原厂与模组','SNDK','+6.20%',true,58],['航空 · 客运','AAL','-1.90%',false,18]],
    factorScale:0.88 },
  { date:'2026-12-16', sentiment:55, note:'情绪回暖，主线逐渐清晰',
    attr:[0,41.2,8.3,1.1,49.4], counts:[0,42,8,1,50],
    news:[0,1,2,3,4,5], heat:[0.7,1.3,0.6,1.7,1.1,0.8],
    idx:[['+0.31%','47,750.80'],['+0.88%','6,955.60'],['+1.12%','23,310.88']],
    sector:[['存储 · 原厂与模组','SNDK','+9.40%',true,80],['航空 · 客运','AAL','-2.80%',false,25]],
    factorScale:0.94 },
  { date:'2026-12-17', sentiment:62, note:'复盘演示数据 · 热点驱动主导',
    attr:[0,44.55,7.27,0,48.18], counts:[0,49,8,0,53],
    news:[0,1,2,3,4,5], heat:[0.9,1.4,0.6,1.8,1.2,0.8],
    idx:[['+0.43%','47,916.42'],['+1.17%','6,974.08'],['+1.48%','23,448.50']],
    sector:[['存储 · 原厂与模组','SNDK','+11.87%',true,100],['航空 · 客运','AAL','-3.77%',false,32]],
    factorScale:1 },
];

async function seedDay(ds: DataSource, d: typeof DAYS[number]) {
  const exists = await ds.getRepository(TradeDay).findOne({ where: { date: d.date } });
  if (exists) return false;

  const day = await ds.getRepository(TradeDay).save({ date:d.date, sentimentScore:d.sentiment, note:d.note });
  const did = day.id;

  await ds.getRepository(Attribution).save(d.attr.map((pct, i) => ({
    tradeDayId:did, bucket:['海外映射','热点驱动','连板','独立','活跃子'][i],
    pct, count:d.counts[i], sort:i+1, color:['muted','green','amber','muted','blue'][i],
  })) as any);

  for (let i = 0; i < TOPICS_BASE.length; i++) {
    const t = TOPICS_BASE[i];
    const topic = await ds.getRepository(Topic).save({
      tradeDayId:did, name:t.name, stockCount:t.stockCount, chain:t.chain,
      tag1:t.tag1, tag2:t.tag2, sort:i+1,
    });
    await ds.getRepository(TopicTimeline).save(t.timelines.map(x => ({
      ...x, topicId:topic.id, strength:Math.round(x.strength * d.sentiment / 62),
    })) as any);
  }

  await ds.getRepository(NewsItem).save(NEWS_BASE.map((n, i) => ({
    ...n, tradeDayId:did, heat:d.heat[i % d.heat.length], sort:i+1,
  })) as any);

  await ds.getRepository(OverseasIndex).save([
    { name:'道指', pct:d.idx[0][0], value:d.idx[0][1], width:32, sort:1 },
    { name:'标普500', pct:d.idx[1][0], value:d.idx[1][1], width:70, sort:2 },
    { name:'纳斯达克', pct:d.idx[2][0], value:d.idx[2][1], width:100, sort:3 },
  ].map(x=>({ ...x, tradeDayId:did })) as any);

  await ds.getRepository(Sector).save(d.sector.map((s, i) => ({
    name:s[0] as string, code:s[1] as string, pct:s[2] as string,
    up:s[3] as boolean, width:s[4] as number, tradeDayId:did, sort:i+1,
  })) as any);

  await ds.getRepository(RiskItem).save([
    { level:'高', title:'ST 风险提示 · 2 只', detail:'连续两年亏损，触发退市风险警示', color:'red', sort:1 },
    { level:'中', title:'监管问询 · 5 只', detail:'收到交易所问询函，需关注回复进度', color:'amber', sort:2 },
    { level:'低', title:'股东减持 · 11 只', detail:'计划减持比例 1% 以内', color:'muted', sort:3 },
  ].map(x=>({ ...x, tradeDayId:did })) as any);

  await ds.getRepository(FactorRecord).save(FACTORS_BASE.map((f,i)=>({
    ...f, strength: Math.round(f.strength * (0.85 + d.sentiment / 400)), tradeDayId:did, sort:i+1,
  })) as any);
  return did;
}

export async function seed(ds: DataSource) {
  const agentRepo = ds.getRepository(Agent);
  if (await agentRepo.count() === 0) {
    await agentRepo.save(AGENTS.map((a,i)=>({
      code:a.code, name:a.name, groupName:a.group, enabled:true, sort:i,
      icon:a.icon, title:a.title, desc:a.desc, view:a.view,
    })) as any);
    console.log('[seed] Agent 注册表写入完成');
  }

  let added = 0;
  for (const d of DAYS) added += (await seedDay(ds, d)) ? 1 : 0;
  console.log(`[seed] 交易日数据就绪，本次新增 ${added} 天，共 ${DAYS.length} 天`);
}
