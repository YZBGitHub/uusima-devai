import type { CommandTreeNode, ConnectionFieldConfig } from '../components/AgentDesignModal';
import { buildProtocolAiTools, type McpProtocol, type McpToolItem } from './mcpTemplates';

export function getBasicStepError(name: string, hardwareModel: string): string | null {
  if (!name.trim()) return '请填写智能体名称';
  if (name.trim().length > 50) return '智能体名称不能超过 50 个字符';
  if (!hardwareModel.trim()) return '请填写设备型号';
  if (hardwareModel.trim().length > 50) return '设备型号不能超过 50 个字符';
  return null;
}

export function getConnectionStepError(fields: ConnectionFieldConfig[]): string | null {
  const usedKeys = new Set<string>();
  for (const [index, field] of fields.entries()) {
    const name = field.name.trim();
    if (!name) return `请填写第 ${index + 1} 个连接项的名称`;
    const key = field.key.trim();
    if (!key) return `连接项「${name}」的英文 Key 不能为空`;
    if (!/^[A-Za-z][A-Za-z0-9_-]*$/.test(key)) {
      return `连接项「${name}」的 Key 须以英文字母开头，仅支持字母、数字、_ 或 -`;
    }
    if (usedKeys.has(key)) return `连接项 Key「${key}」重复，请使用唯一 Key`;
    usedKeys.add(key);

    if (field.type === 'select') {
      const options = field.options || [];
      if (options.length === 0 || options.some((option) => !option.trim())) {
        return `请为连接项「${name}」填写有效的下拉选项`;
      }
      if (new Set(options.map((option) => option.trim())).size !== options.length) {
        return `连接项「${name}」的下拉选项不能重复`;
      }
      // 空字符串表示未指定默认值，保持与连接项编辑器的初始值兼容。
      if (field.defaultValue && !options.includes(field.defaultValue)) {
        return `连接项「${name}」的默认值须在下拉选项中`;
      }
    }
  }
  return null;
}

export function getCommandTreeError(nodes: CommandTreeNode[]): string | null {
  for (const node of nodes) {
    if (!node.label.trim()) {
      return node.nodeType === 'category' ? '请填写指令分类名称' : '请填写指令名称';
    }
    const childError = getCommandTreeError(node.children || []);
    if (childError) return childError;
  }
  return null;
}

function detectProtocol(text: string): McpProtocol | null {
  if (/\bmqtt\b|消息订阅|遥测上报/i.test(text)) return 'MQTT';
  if (/\bhttps?\b|\brest(?:ful)?\b|webhook/i.test(text)) return 'HTTP';
  // 型号 USR-TCP232 使用 TCP 作为首选接入方式，避免被其中的 232 误判。
  if (/tcp|socket/i.test(text)) return 'TCP';
  if (/rs[\s_-]*232|\bat\+|串口\s*at/i.test(text)) return 'RS232';
  if (/rs[\s_-]*485|modbus|寄存器|电表/i.test(text)) return 'RS485';
  return null;
}

export function inferAgentProtocol(text: string, fallback: McpProtocol = 'RS485'): McpProtocol {
  const explicit = detectProtocol(text);
  if (explicit) return explicit;
  // 型号规则仅用于新建设计的初始建议，用户仍可在工具配置中调整协议。
  if (/\b(?:usr[-_\s]*)?(?:m100|lg206)\b/i.test(text)) return 'MQTT';
  if (/\belite[-_\s]*ec66\b|\bnl[-_\s]*agv\b/i.test(text)) return 'TCP';
  if (/ai[-_\s]*frontend|\brfid\b/i.test(text)) return 'HTTP';
  return fallback;
}

function getToolProtocol(tool: McpToolItem): McpProtocol | null {
  const protocol = tool.protocol?.trim().toLowerCase();
  if (protocol === 'mqtt') return 'MQTT';
  if (protocol === 'http' || protocol === 'https') return 'HTTP';
  if (protocol === 'tcp') return 'TCP';
  if (protocol === 'modbus' || protocol === 'rs485') return 'RS485';
  if (protocol === 'rs232') return 'RS232';
  return detectProtocol(`${tool.name} ${tool.category || ''} ${tool.addressOrCode || ''}`);
}

export function matchDefaultAgentTools(
  hardwareModel: string,
  tools: McpToolItem[]
): { protocol: McpProtocol; tools: McpToolItem[] } {
  const protocol = inferAgentProtocol(hardwareModel);
  const matched = tools.filter((tool) => getToolProtocol(tool) === protocol);
  if (matched.length > 0) return { protocol, tools: matched };

  // 优先复用现有可编辑模板，不修改调用者提供的工具或已保存设计。
  const fallbackProtocol = tools.map(getToolProtocol).find((value) => value !== null);
  if (fallbackProtocol) {
    return {
      protocol: fallbackProtocol,
      tools: tools.filter((tool) => getToolProtocol(tool) === fallbackProtocol),
    };
  }
  if (tools.length > 0) return { protocol, tools: [tools[0]] };
  return { protocol, tools: buildProtocolAiTools(protocol, hardwareModel, undefined, '系统内置') };
}
