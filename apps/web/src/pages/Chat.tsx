import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { Modal, Input, Select, Checkbox, message } from 'antd';
import { api, chat, streamChat, ChatRef } from '../api';

type Citation = { ref: number; title: string; source?: string; url?: string; publishedAt?: string };
type Msg = {
  id?: number;
  role: 'user' | 'assistant';
  content: string;
  reasoning?: string;
  refs?: string[];
  citations?: Citation[];
  model?: string;
  latencyMs?: number;
  streaming?: boolean;
  aborted?: boolean;
  error?: string;
  startedAt?: number;
};

const SUGGESTIONS = [
  { text: '今天最热的题材是什么？帮我梳理核心驱动', ref: { type: 'page', page: 'mining', label: '题材热度榜' } as ChatRef },
  { text: '解读今日市场情绪与沪深300估值，给三段式要点', ref: { type: 'market', label: '市场状态八宫格' } as ChatRef },
  { text: '用表格整理近 24 小时的高风险资讯，并说明要跟踪什么', ref: { type: 'risk', label: '风险雷达' } as ChatRef },
  { text: '今天有哪些信号命中？它们共同指向什么主线？', ref: { type: 'signals', label: '自定义信号命中' } as ChatRef },
];

const PAGE_REF_LABEL: Record<string, string> = {
  attention: '今日注意力 · 市场状态八宫格',
  intelligence: '情报工作台 · 最新资讯',
  mining: '资讯深挖 · 热度与风险',
  signals: '自定义信号命中',
};

const IconPaperclip = () => (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <path d="M21.4 11.05l-9.19 9.19a6 6 0 01-8.49-8.49l9.2-9.19a4 4 0 015.66 5.66l-9.2 9.19a2 2 0 01-2.83-2.83l8.49-8.48" />
  </svg>
);
const IconArrowUp = () => (
  <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M12 19V5M5 12l7-7 7 7" />
  </svg>
);
const IconStop = () => <span className="chat-stop-ico" />;
const IconPlus = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M12 5v14M5 12h14" /></svg>
);
const IconTrash = () => (
  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
    <path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6M10 11v6M14 11v6" />
  </svg>
);
const IconCopy = () => (
  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
    <rect x="9" y="9" width="12" height="12" rx="2" /><path d="M5 15H4a2 2 0 01-2-2V4a2 2 0 012-2h9a2 2 0 012 2v1" />
  </svg>
);
const IconThink = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
    <path d="M12 3l1.9 4.6L18.5 9l-4.6 1.9L12 15.5l-1.9-4.6L5.5 9l4.6-1.4L12 3z" /><path d="M19 15l.9 2.1L22 18l-2.1.9L19 21l-.9-2.1L16 18l2.1-.9L19 15z" />
  </svg>
);

function linkifyCitations(content: string, citations?: Citation[]) {
  if (!citations || !citations.length) return content;
  const valid = new Set(citations.map(c => c.ref));
  return content.replace(/\[(\d+)\]/g, (m, n) => (valid.has(Number(n)) ? `[[${n}]](#cite-${n})` : m));
}

/** 思考过程折叠块：流式思考中默认展开，正文开始输出后自动收起，可手动展开 */
function ThinkBlock({ reasoning, streaming, latencyMs }: { reasoning: string; streaming?: boolean; latencyMs?: number }) {
  const [open, setOpen] = useState(true);
  const [touched, setTouched] = useState(false);
  const thinking = !!streaming && !latencyMs;
  const secs = latencyMs ? (latencyMs / 1000).toFixed(1) : null;
  return (
    <div className={`chat-think ${open ? 'open' : ''}`}>
      <button className="chat-think-head" onClick={() => { setTouched(true); setOpen(o => !o); }}>
        <span className="chat-think-ico"><IconThink /></span>
        <span className="chat-think-label">{thinking ? '正在深度思考…' : `已深度思考${secs ? `（用时 ${secs} 秒）` : ''}`}</span>
        <svg className="chat-think-chev" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M6 9l6 6 6-6" /></svg>
      </button>
      {open && <div className="chat-think-body">{reasoning || (thinking ? '模型正在推理…' : '（无思考过程）')}</div>}
      {!touched && !thinking && open && <AutoCollapse onCollapse={() => setOpen(false)} />}
    </div>
  );
}
function AutoCollapse({ onCollapse }: { onCollapse: () => void }) {
  useEffect(() => {
    const t = setTimeout(onCollapse, 1600);
    return () => clearTimeout(t);
  }, []);
  return null;
}

