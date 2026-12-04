import React, { useEffect, useId, useRef, useState } from 'react';
import { Trash2 } from 'lucide-react';
import type { McpToolItem } from '../lib/mcpTemplates';
import { getAgentToolDisplayName, getAgentToolEnglishName } from '../lib/agentToolPresentation';
import { cn } from '../lib/utils';
import AgentToolSourceBadge from './AgentToolSourceBadge';

interface AgentToolCardProps {
  tool: McpToolItem;
  selected: boolean;
  onSelect?: () => void;
  onRemove?: () => void;
}

const descriptionTextClasses = 'whitespace-pre-wrap break-words text-[11px] leading-4 text-slate-500 [overflow-wrap:anywhere]';

export default function AgentToolCard({
  tool,
  selected,
  onSelect,
  onRemove,
}: AgentToolCardProps) {
  const [expanded, setExpanded] = useState(false);
  const [hasOverflow, setHasOverflow] = useState(false);
  const probeRef = useRef<HTMLParagraphElement>(null);
  const descriptionId = useId();
  const displayName = getAgentToolDisplayName(tool);
  const englishName = getAgentToolEnglishName(tool);
  const description = tool.description || '暂无描述';
  const titleContent = (
    <>
      <span className="w-full truncate text-xs font-semibold leading-4 text-slate-900" title={displayName}>{displayName}</span>
      <span className="w-full truncate font-mono text-[10px] leading-3.5 text-slate-400" title={englishName}>{englishName}</span>
    </>
  );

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
      'relative flex min-h-[108px] min-w-0 self-start flex-col overflow-hidden rounded-xl border transition-colors',
      selected ? 'border-indigo-300 bg-indigo-50/40 ring-1 ring-indigo-100' : 'border-slate-200 bg-slate-50/40'
    )}>
      <div className="min-w-0 flex-1 space-y-1.5 p-2.5">
        <div className="flex items-center justify-between gap-2">
          <AgentToolSourceBadge tool={tool} />
          {tool.toolType === '用户自定义' && onRemove && (
            <button
              type="button"
              aria-label={`删除自定义工具：${displayName}`}
              title="删除自定义工具"
              onClick={onRemove}
              className="rounded-md p-1 text-slate-400 transition-colors hover:bg-rose-50 hover:text-rose-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-400"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
        {onSelect ? <button
          type="button"
          aria-pressed={selected}
          aria-label={`选择${displayName}进行 AI 配置`}
          onClick={onSelect}
          className="flex w-full min-w-0 flex-col gap-1 rounded text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400"
        >
          {titleContent}
        </button> : <div className="flex min-w-0 flex-col gap-1">{titleContent}</div>}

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

    </article>
  );
}
