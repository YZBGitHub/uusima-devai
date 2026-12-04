import {
  type DefaultAiConfig,
  flattenCommandsFromTree,
  loadDefaultKbConfig,
  retrieveDefaultKbMatches,
} from './defaultKnowledgeBase';

export interface AssistantReply {
  content: string;
  steps?: string[];
  kbCitations?: Array<{ kbName: string; docName: string; fileType: string }>;
}

export interface AssistantChatMessage extends AssistantReply {
  id: string;
  sender: 'user' | 'assistant';
  timestamp: string;
}

export interface AssistantConversation {
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  messages: AssistantChatMessage[];
}

export const ASSISTANT_CONVERSATIONS_STORAGE_PREFIX = 'ai_platform_assistant_conversations_v1:';

let fallbackId = 0;

function createId(): string {
  return globalThis.crypto?.randomUUID?.() ??
    `chat-${Date.now()}-${++fallbackId}-${Math.random().toString(36).slice(2)}`;
}

function conversationTitle(query: string): string {
  return Array.from(query.replace(/\s+/g, ' ').trim()).slice(0, 24).join('');
}

export function createAssistantConversation(query?: string): AssistantConversation {
  const timestamp = new Date().toISOString();
  const conversation: AssistantConversation = {
    id: createId(),
    title: '新会话',
    createdAt: timestamp,
    updatedAt: timestamp,
    messages: [],
  };
  return query?.trim()
    ? appendAssistantExchange(conversation, query, loadDefaultKbConfig())
    : conversation;
}

export function appendAssistantExchange(
  conversation: AssistantConversation,
  rawQuery: string,
  cfg: DefaultAiConfig
): AssistantConversation {
  const query = rawQuery.trim();
  if (!query) return conversation;
  const timestamp = new Date().toISOString();
  return {
    ...conversation,
    title: conversation.messages.some((message) => message.sender === 'user')
      ? conversation.title
      : conversationTitle(query),
    updatedAt: timestamp,
    messages: [
      ...conversation.messages,
      { id: createId(), sender: 'user', content: query, timestamp },
      {
        id: createId(),
        sender: 'assistant',
        ...buildGeneralAssistantReply(query, cfg),
        timestamp,
      },
    ],
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isTimestamp(value: unknown): value is string {
  return typeof value === 'string' && Number.isFinite(Date.parse(value));
}

function isMessage(value: unknown): value is AssistantChatMessage {
  if (!isRecord(value)) return false;
  return typeof value.id === 'string' && value.id.length > 0 &&
    (value.sender === 'user' || value.sender === 'assistant') &&
    typeof value.content === 'string' && isTimestamp(value.timestamp) &&
    (value.steps === undefined ||
      (Array.isArray(value.steps) && value.steps.every((step) => typeof step === 'string'))) &&
    (value.kbCitations === undefined ||
      (Array.isArray(value.kbCitations) && value.kbCitations.every((citation) =>
        isRecord(citation) && typeof citation.kbName === 'string' &&
        typeof citation.docName === 'string' && typeof citation.fileType === 'string'
      )));
}

function isConversation(value: unknown): value is AssistantConversation {
  if (!isRecord(value)) return false;
  return typeof value.id === 'string' && value.id.length > 0 &&
    typeof value.title === 'string' && value.title.length > 0 &&
    isTimestamp(value.createdAt) && isTimestamp(value.updatedAt) &&
    Array.isArray(value.messages) && value.messages.every(isMessage) &&
    new Set(value.messages.map((message) => message.id)).size === value.messages.length;
}

export function loadAssistantConversations(tenantKey: string): AssistantConversation[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(
      ASSISTANT_CONVERSATIONS_STORAGE_PREFIX + encodeURIComponent(tenantKey)
    );
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const seen = new Set<string>();
    return parsed.filter((conversation): conversation is AssistantConversation => {
      if (!isConversation(conversation) || seen.has(conversation.id)) return false;
      seen.add(conversation.id);
      return true;
    }).sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));
  } catch {
    return [];
  }
}