/** 参考资料折叠块：默认收起，展开后限高滚动，避免大量引用占满对话区 */
function CitationsBlock({ citations, onCite }: { citations: Citation[]; onCite: (c: Citation) => void }) {
  const [open, setOpen] = useState(false);
  return (
    <div className={`chat-cites ${open ? 'open' : ''}`}>
      <button className="chat-cites-head" onClick={() => setOpen(o => !o)}>
        <span className="chat-cites-ico">📎</span>
        <span>参考资料 · {citations.length} 条</span>
        <span className="chat-cites-hint">{open ? '收起' : '展开查看'}</span>
        <svg className="chat-cites-chev" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M6 9l6 6 6-6" /></svg>
      </button>
      {open && (
        <div className="chat-cites-list">
          {citations.map(c => (
            <span className="chat-cite-item" key={c.ref} onClick={() => onCite(c)} title={c.title}>
              <b>[{c.ref}]</b>{c.title}<em>{c.source || ''}</em>
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

function ChatMessage({ m, isLast, streaming, onCite }: { m: Msg; isLast: boolean; streaming: boolean; onCite: (c: Citation) => void }) {
  if (m.role === 'user') {
    return (
      <div className="chat-msg user">
        <div className="chat-msg-body">
          {!!m.refs?.length && <div className="chat-msg-refs">
            {m.refs.map((r, i) => <span className="chat-ref-tag" key={i}>📎 {r}</span>)}
          </div>}
          <div className="chat-bubble">{m.content}</div>
        </div>
      </div>
    );
  }
  const citeMap = new Map((m.citations || []).map(c => [c.ref, c]));
  const showCursor = !!m.streaming && !!m.content;
  const md = linkifyCitations(m.content, m.citations);
  const copy = () => {
    navigator.clipboard?.writeText(m.content).then(() => message.success('已复制回答')).catch(() => {});
  };
  return (
    <div className="chat-msg assistant">
      <div className="chat-avatar">✳</div>
      <div className="chat-msg-body">
        {!!m.reasoning && <ThinkBlock reasoning={m.reasoning} streaming={m.streaming} latencyMs={m.latencyMs} />}
        {!!m.content && (
          <div className="chat-md">
            <ReactMarkdown
              remarkPlugins={[remarkGfm]}
              components={{
                a: ({ href, children }: any) => {
                  if (href && href.startsWith('#cite-')) {
                    const n = Number(href.slice(6));
                    const c = citeMap.get(n);
                    return <sup className="ref-sup chat-cite" title={c?.title || '查看引用'} onClick={() => c && onCite(c)}>[{n}]</sup>;
                  }
                  return <a href={href} target="_blank" rel="noopener noreferrer">{children}</a>;
                },
                table: ({ children }: any) => <div className="md-table-wrap"><table>{children}</table></div>,
              }}
            >{md}</ReactMarkdown>
            {showCursor && <span className="chat-cursor" />}
          </div>
        )}
        {!!m.streaming && !m.content && !m.reasoning && <div className="chat-waiting"><span className="chat-dots"><i /><i /><i /></span>正在连接模型…</div>}
        {!!m.citations?.length && <CitationsBlock citations={m.citations} onCite={onCite} />}
        {m.error && <div className="chat-error">⚠ {m.error}</div>}
        {m.aborted && !m.error && <div className="chat-aborted">已停止生成</div>}
        {!m.streaming && !!m.content && (
          <div className="chat-actions">
            <button className="chat-act" onClick={copy}><IconCopy /> 复制</button>
            {m.model && <span className="chat-meta">{m.model}{m.latencyMs ? ` · ${(m.latencyMs / 1000).toFixed(1)}s` : ''}</span>}
          </div>
        )}
      </div>
    </div>
  );
}

export default function Chat() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [sessions, setSessions] = useState<any[]>([]);
  const [sessionId, setSessionId] = useState<number | null>(null);
  const [messages, setMessages] = useState<Msg[]>([]);
  const [input, setInput] = useState('');
  const [refs, setRefs] = useState<ChatRef[]>([]);
  const [streaming, setStreaming] = useState(false);
  const [refOpts, setRefOpts] = useState<any>({ topics: [], news: [], pages: [] });
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickerTab, setPickerTab] = useState<'news' | 'topic' | 'page'>('news');
  const [newsKw, setNewsKw] = useState('');
  const [reportTopic, setReportTopic] = useState<string>('');
  const abortRef = useRef<AbortController | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const taRef = useRef<HTMLTextAreaElement | null>(null);
  const initialSent = useRef(false);
  // 用户是否贴着底部：向上滚动后暂停自动跟随，流式生成时也能自由回看历史
  const stickBottom = useRef(true);
  const [showJump, setShowJump] = useState(false);
  const [modelName, setModelName] = useState('AI 模型');

  const refreshSessions = useCallback(() => {
    chat.sessions().then((list: any) => setSessions(Array.isArray(list) ? list : [])).catch(() => {});
  }, []);

  useEffect(() => {
    refreshSessions();
    api('/llm/status').then((s: any) => { if (s?.model) setModelName(s.model); }).catch(() => {});
    chat.refOptions().then((o: any) => {
      setRefOpts(o || { topics: [], news: [], pages: [] });
      setReportTopic(o?.topics?.[0]?.name || '');
    }).catch(() => {});
    return () => { abortRef.current?.abort(); };
  }, [refreshSessions]);

  const updateLast = (fn: (m: Msg) => Msg) => {
    setMessages(prev => {
      if (!prev.length) return prev;
      const next = prev.slice();
      next[next.length - 1] = fn(next[next.length - 1]);
      return next;
    });
  };

  const doSend = useCallback(async (rawContent: string, sendRefs: ChatRef[]) => {
    const content = rawContent.trim();
    if (!content || streaming) return;
    const startedAt = Date.now();
    setInput('');
    setRefs([]);
    stickBottom.current = true;
    setShowJump(false);
    setStreaming(true);
    setMessages(prev => ([
      ...prev,
      { role: 'user', content, refs: sendRefs.map(r => r.label || r.topic || r.page || '资料') },
      { role: 'assistant', content: '', reasoning: '', citations: [], streaming: true, startedAt },
    ]));
    const ac = new AbortController();
    abortRef.current = ac;
    let gotDone = false;
    try {
      await streamChat({ sessionId, content, refs: sendRefs }, {
        onMeta: (meta) => {
          if (meta?.sessionId) setSessionId(meta.sessionId);
          updateLast(m => ({
            ...m,
            citations: meta?.citations || [],
            refs: undefined,
          }));
          // 把后端解析出的引用标签回填到上一条用户消息
          if (meta?.refLabels?.length) {
            setMessages(prev => {
              const next = prev.slice();
              for (let i = next.length - 1; i >= 0; i--) {
                if (next[i].role === 'user') { next[i] = { ...next[i], refs: meta.refLabels }; break; }
              }
              return next;
            });
          }
        },
        onReasoning: (d) => updateLast(m => ({ ...m, reasoning: (m.reasoning || '') + d })),
        onContent: (d) => updateLast(m => ({ ...m, content: m.content + d })),
        onDone: (d) => {
          gotDone = true;
          updateLast(m => ({
            ...m,
            content: d.content || m.content,
            reasoning: d.reasoning || m.reasoning,
            citations: d.citations || m.citations,
            model: d.model, latencyMs: d.latencyMs,
            streaming: false, aborted: !!d.aborted,
          }));
        },
        onError: (msg) => {
          gotDone = true;
          updateLast(m => ({ ...m, streaming: false, error: msg }));
        },
      }, ac.signal);
      if (!gotDone) updateLast(m => ({ ...m, streaming: false }));
    } catch (e: any) {
      if (e?.name === 'AbortError') {
        updateLast(m => ({ ...m, streaming: false, aborted: true, latencyMs: Date.now() - startedAt }));
      } else {
        updateLast(m => ({ ...m, streaming: false, error: String(e?.message || e) }));
      }
    } finally {
      setStreaming(false);
      abortRef.current = null;
      refreshSessions();
      // 立即刷新额度提醒条（只读本地状态，不调用模型）
      window.dispatchEvent(new Event('llm-status-refresh'));
    }
  }, [sessionId, streaming, refreshSessions]);

  const send = () => { if (input.trim() && !streaming) doSend(input, refs); };
  const stop = () => { abortRef.current?.abort(); };

  const newChat = () => {
    abortRef.current?.abort();
    setSessionId(null); setMessages([]); setInput(''); setRefs([]); setStreaming(false);
    if (searchParams.get('q') || searchParams.get('ref')) setSearchParams({});
    taRef.current?.focus();
  };

  const openSession = async (id: number) => {
    if (streaming) return;
    try {
      const s: any = await chat.session(id);
      setSessionId(s.id);
      setMessages((s.messages || []).map((m: any) => ({
        id: m.id, role: m.role, content: m.content, reasoning: m.reasoning || '',
        refs: m.role === 'user' ? (m.refs || []) : undefined,
        citations: m.citations || [], model: m.model, latencyMs: m.latencyMs,
      })));
    } catch (e: any) { message.error('加载会话失败：' + e.message); }
  };

  const [delTarget, setDelTarget] = useState<{ id: number; title: string } | null>(null);
  const [noTipToday, setNoTipToday] = useState(false);
  const NO_TIP_KEY = 'chat_del_notip_date';
  const todayStr = () => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  };
  const doRemove = async (id: number) => {
    try {
      await chat.remove(id);
      refreshSessions();
      if (id === sessionId) newChat();
    } catch (err: any) { message.error(err.message); }
  };
  const askRemove = (e: React.MouseEvent, s: any) => {
    e.stopPropagation();
    if (!s || typeof s.id !== 'number') return;
    // 「今日不再提示」：按本地日期记忆，跨天自动失效
    if (localStorage.getItem(NO_TIP_KEY) === todayStr()) {
      doRemove(s.id);
      return;
    }
    setDelTarget({ id: s.id, title: s.title || '新对话' });
    setNoTipToday(false);
  };
  const confirmRemove = () => {
    if (!delTarget) return;
    if (noTipToday) localStorage.setItem(NO_TIP_KEY, todayStr());
    const id = delTarget.id;
    setDelTarget(null);
    setNoTipToday(false);
    doRemove(id);
  };

  // 支持从其他页面带入预填问题与引用：#/chat?q=...&ref=market / signals / heat / risk / report:题材 / topic:题材 / news:id
  useEffect(() => {
    if (initialSent.current) return;
    const q = searchParams.get('q');
    const refParam = searchParams.get('ref');
    if (!q && !refParam) return;
    initialSent.current = true;
    const mapped: ChatRef[] = [];
    if (refParam) {
      const [kind, ...rest] = refParam.split(':');
      const arg = rest.join(':');
      if (kind === 'report') mapped.push({ type: 'report', topic: arg || undefined, label: `溯源研报：${arg || '最热题材'}` });
      else if (kind === 'topic') mapped.push({ type: 'topic', topic: arg, label: `题材：${arg}` });
      else if (kind === 'news') mapped.push({ type: 'news', id: Number(arg), label: '资讯' });
      else if (kind === 'brief') mapped.push({ type: 'brief', label: '每日晨报' });
      else if (kind === 'heat') mapped.push({ type: 'heat', label: '题材热度榜' });
      else if (kind === 'market') mapped.push({ type: 'market', label: '市场状态八宫格' });
      else if (kind === 'signals') mapped.push({ type: 'signals', label: '自定义信号命中' });
      else if (kind === 'risk') mapped.push({ type: 'risk', label: '风险雷达' });
      else if (PAGE_REF_LABEL[kind]) mapped.push({ type: 'page', page: kind, label: PAGE_REF_LABEL[kind] });
    }
    if (q) {
      setInput(q);
      if (mapped.length) {
        setRefs(mapped);
        // 稍等 refOptions 加载完再自动发送（仅一次）
        setTimeout(() => { doSend(q, mapped); }, 60);
      }
    } else if (mapped.length) {
      setRefs(mapped);
    }
  }, [searchParams, doSend]);

  // 仅在用户贴底时自动跟随；一旦向上滚动就停止拉回，直到用户滚回底部或点「回到底部」
  useEffect(() => {
    const el = scrollRef.current;
    if (!el || !stickBottom.current) return;
    el.scrollTop = el.scrollHeight;
  }, [messages, streaming]);

  const onScroll = () => {
    const el = scrollRef.current;
    if (!el) return;
    const dist = el.scrollHeight - el.scrollTop - el.clientHeight;
    const atBottom = dist < 80;
    if (atBottom !== stickBottom.current) {
      stickBottom.current = atBottom;
      setShowJump(!atBottom);
    }
  };
  const jumpToBottom = () => {
    stickBottom.current = true;
    setShowJump(false);
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  };

  const addRef = (r: ChatRef) => {
    setRefs(prev => {
      const key = `${r.type}:${r.id ?? r.topic ?? r.page ?? ''}`;
      if (prev.some(x => `${x.type}:${x.id ?? x.topic ?? x.page ?? ''}` === key)) return prev;
      return [...prev, r];
    });
  };
  const removeRef = (i: number) => setRefs(prev => prev.filter((_, idx) => idx !== i));
  const hasRef = (r: ChatRef) => refs.some(x => `${x.type}:${x.id ?? x.topic ?? x.page ?? ''}` === `${r.type}:${r.id ?? r.topic ?? r.page ?? ''}`);

  const onCite = (c: Citation) => {
    if (c.url) window.open(c.url, '_blank', 'noopener');
    else message.info(c.title);
  };

  const filteredNews = useMemo(() => {
    const kw = newsKw.trim().toLowerCase();
    const list = refOpts.news || [];
    if (!kw) return list.slice(0, 30);
    return list.filter((n: any) => `${n.title} ${n.source || ''}`.toLowerCase().includes(kw)).slice(0, 30);
  }, [newsKw, refOpts.news]);

  const onTaInput = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    setInput(e.target.value);
    const el = e.target;
    el.style.height = 'auto';
    el.style.height = Math.min(170, el.scrollHeight) + 'px';
  };

  const composer = (
    <div className={`chat-composer ${streaming ? 'busy' : ''}`}>
      {!!refs.length && (
        <div className="chat-composer-refs">
          {refs.map((r, i) => (
            <span className="chat-ref-chip" key={i}>
              📎 {r.label || r.topic || r.page}
              <button onClick={() => removeRef(i)} title="移除引用">×</button>
            </span>
          ))}
        </div>
      )}
      <textarea
        ref={taRef}
        className="chat-ta"
        rows={1}
        value={input}
        onChange={onTaInput}
        placeholder="给 AI 助手发送消息，可引用工作台里的资讯、题材或页面资料…"
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault();
            send();
          }
        }}
      />
      <div className="chat-composer-bar">
        <button className="chat-tool" onClick={() => setPickerOpen(true)} title="引用工作台资料">
          <IconPaperclip /> 引用资料{refs.length ? ` · ${refs.length}` : ''}
        </button>
        <span className="chat-pill on" title={`${modelName} 回答前可能先进行思考，可在回答中展开查看思考过程`}>
          <IconThink /> 深度思考
        </span>
        <span className="chat-composer-hint">Enter 发送 · Shift+Enter 换行</span>
        {streaming ? (
          <button className="chat-send stop" onClick={stop} title="停止生成"><IconStop /></button>
        ) : (
          <button className="chat-send" onClick={send} disabled={!input.trim()} title="发送"><IconArrowUp /></button>
        )}
      </div>
    </div>
  );

  const activeSession = sessions.find(s => s.id === sessionId);

  return <div className="chat-wrap">
    <aside className="chat-side">
      <button className="chat-new" onClick={newChat}><IconPlus /> 新对话</button>
      <div className="chat-side-label">历史对话</div>
      <div className="chat-sessions">
        {sessions.length === 0 && <div className="chat-side-empty">还没有对话记录<br />问点什么开始吧</div>}
        {sessions.map(s => (
          <div key={s.id} className={`chat-sess ${s.id === sessionId ? 'active' : ''}`} onClick={() => openSession(s.id)} title={s.title}>
            <div className="chat-sess-title">{s.title}</div>
            <div className="chat-sess-prev">{s.lastPreview || '（空）'}</div>
            <button className="chat-sess-del" onClick={(e) => askRemove(e, s)} title="删除对话"><IconTrash /></button>
          </div>
        ))}
      </div>
      <div className="chat-side-foot">回答基于工作台实时资料<br />不构成投资建议</div>
    </aside>

    <section className="chat-main">
      {messages.length === 0 ? (
        <div className="chat-hero-wrap">
          <div className="chat-hero">
            <div className="chat-hero-logo">✳</div>
            <h1>你好，有什么可以帮你的吗？</h1>
            <p>我可以基于工作台实时抓取的资讯、行情、信号与研报回答你的问题；点击「引用资料」把某条资讯或页面带进来，我帮你梳理并按你要求的格式整理。</p>
          </div>
          {composer}
          <div className="chat-sugs">
            {SUGGESTIONS.map((s, i) => (
              <button className="chat-sug" key={i} onClick={() => { setInput(s.text); setRefs([s.ref]); taRef.current?.focus(); }}>
                {s.text}
              </button>
            ))}
          </div>
          <div className="chat-foot-note">{modelName} · 回答会标注引用编号 [n]，点击可跳转原文 · 内容不构成投资建议</div>
        </div>
      ) : (
        <>
          <div className="chat-topbar">
            <div className="chat-topbar-title">{activeSession?.title || messages.find(m => m.role === 'user')?.content?.slice(0, 28) || '新对话'}</div>
            <span className="chat-topbar-model">{modelName}</span>
            <span style={{ flex: 1 }} />
            <button className="btn" onClick={newChat}><IconPlus /> 新对话</button>
          </div>
          <div className="chat-scroll-wrap">
            <div className="chat-scroll" ref={scrollRef} onScroll={onScroll}>
              <div className="chat-thread">
                {messages.map((m, i) => (
                  <ChatMessage key={m.id ?? i} m={m} isLast={i === messages.length - 1} streaming={streaming && i === messages.length - 1} onCite={onCite} />
                ))}
              </div>
            </div>
            {showJump && <button className="chat-jump" onClick={jumpToBottom} title="回到最新消息">↓ 回到底部</button>}
          </div>
          <div className="chat-bottom">{composer}</div>
        </>
      )}
    </section>

    <Modal open={pickerOpen} onCancel={() => setPickerOpen(false)} footer={null} width={640} title="引用工作台资料" className="chat-picker-modal">
      <div className="chat-picker-tabs">
        <button className={pickerTab === 'news' ? 'on' : ''} onClick={() => setPickerTab('news')}>资讯</button>
        <button className={pickerTab === 'topic' ? 'on' : ''} onClick={() => setPickerTab('topic')}>题材</button>
        <button className={pickerTab === 'page' ? 'on' : ''} onClick={() => setPickerTab('page')}>工作台页面 / 快照</button>
      </div>
      {pickerTab === 'news' && <>
        <Input allowClear placeholder="搜索最新资讯标题或来源…" value={newsKw} onChange={e => setNewsKw(e.target.value)} style={{ marginBottom: 10 }} />
        <div className="chat-picker-list">
          {filteredNews.map((n: any) => {
            const r: ChatRef = { type: 'news', id: n.id, label: `资讯：${n.title.slice(0, 24)}` };
            return <div key={n.id} className={`chat-picker-item ${hasRef(r) ? 'on' : ''}`}
              onClick={() => addRef(r)}>
              <span className="cpi-title">{n.title}</span>
              <span className="cpi-meta">{n.source} · {(n.publishedAt || '').slice(5, 16).replace('T', ' ')}</span>
              {hasRef(r) && <span className="cpi-check">已引用</span>}
            </div>;
          })}
          {!filteredNews.length && <div className="chat-picker-empty">没有匹配的资讯</div>}
        </div>
      </>}
      {pickerTab === 'topic' && <>
        <p className="cap" style={{ marginTop: 0 }}>引用某个题材：把该题材近 30 天的命中资讯、覆盖来源与代表报道带给模型。</p>
        <div className="chat-picker-list">
          {(refOpts.topics || []).map((t: any) => {
            const r: ChatRef = { type: 'topic', topic: t.name, label: `题材：${t.name}` };
            return <div key={t.name} className={`chat-picker-item ${hasRef(r) ? 'on' : ''}`} onClick={() => addRef(r)}>
              <span className="cpi-title"><i className="cpi-dot" style={{ background: t.color }} />{t.name}</span>
              <span className="cpi-meta">热度 {t.heat} · 命中 {t.count} 条</span>
              {hasRef(r) && <span className="cpi-check">已引用</span>}
            </div>;
          })}
        </div>
      </>}
      {pickerTab === 'page' && <>
        <p className="cap" style={{ marginTop: 0 }}>引用某个页面/数据快照：模型会拿到该页面背后的真实数据（行情、晨报、热度、风险、信号、研报）。</p>
        <div className="chat-picker-list">
          {(refOpts.pages || []).map((p: any) => {
            const r: ChatRef = { type: 'page', page: p.id, label: p.label };
            return <div key={p.id} className={`chat-picker-item ${hasRef(r) ? 'on' : ''}`} onClick={() => addRef(r)}>
              <span className="cpi-title">{p.label}</span>
              <span className="cpi-meta">{p.desc}</span>
              {hasRef(r) && <span className="cpi-check">已引用</span>}
            </div>;
          })}
          <div className="chat-picker-report">
            <span className="cpi-title">溯源研报 · 指定题材</span>
            <Select size="small" style={{ width: 150 }} value={reportTopic || undefined} onChange={setReportTopic}
              options={(refOpts.topics || []).map((t: any) => ({ value: t.name, label: t.name }))} placeholder="选择题材" />
            <button className="btn" disabled={!reportTopic} onClick={() => {
              const r: ChatRef = { type: 'report', topic: reportTopic, label: `溯源研报：${reportTopic}` };
              addRef(r);
            }}>添加引用</button>
          </div>
        </div>
      </>}
      <div className="chat-picker-foot">
        <span>已引用 {refs.length} 项{refs.length ? `：${refs.map(r => r.label || r.topic || r.page).join('、')}` : ''}</span>
        <button className="btn primary" onClick={() => setPickerOpen(false)}>完成</button>
      </div>
    </Modal>

    <Modal open={!!delTarget} onCancel={() => { setDelTarget(null); setNoTipToday(false); }}
      footer={null} width={380} centered className="chat-del-modal" title={null}>
      <div className="chat-del-body">
        <div className="chat-del-head"><span className="chat-del-ico">!</span><b>删除对话</b></div>
        <p className="chat-del-text">是否确认删除此对话？此操作不可恢复！</p>
        {delTarget && <div className="chat-del-name">「{delTarget.title}」</div>}
        <label className="chat-del-check">
          <Checkbox checked={noTipToday} onChange={e => setNoTipToday(e.target.checked)} />今日不再提示
        </label>
        <div className="chat-del-btns">
          <button className="btn" onClick={() => { setDelTarget(null); setNoTipToday(false); }}>取消</button>
          <button className="btn danger" onClick={confirmRemove}>确认删除</button>
        </div>
      </div>
    </Modal>
  </div>;
}
