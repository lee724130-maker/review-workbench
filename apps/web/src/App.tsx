import React, { useEffect, useState, useRef } from 'react';
import { HashRouter, useNavigate, useLocation } from 'react-router-dom';
import { api, saveSession, setApiDate, getApiDate } from './api';
import Overview from './pages/Overview';
import Themes from './pages/Themes';
import Timeline from './pages/Timeline';
import Attention from './pages/Attention';
import Overseas from './pages/Overseas';
import Sentiment from './pages/Sentiment';
import Premarket from './pages/Premarket';
import Source from './pages/Source';
import Ledger from './pages/Ledger';
import Intelligence from './pages/Intelligence';
import Mining from './pages/Mining';
import Quality from './pages/Quality';
import Report from './pages/Report';
import Signals from './pages/Signals';
import Chat from './pages/Chat';
import QuotaBanner from './components/QuotaBanner';
import Simple from './pages/Simple';
import SearchBox from './components/SearchBox';
import { SITE_URL, SITE_HOST } from './config';
import { message, Modal, ConfigProvider } from 'antd';

const ICON_COLORS = ['#c62f36', '#1b6fa8', '#a3640c', '#6a4fc0', '#0b7a3d', '#b5521a', '#247878', '#566274'];

// icon：侧栏收起时只显示的单字图标（每个页面唯一，避免「数」「复」重复）
// group：侧栏分组标题，仅在分组首项出现
const NAV = [
  { id: 'chat', name: 'AI 对话', icon: '✦', cnt: '', note: '引用资讯与页面问答', group: '智能' },
  { id: 'intelligence', name: '情报工作台', icon: '情', cnt: '', note: '实时资讯 · 命中提醒' },
  { id: 'mining', name: '资讯深挖', icon: '挖', cnt: '', note: '热度 · 因子 · 事件链' },
  { id: 'quality', name: '数据质量', icon: '质', cnt: '', note: '去重 · 源健康 · 三态' },
  { id: 'report', name: '数字溯源研报', icon: '研', cnt: '', note: '每个数字可溯源' },
  { id: 'signals', name: '自定义信号', icon: '信', cnt: '', note: '规则配置 · 命中验证' },
  { id: 'premarket', name: '盘前态势组', icon: '盘', cnt: '3', note: '海外 · 情绪 · 注意力', group: '复盘' },
  { id: 'overview', name: '复盘归因组', icon: '归', cnt: '7', note: '四链七链交叉归因' },
  { id: 'factors', name: '因子挖掘组', icon: '因', cnt: '1', note: '因子突变与结构挖掘' },
  { id: 'attention', name: '今日注意力', icon: '注', cnt: '', note: '市场状态八宫格' },
  { id: 'risk', name: '一键风险扫描', icon: '险', cnt: '', note: '立案 · 监管 · 负面信号' },
  { id: 'company', name: '上市公司调研', icon: '司', cnt: '', note: '产品 · 客户 · 产能' },
  { id: 'chain', name: '产业链挖掘', icon: '链', cnt: '', note: '上下游 · 全链条定位' },
  { id: 'ledger', name: '复盘账本', icon: '账', cnt: '', note: '逐日归档，可回看的账', group: '归档' },
];

const PAGE_NAMES: Record<string, string> = {
  intelligence: '情报工作台', mining: '资讯深挖', quality: '数据质量', report: '数字溯源研报', signals: '自定义信号', chat: 'AI 对话', premarket: '盘前态势组', overview: '复盘归因组', factors: '因子挖掘组',
  attention: '今日注意力', risk: '一键风险扫描', company: '上市公司调研',
  chain: '产业链挖掘', ledger: '复盘账本', themes: '五档归因占比', timeline: '时序地位图',
  overseas: '海外观察员', sentiment: '今日情绪天气', source: '传播脉络', agents: 'agent 接入',
};

// 二级页面归属到侧栏的父级入口，保持侧栏高亮不丢失方向感
const NAV_PARENT: Record<string, string> = {
  themes: 'overview', source: 'overview', overseas: 'premarket', sentiment: 'premarket', timeline: 'factors',
};

