import React, { useEffect, useRef, useState } from 'react';
import { Bot, Check, FileText, Loader2, Paperclip, Send, Sparkles, User, Wrench, X } from 'lucide-react';
import { cn } from '../lib/utils';
import type { McpProtocol, McpToolItem } from '../lib/mcpTemplates';
import {
  createAgentToolProposal,
  getAgentToolChanges,
  readAgentToolDocument,
  type AgentToolDocument,
  type AgentToolProposal,
} from '../lib/agentToolAssistant';
import AgentToolCard from './AgentToolCard';

interface AgentToolAssistantProps {
  agentName: string;
  hardwareModel: string;
  protocol: McpProtocol;
  tools: McpToolItem[];
  onToolsChange: (tools: McpToolItem[]) => void;
  onPendingChange: (pending: boolean) => void;
  isOpen: boolean;
  onClose: () => void;
  toolList: React.ReactNode;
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

const uniqueId = () => globalThis.crypto?.randomUUID?.() || `custom-${Date.now()}-${Math.random().toString(36).slice(2)}`;
const normalizedName = (name: string) => name.trim().toLowerCase();

function prepareCustomDrafts(drafts: McpToolItem[], committed: McpToolItem[]) {
  const usedNames = new Set(committed.map((tool) => normalizedName(tool.name)));
  const usedIds = new Set(committed.map((tool) => tool.id));
  let renamed = false;
  const tools = drafts.map((tool): McpToolItem => {
    let name = tool.name.trim();
    if (usedNames.has(normalizedName(name))) {
      const base = `${name}_custom`;
      name = base;
      let suffix = 2;
      while (usedNames.has(normalizedName(name))) name = `${base}_${suffix++}`;
      renamed = true;
    }
    usedNames.add(normalizedName(name));
    let id = tool.id;
    while (usedIds.has(id)) id = uniqueId();
    usedIds.add(id);
    return { ...tool, id, name, toolType: '用户自定义' };
  });
  return { tools, renamed };
}

export default function AgentToolAssistant({
  agentName,
  hardwareModel,
  protocol,
  tools,
  onToolsChange,
  onPendingChange,
  isOpen,
  onClose,
  toolList,
}: AgentToolAssistantProps) {
  const [messages, setMessages] = useState<Message[]>([
    { id: 'welcome', role: 'assistant', content: '描述您要添加的自定义工具，或上传设备规格书。我会先生成中间的工具草稿，您确认添加后才会加入右侧 Agent 工具列表。后续对话只调整待确认草稿。' },
  ]);
  const [draft, setDraft] = useState('');
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [readingCount, setReadingCount] = useState(0);
  const [busy, setBusy] = useState(false);
  const [proposal, setProposal] = useState<AgentToolProposal | null>(null);
  const [proposalBase, setProposalBase] = useState('');
  const [selectedDraftId, setSelectedDraftId] = useState<string | null>(null);
  const [error, setError] = useState('');
  const fileInput = useRef<HTMLInputElement>(null);
  const scrollContainer = useRef<HTMLDivElement>(null);
  const mounted = useRef(true);
  const proposalRef = useRef(proposal);
  proposalRef.current = proposal;
  const latestTools = useRef(tools);
  latestTools.current = tools;
  const contextSnapshot = JSON.stringify({ agentName, hardwareModel, protocol });
  const latestContext = useRef(contextSnapshot);
  latestContext.current = contextSnapshot;
  const staleProposal = Boolean(proposal) && proposalBase !== contextSnapshot;
  const selectedTool = proposal?.tools.find((tool) => tool.id === selectedDraftId);
  const readyDocuments = attachments.filter((file) => file.status === 'ready');
  const isReading = readingCount > 0;

  useEffect(() => {
    onPendingChange(Boolean(proposal?.tools.length) || busy || isReading);
  }, [proposal, busy, isReading, onPendingChange]);

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  useEffect(() => {
    const container = scrollContainer.current;
    if (container) container.scrollTop = container.scrollHeight;
  }, [messages, busy]);

  const appendMessage = (role: Message['role'], content: string) => {
    setMessages((previous) => [...previous, { id: uniqueId(), role, content }]);
  };

  const handleUpload = async (files: FileList | null) => {
    if (!isOpen || !files?.length) return;
    setError('');
    const incoming = Array.from(files);
    if (attachments.length + incoming.length > 5) {
      setError('最多上传 5 份文档，请移除后再添加。');
      return;
    }
    const added: Attachment[] = incoming.map((file) => ({ id: uniqueId(), name: file.name, text: '', status: 'reading' }));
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

  const handleSend = () => {
    if (!isOpen || busy || isReading) return;
    const prompt = draft.trim() || (readyDocuments.length ? '根据已上传文档生成工具' : '');
    if (!prompt) return;
    setError('');
    setBusy(true);
    setDraft('');
    appendMessage('user', prompt);
    try {
      // Committed Agent tools are never supplied to the chat mutation engine.
      const base = proposal && !staleProposal ? proposal.tools : [];
      const result = createAgentToolProposal({
        prompt,
        hardwareModel,
        protocol,
        tools: base,
        selectedToolId: base.some((tool) => tool.id === selectedDraftId) ? selectedDraftId : null,
        documents: readyDocuments.map(({ name, text }) => ({ name, text })),
      });
      let renamed = false;
      if (result.proposal) {
        const prepared = prepareCustomDrafts(result.proposal.tools, latestTools.current);
        renamed = prepared.renamed;
        const nextProposal = prepared.tools.length ? {
          ...result.proposal,
          tools: prepared.tools,
          changes: getAgentToolChanges([], prepared.tools),
          sources: result.proposal.sources.length ? result.proposal.sources : (staleProposal ? [] : proposal?.sources || []),
        } : null;
        setProposal(nextProposal);
        proposalRef.current = nextProposal;
        setProposalBase(contextSnapshot);
        setSelectedDraftId((previous) => prepared.tools.some((tool) => tool.id === previous) ? previous : prepared.tools[0]?.id || null);
      }
      const message = result.message
        .replaceAll('请先在左侧选中', '请先在中间选中')
        .replaceAll('确认后应用到左侧列表', '可在中间草稿核对后确认添加')
        .replaceAll('确认应用', '确认添加');
      appendMessage('assistant', `${message}${renamed ? '\n与已加入工具重名的草稿已自动重命名，请核对中间的英文标识。' : ''}`);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : '配置整理失败，请重试');
    } finally {
      setBusy(false);
    }
  };

  const handleApply = () => {
    const current = proposalRef.current;
    if (!isOpen || !current?.tools.length || busy || isReading) return;
    if (proposalBase !== latestContext.current) {
      setError('智能体名称、型号或协议已变更，请基于最新配置重新生成自定义工具。');
      return;
    }
    const committed = latestTools.current;
    const names = new Set(committed.map((tool) => normalizedName(tool.name)));
    const ids = new Set(committed.map((tool) => tool.id));
    const conflict = current.tools.find((tool) => names.has(normalizedName(tool.name)) || ids.has(tool.id));
    if (conflict) {
      setError(`工具「${conflict.name}」与已加入工具冲突，请在中间选中草稿后重命名，或重新生成；已有工具保持不变。`);
      return;
    }
    const additions = current.tools.map((tool): McpToolItem => ({ ...tool, toolType: '用户自定义' }));
    // Clear the ref before notifying the parent, so a repeated click cannot add twice.
    proposalRef.current = null;
    setProposal(null);
    setProposalBase('');
    setSelectedDraftId(null);
    setError('');
    onToolsChange([...committed, ...additions]);
    appendMessage('assistant', `已添加 ${additions.length} 个自定义工具到右侧 Agent 工具列表。您可以继续描述下一组工具，或预览配置。`);
  };

  const handleCancel = () => {
    if (!isOpen || busy || isReading) return;
    proposalRef.current = null;
    setProposal(null);
    setProposalBase('');
    setSelectedDraftId(null);
    setError('');
    appendMessage('assistant', '已取消待确认的自定义工具草稿，Agent 工具列表保持不变。');
  };

  return (
    <div aria-label="自定义工具配置工作区" className={cn('grid w-full min-w-0 grid-cols-1 gap-3 lg:h-full lg:min-h-0', isOpen && 'lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1fr)_minmax(0,1.1fr)]')}>
      <section data-testid="custom-tool-conversation" hidden={!isOpen} inert={!isOpen} aria-label="自定义工具 AI 对话" className={cn('apple-panel min-h-[520px] min-w-0 flex-col overflow-hidden rounded-2xl border border-indigo-200/70 bg-white lg:h-full lg:min-h-0', isOpen ? 'flex' : 'hidden')}>
        <header className="flex shrink-0 items-center justify-between gap-2 border-b border-slate-100 bg-indigo-50/40 px-4 py-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-600 to-purple-600 text-white"><Sparkles className="h-4 w-4" /></span>
            <h4 className="text-sm font-bold text-slate-900">AI 对话</h4>
          </div>
          <button type="button" onClick={onClose} aria-label="关闭自定义工具配置" title="关闭自定义工具配置" className="apple-close-button rounded-lg p-1.5 text-slate-400 hover:bg-indigo-100 hover:text-indigo-700"><X className="h-4 w-4" /></button>
        </header>

        <div ref={scrollContainer} className="max-h-[420px] min-h-0 flex-1 space-y-4 overflow-y-auto bg-slate-50/40 p-3 lg:max-h-none" aria-live="polite" aria-relevant="additions text">
          {messages.map((message) => (
            <div key={message.id} className={cn('flex items-start gap-2', message.role === 'user' && 'flex-row-reverse')}>
              <span className={cn('mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-lg', message.role === 'assistant' ? 'bg-indigo-100 text-indigo-600' : 'bg-slate-200 text-slate-600')}>
                {message.role === 'assistant' ? <Bot className="h-3.5 w-3.5" /> : <User className="h-3.5 w-3.5" />}
              </span>
              <p className={cn('max-w-[90%] whitespace-pre-wrap break-words rounded-2xl px-3 py-2.5 text-xs leading-6', message.role === 'assistant' ? 'border border-slate-200 bg-white text-slate-700' : 'bg-indigo-600 text-white')}>{message.content}</p>
            </div>
          ))}
          {busy && <div className="flex items-center gap-2 text-xs text-indigo-600"><Loader2 className="h-3.5 w-3.5 animate-spin" />生成自定义工具草稿中...</div>}
        </div>

        <div className="shrink-0 space-y-2.5 border-t border-slate-200 bg-white p-3">
          {attachments.length > 0 && (
            <div className="max-h-36 space-y-1.5 overflow-y-auto">
              {attachments.map((attachment) => (
                <div key={attachment.id} className={cn('rounded-xl border px-2.5 py-2 text-[11px]', attachment.status === 'error' ? 'border-rose-200 bg-rose-50/50' : 'border-slate-200 bg-slate-50')}>
                  <div className="flex items-center gap-2"><FileText className="h-3.5 w-3.5 shrink-0 text-indigo-500" /><span className="min-w-0 flex-1 truncate font-medium text-slate-700" title={attachment.name}>{attachment.name}</span>{attachment.status === 'reading' ? <Loader2 className="h-3.5 w-3.5 animate-spin text-indigo-500" /> : attachment.status === 'ready' ? <span className="shrink-0 text-emerald-600">已读取 {attachment.text.length.toLocaleString()} 字</span> : null}<button type="button" onClick={() => setAttachments((previous) => previous.filter((file) => file.id !== attachment.id))} aria-label={`移除${attachment.name}`} className="shrink-0 text-slate-400 hover:text-slate-700"><X className="h-3.5 w-3.5" /></button></div>
                  {attachment.error && <p className="mt-1 leading-5 text-rose-600">{attachment.error}</p>}
                  {attachment.status === 'ready' && <details className="mt-1 text-slate-500"><summary className="cursor-pointer">正文预览</summary><pre className="mt-1 max-h-24 overflow-y-auto whitespace-pre-wrap break-words font-sans leading-5">{attachment.text.slice(0, 2000)}{attachment.text.length > 2000 ? '\n…' : ''}</pre></details>}
                </div>
              ))}
            </div>
          )}
          {selectedTool && <p className="truncate text-[11px] text-indigo-600" title={selectedTool.name}>正在调整草稿：{selectedTool.name}</p>}
          {error && !proposal && <p role="alert" className="rounded-lg bg-rose-50 px-2.5 py-2 text-[11px] leading-5 text-rose-600">{error}</p>}
          <div className="rounded-xl border border-slate-200 bg-white p-2.5 focus-within:border-indigo-400 focus-within:ring-2 focus-within:ring-indigo-100">
            <textarea value={draft} onChange={(event) => setDraft(event.target.value)} disabled={busy || !isOpen} rows={3} aria-label="描述 Agent 工具配置需求" placeholder="例如：新增读取温度的 Modbus 工具；也可继续调整中间草稿" onKeyDown={(event) => { if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); handleSend(); } }} className="apple-textarea w-full resize-none bg-transparent text-xs leading-5 text-slate-800 placeholder:text-slate-400 focus:outline-none" />
            <div className="mt-1 flex flex-wrap items-center justify-between gap-2">
              <input ref={fileInput} type="file" accept=".pdf,.docx,.txt,.md,.markdown" multiple className="hidden" onChange={(event) => { const files = event.target.files; void handleUpload(files); event.target.value = ''; }} />
              <button type="button" onClick={() => fileInput.current?.click()} disabled={!isOpen || isReading || busy || attachments.length >= 5} className="inline-flex items-center gap-1.5 rounded-lg px-1.5 py-1 text-[11px] text-slate-500 hover:bg-slate-50 hover:text-indigo-600 disabled:cursor-not-allowed disabled:opacity-40"><Paperclip className="h-3.5 w-3.5" />上传规格书 / 手册</button>
              <button type="button" onClick={handleSend} disabled={!isOpen || busy || isReading || (!draft.trim() && !readyDocuments.length)} aria-label="发送配置需求" className="apple-primary inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-40">{busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}发送</button>
            </div>
          </div>
          <p className="text-[10px] leading-4 text-slate-400">PDF / DOCX / TXT / MD · 每份 ≤20MB · 文档在本地解析，生成的工具需确认后添加</p>
        </div>
      </section>

