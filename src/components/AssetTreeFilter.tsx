import React, { useState } from 'react';
import { Building, ChevronDown, ChevronRight, Folder, FolderOpen, Layers, Search, X } from 'lucide-react';
import { cn } from '../lib/utils';
import { searchAssetFilterTree, type AssetFilterNode } from '../lib/assetFilterTree';

interface AssetTreeFilterProps {
  nodes: AssetFilterNode[];
  selectedNames: string[];
  onChange: (names: string[]) => void;
}

export default function AssetTreeFilter({ nodes, selectedNames, onChange }: AssetTreeFilterProps) {
  const [open, setOpen] = useState(false);
  const [keyword, setKeyword] = useState('');
  const [collapsedKeys, setCollapsedKeys] = useState<string[]>([]);
  const visibleNodes = searchAssetFilterTree(nodes, keyword);
  const allNames = [...new Set(nodes.flatMap((node) => node.assetNames))];

  const renderNodes = (items: AssetFilterNode[], depth = 0): React.ReactNode => (
    <ul className="space-y-0.5">
      {items.map((node) => {
        const hasChildren = node.children.length > 0;
        const expanded = Boolean(keyword.trim()) || !collapsedKeys.includes(node.key);
        const checked = node.assetNames.every((name) => selectedNames.includes(name));
        const partial = !checked && node.assetNames.some((name) => selectedNames.includes(name));
        return (
          <li key={node.key}>
            <div
              className={cn(
                'flex items-center gap-1 rounded-lg border py-1 pr-2 text-xs transition-colors',
                checked ? 'border-amber-200 bg-amber-50 text-amber-950' : 'border-transparent text-slate-700 hover:bg-slate-50'
              )}
              style={{ paddingLeft: depth * 16 + 4 }}
            >
              {hasChildren ? (
                <button
                  type="button"
                  onClick={() => setCollapsedKeys((prev) => expanded ? [...prev, node.key] : prev.filter((key) => key !== node.key))}
                  disabled={Boolean(keyword.trim())}
                  aria-label={`${expanded ? '折叠' : '展开'}${node.name}`}
                  aria-expanded={expanded}
                  className="flex h-6 w-5 shrink-0 items-center justify-center rounded text-slate-400 hover:bg-slate-200/70 disabled:cursor-default"
                >
                  {expanded ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
                </button>
              ) : <span className="w-5 shrink-0" />}
              <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 py-1">
                <input
                  type="checkbox"
                  checked={checked}
                  ref={(input) => { if (input) input.indeterminate = partial; }}
                  aria-checked={partial ? 'mixed' : checked}
                  onChange={() => onChange(checked
                    ? selectedNames.filter((name) => !node.assetNames.includes(name))
                    : [...new Set([...selectedNames, ...node.assetNames])])}
                  className="shrink-0 rounded text-amber-600 focus:ring-amber-500"
                />
                {depth === 0 && hasChildren ? <Building className="h-3.5 w-3.5 shrink-0 text-amber-600" />
                  : hasChildren ? (expanded ? <FolderOpen className="h-3.5 w-3.5 shrink-0 text-indigo-500" /> : <Folder className="h-3.5 w-3.5 shrink-0 text-indigo-500" />)
                    : <Layers className="h-3.5 w-3.5 shrink-0 text-slate-400" />}
                <span className={cn('min-w-0 flex-1 truncate', hasChildren && 'font-semibold')} title={node.name}>{node.name}</span>
                <span className="shrink-0 rounded-full bg-slate-100 px-1.5 font-mono text-[10px] text-slate-500" title="包含下级资产的终端数量">{node.count}</span>
              </label>
            </div>
            {hasChildren && expanded && renderNodes(node.children, depth + 1)}
          </li>
        );
      })}
    </ul>
  );

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        className={cn(
          'apple-control flex items-center gap-2 whitespace-nowrap rounded-xl border px-3 py-2 text-xs font-semibold shadow-2xs transition-all',
          selectedNames.length > 0 ? 'border-amber-300 bg-amber-50 text-amber-900 ring-2 ring-amber-200' : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-white'
        )}
      >
        <Building className={cn('h-3.5 w-3.5', selectedNames.length > 0 ? 'text-amber-600' : 'text-slate-400')} />
        <span>{selectedNames.length === 0 ? '按资产筛选 (全部)' : `已选 ${selectedNames.length} 个资产`}</span>
        {selectedNames.length > 0 && <span className="flex h-4 w-4 items-center justify-center rounded-full bg-amber-200 font-mono text-[10px] font-bold text-amber-900">{selectedNames.length}</span>}
        <ChevronDown className={cn('h-3.5 w-3.5 text-slate-400 transition-transform duration-200', open && 'rotate-180')} />
      </button>

      {open && (
        <div className="apple-dialog absolute left-0 z-40 mt-2 w-[380px] max-w-[calc(100vw-4rem)] space-y-2.5 rounded-2xl border border-slate-200 bg-white p-3 shadow-2xl animate-in fade-in zoom-in-95">
          <div className="flex items-center justify-between border-b border-slate-100 pb-2">
            <span className="flex items-center gap-1.5 text-xs font-semibold text-slate-800"><Building className="h-3.5 w-3.5 text-amber-600" />按照资产检索 (多选)</span>
            <div className="flex items-center gap-2 text-[11px]">
              <button type="button" onClick={() => onChange(allNames)} className="font-semibold text-blue-600 hover:text-blue-800">全选</button>
              <span className="text-slate-300">|</span>
              <button type="button" onClick={() => onChange([])} className="text-slate-500 hover:text-slate-800">清空</button>
            </div>
          </div>
          <div className="relative">
            <Search className="absolute left-2.5 top-1/2 h-3 w-3 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={keyword}
              onChange={(event) => setKeyword(event.target.value)}
              aria-label="搜索筛选资产"
              placeholder="输入关键词过滤资产..."
              className="apple-field w-full rounded-lg border border-slate-200 bg-slate-50 py-1.5 pl-7 pr-6 text-xs text-slate-800 focus:bg-white focus:outline-hidden"
            />
            {keyword && <button type="button" onClick={() => setKeyword('')} aria-label="清空资产搜索" className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"><X className="h-3 w-3" /></button>}
          </div>
          <p className="text-[11px] text-slate-400">勾选上级包含下级资产，右侧显示终端数量</p>
          <div className="max-h-72 overflow-y-auto pr-1">
            {visibleNodes.length > 0 ? renderNodes(visibleNodes) : <p className="py-7 text-center text-xs text-slate-400">暂无匹配的资产</p>}
          </div>
          <div className="flex items-center justify-between border-t border-slate-100 pt-2 text-[11px]">
            <span className="text-slate-500">已勾选 <b className="font-mono font-bold text-amber-700">{selectedNames.length}</b> 项资产</span>
            <button type="button" onClick={() => setOpen(false)} className="rounded-lg bg-slate-800 px-3.5 py-1 font-semibold text-white transition-colors hover:bg-slate-900">确定筛选</button>
          </div>
        </div>
      )}
    </div>
  );
}
