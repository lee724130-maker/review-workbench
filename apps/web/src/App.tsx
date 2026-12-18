import React, { useEffect, useState } from 'react';
import { HashRouter, useNavigate, useLocation } from 'react-router-dom';
import { api } from './api';
import Overview from './pages/Overview';
import Themes from './pages/Themes';
import Timeline from './pages/Timeline';
import Attention from './pages/Attention';
import Overseas from './pages/Overseas';
import Sentiment from './pages/Sentiment';
import Premarket from './pages/Premarket';
import Source from './pages/Source';
import Simple from './pages/Simple';
import { message } from 'antd';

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

function Chrome() {
  return <div className="chrome">
    <div className="icon-btn" title="侧栏" onClick={() => message.info('工作台导航已固定')}>
      <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4"><path d="M2 3h12M2 8h12M2 13h12" /></svg>
    </div>
    <div className="icon-btn" onClick={() => message.info('后退')} title="后退"><svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="M10 3L5 8l5 5" /></svg></div>
    <div className="icon-btn" onClick={() => message.info('前进')} title="前进"><svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="M6 3l5 5-5 5" /></svg></div>
    <div className="url"><span className="lock" /><span>用workbuddy做了一个复盘工作台</span></div>
    <div className="icon-btn" onClick={() => message.info('页面已刷新')} title="刷新"><svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4"><path d="M13 6A5.5 5.5 0 1 0 13.4 10" /><path d="M13 2v4h-4" /></svg></div>
    <div style={{ display: 'flex', gap: 10 }}>
      <span className="rec"><i />录制中</span>
      <div className="icon-btn" title="分享" onClick={() => message.success('分享链接已复制')}><svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4"><path d="M8 10V2M5 5l3-3 3 3M3 9v4h10V9" /></svg></div>
    </div>
  </div>;
}

function Shell() {
  const nav = useNavigate();
  const loc = useLocation();
  const current = loc.pathname.replace('/', '') || 'overview';
  const [agents, setAgents] = useState<any[]>([]);

  useEffect(() => {
    api('/agents').then(setAgents).catch(e => message.error('后端连接失败：' + e.message));
  }, []);

  const go = (id: string) => nav('/' + id);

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
      <Chrome />
      <div className="app-body">
        <aside className="sidebar">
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
        <main className="stage" style={{ flex: 1, overflowY: 'auto', padding: '26px 34px 40px' }}>{page}</main>
      </div>
    </div>
  </div>;
}

export default function App() {
  return <HashRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}><Shell /></HashRouter>;
}
