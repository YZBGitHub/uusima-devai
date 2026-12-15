import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowUpCircle, Database, MessageSquare, MoreHorizontal, Sliders, Trash2, Users, XCircle,
} from 'lucide-react';
import type { CustomAgent } from '../pages/Console';
import { cn } from '../lib/utils';

interface CustomAgentCardProps {
  agent: CustomAgent;
  viewMode: 'grid' | 'list';
  knowledgeCount: number;
  docCount: number;
  onDesign: (agent: CustomAgent) => void;
  onDebug: (agent: CustomAgent) => void;
  onTogglePublish: (agent: CustomAgent) => void;
  onDelete: (id: number) => void;
}

export default function CustomAgentCard({
  agent, viewMode, knowledgeCount, docCount, onDesign, onDebug, onTogglePublish, onDelete,
}: CustomAgentCardProps) {
  const list = viewMode === 'list';
  const published = agent.status === 'published';
  const [menuPosition, setMenuPosition] = useState<'above' | 'below' | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!menuPosition) return;
    const dismissOutside = (event: Event) => {
      if (!menuRef.current?.contains(event.target as Node)) setMenuPosition(null);
    };
    document.addEventListener('pointerdown', dismissOutside);
    document.addEventListener('focusin', dismissOutside);
    return () => {
      document.removeEventListener('pointerdown', dismissOutside);
      document.removeEventListener('focusin', dismissOutside);
    };
  }, [menuPosition]);

  const menuItems = [
    { label: '调试', icon: MessageSquare, action: () => onDebug(agent) },
    { label: published ? '取消发布' : '发布', icon: published ? XCircle : ArrowUpCircle, action: () => onTogglePublish(agent) },
    { label: '删除', icon: Trash2, action: () => onDelete(agent.id), danger: true },
  ];

  return (
    <article className={cn(
      'flex h-full min-w-0 flex-col rounded-2xl border border-slate-200/90 bg-white shadow-xs transition-shadow hover:shadow-md',
      list && 'grid grid-cols-[40%_minmax(0,1fr)] items-center @xl:flex @xl:flex-row @xl:gap-5 @xl:p-3',
    )}>
      <div className={cn(
        'relative h-48 shrink-0 overflow-hidden rounded-t-2xl bg-slate-50',
        list && 'my-3 ml-3 h-28 rounded-xl @xl:m-0 @xl:h-36 @xl:w-1/3 @xl:max-w-72',
      )}>
        <img
          src={agent.coverImage}
          alt={agent.name}
          className={cn(
            'h-full w-full object-contain',
            // 内置蓝底封面可裁去两侧留白，宽幅设备合照和用户上传的图片需要完整显示。
            agent.coverImage.startsWith('/assets/agents/') && !agent.coverImage.includes('/device_')
              && (list ? '@xl:object-cover' : 'object-cover'),
          )}
        />
        <span className={cn(
          'absolute right-2.5 top-2.5 rounded-md border px-2 py-0.5 text-[11px] font-semibold',
          list && 'right-1 top-1 @xl:right-2.5 @xl:top-2.5',
          published ? 'border-emerald-200 bg-emerald-50/95 text-emerald-700' : 'border-slate-200 bg-white/95 text-slate-600',
        )}>
          {published ? '已发布' : '未发布'}
        </span>
      </div>

      <div className={cn('min-w-0 flex-1 px-4 py-3', list && 'px-3 @xl:p-0')}>
        <h4 className="truncate text-sm font-bold text-slate-900" title={agent.name}>{agent.name}</h4>
        <p className="mt-1 truncate text-xs text-slate-500" title={agent.desc}>{agent.desc}</p>
        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500">
          <span className="flex items-center gap-1 whitespace-nowrap">
            <Users className="size-3.5 text-slate-400" />
            <span>使用 <b className="font-semibold text-slate-700">{agent.callCount}</b> 人次</span>
          </span>
          <span className="flex items-center gap-1 whitespace-nowrap text-[11px]">
            <Database className="size-3.5 text-slate-400" />
            知识库 {knowledgeCount} 个 · {docCount} 篇
          </span>
        </div>
      </div>

      <div className={cn(
        'flex shrink-0 items-center gap-1 whitespace-nowrap border-t border-slate-100 px-2 py-1.5 text-xs font-medium',
        list && 'col-span-full @xl:border-0 @xl:p-0',
      )}>
        <button
          type="button"
          onClick={() => onDesign(agent)}
          className="flex flex-1 items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-blue-600 transition-colors hover:bg-blue-50"
        >
          <Sliders className="size-3.5" />
          设计
        </button>
        <span className="h-3.5 w-px bg-slate-200" />
        <div
          ref={menuRef}
          className="relative flex-1"
          onKeyDown={(event) => {
            if (event.key === 'Escape' && menuPosition) {
              setMenuPosition(null);
              triggerRef.current?.focus();
            }
          }}
        >
          <button
            ref={triggerRef}
            type="button"
            aria-expanded={!!menuPosition}
            onClick={(event) => {
              const { bottom } = event.currentTarget.getBoundingClientRect();
              setMenuPosition(menuPosition ? null : window.innerHeight - bottom >= 132 ? 'below' : 'above');
            }}
            className="flex w-full items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-800 aria-expanded:bg-slate-100"
          >
            <MoreHorizontal className="size-4" />
            更多
          </button>
          {menuPosition && (
            <div className={cn(
              'absolute right-0 z-30 w-32 rounded-xl border border-slate-200 bg-white p-1 shadow-lg',
              menuPosition === 'above' ? 'bottom-full mb-1' : 'top-full mt-1',
            )}>
              {menuItems.map(({ label, icon: Icon, action, danger }) => (
                <button
                  type="button"
                  key={label}
                  onClick={() => {
                    setMenuPosition(null);
                    triggerRef.current?.focus();
                    action();
                  }}
                  className={cn(
                    'flex w-full items-center gap-2 rounded-lg px-3 py-2.5 text-left transition-colors',
                    danger ? 'text-rose-600 hover:bg-rose-50' : 'text-slate-700 hover:bg-slate-50',
                  )}
                >
                  <Icon className="size-3.5" />
                  {label}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </article>
  );
}
