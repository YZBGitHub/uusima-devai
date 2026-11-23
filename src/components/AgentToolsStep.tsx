import React, { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Search, Wrench } from 'lucide-react';
import type { McpProtocol, McpToolItem } from '../lib/mcpTemplates';
import { getAgentToolDisplayName, getAgentToolEnglishName } from '../lib/agentToolPresentation';
import AgentToolAssistant from './AgentToolAssistant';
import AgentToolCard from './AgentToolCard';
import ResizableSplit from './ResizableSplit';

interface AgentToolsStepProps {
  agentName: string;
  hardwareModel: string;
  protocol: McpProtocol;
  tools: McpToolItem[];
  onToolsChange: (tools: McpToolItem[]) => void;
  onPendingChange: (pending: boolean) => void;
}

const PAGE_SIZE = 10;

export default function AgentToolsStep({
  agentName,
  hardwareModel,
  protocol,
  tools,
  onToolsChange,
  onPendingChange,
}: AgentToolsStepProps) {
  const [search, setSearch] = useState('');
  const [selectedToolId, setSelectedToolId] = useState<string | null>(null);
  const [pendingRemovalId, setPendingRemovalId] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (selectedToolId && !tools.some((tool) => tool.id === selectedToolId)) setSelectedToolId(null);
    if (pendingRemovalId && !tools.some((tool) => tool.id === pendingRemovalId)) setPendingRemovalId(null);
  }, [tools, selectedToolId, pendingRemovalId]);

  const query = search.trim().toLowerCase();
  const filteredTools = tools.filter((tool) => !query || [getAgentToolDisplayName(tool), getAgentToolEnglishName(tool), tool.description]
    .some((value) => value?.toLowerCase().includes(query)));
  const enabledCount = tools.filter((tool) => tool.enabled !== false).length;
  const totalPages = Math.max(1, Math.ceil(filteredTools.length / PAGE_SIZE));
  const safePage = Math.min(Math.max(1, page), totalPages);
  const paginatedTools = filteredTools.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  useEffect(() => {
    setPage((current) => Math.min(Math.max(1, current), totalPages));
  }, [totalPages]);

  useEffect(() => {
    if (listRef.current) listRef.current.scrollTop = 0;
    setPendingRemovalId(null);
  }, [safePage, query]);

  const toggleEnabled = (target: McpToolItem) => onToolsChange(tools.map((tool) => tool.id === target.id
    ? { ...tool, enabled: target.enabled === false }
    : tool));

  return (
    <ResizableSplit
      left={
        <section className="flex min-h-0 flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white">
          <div className="space-y-3 border-b border-slate-100 p-4">
            <div className="flex items-center justify-between gap-3">
              <div className="flex min-w-0 items-center gap-2">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
                  <Wrench className="h-4 w-4" />
                </span>
                <div>
                  <h4 className="text-sm font-bold text-slate-900">Agent 工具</h4>
                  <span className="text-[11px] text-slate-500">已启用 {enabledCount} / {tools.length}</span>
                </div>
              </div>
            </div>

            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={search}
                onChange={(event) => { setSearch(event.target.value); setPage(1); }}
                aria-label="搜索 Agent 工具"
                placeholder="搜索工具名称、英文标识或功能"
                className="w-full rounded-lg border border-slate-200 bg-slate-50 py-2 pl-8 pr-3 text-xs text-slate-800 focus:border-blue-400 focus:bg-white focus:outline-none"
              />
            </div>
          </div>

          <div ref={listRef} className="max-h-[52vh] min-h-[220px] flex-1 overflow-y-auto p-3 lg:max-h-none">
            <div className="grid gap-2" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 148px), 1fr))' }}>
              {paginatedTools.map((tool) => (
                <React.Fragment key={tool.id}>
                  <AgentToolCard
                    tool={tool}
                    selected={selectedToolId === tool.id}
                    pendingRemoval={pendingRemovalId === tool.id}
                    onSelect={() => setSelectedToolId(selectedToolId === tool.id ? null : tool.id)}
                    onToggleEnabled={() => toggleEnabled(tool)}
                    onRequestRemove={() => setPendingRemovalId(pendingRemovalId === tool.id ? null : tool.id)}
                    onCancelRemove={() => setPendingRemovalId(null)}
                    onConfirmRemove={() => { onToolsChange(tools.filter((item) => item.id !== tool.id)); setPendingRemovalId(null); }}
                  />
                </React.Fragment>
              ))}
            </div>
            {filteredTools.length === 0 && (
              <div className="flex min-h-[220px] flex-col items-center justify-center gap-2 text-center text-xs text-slate-400">
                <Wrench className="h-7 w-7 text-slate-300" />
                <span>{tools.length === 0 ? '暂无工具' : '暂无匹配工具'}</span>
              </div>
            )}
          </div>

          <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-slate-100 px-3 py-2.5 text-[11px] text-slate-500">
            <span>共 {filteredTools.length} 个 · 10 个/页</span>
            <div className="flex items-center gap-2">
              <button type="button" disabled={safePage <= 1} onClick={() => setPage(safePage - 1)} aria-label="上一页工具" className="rounded-md border border-slate-200 p-1 text-slate-500 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"><ChevronLeft className="h-3.5 w-3.5" /></button>
              <span className="font-mono tabular-nums">{safePage} / {totalPages}</span>
              <button type="button" disabled={safePage >= totalPages} onClick={() => setPage(safePage + 1)} aria-label="下一页工具" className="rounded-md border border-slate-200 p-1 text-slate-500 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"><ChevronRight className="h-3.5 w-3.5" /></button>
            </div>
          </div>
        </section>
      }
      right={
        <section className="min-h-[500px] min-w-0 lg:min-h-0">
          <AgentToolAssistant
            agentName={agentName}
            hardwareModel={hardwareModel}
            protocol={protocol}
            tools={tools}
            selectedToolId={selectedToolId}
            onToolsChange={onToolsChange}
            onPendingChange={onPendingChange}
          />
        </section>
      }
    />
  );
}
