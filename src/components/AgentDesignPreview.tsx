import React, { useId, useState } from 'react';
import { ArrowLeft, ChevronDown, Eye, Settings2, Wrench, X } from 'lucide-react';
import type { ConnectionFieldConfig, CommandTreeNode } from './AgentDesignModal';
import type { AgentKnowledgeBase } from './AgentKnowledgeModal';
import type { McpProtocol, McpToolItem } from '../lib/mcpTemplates';
import { getAgentToolDisplayName, getAgentToolEnglishName } from '../lib/agentToolPresentation';
import AgentDebugModal from './AgentDebugModal';
import AgentToolSourceBadge from './AgentToolSourceBadge';

type EditableStep = 'basic' | 'connection' | 'commands' | 'tools';

interface AgentDesignPreviewProps {
  name: string;
  hardwareModel: string;
  coverImage: string;
  desc: string;
  knowledgeBases: AgentKnowledgeBase[];
  connectionFields: ConnectionFieldConfig[];
  commandTree: CommandTreeNode[];
  protocol: McpProtocol;
  tools: McpToolItem[];
  onEditStep: (step: EditableStep) => void;
}

const EDIT_STEPS: Array<{ id: EditableStep; label: string }> = [
  { id: 'basic', label: '基础配置' },
  { id: 'connection', label: '连接配置' },
  { id: 'commands', label: '指令库配置' },
  { id: 'tools', label: 'Agent 工具配置' },
];

function ToolDetails({ tool }: { tool: McpToolItem }) {
  const parameters = Object.entries(tool.parameters?.properties || {});
  const hasDetails = parameters.length > 0 || tool.interfaces.length > 0 || tool.timeout_seconds !== undefined;
  if (!hasDetails) return null;

  return (
    <details className="mt-3 border-t border-gray-100 pt-2">
      <summary className="cursor-pointer text-xs text-gray-500 marker:text-gray-400">配置详情</summary>
      <div className="mt-3 space-y-3 text-xs text-gray-600">
        {tool.timeout_seconds !== undefined && <p>超时时间：{tool.timeout_seconds} 秒</p>}
        {parameters.length > 0 ? (
          <div className="space-y-2">
            <p className="text-gray-400">参数</p>
            {parameters.map(([key, value]) => (
              <div key={key} className="rounded-md bg-gray-50 px-3 py-2">
                <div className="flex flex-wrap items-center gap-2">
                  <code className="break-all font-medium text-gray-700">{key}</code>
                  <span>{Array.isArray(value.type) ? value.type.join(' / ') : value.type}</span>
                  {tool.parameters?.required.includes(key) && <span className="text-amber-600">必填</span>}
                </div>
                {value.description && <p className="mt-1 whitespace-pre-wrap break-words text-gray-500">{value.description}</p>}
              </div>
            ))}
          </div>
        ) : tool.interfaces.length > 0 ? (
          <div className="space-y-2">
            <p className="text-gray-400">接口参数</p>
            {tool.interfaces.map((item) => (
              <div key={item.id} className="rounded-md bg-gray-50 px-3 py-2">
                <code className="break-all text-gray-700">{item.methodName}</code>
                <p className="mt-1 whitespace-pre-wrap break-words text-gray-500">{item.paramSpec || '无参数'}</p>
              </div>
            ))}
          </div>
        ) : null}
      </div>
    </details>
  );
}

