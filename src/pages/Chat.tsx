import { createElement, useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft, Bot, ChevronLeft, FileText, History, Menu,
  MessageSquare, Plus, Search, Send, Sparkles, User,
} from 'lucide-react';
import {
  ASSISTANT_CONVERSATIONS_STORAGE_PREFIX,
  appendAssistantExchange,
  createAssistantConversation,
  loadAssistantConversations,
  saveAssistantConversations,
  type AssistantConversation,
} from '../lib/assistantChat';
import {
  collectDefaultCommandsFromTree,
  DEFAULT_KB_UPDATED_EVENT,
  loadDefaultKbConfig,
} from '../lib/defaultKnowledgeBase';
import { getActiveTenant, TENANT_UPDATED_EVENT } from '../components/UserTenantMenu';
import { cn } from '../lib/utils';

function formatDate(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleDateString('zh-CN', { month: 'numeric', day: 'numeric' });
}

export default function Chat() {
  const navigate = useNavigate();
  const [tenantId, setTenantId] = useState(() => getActiveTenant().id);

  useEffect(() => {
    const syncTenant = () => {
      const nextId = getActiveTenant().id;
      if (nextId !== tenantId) {
        setTenantId(nextId);
        navigate('/chat', { replace: true, state: null });
      }
    };
    window.addEventListener(TENANT_UPDATED_EVENT, syncTenant);
    window.addEventListener('storage', syncTenant);
    return () => {
      window.removeEventListener(TENANT_UPDATED_EVENT, syncTenant);
      window.removeEventListener('storage', syncTenant);
    };
  }, [tenantId, navigate]);

  return createElement(ChatWorkspace, { key: tenantId, tenantId });
}

