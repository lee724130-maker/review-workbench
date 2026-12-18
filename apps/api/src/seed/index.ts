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
  { code:'sentiment', name:'今日情绪天气数据', group:'复盘归因组', icon:'温', color:5, title:'今日情绪天气数据', desc:'早盘与全天两级测温，市场情绪冷热先给你一个数。', view:'attention' },
  { code:'factor', name:'因子复盘工作台', group:'复盘归因组', icon:'盘', color:6, title:'因子复盘工作台', desc:'因子复盘成品入口。当日因子与簇库逐日对齐，afa—规律是攒出来的，不是灵感。', view:'timeline' },
];

const ATTRIBUTIONS = [
  { bucket:'海外映射', pct:0, count:0, sort:1, color:'muted' },
  { bucket:'热点驱动', pct:44.55, count:49, sort:2, color:'green' },
  { bucket:'连板', pct:7.27, count:8, sort:3, color:'amber' },
  { bucket:'独立', pct:0, count:0, sort:4, color:'muted' },
  { bucket:'活跃子', pct:48.18, count:53, sort:5, color:'blue' },
];

const TOPICS = [
  { name:'人形机器人', stockCount:18, tag1:'18 只', tag2:'尚志电子', chain:'FORCE 原动力大会 → T链减速器 → 灵巧手', sort:1,
    timelines:[{timePoint:'09:35',position:12,strength:60,kind:'首板'},{timePoint:'10:40',position:22,strength:74,kind:'补位'},{timePoint:'14:00',position:34,strength:82,kind:'收板'}] },
  { name:'网络安全', stockCount:8, tag1:'8 只', tag2:'二大三', chain:'Gemini Titanium 模型 → 漏洞发现 → 合作伙伴', sort:2,
    timelines:[{timePoint:'09:55',position:15,strength:55,kind:'首板'},{timePoint:'11:20',position:20,strength:70,kind:'主因'}] },
  { name:'锶傲AI', stockCount:8, tag1:'8 只', tag2:'国光电气', chain:'物理 AI pi1 → 动作进预制训练', sort:3,
    timelines:[{timePoint:'09:40',position:18,strength:66,kind:'首板'},{timePoint:'13:50',position:30,strength:78,kind:'收板'}] },
  { name:'CPO算力硬件', stockCount:8, tag1:'8 只', tag2:'汇源通信', chain:'BEST 馈线公示 → CPO 光模块', sort:4,
    timelines:[{timePoint:'10:05',position:14,strength:58,kind:'直连'},{timePoint:'13:05',position:28,strength:72,kind:'补位'}] },
];

const NEWS = [
  { title:'Meta发布MuseVideo2与MuseImage2', content:'最长30秒带声视频、720p，视频每秒0.08美元，图像每张0.01美元', source:'Meta', heat:0.9, sort:1 },
  { title:'可控核聚变BEST馈线公示与CFEDR评审', content:'BEST馈线7套引线罐总价1344.5万元，CFEDR评审参数Q15到30', source:'产业链', heat:1.4, sort:2 },
  { title:'物理AI模型pi1发布与FORCE大会', content:'afaafa39秒到接近7分钟，动作直接进预制训练', source:'FORCE', heat:0.6, sort:3 },
  { title:'油价跳涨与霍尔木兹油轮遇袭', content:'原油库存减210万桶、四艘油轮起火，布伦特收86.45美元涨3.81%', source:'财联社', heat:1.8, sort:4 },
  { title:'NAND长协锁定与存储链暴涨', content:'长协锁住2027-2028产能过半，闪迪8客户最低合同收入939亿美元', source:'产业链', heat:1.2, sort:5 },
  { title:'GeminiTitanium网络安全模型', content:'Chrome测试漏洞发现量5倍、含140个新漏洞，只给合作伙伴用', source:'Google', heat:0.8, sort:6 },
];

const INDICES = [
  { name:'道指', pct:'+0.43%', value:'47,916.42', width:32, sort:1 },
  { name:'标普500', pct:'+1.17%', value:'6,974.08', width:70, sort:2 },
  { name:'纳斯达克', pct:'+1.48%', value:'23,448.50', width:100, sort:3 },
];

const SECTORS = [
  { name:'存储 · 原厂与模组', code:'SNDK', pct:'+11.87%', up:true, width:100, sort:1 },
  { name:'航空 · 客运', code:'AAL', pct:'-3.77%', up:false, width:32, sort:2 },
];

const RISKS = [
  { level:'高', title:'ST 风险提示 · 2 只', detail:'连续两年亏损，触发退市风险警示', color:'red', sort:1 },
  { level:'中', title:'监管问询 · 5 只', detail:'收到交易所问询函，需关注回复进度', color:'amber', sort:2 },
  { level:'低', title:'股东减持 · 11 只', detail:'计划减持比例 1% 以内', color:'muted', sort:3 },
];

const FACTORS = [
  { factor:'人形机器人', behavior:'热点驱动 · 全身位', strength:82, lastTime:'10:30', sort:1 },
  { factor:'网络安全', behavior:'消息在前 · 共因', strength:74, lastTime:'09:55', sort:2 },
  { factor:'锶傲AI', behavior:'连板藤 · 补位', strength:61, lastTime:'09:40', sort:3 },
  { factor:'CPO算力硬件', behavior:'海外映射 · 直连', strength:55, lastTime:'13:05', sort:4 },
  { factor:'锂矿', behavior:'活跃子 · 脉冲', strength:38, lastTime:'13:05', sort:5 },
];

export async function seed(ds: DataSource) {
  const count = await ds.getRepository(TradeDay).count();
  if (count > 0) { console.log('[seed] 数据已存在，跳过'); return; }

  const day = await ds.getRepository(TradeDay).save({ date:'2026-12-17', sentimentScore:62, note:'复盘演示数据' });
  const did = day.id;

  await ds.getRepository(Agent).save(AGENTS.map((a,i)=>({
    code:a.code, name:a.name, groupName:a.group, enabled:true, sort:i,
    icon:a.icon, title:a.title, desc:a.desc, view:a.view,
  })) as any);

  await ds.getRepository(Attribution).save(ATTRIBUTIONS.map(a=>({ ...a, tradeDayId:did })) as any);

  for (const t of TOPICS) {
    const topic = await ds.getRepository(Topic).save({
      tradeDayId:did, name:t.name, stockCount:t.stockCount, chain:t.chain,
      tag1:t.tag1, tag2:t.tag2, sort:t.sort,
    });
    await ds.getRepository(TopicTimeline).save(t.timelines.map(x=>({ ...x, topicId:topic.id })) as any);
  }

  await ds.getRepository(NewsItem).save(NEWS.map(n=>({ ...n, tradeDayId:did })) as any);
  await ds.getRepository(OverseasIndex).save(INDICES.map(x=>({ ...x, tradeDayId:did })) as any);
  await ds.getRepository(Sector).save(SECTORS.map(x=>({ ...x, tradeDayId:did })) as any);
  await ds.getRepository(RiskItem).save(RISKS.map(x=>({ ...x, tradeDayId:did })) as any);
  await ds.getRepository(FactorRecord).save(FACTORS.map(x=>({ ...x, tradeDayId:did })) as any);

  console.log('[seed] 种子数据写入完成');
}
