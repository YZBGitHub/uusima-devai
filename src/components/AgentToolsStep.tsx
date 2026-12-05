import React, { useEffect, useId, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Wrench } from 'lucide-react';
import type { McpProtocol, McpToolItem } from '../lib/mcpTemplates';
import { getAgentToolSourceLabel } from '../lib/agentToolPresentation';
import AgentToolAssistant from './AgentToolAssistant';
import AgentToolCard from './AgentToolCard';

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
  const [isAdding, setIsAdding] = useState(false);
  const workspaceId = useId();
  const [page, setPage] = useState(1);
  const listRef = useRef<HTMLDivElement>(null);
  const totalPages = Math.max(1, Math.ceil(tools.length / PAGE_SIZE));
  const safePage = Math.min(Math.max(1, page), totalPages);
  const paginatedTools = tools.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);
  const systemToolCount = tools.filter((tool) => getAgentToolSourceLabel(tool) === '系统工具').length;

  useEffect(() => {
    setPage((current) => Math.min(Math.max(1, current), totalPages));
  }, [totalPages]);

  useEffect(() => {
    if (listRef.current) listRef.current.scrollTop = 0;
  }, [safePage]);

  const handleRemoveTool = (toolId: string) => {
    const target = tools.find((tool) => tool.id === toolId);
    if (target?.toolType !== '用户自定义') return;
    onToolsChange(tools.filter((tool) => tool.id !== toolId));
  };

  const handleConfirmTools = (nextTools: McpToolItem[]) => {
    onToolsChange(nextTools);
    if (nextTools.length > tools.length) setPage(Math.ceil(nextTools.length / PAGE_SIZE));
  };

  const toolList = (
    <section aria-label="Agent 工具列表" className="apple-panel flex min-h-[520px] min-w-0 flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white lg:h-full lg:min-h-0">
      <div className="shrink-0 border-b border-slate-100 p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-2">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
              <Wrench className="h-4 w-4" />
            </span>
            <div>
              <h4 className="text-sm font-bold text-slate-900">Agent 工具</h4>
              <p className="mt-0.5 text-xs text-slate-500">系统工具 {systemToolCount} · 自定义工具 {tools.length - systemToolCount}</p>
            </div>
          </div>
          <button
            type="button"
            role="switch"
            aria-label="添加自定义工具"
            aria-checked={isAdding}
            aria-expanded={isAdding}
            aria-controls={workspaceId}
            onClick={() => setIsAdding((open) => !open)}
            className="inline-flex shrink-0 items-center gap-2 rounded-xl px-1 py-2 text-xs font-semibold text-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 focus-visible:ring-offset-2"
          >
            <span>添加自定义工具</span>
            <span aria-hidden="true" className={`inline-flex h-5 w-9 items-center rounded-full p-0.5 transition-colors ${isAdding ? 'bg-indigo-600' : 'bg-slate-300'}`}>
              <span className={`h-4 w-4 rounded-full bg-white shadow-sm transition-transform ${isAdding ? 'translate-x-4' : 'translate-x-0'}`} />
            </span>
            <span aria-hidden="true" className={isAdding ? 'text-indigo-600' : 'text-slate-400'}>{isAdding ? '开' : '关'}</span>
          </button>
        </div>
      </div>

      <div ref={listRef} className="max-h-[52vh] min-h-[220px] flex-1 overflow-y-auto p-3 lg:max-h-none">
        <div className="grid gap-2" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 148px), 1fr))' }}>
          {paginatedTools.map((tool) => (
            <React.Fragment key={tool.id}>
              <AgentToolCard
                tool={tool}
                selected={false}
                onRemove={tool.toolType === '用户自定义' ? () => handleRemoveTool(tool.id) : undefined}
              />
            </React.Fragment>
          ))}
        </div>
        {tools.length === 0 && (
          <div className="flex min-h-[220px] flex-col items-center justify-center gap-2 text-center text-xs text-slate-400">
            <Wrench className="h-7 w-7 text-slate-300" />
            <span>暂无工具，点击“添加自定义工具”开始生成</span>
          </div>
        )}
      </div>

      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-slate-100 px-3 py-2.5 text-xs text-slate-500">
        <span>共 {tools.length} 个 · 10 个/页</span>
        <div className="flex items-center gap-2">
          <button type="button" disabled={safePage <= 1} onClick={() => setPage(safePage - 1)} aria-label="上一页工具" className="rounded-md border border-slate-200 p-1 text-slate-500 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"><ChevronLeft className="h-3.5 w-3.5" /></button>
          <span className="font-mono tabular-nums">{safePage} / {totalPages}</span>
          <button type="button" disabled={safePage >= totalPages} onClick={() => setPage(safePage + 1)} aria-label="下一页工具" className="rounded-md border border-slate-200 p-1 text-slate-500 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"><ChevronRight className="h-3.5 w-3.5" /></button>
        </div>
      </div>
    </section>
  );

  return (
    <div id={workspaceId} className="h-full min-h-0">
      <AgentToolAssistant
        agentName={agentName}
        hardwareModel={hardwareModel}
        protocol={protocol}
        tools={tools}
        onToolsChange={handleConfirmTools}
        onPendingChange={onPendingChange}
        isOpen={isAdding}
        onClose={() => setIsAdding(false)}
        toolList={toolList}
      />
    </div>
  );
}