// 全站统一的 Ant Design 主题：品牌红为主色、统一圆角与字号，避免默认蓝色与品牌色冲突
const ANT_THEME = {
  token: {
    colorPrimary: '#d5343c',
    colorInfo: '#2f6fd0',
    colorSuccess: '#0b7a3d',
    colorWarning: '#a3640c',
    colorError: '#d5343c',
    colorText: '#1f2430',
    colorTextSecondary: '#5b6478',
    colorBorder: '#e2e5ec',
    colorBorderSecondary: '#eef0f4',
    borderRadius: 8,
    controlHeight: 32,
    fontSize: 13,
    fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif',
    boxShadowSecondary: '0 10px 30px rgba(24,32,52,.12)',
  },
  components: {
    Button: { primaryShadow: 'none', defaultShadow: 'none', fontWeight: 500 },
    Tabs: { inkBarColor: '#d5343c', itemSelectedColor: '#1f2430', itemHoverColor: '#d5343c', horizontalItemGutter: 26, horizontalMargin: '0 0 16px 0' },
    Modal: { borderRadiusLG: 16, titleFontSize: 15 },
    Switch: { colorPrimary: '#d5343c', colorPrimaryHover: '#c02a32' },
    Tag: { borderRadiusSM: 5 },
    Select: { optionSelectedBg: '#fdeeee' },
    Message: { contentBg: '#fff' },
  },
};

type ChromeProps = {
  collapsed: boolean; onToggleSidebar: () => void;
  onBack: () => void; onForward: () => void;
  onRefresh: () => void; refreshing: boolean;
  recording: boolean; recElapsed: number; onToggleRecord: () => void;
  onShare: () => void; onGo: (r: string) => void;
  days: any[]; selectedDate: string; onSelectDate: (d: string) => void;
};

function Chrome(p: ChromeProps) {
  return <div className="chrome">
    <div className={`icon-btn ${p.collapsed ? 'on' : ''}`} title={p.collapsed ? '展开侧栏' : '收起侧栏'} onClick={p.onToggleSidebar}>
      <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4"><path d="M2 3h12M2 8h12M2 13h12" /></svg>
    </div>
    <div className="icon-btn" onClick={p.onBack} title="后退"><svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="M10 3L5 8l5 5" /></svg></div>
    <div className="icon-btn" onClick={p.onForward} title="前进"><svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="M6 3l5 5-5 5" /></svg></div>
    <a className="url" href={SITE_URL + window.location.hash} target="_blank" rel="noopener noreferrer" title="打开工作台站点">
      <span className="lock" /><span>{SITE_HOST}</span>
    </a>
    <SearchBox onGo={p.onGo} />
    <select className="date-select" value={p.selectedDate} onChange={e => p.onSelectDate(e.target.value)} title="切换复盘交易日">
      {p.days.map(d => <option key={d.id} value={d.date}>{d.date}</option>)}
    </select>
    <div className={`icon-btn ${p.refreshing ? 'spin' : ''}`} onClick={p.onRefresh} title="刷新当前页数据">
      <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4"><path d="M13 6A5.5 5.5 0 1 0 13.4 10" /><path d="M13 2v4h-4" /></svg>
    </div>
    <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
      <span className={`rec ${p.recording ? 'live' : ''}`} onClick={p.onToggleRecord} title="录制/停止复盘会话">
        <i />{p.recording ? `录制中 ${String(Math.floor(p.recElapsed / 60)).padStart(2, '0')}:${String(p.recElapsed % 60).padStart(2, '0')}` : '录制'}
      </span>
      <div className="icon-btn" title="复制当前页链接" onClick={p.onShare}><svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4"><path d="M8 10V2M5 5l3-3 3 3M3 9v4h10V9" /></svg></div>
    </div>
  </div>;
}

