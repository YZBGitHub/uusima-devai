import React, { useEffect, useRef, useState } from 'react';
import { Bot, Check, FileText, Loader2, Paperclip, Send, Sparkles, User, X } from 'lucide-react';
import { cn } from '../lib/utils';
import type { McpProtocol, McpToolItem } from '../lib/mcpTemplates';
import {
  createAgentToolProposal,
  getAgentToolChanges,
  readAgentToolDocument,
  type AgentToolDocument,
  type AgentToolProposal,
} from '../lib/agentToolAssistant';

interface AgentToolAssistantProps {
  agentName: string;
  hardwareModel: string;
  protocol: McpProtocol;
  tools: McpToolItem[];
  selectedToolId?: string | null;
  onToolsChange: (tools: McpToolItem[]) => void;
  onPendingChange: (pending: boolean) => void;
}

interface Message {
  id: string;
  role: 'assistant' | 'user';
  content: string;
}

interface Attachment extends AgentToolDocument {
  id: string;
  status: 'reading' | 'ready' | 'error';
  error?: string;
}

export default function AgentToolAssistant({
  agentName,
  hardwareModel,
  protocol,
  tools,
  selectedToolId,
  onToolsChange,
  onPendingChange,
}: AgentToolAssistantProps) {
  const [messages, setMessages] = useState<Message[]>([
    { id: 'welcome', role: 'assistant', content: '系统已经为您匹配默认系统工具，您可以选择继续通过AI补充和完善Agnet工具。' },
  ]);
  const [draft, setDraft] = useState('');
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [readingCount, setReadingCount] = useState(0);
  const [busy, setBusy] = useState(false);
  const [proposal, setProposal] = useState<AgentToolProposal | null>(null);
  const [proposalBase, setProposalBase] = useState('');
  const [error, setError] = useState('');
  const fileInput = useRef<HTMLInputElement>(null);
  const scrollContainer = useRef<HTMLDivElement>(null);
  const mounted = useRef(true);
  const selectedTool = tools.find((tool) => tool.id === selectedToolId);
  const readyDocuments = attachments.filter((file) => file.status === 'ready');
  const isReading = readingCount > 0;
  const contextSnapshot = JSON.stringify({ agentName, hardwareModel, protocol, tools });
  const staleProposal = Boolean(proposal) && proposalBase !== contextSnapshot;

  useEffect(() => {
    onPendingChange(Boolean(proposal) || busy || isReading);
  }, [proposal, busy, isReading, onPendingChange]);

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  useEffect(() => {
    const container = scrollContainer.current;
    if (container) container.scrollTop = container.scrollHeight;
  }, [messages, proposal, busy]);

  const appendMessage = (role: Message['role'], content: string) => {
    setMessages((previous) => [...previous, { id: `${Date.now()}-${Math.random()}`, role, content }]);
  };

  const handleUpload = async (files: FileList | null) => {
    if (!files?.length) return;
    setError('');
    const incoming = Array.from(files);
    if (attachments.length + incoming.length > 5) {
      setError('最多上传 5 份文档，请移除后再添加。');
      return;
    }
    const added: Attachment[] = incoming.map((file) => ({ id: crypto.randomUUID(), name: file.name, text: '', status: 'reading' }));
    setAttachments((previous) => [...previous, ...added]);
    setReadingCount((count) => count + incoming.length);
    await Promise.all(incoming.map(async (file, index) => {
      const id = added[index].id;
      try {
        const text = await readAgentToolDocument(file);
        if (mounted.current) setAttachments((previous) => previous.map((attachment) => attachment.id === id ? { ...attachment, text, status: 'ready' } : attachment));
      } catch (reason) {
        if (mounted.current) setAttachments((previous) => previous.map((attachment) => attachment.id === id
          ? { ...attachment, status: 'error', error: reason instanceof Error ? reason.message : '文档读取失败，请重新上传' }
          : attachment));
      } finally {
        if (mounted.current) setReadingCount((count) => count - 1);
      }
    }));
  };

  const handleSend = async (promptOverride?: string) => {
    if (busy || isReading) return;
    const prompt = (promptOverride || draft).trim() || (readyDocuments.length ? '根据已上传文档生成工具' : '');
    if (!prompt) return;
    setError('');
    setBusy(true);
    setDraft('');
    appendMessage('user', prompt);
    try {
      // Keep unconfirmed refinements together. If the left list changed meanwhile,
      // restart from the latest committed draft instead of overwriting those edits.
      const base = proposal && !staleProposal ? proposal.tools : tools;
      const result = createAgentToolProposal({
        prompt,
        hardwareModel,
        protocol,
        tools: base,
        selectedToolId,
        documents: readyDocuments.map(({ name, text }) => ({ name, text })),
      });
      if (result.proposal) {
        // Compute the final confirmation preview against the actual left list,
        // including earlier unconfirmed edits when the user refines a suggestion.
        const changes = getAgentToolChanges(tools, result.proposal.tools);
        setProposal({ ...result.proposal, changes, sources: result.proposal.sources.length ? result.proposal.sources : proposal?.sources || [] });
        setProposalBase(contextSnapshot);
      }
      appendMessage('assistant', result.message);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : '配置整理失败，请重试');
    } finally {
      setBusy(false);
    }
  };

  const handleApply = () => {
    if (!proposal) return;
    if (staleProposal) {
      setError('智能体配置已变更，请基于最新配置重新生成建议。');
      return;
    }
    onToolsChange(proposal.tools);
    appendMessage('assistant', `已应用 ${proposal.changes.length} 项变更。请点击“预览配置”核对后完成修改。`);
    setProposal(null);
    setProposalBase('');
    setError('');
  };

  return (
    <section className="flex min-h-[520px] min-w-0 flex-col overflow-hidden rounded-2xl border border-indigo-200/70 bg-white lg:h-full" aria-label="Agent 工具 AI 配置助手">
      <header className="flex shrink-0 items-center justify-between gap-2 border-b border-slate-100 bg-indigo-50/40 px-4 py-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-600 to-purple-600 text-white"><Sparkles className="h-4 w-4" /></span>
          <div className="min-w-0">
            <h4 className="text-sm font-bold text-slate-900">AI工具配置</h4>
          </div>
        </div>
      </header>

      <div ref={scrollContainer} className="min-h-0 flex-1 space-y-4 overflow-y-auto bg-slate-50/40 p-4" aria-live="polite" aria-relevant="additions text">
        {messages.map((message) => (
          <div key={message.id} className={cn('flex items-start gap-2', message.role === 'user' && 'flex-row-reverse')}>
            <span className={cn('mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-lg', message.role === 'assistant' ? 'bg-indigo-100 text-indigo-600' : 'bg-slate-200 text-slate-600')}>
              {message.role === 'assistant' ? <Bot className="h-3.5 w-3.5" /> : <User className="h-3.5 w-3.5" />}
            </span>
            <p className={cn('max-w-[90%] whitespace-pre-wrap break-words rounded-2xl px-3 py-2.5 text-xs leading-6', message.role === 'assistant' ? 'border border-slate-200 bg-white text-slate-700' : 'bg-indigo-600 text-white')}>{message.content}</p>
          </div>
        ))}

        {proposal && (
          <div className="space-y-3 rounded-2xl border border-indigo-200 bg-white p-3.5 shadow-xs">
            <div className="flex items-center justify-between gap-2 text-xs"><b className="text-slate-900">待确认配置</b><span className="rounded-full bg-indigo-50 px-2 py-0.5 font-mono text-indigo-600">{proposal.changes.length} 项变更</span></div>
            <ul className="max-h-56 space-y-2 overflow-y-auto pr-1">
              {proposal.changes.map((change, index) => (
                <li key={`${change.name}-${index}`} className="rounded-xl border border-slate-100 bg-slate-50 p-2.5 text-xs">
                  <div className="flex items-start gap-2"><span className={cn('shrink-0 rounded px-1.5 py-0.5 text-[10px]', change.type === '移除' ? 'bg-rose-50 text-rose-600' : change.type === '新增' ? 'bg-emerald-50 text-emerald-700' : 'bg-blue-50 text-blue-600')}>{change.type}</span><b className="break-all text-slate-800">{change.name}</b></div>
                  {change.detail && <p className="mt-1 break-all text-[11px] leading-5 text-slate-500">{change.detail}</p>}
                </li>
              ))}
            </ul>
            {proposal.sources.length > 0 && (
              <details className="text-[11px] text-slate-500">
                <summary className="cursor-pointer text-indigo-600">查看文档依据</summary>
                <div className="mt-2 max-h-36 space-y-2 overflow-y-auto">{proposal.sources.map((source, index) => <blockquote key={`${source.name}-${index}`} className="border-l-2 border-indigo-200 pl-2"><b>{source.name}</b><p className="mt-0.5 break-words leading-5">{source.excerpt}</p></blockquote>)}</div>
              </details>
            )}
            {staleProposal && <p className="text-[11px] text-amber-700">智能体配置已变更，请重新发送需求更新建议。</p>}
            <div className="flex items-center justify-end gap-2 border-t border-slate-100 pt-3">
              <button type="button" onClick={() => { setProposal(null); setProposalBase(''); setError(''); appendMessage('assistant', '已取消待确认变更，左侧工具保持原状。'); }} className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs text-slate-600 hover:bg-slate-50">取消建议</button>
              <button type="button" onClick={handleApply} disabled={staleProposal || busy || isReading} className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-40"><Check className="h-3.5 w-3.5" />确认应用</button>
            </div>
          </div>
        )}
        {busy && <div className="flex items-center gap-2 text-xs text-indigo-600"><Loader2 className="h-3.5 w-3.5 animate-spin" />整理配置中...</div>}
      </div>

      <div className="shrink-0 space-y-2.5 border-t border-slate-200 bg-white p-3.5">
        {attachments.length > 0 && (
          <div className="max-h-44 space-y-1.5 overflow-y-auto">
            {attachments.map((attachment) => (
              <div key={attachment.id} className={cn('rounded-xl border px-2.5 py-2 text-[11px]', attachment.status === 'error' ? 'border-rose-200 bg-rose-50/50' : 'border-slate-200 bg-slate-50')}>
                <div className="flex items-center gap-2"><FileText className="h-3.5 w-3.5 shrink-0 text-indigo-500" /><span className="min-w-0 flex-1 truncate font-medium text-slate-700" title={attachment.name}>{attachment.name}</span>{attachment.status === 'reading' ? <Loader2 className="h-3.5 w-3.5 animate-spin text-indigo-500" /> : attachment.status === 'ready' ? <span className="shrink-0 text-emerald-600">已读取 {attachment.text.length.toLocaleString()} 字</span> : null}<button type="button" onClick={() => setAttachments((previous) => previous.filter((file) => file.id !== attachment.id))} aria-label={`移除${attachment.name}`} className="shrink-0 text-slate-400 hover:text-slate-700"><X className="h-3.5 w-3.5" /></button></div>
                {attachment.error && <p className="mt-1 leading-5 text-rose-600">{attachment.error}</p>}
                {attachment.status === 'ready' && <details className="mt-1 text-slate-500"><summary className="cursor-pointer">正文预览</summary><pre className="mt-1 max-h-24 overflow-y-auto whitespace-pre-wrap break-words font-sans leading-5">{attachment.text.slice(0, 2000)}{attachment.text.length > 2000 ? '\n…' : ''}</pre></details>}
              </div>
            ))}
          </div>
        )}
        {selectedTool && <p className="truncate text-[11px] text-indigo-600" title={selectedTool.name}>正在调整：{selectedTool.name}</p>}
        {error && <p role="alert" className="rounded-lg bg-rose-50 px-2.5 py-2 text-[11px] leading-5 text-rose-600">{error}</p>}
        <div className="rounded-xl border border-slate-200 bg-white p-2.5 focus-within:border-indigo-400 focus-within:ring-2 focus-within:ring-indigo-100">
          <textarea value={draft} onChange={(event) => setDraft(event.target.value)} disabled={busy} rows={3} aria-label="描述 Agent 工具配置需求" placeholder="例如：把选中工具超时改为 30 秒，或根据手册生成温度采集工具" onKeyDown={(event) => { if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); void handleSend(); } }} className="w-full resize-none bg-transparent text-xs leading-5 text-slate-800 placeholder:text-slate-400 focus:outline-none" />
          <div className="mt-1 flex items-center justify-between gap-2">
            <input ref={fileInput} type="file" accept=".pdf,.docx,.txt,.md,.markdown" multiple className="hidden" onChange={(event) => { const files = event.target.files; void handleUpload(files); event.target.value = ''; }} />
            <button type="button" onClick={() => fileInput.current?.click()} disabled={isReading || busy || attachments.length >= 5} className="inline-flex items-center gap-1.5 rounded-lg px-1.5 py-1 text-[11px] text-slate-500 hover:bg-slate-50 hover:text-indigo-600 disabled:cursor-not-allowed disabled:opacity-40"><Paperclip className="h-3.5 w-3.5" />上传规格书 / 手册</button>
            <button type="button" onClick={() => void handleSend()} disabled={busy || isReading || (!draft.trim() && !readyDocuments.length)} aria-label="发送配置需求" className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-40">{busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}发送</button>
          </div>
        </div>
        <p className="text-[10px] leading-4 text-slate-400">PDF / DOCX / TXT / MD · 每份 ≤20MB · 文档在本地解析，使用规则与模板生成配置草案</p>
      </div>
    </section>
  );
}
