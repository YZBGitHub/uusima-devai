import React, { useEffect, useId, useRef, useState } from 'react';
import { Trash2, X } from 'lucide-react';
import type { McpToolItem } from '../lib/mcpTemplates';
import { getAgentToolDisplayName, getAgentToolEnglishName } from '../lib/agentToolPresentation';
import { cn } from '../lib/utils';

interface AgentToolCardProps {
  tool: McpToolItem;
  selected: boolean;
  pendingRemoval: boolean;
  onSelect: () => void;
  onToggleEnabled: () => void;
  onRequestRemove: () => void;
  onCancelRemove: () => void;
  onConfirmRemove: () => void;
}

const descriptionTextClasses = 'whitespace-pre-wrap break-words text-[11px] leading-4 text-slate-500 [overflow-wrap:anywhere]';

export default function AgentToolCard({
  tool,
  selected,
  pendingRemoval,
  onSelect,
  onToggleEnabled,
  onRequestRemove,
  onCancelRemove,
  onConfirmRemove,
}: AgentToolCardProps) {
  const [expanded, setExpanded] = useState(false);
  const [hasOverflow, setHasOverflow] = useState(false);
  const probeRef = useRef<HTMLParagraphElement>(null);
  const descriptionId = useId();
  const displayName = getAgentToolDisplayName(tool);
  const englishName = getAgentToolEnglishName(tool);
  const description = tool.description || '暂无描述';
  const enabled = tool.enabled !== false;

  useEffect(() => {
    setExpanded(false);
    setHasOverflow(false);
    const probe = probeRef.current;
    if (!probe) return;
    let disposed = false;
    const measure = () => {
      // 向导的隐藏步骤宽高为零，显示后由 ResizeObserver 重新判断。
      if (disposed || probe.clientWidth <= 0 || probe.clientHeight <= 0) return;
      setHasOverflow(probe.scrollHeight > probe.clientHeight + 1);
    };
    measure();
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null;
    observer?.observe(probe);
    if (typeof window !== 'undefined') window.addEventListener('resize', measure);
    return () => {
      disposed = true;
      observer?.disconnect();
      if (typeof window !== 'undefined') window.removeEventListener('resize', measure);
    };
  }, [description]);

  return (
    <article className={cn(
      'relative flex min-h-[136px] min-w-0 self-start flex-col overflow-hidden rounded-xl border transition-colors',
      selected ? 'border-indigo-300 bg-indigo-50/40 ring-1 ring-indigo-100' : 'border-slate-200 bg-slate-50/40',
      !enabled && 'opacity-70'
    )}>
      <div className="min-w-0 flex-1 space-y-1.5 p-2.5">
        <button
          type="button"
          aria-pressed={selected}
          aria-label={`选择${displayName}进行 AI 配置`}
          onClick={onSelect}
          className="flex w-full min-w-0 flex-col gap-1 rounded text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400"
        >
          <span className="w-full truncate text-xs font-semibold leading-4 text-slate-900" title={displayName}>{displayName}</span>
          <span className="w-full truncate font-mono text-[10px] leading-3.5 text-slate-400" title={englishName}>{englishName}</span>
        </button>

        <div className="relative min-w-0">
          <p id={descriptionId} className={cn(descriptionTextClasses, !expanded && 'line-clamp-2')}>{description}</p>
          {/* 独立的两行测量副本在展开后仍可判断是否需要“收起”。 */}
          <p
            ref={probeRef}
            aria-hidden="true"
            className={cn(descriptionTextClasses, 'pointer-events-none absolute inset-x-0 top-0 invisible line-clamp-2 select-none')}
          >
            {description}
          </p>
          {(hasOverflow || expanded) && (
            <button
              type="button"
              aria-expanded={expanded}
              aria-controls={descriptionId}
              onClick={(event) => { event.stopPropagation(); setExpanded((value) => !value); }}
              className="mt-0.5 rounded text-[10px] font-medium leading-3 text-indigo-600 hover:text-indigo-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400"
            >
              {expanded ? '收起' : '更多'}
            </button>
          )}
        </div>
      </div>

      <div className="flex shrink-0 items-center justify-between gap-1 border-t border-slate-200/70 px-2.5 py-1.5">
        <span className="text-[10px] text-slate-500">{enabled ? '启用' : '停用'}</span>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            role="switch"
            aria-checked={enabled}
            aria-label={`${enabled ? '停用' : '启用'}${displayName}`}
            onClick={onToggleEnabled}
            className={cn('relative inline-flex h-4 w-7 shrink-0 rounded-full border-2 border-transparent transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 focus-visible:ring-offset-2', enabled ? 'bg-blue-600' : 'bg-slate-300')}
          >
            <span className={cn('h-3 w-3 rounded-full bg-white shadow-sm transition-transform', enabled ? 'translate-x-3' : 'translate-x-0')} />
          </button>
          <button type="button" onClick={onRequestRemove} aria-label={`删除${displayName}`} title="删除工具" className="rounded-md p-1 text-slate-400 transition-colors hover:bg-rose-50 hover:text-rose-600"><Trash2 className="h-3.5 w-3.5" /></button>
        </div>
      </div>

      {pendingRemoval && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-white/95 p-3 text-[11px]">
          <span className="font-semibold text-slate-700">删除此工具？</span>
          <div className="flex items-center gap-1.5">
            <button type="button" onClick={onCancelRemove} aria-label="取消删除" className="rounded-md border border-slate-200 px-2 py-1 text-slate-500 hover:bg-slate-50"><X className="h-3.5 w-3.5" /></button>
            <button type="button" onClick={onConfirmRemove} className="rounded-md bg-rose-600 px-2 py-1 font-semibold text-white hover:bg-rose-700">确认删除</button>
          </div>
        </div>
      )}
    </article>
  );
}
