import React, { useEffect, useRef, useState } from 'react';
import { api } from '../api';

type Item = { label: string; kind: string; route: string };

const PAGES: Item[] = [
  { label: '盘前态势组', kind: '页面', route: 'premarket' },
  { label: '复盘归因组', kind: '页面', route: 'overview' },
  { label: '因子挖掘组', kind: '页面', route: 'factors' },
  { label: '今日注意力', kind: '页面', route: 'attention' },
  { label: '一键风险扫描', kind: '页面', route: 'risk' },
  { label: '上市公司调研', kind: '页面', route: 'company' },
  { label: '产业链挖掘', kind: '页面', route: 'chain' },
  { label: '五档归因占比', kind: '页面', route: 'themes' },
  { label: '时序地位图', kind: '页面', route: 'timeline' },
  { label: '海外观察员', kind: '页面', route: 'overseas' },
  { label: '今日情绪天气', kind: '页面', route: 'sentiment' },
  { label: '传播脉络', kind: '页面', route: 'source' },
  { label: '复盘账本', kind: '页面', route: 'ledger' },
  { label: 'agent 接入', kind: '页面', route: 'agents' },
];

export default function SearchBox({ onGo }: { onGo: (route: string) => void }) {
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<Item[]>([]);
  const boxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    Promise.all([
      api('/agents').catch(() => []),
      api('/topics').catch(() => []),
      api('/attention').catch(() => []),
    ]).then(([agents, topics, news]: any[]) => {
      const list: Item[] = [
        ...PAGES,
        ...agents.map(a => ({ label: a.title || a.name, kind: 'Agent', route: a.view || 'agents' })),
        ...topics.map(t => ({ label: t.name, kind: '题材', route: 'themes' })),
        ...news.map(n => ({ label: n.title, kind: '资讯', route: 'attention' })),
      ];
      setItems(list);
    });
  }, []);

  useEffect(() => {
    const h = (e: MouseEvent) => { if (boxRef.current && !boxRef.current.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('mousedown', h);
    return () => document.removeEventListener('mousedown', h);
  }, []);

  const results = q.trim()
    ? items.filter(i => i.label.toLowerCase().includes(q.trim().toLowerCase())).slice(0, 10)
    : [];

  const pick = (r: Item) => { onGo(r.route); setQ(''); setOpen(false); };

  return <div className="searchbox" ref={boxRef}>
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4"><circle cx="7" cy="7" r="4.5" /><path d="M10.5 10.5L14 14" /></svg>
    <input value={q} onChange={e => { setQ(e.target.value); setOpen(true); }} onFocus={() => setOpen(true)}
      placeholder="搜索题材 / 资讯 / Agent / 页面" />
    {open && q.trim() && <div className="search-results">
      {results.length === 0 && <div className="search-empty">无匹配结果</div>}
      {results.map((r, i) => <div key={i} className="search-item" onClick={() => pick(r)}>
        <span className="search-kind">{r.kind}</span>
        <span>{r.label}</span>
      </div>)}
    </div>}
  </div>;
}