export function saveAssistantConversations(
  tenantKey: string,
  conversations: AssistantConversation[]
): boolean {
  if (typeof window === 'undefined') return false;
  try {
    // Other tabs may have created or continued a conversation since this snapshot loaded.
    const merged = new Map(
      loadAssistantConversations(tenantKey).map((conversation) => [conversation.id, conversation])
    );
    for (const conversation of conversations) {
      if (!isConversation(conversation)) continue;
      const stored = merged.get(conversation.id);
      if (!stored || Date.parse(conversation.updatedAt) >= Date.parse(stored.updatedAt)) {
        merged.set(conversation.id, conversation);
      }
    }
    const sorted = [...merged.values()].sort(
      (a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt)
    );
    window.localStorage.setItem(
      ASSISTANT_CONVERSATIONS_STORAGE_PREFIX + encodeURIComponent(tenantKey),
      JSON.stringify(sorted)
    );
    return true;
  } catch {
    return false;
  }
}

export function buildGeneralAssistantReply(
  query: string,
  cfg: DefaultAiConfig,
  overrideSteps?: string[]
): AssistantReply {
  const allCmds = flattenCommandsFromTree(cfg.commandTree);
  const qLower = query.trim().toLowerCase();
  const matchedCmd = allCmds.find(
    (c) =>
      (c.prompt && c.prompt.trim().toLowerCase() === qLower) ||
      c.label.trim().toLowerCase() === qLower ||
      (c.prompt && qLower.includes(c.label.trim().toLowerCase()))
  );

  const kbMatches = retrieveDefaultKbMatches(query, cfg.docs, 3);
  const completedTotal = cfg.docs.filter((d) => d.status === 'completed').length;

  const citations = kbMatches.map((m) => ({
    kbName: cfg.kbName,
    docName: m.doc.name,
    fileType: m.doc.fileType,
  }));

  if (overrideSteps && overrideSteps.length > 0) {
    return {
      content:
        kbMatches.length > 0
          ? `针对您咨询的问题【${query}】，已自动检索默认知识库（${cfg.kbName}）中的 ${kbMatches.length} 篇文档并整理排查方案：`
          : `针对您咨询的问题【${query}】，已结合预设知识指引整理排查步骤（如需连接实体硬件，请前往设备智能体大厅）：`,
      steps:
        kbMatches.length > 0
          ? [...overrideSteps, `知识库参考要点（${kbMatches[0].doc.name}）：${kbMatches[0].snippet}`]
          : overrideSteps,
      kbCitations: citations.length > 0 ? citations : undefined,
    };
  }

  if (matchedCmd || kbMatches.length > 0) {
    const steps: string[] = [];
    if (matchedCmd?.expectedReply) {
      steps.push(`预设指令参考方案（${matchedCmd.label}）：${matchedCmd.expectedReply}`);
    }
    kbMatches.forEach((m) => {
      steps.push(`【${m.doc.name}】${m.snippet}`);
    });
    if (steps.length === 1) {
      steps.push('核对终端供电状态与物理接线，确认波特率/协议参数匹配；如需实机调试，请前往设备智能体大厅连接设备。');
    }

    const leadContent =
      kbMatches.length > 0
        ? `已自动检索「${cfg.kbName}」（共 ${completedTotal} 篇已向量化文档），为您命中 ${kbMatches.length} 篇相关知识文件${
            matchedCmd ? `及预设指令【${matchedCmd.label}】` : ''
          }：`
        : `已匹配平台系统配置的预设指令【${matchedCmd?.label}】，知识指引如下：`;

    return {
      content: leadContent,
      steps,
      kbCitations: citations.length > 0 ? citations : undefined,
    };
  }

  return {
    content: `已自动检索「${cfg.kbName}」（${completedTotal} 篇已向量化文档），暂未命中完全匹配的专项条目，为您提供通用排查思路：`,
    steps: [
      '核对硬件设备供电电压、总线接线极性及通信波特率参数是否与实训手册一致',
      '检查默认知识库中是否已录入对应设备型号的技术手册与排错说明',
      '通用助手不支持直接对接实体硬件，如需连接设备或下发控制指令，请前往「设备智能体大厅」开启对应设备智能体',
    ],
  };
}
