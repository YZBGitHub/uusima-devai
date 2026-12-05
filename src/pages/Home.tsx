import React, { useState, useEffect, type FormEvent } from 'react';
import {
  Sparkles,
  ArrowRight,
  ArrowUp,
  History,
  X,
} from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import {
  createAssistantConversation,
  loadAssistantConversations,
  saveAssistantConversations,
} from '../lib/assistantChat';
import {
  INITIAL_SYSTEM_AGENTS,
  getHotAgents,
  getTenantPublishedCustomAgents,
  recordAgentOpen,
  getResolvedConnectionFields,
  AGENT_OPEN_COUNT_UPDATED_EVENT,
  AGENT_DESIGN_UPDATED_EVENT,
  type HardwareAgentItem,
} from '../data/agents';
import { getActiveTenant, TENANT_UPDATED_EVENT } from '../components/UserTenantMenu';
import {
  loadDefaultKbConfig,
  collectDefaultCommandsFromTree,
  flattenCommandsFromTree,
  DEFAULT_KB_UPDATED_EVENT,
} from '../lib/defaultKnowledgeBase';
import DeviceConnectPreModal from '../components/DeviceConnectPreModal';
import DeviceAgentCard from '../components/DeviceAgentCard';

interface PresetCommandChip {
  id: string;
  label: string;
  query: string;
}

function loadPresetCommandsFromConfig(): PresetCommandChip[] {
  const cfg = loadDefaultKbConfig();
  const defaults = collectDefaultCommandsFromTree(cfg.commandTree).map(({ node }) => ({
    id: node.id,
    label: node.label,
    query: node.prompt || node.label,
  }));
  if (defaults.length > 0) return defaults;
  return flattenCommandsFromTree(cfg.commandTree)
    .slice(0, 4)
    .map((node) => ({
      id: node.id,
      label: node.label,
      query: node.prompt || node.label,
    }));
}