function Shell() {
  const nav = useNavigate();
  const loc = useLocation();
  const current = loc.pathname.replace('/', '') || 'chat';
  const activeNav = NAV_PARENT[current] || current;
  const [agents, setAgents] = useState<any[]>([]);
  const [days, setDays] = useState<any[]>([]);
  const [sourceCount, setSourceCount] = useState<number>(0);
  const [selectedDate, setSelectedDate] = useState('');
  const [collapsed, setCollapsed] = useState(() => typeof window !== 'undefined' && window.innerWidth <= 900);
  const [refreshing, setRefreshing] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);
  const [recording, setRecording] = useState(false);
  const [recElapsed, setRecElapsed] = useState(0);
  const [recStart, setRecStart] = useState('');
  const recEvents = useRef<any[]>([]);
  const recordingRef = useRef(false);
  const [resultModal, setResultModal] = useState<null | { title: string; lines: string[] }>(null);
  const idx = (window.history.state && window.history.state.idx) || 0;

  const loadAgents = () => api('/agents').then(setAgents).catch(e => message.error('后端连接失败：' + e.message));
  useEffect(() => {
    loadAgents();
    api('/intel/sources').then((list: any[]) => setSourceCount(Array.isArray(list) ? list.length : 0)).catch(() => {});
    api('/days').then((ds: any[]) => {
      setDays(ds);
      if (ds.length) { setSelectedDate(ds[0].date); setApiDate(ds[0].date); }
    }).catch(() => {});
  }, []);

  // 窄屏（≤900px）自动收起侧栏为图标条，避免移动端侧栏占满屏幕
  useEffect(() => {
    const mq = window.matchMedia('(max-width: 900px)');
    const apply = () => { if (mq.matches) setCollapsed(true); };
    apply();
    mq.addEventListener?.('change', apply);
    return () => mq.removeEventListener?.('change', apply);
  }, []);

  // 全站点击水波纹（纯视觉反馈，尊重 prefers-reduced-motion）
  useEffect(() => {
    const onDown = (e: PointerEvent) => {
      if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
      const target = e.target as HTMLElement | null;
      const el = target?.closest?.('button, .btn, .chip, .quota-btn, .chat-sug, .chat-tool, .nav-item, .agent-card, .module-card, .mcell') as HTMLElement | null;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const d = Math.max(rect.width, rect.height) * 2.2;
      const ink = document.createElement('span');
      ink.className = 'ripple-ink';
      ink.style.width = ink.style.height = `${d}px`;
      ink.style.left = `${e.clientX - rect.left - d / 2}px`;
      ink.style.top = `${e.clientY - rect.top - d / 2}px`;
      el.appendChild(ink);
      ink.addEventListener('animationend', () => ink.remove(), { once: true });
      setTimeout(() => ink.remove(), 900);
    };
    document.addEventListener('pointerdown', onDown);
    return () => document.removeEventListener('pointerdown', onDown);
  }, []);

  useEffect(() => {
    if (!recording) return;
    const t = setInterval(() => setRecElapsed(Math.floor((Date.now() - new Date(recStart).getTime()) / 1000)), 1000);
    return () => clearInterval(t);
  }, [recording, recStart]);

  const recordEvent = (action: string, page: string) => {
    if (!recordingRef.current) return;
    recEvents.current.push({ t: new Date().toLocaleTimeString('zh-CN', { hour12: false }), action, page });
  };

  const go = (id: string) => {
    // 支持 "mining?tab=risk" 形式，跳转后由目标页读取 query 定位标签
    const [path, query] = id.split('?');
    if (path === current && !query) return;
    recordEvent('访问', PAGE_NAMES[path] || path);
    nav('/' + id);
  };

  const onSelectDate = (d: string) => {
    setSelectedDate(d); setApiDate(d);
    recordEvent('操作', '切换交易日 ' + d);
    setRefreshKey(k => k + 1);
    message.success(`已切换到 ${d} 的复盘数据`);
  };

  const toggleSidebar = () => { setCollapsed(c => !c); recordEvent('操作', '切换侧栏'); };
  const onBack = () => { if (idx <= 0) return message.info('已经是第一页'); recordEvent('导航', '后退'); nav(-1); };
  const onForward = () => { recordEvent('导航', '前进'); nav(1); };
  const onRefresh = () => {
    setRefreshing(true); recordEvent('操作', '刷新页面'); loadAgents(); setRefreshKey(k => k + 1);
    setTimeout(() => { setRefreshing(false); message.success('当前页数据已刷新'); }, 600);
  };

  const onToggleRecord = async () => {
    if (!recording) {
      setRecStart(new Date().toISOString()); setRecElapsed(0); recEvents.current = [];
      recordingRef.current = true; setRecording(true);
      message.success('开始录制复盘会话'); return;
    }
    recordingRef.current = false; setRecording(false);
    const finished = new Date().toISOString();
    try {
      const res: any = await saveSession({ startedAt: recStart, finishedAt: finished, events: recEvents.current.slice() });
      setResultModal({ title: '复盘会话已归档', lines: [
        `账本编号：#${res.sessionId}`,
        `本次时长：${res.durationSec} 秒`,
        `操作事件：${recEvents.current.length} 条`,
        `交易日：${getApiDate() || '最新'}`,
        '可在左侧「复盘账本」中回看本次会话。',
      ]});
    } catch (e: any) { message.error('归档失败：' + e.message); }
  };

  const onShare = () => {
    const url = SITE_URL + window.location.hash;
    navigator.clipboard?.writeText(url)
      .then(() => message.success('当前页链接已复制：' + url))
      .catch(() => Modal.info({ title: '当前页链接', content: url }));
  };

  let page: React.ReactNode;
  switch (current) {
    case 'intelligence': page = <Intelligence go={go} />; break;
    case 'mining': page = <Mining go={go} />; break;
    case 'quality': page = <Quality />; break;
    case 'report': page = <Report go={go} />; break;
    case 'signals': page = <Signals />; break;
    case 'chat': page = <Chat />; break;
    case 'overview': page = <Overview agents={agents} go={go} />; break;
    case 'themes': page = <Themes />; break;
    case 'timeline': page = <Timeline />; break;
    case 'attention': page = <Attention go={go} />; break;
    case 'overseas': page = <Overseas />; break;
    case 'sentiment': page = <Sentiment />; break;
    case 'source': page = <Source />; break;
    case 'ledger': page = <Ledger refreshKey={refreshKey} />; break;
    case 'agents': page = <Simple kind="agents" agents={agents} go={go} />; break;
    case 'premarket': page = <Premarket go={go} />; break;
    case 'factors': page = <Simple kind="factors" go={go} />; break;
    case 'risk': page = <Simple kind="risk" go={go} />; break;
    case 'company': page = <Simple kind="company" />; break;
    case 'chain': page = <Simple kind="chain" />; break;
    default: page = <Chat />;
  }

  return <div className="app-shell">
    <div className="device">
      <Chrome
        collapsed={collapsed} onToggleSidebar={toggleSidebar}
        onBack={onBack} onForward={onForward}
        onRefresh={onRefresh} refreshing={refreshing}
        recording={recording} recElapsed={recElapsed} onToggleRecord={onToggleRecord}
        onShare={onShare} onGo={go}
        days={days} selectedDate={selectedDate} onSelectDate={onSelectDate}
      />
      <QuotaBanner />
      <div className="app-body">
        <aside className={`sidebar ${collapsed ? 'collapsed' : ''}`}>
          <div className="brand">
            <div className="logo" title={collapsed ? '展开侧栏' : '实时资讯工作台'} onClick={() => { if (collapsed) toggleSidebar(); }}>✳</div>
            <div className="brand-text">
              <div className="who">实时资讯工作台</div>
              <div className="sub">{sourceCount || 24} 个源 · 实时聚合与深挖</div>
            </div>
          </div>
          <nav className="nav">
            {NAV.map((n, i) => <React.Fragment key={n.id}>
              {n.group && <div className="nav-group-label">{n.group}</div>}
              <div title={n.name}
                className={`nav-item ${activeNav === n.id ? 'active' : ''}`}
                onClick={() => go(n.id)}>
                <span className="ni" style={{ background: ICON_COLORS[i % ICON_COLORS.length] }}>{n.icon}</span>
                <span className="txt">{n.name}{n.note && <div className="note">{n.note}</div>}</span>
                <span className="cnt">{n.cnt}</span>
              </div>
            </React.Fragment>)}
            <div className="nav-sep" />
            <div className="nav-hint">复盘账本 · 每日 12:17 自动归档<br />规律是攒出来的，不是灵感</div>
          </nav>
          <div className="agent-entry" onClick={() => go('agents')} title="agent 接入">
            <span className="led" /><span className="agent-txt">agent 接入</span>
          </div>
        </aside>
        <main className="stage"><div key={refreshKey} className="stage-inner">{page}</div></main>
      </div>
    </div>
    <Modal open={!!resultModal} title={resultModal?.title} onOk={() => setResultModal(null)} okText="知道了" footer={null} onCancel={() => setResultModal(null)}>
      {resultModal?.lines.map((l, i) => <p key={i} style={{ margin: '6px 0', lineHeight: 1.7, fontSize: 12 }}>{l}</p>)}
    </Modal>
  </div>;
}

export default function App() {
  return <ConfigProvider theme={ANT_THEME}>
    <HashRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}><Shell /></HashRouter>
  </ConfigProvider>;
}
