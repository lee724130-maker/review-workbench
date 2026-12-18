import React, { useEffect, useState, useRef } from 'react';
import { HashRouter, useNavigate, useLocation } from 'react-router-dom';
import { api, saveSession } from './api';
import Overview from './pages/Overview';
import Themes from './pages/Themes';
import Timeline from './pages/Timeline';
import Attention from './pages/Attention';
import Overseas from './pages/Overseas';
import Sentiment from './pages/Sentiment';
import Premarket from './pages/Premarket';
import Source from './pages/Source';
import Simple from './pages/Simple';
import { message, Modal } from 'antd';

const ICON_COLORS = ['#d5343c', '#2f9fd0', '#c8871a', '#7b61c9', '#12924a', '#d9752b', '#3a8f8f', '#6b7a90'];

const NAV = [
  { id: 'premarket', name: '盘前态势组', cnt: '3' },
  { id: 'overview', name: '复盘归因组', cnt: '7' },
  { id: 'factors', name: '因子挖掘组', cnt: '1' },
  { id: 'attention', name: '今日注意力', cnt: '', note: '追一条消息从首发到...' },
  { id: 'risk', name: '一键风险扫描', cnt: '', note: '跟踪仓全量，立案/监管' },
  { id: 'company', name: '上市公司调研', cnt: '', note: '穿透到环节：产品、客...' },
  { id: 'chain', name: '产业链挖掘', cnt: '', note: '上下游链条定位 全链...' },
];

const PAGE_NAMES: Record<string, string> = {
  premarket: '盘前态势组', overview: '复盘归因组', factors: '因子挖掘组',
  attention: '今日注意力', risk: '一键风险扫描', company: '上市公司调研',
  chain: '产业链挖掘', themes: '五档归因占比', timeline: '时序地位图',
  overseas: '海外观察员', sentiment: '今日情绪天气', source: '传播脉络', agents: 'agent 接入',
};

type ChromeProps = {
  collapsed: boolean; onToggleSidebar: () => void;
  onBack: () => void; onForward: () => void;
  onRefresh: () => void; refreshing: boolean;
  recording: boolean; recElapsed: number; onToggleRecord: () => void;
  onShare: () => void;
};