export default function Home() {
  const navigate = useNavigate();
  const [inputValue, setInputValue] = useState('');
  const [pendingAgent, setPendingAgent] = useState<HardwareAgentItem | null>(null);
  const [presetCommands, setPresetCommands] = useState<PresetCommandChip[]>(() =>
    loadPresetCommandsFromConfig()
  );
  const [hotAgents, setHotAgents] = useState<HardwareAgentItem[]>(() =>
    getHotAgents(getActiveTenant().name)
  );
  const [totalPublishedCount, setTotalPublishedCount] = useState<number>(
    () => INITIAL_SYSTEM_AGENTS.length + getTenantPublishedCustomAgents(getActiveTenant().name).length
  );

  useEffect(() => {
    const syncPreset = () => setPresetCommands(loadPresetCommandsFromConfig());
    const syncAgents = () => {
      const tenantName = getActiveTenant().name;
      setHotAgents(getHotAgents(tenantName));
      setTotalPublishedCount(
        INITIAL_SYSTEM_AGENTS.length + getTenantPublishedCustomAgents(tenantName).length
      );
    };

    window.addEventListener(DEFAULT_KB_UPDATED_EVENT, syncPreset);
    window.addEventListener(AGENT_OPEN_COUNT_UPDATED_EVENT, syncAgents);
    window.addEventListener(AGENT_DESIGN_UPDATED_EVENT, syncAgents);
    window.addEventListener(TENANT_UPDATED_EVENT, syncAgents);
    window.addEventListener('storage', syncPreset);
    window.addEventListener('storage', syncAgents);
    return () => {
      window.removeEventListener(DEFAULT_KB_UPDATED_EVENT, syncPreset);
      window.removeEventListener(AGENT_OPEN_COUNT_UPDATED_EVENT, syncAgents);
      window.removeEventListener(AGENT_DESIGN_UPDATED_EVENT, syncAgents);
      window.removeEventListener(TENANT_UPDATED_EVENT, syncAgents);
      window.removeEventListener('storage', syncPreset);
      window.removeEventListener('storage', syncAgents);
    };
  }, []);

  const startConversation = (rawQuery: string) => {
    const query = rawQuery.trim();
    if (!query) return;
    const tenantId = getActiveTenant().id;
    const conversation = createAssistantConversation(query);
    const history = loadAssistantConversations(tenantId);
    saveAssistantConversations(tenantId, [conversation, ...history]);
    navigate(`/chat/${conversation.id}`, { state: { conversation, tenantId } });
  };

  const handleSelectPreset = (cmd: PresetCommandChip) => {
    startConversation(cmd.query);
  };

  const handleOpenAgent = (agent: HardwareAgentItem) => {
    recordAgentOpen(agent.id);
    setPendingAgent(agent);
  };

  const handleFormSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!inputValue.trim()) return;

    startConversation(inputValue);
  };

  return (
    <div className="apple-page home-page">
      <div className="apple-container">
        <section className="home-hero" aria-labelledby="home-title">
          <p className="apple-eyebrow home-eyebrow"><span aria-hidden="true" />面向新工科的 AI 硬件协同平台</p>
          <h1 id="home-title" className="home-title">
            智引硬件实训<span>唤醒万物互联。</span>
          </h1>
          <p className="home-description">从一个问题，到一次实践。让 AI 成为你与设备之间的默契搭档。</p>

          <div className="home-assistant">
            <form onSubmit={handleFormSubmit} className="home-composer">
              <div className="home-composer-label">
                <span className="home-assistant-icon"><Sparkles size={18} aria-hidden="true" /></span>
                <span>AI 硬件智能助手</span>
                <span className="home-composer-caption">随时为你解答</span>
              </div>
              <div className="home-input-row">
                <input
                  type="text"
                  aria-label="向 AI 智能助手提问"
                  value={inputValue}
                  onChange={(e) => setInputValue(e.target.value)}
                  placeholder="询问硬件排错、配置参数，或探索设备的更多可能…"
                  className="home-input"
                />
                {inputValue && (
                  <button type="button" aria-label="清空提问" onClick={() => setInputValue('')} className="apple-icon-button">
                    <X size={16} aria-hidden="true" />
                  </button>
                )}
              </div>
              <div className="home-composer-footer">
                <Link to="/chat" className="home-history"><History size={15} aria-hidden="true" />查看历史会话</Link>
                <button type="submit" disabled={!inputValue.trim()} className="apple-button home-send">
                  <span>发送</span><ArrowUp size={16} aria-hidden="true" />
                </button>
              </div>
            </form>
            {presetCommands.length > 0 && (
              <div className="home-presets" aria-label="快捷提问">
                <span className="home-presets-label">试着问问</span>
                {presetCommands.map((p) => (
                  <button key={p.id} type="button" onClick={() => handleSelectPreset(p)} className="home-preset">{p.label}</button>
                ))}
              </div>
            )}
          </div>
        </section>

        <section className="home-featured" aria-labelledby="featured-title">
          <div className="home-section-header">
            <div>
              <p className="apple-eyebrow">探索 · 连接 · 实践</p>
              <h2 id="featured-title">从这些设备开始。</h2>
              <p className="apple-muted">热门设备智能体，陪你把想法变成实践。</p>
            </div>
            <Link to="/agents" className="apple-text-link">
              <span>全部设备 ({totalPublishedCount})</span><ArrowRight size={16} aria-hidden="true" />
            </Link>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-5">
            {hotAgents.map((agent) => (
              <React.Fragment key={agent.id}>
                <DeviceAgentCard agent={agent} onLaunch={handleOpenAgent} variant="featured" />
              </React.Fragment>
            ))}
          </div>
        </section>
        <footer className="home-footer"><span>硬件与智能，在这里连接。</span><span>AI 硬件大模型与设备协同平台</span></footer>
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
