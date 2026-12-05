import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Search,
  Cpu,
  X,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import { cn } from '../lib/utils';
import {
  INITIAL_SYSTEM_AGENTS,
  HardwareAgentItem,
  getCustomAgents,
  recordAgentOpen,
  getResolvedConnectionFields,
  AGENT_DESIGN_UPDATED_EVENT,
} from '../data/agents';
import { getActiveTenant, TENANT_UPDATED_EVENT } from '../components/UserTenantMenu';
import DeviceConnectPreModal from '../components/DeviceConnectPreModal';
import DeviceAgentCard from '../components/DeviceAgentCard';

const industries = ['全部', '物联网', '工业互联网', '人工智能', '智慧农业'];
const PAGE_SIZE = 8;

export default function HardwareAgent() {
  const navigate = useNavigate();

  // Source filter: 'all' (全部), 'system' (系统发布), 'custom' (用户发布)
  const [sourceType, setSourceType] = useState<'all' | 'system' | 'custom'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedIndustry, setSelectedIndustry] = useState('全部');
  const [customAgents, setCustomAgents] = useState<HardwareAgentItem[]>(() => getCustomAgents());
  const [activeTenantName, setActiveTenantName] = useState<string>(() => getActiveTenant().name);
  const [currentPage, setCurrentPage] = useState(1);
  const [pendingAgent, setPendingAgent] = useState<HardwareAgentItem | null>(null);

  useEffect(() => {
    const syncCustomAgents = () => setCustomAgents(getCustomAgents());
    const syncTenant = () => setActiveTenantName(getActiveTenant().name);
    window.addEventListener(AGENT_DESIGN_UPDATED_EVENT, syncCustomAgents);
    window.addEventListener(TENANT_UPDATED_EVENT, syncTenant);
    window.addEventListener('storage', syncCustomAgents);
    window.addEventListener('storage', syncTenant);
    return () => {
      window.removeEventListener(AGENT_DESIGN_UPDATED_EVENT, syncCustomAgents);
      window.removeEventListener(TENANT_UPDATED_EVENT, syncTenant);
      window.removeEventListener('storage', syncCustomAgents);
      window.removeEventListener('storage', syncTenant);
    };
  }, []);

  // 同租户下可见：系统发布全网可见，用户发布仅当前激活租户下可见
  const publishedCustomAgents = customAgents.filter(
    (a) => a.status === 'published' && (!a.schoolName || a.schoolName === activeTenantName)
  );
  const allAgents = [...INITIAL_SYSTEM_AGENTS, ...publishedCustomAgents];

  // Apply source type filter (全部, 系统发布, 用户发布)
  let filteredAgents = allAgents;
  if (sourceType === 'system') {
    filteredAgents = INITIAL_SYSTEM_AGENTS;
  } else if (sourceType === 'custom') {
    filteredAgents = publishedCustomAgents;
  }

  // Apply industry filter
  if (selectedIndustry !== '全部') {
    filteredAgents = filteredAgents.filter((a) => a.industry === selectedIndustry);
  }

  // Apply search query filter
  if (searchQuery.trim()) {
    const q = searchQuery.toLowerCase();
    filteredAgents = filteredAgents.filter(
      (a) =>
        a.name.toLowerCase().includes(q) ||
        a.desc.toLowerCase().includes(q) ||
        a.model.toLowerCase().includes(q) ||
        (a.type === 'custom' && a.author?.toLowerCase().includes(q))
    );
  }

  // Reset to page 1 when filters change
  useEffect(() => {
    setCurrentPage(1);
  }, [sourceType, selectedIndustry, searchQuery]);

  // Pagination calculation
  const totalPages = Math.max(1, Math.ceil(filteredAgents.length / PAGE_SIZE));
  const safePage = Math.min(currentPage, totalPages);
  const startIdx = (safePage - 1) * PAGE_SIZE;
  const paginatedAgents = filteredAgents.slice(startIdx, startIdx + PAGE_SIZE);

  const handleLaunchAgent = (agent: HardwareAgentItem) => {
    recordAgentOpen(agent.id);
    setPendingAgent(agent);
  };

  return (
    <div className="apple-page flex-1 px-5 pb-20 pt-10 sm:px-8 sm:pt-14 lg:px-10">
      <div className="apple-container space-y-7 sm:space-y-9">
        <header className="space-y-3 sm:space-y-4">
          <p className="apple-eyebrow">发现 · 连接 · 协同</p>
          <h1 className="apple-page-title">设备智能体大厅</h1>
          <p className="apple-body max-w-2xl">
            找到你的设备，让 AI 陪你完成每一次实训与探索。
          </p>
        </header>

        {/* Integrated Search & Filter Options Bar */}
        <section aria-label="筛选设备智能体" className="apple-toolbar space-y-5 p-4 sm:p-5">
          {/* Source selection and keyword search */}
          <div className="flex flex-col items-stretch justify-between gap-4 lg:flex-row lg:items-center">
            <div className="apple-segmented self-start" role="group" aria-label="智能体来源">
              {[
                { key: 'all', label: '全部', count: allAgents.length },
                { key: 'system', label: '系统发布', count: INITIAL_SYSTEM_AGENTS.length },
                { key: 'custom', label: '用户发布', count: publishedCustomAgents.length },
              ].map((item) => (
                <button
                  key={item.key}
                  type="button"
                  aria-pressed={sourceType === item.key}
                  onClick={() => setSourceType(item.key as 'all' | 'system' | 'custom')}
                  className={cn(
                    'apple-segment inline-flex items-center justify-center gap-2 whitespace-nowrap',
                    sourceType === item.key && 'is-selected'
                  )}
                >
                  <span>{item.label}</span>
                  <span className="rounded-md bg-black/5 px-1.5 py-0.5 text-[11px] tabular-nums">
                    {item.count}
                  </span>
                </button>
              ))}
            </div>

            {/* Keyword Search Input */}
            <div className="apple-search flex min-w-0 items-center gap-2 pl-4 lg:w-[23rem]">
              <Search className="h-[18px] w-[18px] shrink-0" aria-hidden="true" />
              <input
                type="text"
                aria-label="搜索设备智能体"
                placeholder="搜索智能体名称、型号、发布者"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="min-h-11 min-w-0 flex-1 bg-transparent py-2 text-base text-[#1d1d1f] outline-none placeholder:text-[#6e6e73]"
              />
              {searchQuery && (
                <button
                  type="button"
                  aria-label="清空搜索"
                  onClick={() => setSearchQuery('')}
                  className="apple-icon-button shrink-0"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              )}
              {!searchQuery && <span className="w-3 shrink-0" aria-hidden="true" />}
            </div>
          </div>

          {/* Bottom Filter Row: Domain pills */}
          <div className="flex items-start gap-3 border-t border-black/5 pt-4">
            <span className="apple-muted inline-flex min-h-11 shrink-0 items-center text-sm">
              应用领域
            </span>
            <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="应用领域">
              {industries.map((ind) => (
                <button
                  key={ind}
                  type="button"
                  aria-pressed={selectedIndustry === ind}
                  onClick={() => setSelectedIndustry(ind)}
                  className={cn(
                    'apple-filter whitespace-nowrap',
                    selectedIndustry === ind && 'is-selected'
                  )}
                >
                  {ind}
                </button>
              ))}
            </div>
          </div>
        </section>

        {/* Counter */}
        <div className="apple-muted flex items-center justify-between text-sm">
          <div aria-live="polite" aria-atomic="true">
            共 <span className="font-semibold text-[#1d1d1f] tabular-nums">{filteredAgents.length}</span> 个智能体
          </div>
          {filteredAgents.length > 0 && (
            <div className="tabular-nums">
              第 {safePage} / {totalPages} 页
            </div>
          )}
        </div>

        {/* Agent Cards Grid */}
        {paginatedAgents.length > 0 && (
          <section aria-label="设备智能体列表" className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {paginatedAgents.map((agent) => (
              <React.Fragment key={agent.id}>
                <DeviceAgentCard agent={agent} variant="catalog" onLaunch={handleLaunchAgent} />
              </React.Fragment>
            ))}
          </section>
        )}

        {/* Pagination Bar */}
        {filteredAgents.length > 0 && (
          <div className="apple-pagination flex flex-col items-center justify-between gap-4 pt-1 sm:flex-row">
            <div className="apple-muted text-sm tabular-nums">
              显示第 <span className="font-medium text-[#1d1d1f]">{startIdx + 1}</span> -{' '}
              <span className="font-medium text-[#1d1d1f]">
                {Math.min(startIdx + PAGE_SIZE, filteredAgents.length)}
              </span>{' '}
              条，共 <span className="font-medium text-[#1d1d1f]">{filteredAgents.length}</span> 个智能体
            </div>

            <nav aria-label="智能体分页" className="flex flex-wrap items-center justify-center gap-1.5">
              <button
                type="button"
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                disabled={safePage === 1}
                className="apple-button-secondary inline-flex items-center gap-1 whitespace-nowrap"
              >
                <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                <span>上一页</span>
              </button>

              {Array.from({ length: totalPages }, (_, idx) => idx + 1).map((pageNum) => (
                <button
                  key={pageNum}
                  type="button"
                  aria-label={`第 ${pageNum} 页`}
                  aria-current={safePage === pageNum ? 'page' : undefined}
                  onClick={() => setCurrentPage(pageNum)}
                  className={cn(
                    'inline-flex min-h-11 min-w-11 items-center justify-center rounded-full text-sm font-medium tabular-nums',
                    safePage === pageNum
                      ? 'apple-button'
                      : 'apple-button-secondary'
                  )}
                >
                  {pageNum}
                </button>
              ))}

              <button
                type="button"
                onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                disabled={safePage === totalPages}
                className="apple-button-secondary inline-flex items-center gap-1 whitespace-nowrap"
              >
                <span>下一页</span>
                <ChevronRight className="h-4 w-4" aria-hidden="true" />
              </button>
            </nav>
          </div>
        )}

        {/* Empty State */}
        {filteredAgents.length === 0 && (
          <div className="apple-empty-state px-5 py-16 text-center sm:py-20">
            <div className="mx-auto mb-5 flex h-16 w-16 items-center justify-center rounded-2xl bg-[#f5f5f7] text-[#6e6e73]">
              <Cpu className="h-7 w-7" aria-hidden="true" />
            </div>
            <h2 className="text-xl font-semibold tracking-tight text-[#1d1d1f]">未找到符合条件的设备智能体</h2>
            <p className="apple-muted mt-2 text-sm">请尝试切换分类选项或更改搜索关键词</p>
            <button
              type="button"
              onClick={() => {
                setSourceType('all');
                setSelectedIndustry('全部');
                setSearchQuery('');
              }}
              className="apple-button-secondary mt-6"
            >
              重置所有搜索选项
            </button>
          </div>
        )}
      </div>

      {/* 设备连接前置弹窗 */}
      <DeviceConnectPreModal
        open={Boolean(pendingAgent)}
        agentName={pendingAgent?.name}
        fields={getResolvedConnectionFields(pendingAgent)}
        terminalOnly
        onSkipConnect={() => {
          if (!pendingAgent) return;
          const targetId = pendingAgent.id;
          setPendingAgent(null);
          navigate(`/agents/${targetId}`, { state: { connectMode: 'skip' } });
        }}
        onCancel={() => setPendingAgent(null)}
      />
    </div>
  );
}