function Chrome(p: ChromeProps) {
  return <div className="chrome">
    <div className={`icon-btn ${p.collapsed ? 'on' : ''}`} title={p.collapsed ? '展开侧栏' : '收起侧栏'} onClick={p.onToggleSidebar}>
      <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4"><path d="M2 3h12M2 8h12M2 13h12" /></svg>
    </div>
    <div className="icon-btn" onClick={p.onBack} title="后退"><svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="M10 3L5 8l5 5" /></svg></div>
    <div className="icon-btn" onClick={p.onForward} title="前进"><svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="M6 3l5 5-5 5" /></svg></div>
    <div className="url"><span className="lock" /><span>用workbuddy做了一个复盘工作台</span></div>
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
  const current = loc.pathname.replace('/', '') || 'overview';
  const [agents, setAgents] = useState<any[]>([]);
  const [collapsed, setCollapsed] = useState(false);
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
  useEffect(() => { loadAgents(); }, []);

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
    if (id === current) return;
    recordEvent('访问', PAGE_NAMES[id] || id);
    nav('/' + id);
  };

  const toggleSidebar = () => {
    setCollapsed(c => !c);
    recordEvent('操作', '切换侧栏');
  };

  const onBack = () => {
    if (idx <= 0) return message.info('已经是第一页');
    recordEvent('导航', '后退'); nav(-1);
  };
  const onForward = () => {
    recordEvent('导航', '前进'); nav(1);
  };
  const onRefresh = () => {
    setRefreshing(true);
    recordEvent('操作', '刷新页面');
    loadAgents();
    setRefreshKey(k => k + 1);
    setTimeout(() => { setRefreshing(false); message.success('当前页数据已刷新'); }, 600);
  };

  const onToggleRecord = async () => {
    if (!recording) {
      setRecStart(new Date().toISOString()); setRecElapsed(0); recEvents.current = [];
      recordingRef.current = true; setRecording(true);
      message.info('开始录制本次复盘会话，页面访问与操作将被记录');
      return;
    }
    recordingRef.current = false; setRecording(false);
    const finishedAt = new Date().toISOString();
    const events = [...recEvents.current];
    try {
      const res: any = await saveSession({ startedAt: recStart, finishedAt, events });
      setResultModal({
        title: '复盘会话已归档',
        lines: [
          `会话编号：#${res.sessionId}`,
          `本次时长：${res.durationSec} 秒`,
          `记录事件：${events.length} 条（页面访问 / 导航 / 刷新 / 侧栏操作）`,
          events.length ? `轨迹：${events.slice(0, 8).map(e => `${e.t} ${e.action}「${e.page}」`).join('；')}` : '轨迹：本次未产生页面操作',
          '已写入后端账本 ledger_runs（status=session），可回看。',
        ],
      });
    } catch (e: any) {
      setResultModal({ title: '复盘会话结束（未保存）', lines: [`本次时长：${Math.round((new Date(finishedAt).getTime() - new Date(recStart).getTime()) / 1000)} 秒`, `记录事件：${events.length} 条`, '后端未连接，会话未写入账本。'] });
    }
  };

  const onShare = async () => {
    const url = window.location.href;
    try {
      await navigator.clipboard.writeText(url);
      message.success('当前页链接已复制到剪贴板');
    } catch {
      Modal.info({ title: '复制分享链接', content: url, okText: '知道了' });
    }
    recordEvent('操作', '分享链接');
  };

  let page: React.ReactNode;
  switch (current) {
    case 'overview': page = <Overview agents={agents} go={go} />; break;
    case 'themes': page = <Themes />; break;
    case 'timeline': page = <Timeline />; break;
    case 'attention': page = <Attention />; break;
    case 'overseas': page = <Overseas />; break;
    case 'sentiment': page = <Sentiment />; break;
    case 'source': page = <Source />; break;
    case 'agents': page = <Simple kind="agents" agents={agents} go={go} />; break;
    case 'premarket': page = <Premarket go={go} />; break;
    case 'factors': page = <Simple kind="factors" go={go} />; break;
    case 'risk': page = <Simple kind="risk" />; break;
    case 'company': page = <Simple kind="company" />; break;
    case 'chain': page = <Simple kind="chain" />; break;
    default: page = <Overview agents={agents} go={go} />;
  }

  return <div className="app-shell">
    <div className="device">
      <Chrome
        collapsed={collapsed} onToggleSidebar={toggleSidebar}
        onBack={onBack} onForward={onForward}
        onRefresh={onRefresh} refreshing={refreshing}
        recording={recording} recElapsed={recElapsed} onToggleRecord={onToggleRecord}
        onShare={onShare}
      />
      <div className="app-body">
        <aside className={`sidebar ${collapsed ? 'collapsed' : ''}`}>
          <div className="brand">
            <div className="logo">✳</div>
            <div className="who">红章鱼阿法</div>
            <div className="sub">afa 因子复盘工作台</div>
          </div>
          <nav className="nav">
            {NAV.map((n, i) => <div key={n.id} className={`nav-item ${current === n.id ? 'active' : ''}`} onClick={() => go(n.id)}>
              <span className="ni" style={{ background: ICON_COLORS[i % 8] }}>{n.name[0]}</span>
              <span className="txt">{n.name}{n.note && <div style={{ fontSize: 10, color: 'var(--muted)' }}>{n.note}</div>}</span>
              <span className="cnt">{n.cnt}</span>
            </div>)}
            <div className="nav-sep" />
            <div className="nav-hint">复盘账本 · 每日 12:17 自动归档<br />规律是攒出来的，不是灵感</div>
          </nav>
          <div className="agent-entry" onClick={() => go('agents')}><span style={{ display: 'inline-block', width: 7, height: 7, borderRadius: '50%', background: 'var(--green)', marginRight: 6 }} />agent 接入</div>
        </aside>
        <main className="stage" style={{ flex: 1, overflowY: 'auto', padding: '26px 34px 40px' }}><div key={refreshKey}>{page}</div></main>
      </div>
    </div>
    <Modal open={!!resultModal} title={resultModal?.title} onOk={() => setResultModal(null)} okText="知道了" footer={null} onCancel={() => setResultModal(null)}>
      {resultModal?.lines.map((l, i) => <p key={i} style={{ margin: '6px 0', lineHeight: 1.7, fontSize: 12 }}>{l}</p>)}
    </Modal>
  </div>;
}

export default function App() {
  return <HashRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}><Shell /></HashRouter>;
}