export default function AgentDesignPreview({
  name,
  hardwareModel,
  coverImage,
  desc,
  knowledgeBases,
  connectionFields,
  commandTree,
  protocol,
  tools,
  onEditStep,
}: AgentDesignPreviewProps) {
  const [toolsOpen, setToolsOpen] = useState(false);
  const [editMenuOpen, setEditMenuOpen] = useState(false);
  const toolsPanelId = useId();
  const enabledToolCount = tools.filter((tool) => tool.enabled !== false).length;

  return (
    <div className="flex h-full min-h-[580px] min-w-0 flex-col gap-3" data-testid="agent-design-preview">
      <header className="flex shrink-0 flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="flex items-center gap-1.5 text-xs font-semibold text-slate-700"><Eye className="h-4 w-4 text-indigo-500" />对话效果预览</h3>
          <p className="text-xs text-slate-500" aria-label="仅预览提示">仅预览，无法发送消息或操作设备与会话</p>
        </div>
        <div className="flex items-center gap-2">
          <div className="relative">
            <button type="button" aria-expanded={editMenuOpen} onClick={() => setEditMenuOpen((open) => !open)} className="flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs text-slate-600 hover:bg-white">
              <ArrowLeft className="h-3.5 w-3.5" />返回修改<ChevronDown className="h-3 w-3" />
            </button>
            {editMenuOpen && (
              <div className="absolute right-0 top-full z-30 mt-1 w-36 space-y-0.5 rounded-xl border border-slate-200 bg-white p-1.5 shadow-lg">
                {EDIT_STEPS.map((step) => (
                  <button key={step.id} type="button" aria-label={'返回修改' + step.label} onClick={() => onEditStep(step.id)} className="block w-full rounded-lg px-3 py-2 text-left text-xs text-slate-600 hover:bg-indigo-50 hover:text-indigo-700">{step.label}</button>
                ))}
              </div>
            )}
          </div>
          <button
            type="button"
            aria-label="查看工具"
            aria-expanded={toolsOpen}
            aria-controls={toolsPanelId}
            onClick={() => { setToolsOpen((open) => !open); setEditMenuOpen(false); }}
            className={toolsOpen ? 'apple-control flex items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-700' : 'apple-control flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:border-indigo-200 hover:text-indigo-600'}
          >
            <Wrench className="h-3.5 w-3.5" />{toolsOpen ? '收起工具' : '查看工具'}<span className="font-mono text-[10px] opacity-70">{tools.length}</span>
          </button>
        </div>
      </header>

      <div className="relative min-h-[520px] min-w-0 flex-1">
        <AgentDebugModal
          mode="preview"
          agent={{ id: -1, name, hardwareModel, coverImage, desc, schoolName: '', status: 'draft' }}
          knowledgeBases={knowledgeBases}
          designConfig={{ connectionFields, commandTree, mcpConfig: { protocol, tools } }}
          onClose={() => onEditStep('tools')}
        />

        {toolsOpen && (
          <aside id={toolsPanelId} aria-label="Agent 工具列表" className="apple-dialog absolute inset-y-0 right-0 z-20 flex w-full max-w-[360px] flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
            <div className="flex shrink-0 items-center justify-between gap-2 border-b border-slate-100 px-4 py-3">
              <div className="min-w-0">
                <h4 className="text-sm font-bold text-slate-900">Agent 工具</h4>
                <p className="mt-0.5 text-[11px] text-slate-400">共 {tools.length} 个 · 已启用 {enabledToolCount} 个</p>
              </div>
              <div className="flex items-center gap-1">
                <button type="button" onClick={() => onEditStep('tools')} aria-label="返回修改Agent 工具配置" title="修改工具" className="rounded-lg p-1.5 text-slate-400 hover:bg-indigo-50 hover:text-indigo-600"><Settings2 className="h-4 w-4" /></button>
                <button type="button" onClick={() => setToolsOpen(false)} aria-label="关闭工具列表" className="apple-close-button rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"><X className="h-4 w-4" /></button>
              </div>
            </div>
            <div className="min-h-0 flex-1 space-y-2.5 overflow-y-auto p-3">
              {tools.map((tool) => (
                <article key={tool.id} className="min-w-0 rounded-xl border border-slate-200 p-3">
                  <div className="mb-2"><AgentToolSourceBadge tool={tool} /></div>
                  <div className="flex items-start justify-between gap-2">
                    <h5 className="min-w-0 break-words text-xs font-semibold text-slate-800">{getAgentToolDisplayName(tool)}</h5>
                    <span className={tool.enabled !== false ? 'shrink-0 rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] text-emerald-600' : 'shrink-0 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-400'}>{tool.enabled !== false ? '已启用' : '已停用'}</span>
                  </div>
                  <p className="mt-1 break-all font-mono text-[10px] text-slate-400">{getAgentToolEnglishName(tool)}</p>
                  <p className="mt-2 whitespace-pre-wrap break-words text-[11px] leading-5 text-slate-500">{tool.description || '暂无描述'}</p>
                  <ToolDetails tool={tool} />
                </article>
              ))}
              {tools.length === 0 && <p className="py-10 text-center text-xs text-slate-400">暂无工具</p>}
            </div>
          </aside>
        )}
      </div>
    </div>
  );
}