      <section data-testid="custom-tool-drafts" hidden={!isOpen} inert={!isOpen} aria-label="生成的自定义工具" className={cn('apple-panel max-h-[760px] min-h-[520px] min-w-0 flex-col overflow-hidden rounded-2xl border border-indigo-200/70 bg-white lg:h-full lg:min-h-0 lg:max-h-none', isOpen ? 'flex' : 'hidden')}>
        <header className="flex shrink-0 items-center justify-between gap-2 border-b border-slate-100 bg-indigo-50/40 px-4 py-3">
          <h4 className="text-sm font-bold text-slate-900">生成的自定义工具</h4>
          <span className="shrink-0 rounded-full bg-indigo-100 px-2 py-0.5 text-xs text-indigo-700">{proposal?.tools.length || 0} 个待确认</span>
        </header>
        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-3">
          {proposal?.tools.length ? <>
            <p className="text-[11px] leading-5 text-slate-500">选中草稿可继续通过左侧对话调整。请按设备手册核对接口与参数后确认添加。</p>
            {proposal.tools.map((tool) => (
              <React.Fragment key={tool.id}>
                <div className="space-y-1.5 rounded-xl">
                  <AgentToolCard tool={tool} selected={selectedDraftId === tool.id} onSelect={() => setSelectedDraftId(tool.id)} />
                  <details className="rounded-lg border border-slate-100 bg-slate-50 px-2.5 py-2 text-[11px] text-slate-600">
                    <summary className="cursor-pointer font-medium text-indigo-700">查看协议、接口与参数</summary>
                    <p className="mt-2 break-words">协议：{tool.protocol || protocol}</p>
                    {tool.interfaces.map((entry) => <div key={entry.id} className="mt-2 break-all"><b className="font-mono">{entry.methodName}</b><p className="mt-0.5 whitespace-pre-wrap">{entry.paramSpec || '暂无参数说明'}</p></div>)}
                    <pre className="mt-2 max-h-52 overflow-auto whitespace-pre-wrap break-all rounded-lg bg-white p-2 font-mono text-[10px] leading-5">{JSON.stringify({
                      parameters: tool.parameters,
                      addressOrCode: tool.addressOrCode,
                      timeout_seconds: tool.timeout_seconds,
                      mqttDirection: tool.mqttDirection,
                      mqttQos: tool.mqttQos,
                      httpMethod: tool.httpMethod,
                      slaveAddress: tool.slaveAddress,
                      modbusFunctionCode: tool.modbusFunctionCode,
                      commandPayload: tool.commandPayload,
                    }, null, 2)}</pre>
                  </details>
                </div>
              </React.Fragment>
            ))}
            {proposal.sources.length > 0 && <details className="rounded-xl border border-indigo-100 p-3 text-[11px] text-slate-500"><summary className="cursor-pointer font-medium text-indigo-700">查看文档依据</summary><div className="mt-2 space-y-2">{proposal.sources.map((source, index) => <blockquote key={`${source.name}-${index}`} className="border-l-2 border-indigo-200 pl-2"><b>{source.name}</b><p className="mt-0.5 break-words leading-5">{source.excerpt}</p></blockquote>)}</div></details>}
          </> : <div className="flex min-h-64 flex-col items-center justify-center gap-3 px-3 text-center text-xs leading-6 text-slate-400"><Wrench className="h-8 w-8 text-indigo-200" /><p>通过左侧 AI 对话生成自定义工具<br />草稿将在这里显示，确认后加入 Agent 列表</p></div>}
        </div>
        {proposal && <footer className="shrink-0 space-y-2 border-t border-slate-100 p-3">
          {staleProposal && <p className="text-[11px] leading-5 text-amber-700">智能体名称、型号或协议已变更，请重新生成草稿后再添加。</p>}
          {error && <p role="alert" className="rounded-lg bg-rose-50 px-2.5 py-2 text-[11px] leading-5 text-rose-600">{error}</p>}
          <div className="flex flex-wrap items-center justify-end gap-2">
            <button type="button" onClick={handleCancel} disabled={!isOpen || busy || isReading} className="apple-control rounded-lg border border-slate-200 px-3 py-1.5 text-xs text-slate-600 hover:bg-slate-50 disabled:opacity-40">取消建议</button>
            <button type="button" onClick={handleApply} disabled={!isOpen || staleProposal || busy || isReading} className="apple-primary inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-40"><Check className="h-3.5 w-3.5" />确认添加</button>
          </div>
        </footer>}
      </section>
      <div className="flex min-h-0 min-w-0 flex-col [&>*]:flex-1">{toolList}</div>
    </div>
  );
}