function ChatWorkspace({ tenantId }: { tenantId: string }) {
  const location = useLocation();
  const navigate = useNavigate();
  const { conversationId } = useParams();
  const [conversations, setConversations] = useState<AssistantConversation[]>(() => {
    const history = loadAssistantConversations(tenantId);
    const incoming = location.state as { tenantId?: string; conversation?: AssistantConversation } | null;
    if (incoming?.tenantId === tenantId && incoming.conversation &&
      !history.some((item) => item.id === incoming.conversation!.id)) {
      return [incoming.conversation, ...history];
    }
    return history;
  });
  const [draft, setDraft] = useState(() => createAssistantConversation());
  const [input, setInput] = useState('');
  const [historySearch, setHistorySearch] = useState('');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);
  const [config, setConfig] = useState(() => loadDefaultKbConfig());
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const messagesRef = useRef<HTMLDivElement>(null);
  const activeConversation = conversations.find((item) => item.id === conversationId) || draft;
  const quickCommands = collectDefaultCommandsFromTree(config.commandTree).slice(0, 4);
  const visibleConversations = [...conversations]
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    .filter((item) => !historySearch.trim() ||
      item.title.toLowerCase().includes(historySearch.trim().toLowerCase()) ||
      item.messages.some((message) => message.content.toLowerCase().includes(historySearch.trim().toLowerCase())));

  useEffect(() => {
    setSaveFailed(!saveAssistantConversations(tenantId, conversations));
  }, [tenantId, conversations]);

  useEffect(() => {
    const syncConfig = () => setConfig(loadDefaultKbConfig());
    const syncStorage = (event: StorageEvent) => {
      syncConfig();
      if (event.key === null || event.key === ASSISTANT_CONVERSATIONS_STORAGE_PREFIX + encodeURIComponent(tenantId)) {
        setConversations(loadAssistantConversations(tenantId));
      }
    };
    window.addEventListener(DEFAULT_KB_UPDATED_EVENT, syncConfig);
    window.addEventListener('storage', syncStorage);
    return () => {
      window.removeEventListener(DEFAULT_KB_UPDATED_EVENT, syncConfig);
      window.removeEventListener('storage', syncStorage);
    };
  }, [tenantId]);

  useEffect(() => {
    if (conversationId && !conversations.some((item) => item.id === conversationId)) {
      navigate('/chat', { replace: true, state: null });
    }
  }, [conversationId, conversations, navigate]);

  useEffect(() => {
    const container = messagesRef.current;
    if (container) container.scrollTop = container.scrollHeight;
  }, [activeConversation.id, activeConversation.messages.length]);

  useEffect(() => {
    setInput('');
    setSidebarOpen(false);
  }, [conversationId]);

  useEffect(() => {
    if (!sidebarOpen) return;
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') setSidebarOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [sidebarOpen]);

  const startNewConversation = () => {
    setDraft(createAssistantConversation());
    setInput('');
    setHistorySearch('');
    setSidebarOpen(false);
    navigate('/chat', { state: null });
    inputRef.current?.focus();
  };

  const sendQuery = (rawQuery: string) => {
    const query = rawQuery.trim();
    if (!query) return;
    const updated = appendAssistantExchange(activeConversation, query, config);
    setConversations((history) => [updated, ...history.filter((item) => item.id !== updated.id)]);
    setInput('');
    setSidebarOpen(false);
    if (conversationId !== updated.id) navigate(`/chat/${updated.id}`, { replace: true, state: null });
    inputRef.current?.focus();
  };

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    sendQuery(input);
  };

  const handleInputKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing && event.keyCode !== 229) {
      event.preventDefault();
      sendQuery(input);
    }
  };

  return (
    <div className="relative flex h-[calc(100dvh-4rem)] min-h-0 overflow-hidden bg-white">
      {sidebarOpen && (
        <button
          type="button"
          aria-label="关闭历史会话遮罩"
          onClick={() => setSidebarOpen(false)}
          className="absolute inset-0 z-20 bg-slate-900/30 backdrop-blur-[2px] md:hidden"
        />
      )}
      <aside
        id="assistant-history"
        aria-label="历史会话"
        className={cn(
          'absolute inset-y-0 left-0 z-30 flex w-72 max-w-[85vw] shrink-0 flex-col border-r border-slate-200 bg-slate-50 transition-transform md:static md:w-64 md:translate-x-0 lg:w-72',
          sidebarOpen ? 'visible translate-x-0' : 'invisible -translate-x-full md:visible'
        )}
      >
        <div className="p-4 lg:p-5">
          <div className="mb-5 flex items-center justify-between">
            <Link to="/" aria-label="返回首页" className="inline-flex items-center gap-2 rounded-lg py-1 text-sm text-slate-600 transition-colors hover:text-purple-700">
              <ArrowLeft className="h-4 w-4" />返回首页
            </Link>
            <button type="button" aria-label="关闭历史会话" onClick={() => setSidebarOpen(false)} className="rounded-lg p-2 text-slate-500 hover:bg-slate-200 md:hidden">
              <ChevronLeft className="h-4 w-4" />
            </button>
          </div>
          <button type="button" onClick={startNewConversation} className="flex w-full items-center justify-center gap-2 rounded-xl bg-purple-600 px-4 py-3 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-purple-700">
            <Plus className="h-4 w-4" />新建会话
          </button>
          <label className="mt-4 flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2.5 focus-within:border-purple-400 focus-within:ring-2 focus-within:ring-purple-100">
            <Search className="h-4 w-4 shrink-0 text-slate-400" />
            <input aria-label="搜索历史会话" value={historySearch} onChange={(event) => setHistorySearch(event.target.value)} placeholder="搜索历史会话" className="min-w-0 w-full bg-transparent text-sm outline-none placeholder:text-slate-400" />
          </label>
        </div>
        <div className="flex items-center gap-2 px-5 pb-2 text-sm font-medium text-slate-500">
          <History className="h-4 w-4" />历史会话
          <span className="ml-auto text-xs font-normal">{conversations.length}</span>
        </div>
        <nav aria-label="会话列表" className="min-h-0 flex-1 space-y-1 overflow-y-auto px-3 pb-4">
          {visibleConversations.map((item) => (
            <Link
              key={item.id}
              to={`/chat/${item.id}`}
              onClick={() => setSidebarOpen(false)}
              aria-current={item.id === conversationId ? 'page' : undefined}
              className={cn('flex items-start gap-2.5 rounded-xl px-3 py-3 transition-colors', item.id === conversationId ? 'bg-purple-100/80 text-purple-800' : 'text-slate-600 hover:bg-slate-200/60')}
            >
              <MessageSquare className="mt-0.5 h-4 w-4 shrink-0" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium" title={item.title}>{item.title}</p>
                <p className="mt-1 text-xs text-slate-500">{formatDate(item.updatedAt)} · {item.messages.filter((message) => message.sender === 'user').length} 条提问</p>
              </div>
            </Link>
          ))}
          {visibleConversations.length === 0 && (
            <p className="whitespace-pre-line px-3 py-8 text-center text-sm leading-6 text-slate-400">{historySearch.trim() ? '没有找到相关会话' : '还没有历史会话\n发送问题，开始第一次交流'}</p>
          )}
        </nav>
        <div className="border-t border-slate-200 px-5 py-4 text-xs leading-5 text-slate-500">会话历史保存在当前浏览器</div>
      </aside>

      <section aria-label="AI 聊天界面" className="flex min-w-0 flex-1 flex-col">
        <header className="flex min-h-20 shrink-0 items-center justify-between gap-3 border-b border-slate-100 px-4 py-4 sm:px-6 lg:px-8">
          <div className="flex min-w-0 items-center gap-3">
            <button type="button" aria-label="打开历史会话" aria-controls="assistant-history" aria-expanded={sidebarOpen} onClick={() => setSidebarOpen(true)} className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 md:hidden">
              <Menu className="h-5 w-5" />
            </button>
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-purple-50 text-purple-600"><Sparkles className="h-5 w-5" /></div>
            <div className="min-w-0">
              <h1 className="truncate text-base font-semibold text-slate-900">{config.assistantName || 'AI 硬件智能助手'}</h1>
              <p className="mt-0.5 truncate text-xs text-slate-500">{activeConversation.messages.length ? activeConversation.title : '硬件排错、参数配置与知识问答'}</p>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-2 sm:gap-3">
            <button type="button" aria-label="新建会话" onClick={startNewConversation} className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 p-2.5 text-sm text-slate-600 transition-colors hover:border-purple-300 hover:text-purple-700">
              <Plus className="h-4 w-4" /><span className="hidden lg:inline">新建会话</span>
            </button>
          </div>
        </header>

        <div ref={messagesRef} role="log" aria-label="聊天消息" aria-live="polite" className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-6 sm:px-6 lg:px-8">
          <div className="mx-auto w-full max-w-3xl">
            {activeConversation.messages.length === 0 ? (
              <div className="mx-auto flex max-w-xl flex-col items-center py-10 text-center sm:py-16">
                <div className="mb-5 flex h-16 w-16 items-center justify-center rounded-3xl bg-gradient-to-br from-purple-100 to-indigo-50 text-purple-600"><Bot className="h-8 w-8" /></div>
                <h2 className="text-2xl font-semibold tracking-tight text-slate-900">有什么可以帮您？</h2>
                <p className="mt-3 whitespace-pre-wrap text-sm leading-7 text-slate-500">{config.welcomeMessage}</p>
                {quickCommands.length > 0 && (
                  <div className="mt-7 grid w-full grid-cols-1 gap-3 sm:grid-cols-2">
                    {quickCommands.map(({ node }) => (
                      <button key={node.id} type="button" onClick={() => sendQuery(node.prompt || node.label)} className="flex items-start gap-2 rounded-2xl border border-slate-200 px-4 py-4 text-left text-sm leading-6 text-slate-600 transition-colors hover:border-purple-300 hover:bg-purple-50 hover:text-purple-700">
                        <MessageSquare className="mt-1 h-4 w-4 shrink-0 text-purple-400" />{node.label}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ) : activeConversation.messages.map((message) => (
              <article key={message.id} aria-label={message.sender === 'user' ? '我的提问' : '助手回复'} className={cn('mb-7 flex gap-3 sm:gap-4', message.sender === 'user' && 'flex-row-reverse')}>
                <div className={cn('flex h-8 w-8 shrink-0 items-center justify-center rounded-xl', message.sender === 'user' ? 'bg-slate-100 text-slate-500' : 'bg-purple-100 text-purple-600')}>
                  {message.sender === 'user' ? <User className="h-4 w-4" /> : <Bot className="h-4 w-4" />}
                </div>
                <div className={cn('min-w-0 max-w-[88%]', message.sender === 'user' ? 'max-w-[82%]' : 'flex-1')}>
                  <div className={cn('whitespace-pre-wrap break-words text-sm leading-7 sm:text-base', message.sender === 'user' ? 'rounded-2xl rounded-tr-sm bg-purple-600 px-4 py-3 text-white' : 'pt-0.5 text-slate-700')}>
                    <p>{message.content}</p>
                    {!!message.steps?.length && (
                      <ol className="mt-4 list-decimal space-y-3 pl-5">
                        {message.steps.map((step, index) => <li key={index} className="pl-1">{step}</li>)}
                      </ol>
                    )}
                  </div>
                  {!!message.kbCitations?.length && (
                    <div className="mt-4 flex flex-wrap gap-2">
                      {message.kbCitations.map((citation, index) => (
                        <span key={index} title={`${citation.kbName} / ${citation.docName}`} className="inline-flex max-w-full items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-xs text-slate-500">
                          <FileText className="h-3.5 w-3.5 shrink-0" /><span className="truncate">{citation.docName}</span>
                        </span>
                      ))}
                    </div>
                  )}
                  {message.sender === 'assistant' && !!message.steps?.length && (
                    <Link to="/agents" className="mt-4 inline-flex text-sm font-medium text-purple-600 hover:text-purple-800">前往设备智能体大厅连接设备</Link>
                  )}
                </div>
              </article>
            ))}
          </div>
        </div>

        <div className="shrink-0 px-4 pb-4 pt-2 sm:px-6 sm:pb-5 lg:px-8">
          <div className="mx-auto max-w-3xl">
            {saveFailed && <p role="status" className="mb-2 text-sm text-amber-700">浏览器暂时无法保存历史，离开页面后会话可能丢失。</p>}
            <form onSubmit={handleSubmit} className="rounded-2xl border border-slate-200 bg-white p-3 shadow-lg shadow-slate-200/30 transition-shadow focus-within:border-purple-400 focus-within:ring-4 focus-within:ring-purple-50">
              <textarea
                ref={inputRef}
                aria-label="输入聊天内容"
                value={input}
                onChange={(event) => setInput(event.target.value)}
                onKeyDown={handleInputKeyDown}
                rows={2}
                placeholder="继续提问，或描述您遇到的硬件问题…"
                className="max-h-36 min-h-14 w-full resize-none bg-transparent px-1 text-base leading-7 text-slate-900 outline-none placeholder:text-slate-400"
              />
              <div className="flex items-center justify-between gap-2">
                <span className="px-1 text-xs text-slate-400">Enter 发送 · Shift + Enter 换行</span>
                <button type="submit" disabled={!input.trim()} className="inline-flex items-center gap-2 rounded-xl bg-purple-600 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-purple-700 disabled:cursor-not-allowed disabled:opacity-40">
                  <Send className="h-4 w-4" />发送
                </button>
              </div>
            </form>
            <p className="mt-3 text-center text-xs leading-5 text-slate-400">回答基于平台知识库，连接与控制硬件请使用设备智能体。</p>
          </div>
        </div>
      </section>
    </div>
  );
}
