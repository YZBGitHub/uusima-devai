/// <reference types="vite/client" />
import { inferAgentProtocol } from './agentDesignWizard';
import {
  buildProtocolAiTools,
  formatMcpTimestamp,
  generateMcpToolsFromPrompt,
  type McpProtocol,
  type McpToolItem,
} from './mcpTemplates';

export interface AgentToolDocument {
  name: string;
  text: string;
}

export interface AgentToolChange {
  type: '新增' | '修改' | '移除';
  name: string;
  detail: string;
}

export interface AgentToolProposal {
  tools: McpToolItem[];
  changes: AgentToolChange[];
  sources: Array<{ name: string; excerpt: string }>;
}

interface AssistantRequest {
  prompt: string;
  hardwareModel: string;
  protocol: McpProtocol;
  tools: McpToolItem[];
  selectedToolId?: string | null;
  documents?: AgentToolDocument[];
}

interface AssistantResult {
  message: string;
  proposal?: AgentToolProposal;
}

const MAX_DOCUMENT_SIZE = 20 * 1024 * 1024;
const MAX_DOCUMENT_TEXT = 600000;
let sequence = 0;
const nextId = () => `agent-tool-${Date.now()}-${++sequence}`;

/** Extract file contents locally. No document bytes are sent to a remote service. */
export async function readAgentToolDocument(file: File): Promise<string> {
  if (file.size > MAX_DOCUMENT_SIZE) throw new Error('文件超过 20MB，请拆分后上传');
  const extension = file.name.split('.').pop()?.toLowerCase();
  let text = '';
  if (extension === 'txt' || extension === 'md' || extension === 'markdown') {
    text = await file.text();
  } else if (extension === 'docx') {
    const imported = await import('mammoth/mammoth.browser.js');
    const mammoth = imported.default || imported;
    const result = await mammoth.extractRawText({ arrayBuffer: await file.arrayBuffer() });
    text = result.value;
  } else if (extension === 'pdf') {
    const [pdfjs, worker] = await Promise.all([
      import('pdfjs-dist'),
      import('pdfjs-dist/build/pdf.worker.min.mjs?url'),
    ]);
    pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
    const loading = pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) });
    try {
      const pdf = await loading.promise;
      if (pdf.numPages > 200) throw new Error('PDF 超过 200 页，请上传相关章节');
      const pages: string[] = [];
      let length = 0;
      for (let index = 1; index <= pdf.numPages; index++) {
        const page = await pdf.getPage(index);
        const content = await page.getTextContent();
        const pageText = content.items.map((item) => 'str' in item ? `${item.str}${item.hasEOL ? '\n' : ' '}` : '').join('');
        length += pageText.length;
        if (length > MAX_DOCUMENT_TEXT) throw new Error('文档文本过长，请上传相关章节');
        pages.push(pageText);
        page.cleanup();
      }
      text = pages.join('\n');
    } finally {
      await loading.destroy();
    }
  } else {
    throw new Error('请选择 PDF、DOCX、TXT 或 Markdown 文件');
  }
  text = text.replace(/\u0000/g, '').trim();
  if (!text) throw new Error('未读取到正文；扫描版文件请转换为可复制文本的 PDF 或 TXT');
  if (text.length > MAX_DOCUMENT_TEXT) throw new Error('文档文本过长，请上传相关章节');
  return text;
}

function isReadOnlyTool(tool: McpToolItem): boolean {
  if (tool.httpMethod) return tool.httpMethod === 'GET';
  if (tool.mqttDirection) return tool.mqttDirection === 'subscribe';
  if (/写|控制|重启|复位|修改|设置|校准|输出|publish|write|reset|reboot|control|set_/i.test(`${tool.name} ${tool.description}`)) return false;
  return /读|查询|采集|监测|状态|订阅|告警|read|query|status|subscribe|get_/i.test(`${tool.name} ${tool.description}`);
}

function selectTargets(request: AssistantRequest): McpToolItem[] {
  const { prompt, tools, selectedToolId } = request;
  if (/全部|所有|每个|统一/.test(prompt)) return tools;
  const named = tools.filter((tool) => prompt.includes(tool.name));
  if (named.length) return named;
  const ordinal = prompt.match(/第\s*(\d+)\s*个/);
  if (ordinal) return tools[Number(ordinal[1]) - 1] ? [tools[Number(ordinal[1]) - 1]] : [];
  const selected = tools.find((tool) => tool.id === selectedToolId);
  if (selected) return [selected];
  const keyword = prompt.match(/温度|湿度|继电器|告警|报警|保持寄存器|线圈|重启/);
  if (keyword) {
    const matched = tools.filter((tool) => `${tool.name} ${tool.description}`.includes(keyword[0]));
    if (matched.length) return matched;
  }
  return tools.length === 1 ? tools : [];
}

interface DocumentFact {
  protocol: McpProtocol;
  text: string;
  address: string;
  source: string;
  method?: McpToolItem['httpMethod'];
  direction?: McpToolItem['mqttDirection'];
  qos?: McpToolItem['mqttQos'];
  functionCode?: string;
}

function extractDocumentFacts(documents: AgentToolDocument[], fallback: McpProtocol): DocumentFact[] {
  const facts: DocumentFact[] = [];
  const seen = new Set<string>();
  for (const document of documents) {
    const protocol = inferAgentProtocol(document.text, fallback);
    const lines = document.text.split(/\n|[。；;]/).map((line) => line.trim()).filter(Boolean);
    for (const [index, line] of lines.entries()) {
      const context = `${lines[index - 1] || ''} ${line} ${lines[index + 1] || ''}`;
      const httpMatches = [...line.matchAll(/\b(GET|POST|PUT|DELETE)\s+(https?:\/\/[^\s，。)]+|\/[A-Za-z0-9_{}./?=&-]+)/gi)];
      const url = line.match(/https?:\/\/[^\s，。)]+|\/api\/[A-Za-z0-9_{}./?=&-]+/);
      const topic = line.match(/(?:topic|主题)\s*(?:[:：=]|为)?\s*["'`]?([A-Za-z0-9_+$#{}.-]+(?:\/[A-Za-z0-9_+$#{}.-]+)+)/i);
      const registers = /寄存器|register|地址表|modbus/i.test(context)
        ? [...line.matchAll(/0x[0-9a-f]{2,4}\b/gi)].filter((match) => !/(?:功能码|function\s*code)\s*[:：=]?\s*$/i.test(line.slice(0, match.index)))
        : [];
      const at = line.match(/\bAT\+[A-Z0-9_]+[?=]?[^\s，。;]*/i);
      const add = (kind: McpProtocol, address: string, method?: McpToolItem['httpMethod']) => {
        const signature = `${kind}:${method || ''}:${address}`;
        if (seen.has(signature)) return;
        seen.add(signature);
        const direction = /下行|发布|publish|\/(?:cmd|down|set)(?:\/|\b)/i.test(context) ? 'publish'
          : /上行|订阅|subscribe|telemetry|\/(?:up|status)(?:\/|\b)/i.test(context) ? 'subscribe' : undefined;
        const qos = context.match(/qos\s*[:：=]?\s*([012])\b/i)?.[1] as McpToolItem['mqttQos'];
        const codePattern = /(?:功能码|function\s*code)\s*[:：=]?\s*(0x[0-9a-f]{2})/i;
        const explicitCode = line.match(codePattern)?.[1] || (lines[index - 1] || '').match(codePattern)?.[1];
        const functionCode = explicitCode || (/输入寄存器/.test(line) ? '0x04' : /保持寄存器/.test(line) ? '0x03' : undefined);
        facts.push({ protocol: kind, address, text: line.slice(0, 400), source: document.name, method, direction, qos, functionCode });
      };
      if (httpMatches.length) httpMatches.forEach((match) => add('HTTP', match[2], match[1].toUpperCase() as McpToolItem['httpMethod']));
      else if (url) add('HTTP', url[0], /POST|下发|写入/i.test(context) ? 'POST' : 'GET');
      else if (topic) add('MQTT', topic[1]);
      else if (registers.length) registers.forEach((match) => add('RS485', match[0]));
      else if (at) add('RS232', at[0]);
      else if (protocol === 'TCP' && /指令|命令|command|报文/i.test(context)) {
        const frame = line.match(/\b(?:[0-9a-f]{2}\s+){3,}[0-9a-f]{2}\b/i);
        if (frame) add('TCP', frame[0]);
      }
      if (facts.length >= 16) return facts;
    }
  }
  return facts;
}

function createToolFromFact(fact: DocumentFact, model: string): McpToolItem {
  const generated = generateMcpToolsFromPrompt(fact.protocol, model, `${fact.text} ${fact.address}`).tools[0];
  return {
    ...generated,
    id: nextId(),
    name: generatedToolName(generated, fact.address),
    addressOrCode: fact.address,
    ...(fact.method ? { httpMethod: fact.method } : {}),
    description: `文档「${fact.source}」：${fact.text}`,
    // 此处生成配置草案，不生成未经设备确认的执行脚本或校验帧。
    commandPayload: fact.protocol === 'RS232' || fact.protocol === 'TCP' ? fact.address : undefined,
    responsePattern: undefined,
    payloadTemplate: undefined,
    slaveAddress: undefined,
    modbusFunctionCode: fact.functionCode,
    mqttDirection: fact.protocol === 'MQTT' ? fact.direction : undefined,
    mqttQos: fact.protocol === 'MQTT' ? fact.qos : undefined,
    httpHeaders: undefined,
    interfaces: generated.interfaces.map((entry) => ({
      ...entry,
      id: nextId(),
      paramSpec: `${fact.method || fact.protocol} ${fact.address}`,
    })),
  };
}

function generatedToolName(tool: McpToolItem, address = ''): string {
  const method = tool.interfaces[0]?.methodName || `${tool.protocol || 'agent'}_tool`;
  const suffix = address.toLowerCase().replace(/https?:\/\//, '').replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(-48);
  const base = method.toLowerCase().replace(/[^a-z0-9_]/g, '_').replace(/_+/g, '_');
  return `${/^[a-z]/.test(base) ? base : `agent_${base}`}${suffix ? `_${suffix}` : ''}`;
}

export function getAgentToolChanges(previous: McpToolItem[], next: McpToolItem[]): AgentToolChange[] {
  const changes: AgentToolChange[] = [];
  next.forEach((tool) => {
    const old = previous.find((item) => item.id === tool.id);
    if (!old) changes.push({ type: '新增', name: tool.name, detail: `${tool.protocol || ''} ${tool.addressOrCode || ''}`.trim() });
    else if (JSON.stringify(old) !== JSON.stringify(tool)) {
      const details: string[] = [];
      if (old.name !== tool.name) details.push(`名称：${old.name} → ${tool.name}`);
      if (old.protocol !== tool.protocol) details.push(`协议：${tool.protocol}`);
      if (old.timeout_seconds !== tool.timeout_seconds) details.push(`超时：${tool.timeout_seconds} 秒`);
      if (old.enabled !== tool.enabled) details.push(tool.enabled === false ? '停用' : '启用');
      if (old.addressOrCode !== tool.addressOrCode) details.push(`地址：${tool.addressOrCode}`);
      if (old.slaveAddress !== tool.slaveAddress) details.push(`从站：${tool.slaveAddress}`);
      if (old.mqttQos !== tool.mqttQos) details.push(`QoS：${tool.mqttQos}`);
      if (old.concurrency !== tool.concurrency) details.push(tool.concurrency === 'parallel' ? '并行执行' : '串行执行');
      if (old.risk !== tool.risk) details.push(`风险级别：${tool.risk}`);
      changes.push({ type: '修改', name: tool.name, detail: details.join('；') || tool.description });
    }
  });
  previous.filter((tool) => !next.some((item) => item.id === tool.id)).forEach((tool) => changes.push({ type: '移除', name: tool.name, detail: tool.protocol || '' }));
  return changes;
}

export function createAgentToolProposal(request: AssistantRequest): AssistantResult {
  const prompt = request.prompt.trim();
  const tools = request.tools;
  const documents = request.documents || [];
  const protocol = inferAgentProtocol(prompt, request.protocol);
  let next = tools.map((tool) => ({ ...tool }));
  let message = '';
  let sources: AgentToolProposal['sources'] = [];

  const finish = (): AssistantResult => {
    const changes = getAgentToolChanges(tools, next);
    return changes.length ? { message, proposal: { tools: next, changes, sources } } : { message: '现有工具已符合要求，无需修改。' };
  };

  if (/只读|只保留.*(?:读取|查询|订阅)|仅保留.*(?:读取|查询|订阅)/.test(prompt)) {
    next = next.filter(isReadOnlyTool);
    if (!next.length) return { message: '当前列表没有可识别的只读工具，请先生成读取或查询工具。' };
    message = '已整理只读工具，确认后移除写入和控制类工具。';
    return finish();
  }

  const timeout = prompt.match(/超时(?:时间)?\s*(?:设置为|设置成|调整为|改为|改成|设为|为|是|[:：=])?\s*(\d+(?:\.\d+)?)\s*(毫秒|ms|秒|s)?/i);
  const qos = prompt.match(/qos\s*(?:设置为|调整为|改为|改成|设为|为|[:：=])?\s*(\d+)/i);
  const rename = prompt.match(/(?:重命名|名称|名字)\s*(?:改为|改成|设为|为|叫|[:：=])\s*["“]?([^"”\n，。；]+)/);
  const topic = prompt.match(/(?:topic|主题)\s*(?:设置为|调整为|改为|改成|设为|为|[:：=])?\s*["'`]?([A-Za-z0-9_+$#{}.-]+(?:\/[A-Za-z0-9_+$#{}.-]+)+)/i);
  const address = prompt.match(/寄存器(?:地址)?\s*(?:设置为|调整为|改为|改成|设为|为|[:：=])?\s*(0x[0-9a-f]{1,4})\b/i);
  const slave = prompt.match(/(?:从站|站号)(?:地址)?\s*(?:设置为|调整为|改为|改成|设为|为|[:：=])?\s*(0x[0-9a-f]+|\d+)/i);
  const url = prompt.match(/https?:\/\/[^\s，。"'`]+/i);
  const explicitProtocol = /(?:协议|protocol).*(?:改|设|调整)|(?:改为|改成|切换到)\s*(?:mqtt|http|tcp|rs[ -]?[24][38][25]|modbus)/i.test(prompt);
  const enabledAction = /停用|禁用|关闭工具/.test(prompt) ? false : /启用|开启工具/.test(prompt) ? true : undefined;
  const deletion = /删除|移除/.test(prompt);
  const concurrency = /并行/.test(prompt) ? 'parallel' : /串行|顺序执行/.test(prompt) ? 'sequential' : undefined;
  const risk = /低风险/.test(prompt) ? 'low' : /中风险/.test(prompt) ? 'medium' : /高风险/.test(prompt) ? 'high' : undefined;
  const mutation = timeout || qos || rename || topic || address || slave || url || explicitProtocol || enabledAction !== undefined || deletion || concurrency || risk;
  const generation = /生成|新增|添加|创建|重新匹配|推荐工具/.test(prompt);
  const referencesDocuments = documents.length > 0 && /(?:根据|按照|依据|参照|按).*(?:文档|手册|规格书)|(?:文档|手册|规格书).*(?:调整|更新|生成|配置|创建)/.test(prompt);

  if (mutation && !generation && !referencesDocuments) {
    if (timeout) {
      const seconds = Number(timeout[1]) / (/毫秒|ms/i.test(timeout[2] || '') ? 1000 : 1);
      if (!Number.isFinite(seconds) || seconds < 1 || seconds > 300) return { message: '超时范围为 1–300 秒，请提供范围内的数值。' };
    }
    if (qos && !['0', '1', '2'].includes(qos[1])) return { message: 'MQTT QoS 仅支持 0、1、2。' };
    if (slave && (Number(slave[1]) < 1 || Number(slave[1]) > 247)) return { message: 'Modbus 从站地址范围为 1–247。' };
    const targets = selectTargets(request);
    if (!targets.length) return { message: '请先在左侧选中工具，或在消息中写出工具名称；批量修改可说“所有工具”。' };
    if (rename && targets.length > 1) return { message: '请先选中一个工具再修改名称。' };
    if (rename && !/^[a-z][a-z0-9_]*$/.test(rename[1].trim())) return { message: '工具标识需以小写字母开头，仅支持小写字母、数字和下划线，例如 read_temperature。' };
    const targetIds = new Set(targets.map((tool) => tool.id));
    if (deletion) next = next.filter((tool) => !targetIds.has(tool.id));
    else {
      next = next.map((tool) => {
        if (!targetIds.has(tool.id)) return tool;
        const newAddress = topic?.[1] || address?.[1] || url?.[0];
        const updated: McpToolItem = {
          ...tool,
          ...(timeout ? { timeout_seconds: Number(timeout[1]) / (/毫秒|ms/i.test(timeout[2] || '') ? 1000 : 1) } : {}),
          ...(qos ? { mqttQos: qos[1] as McpToolItem['mqttQos'] } : {}),
          ...(rename ? { name: rename[1].trim() } : {}),
          ...(enabledAction !== undefined ? { enabled: enabledAction } : {}),
          ...(concurrency ? { concurrency } : {}),
          ...(risk ? { risk } : {}),
          ...(explicitProtocol ? { protocol } : {}),
          ...(newAddress ? { addressOrCode: newAddress } : {}),
          ...(slave ? { slaveAddress: `0x${Number(slave[1]).toString(16).padStart(2, '0').toUpperCase()}` } : {}),
        };
        if (address || slave || explicitProtocol) {
          // 地址或协议变更后，旧帧及校验值不再适用，避免保存互相冲突的指令。
          updated.commandPayload = undefined;
          updated.responsePattern = undefined;
        }
        if (newAddress) {
          const oldAddress = tool.addressOrCode;
          updated.interfaces = tool.interfaces.map((entry) => ({ ...entry, paramSpec: oldAddress ? entry.paramSpec.replaceAll(oldAddress, newAddress) : `${entry.paramSpec}; address: ${newAddress}` }));
        }
        return updated;
      });
    }
    if (new Set(next.map((tool) => tool.name)).size !== next.length) return { message: '工具名称与现有工具重复，请换一个名称。' };
    message = '已整理工具修改，确认后应用到左侧列表。';
    return finish();
  }

  if (documents.length && /生成|新增|添加|创建|根据|手册|规格书|文档|调整|更新|配置/.test(prompt)) {
    let facts = extractDocumentFacts(documents, protocol);
    if (!facts.length) return { message: `已读取 ${documents.length} 份文档，尚未找到可识别的寄存器地址、MQTT Topic、HTTP 接口或 AT 指令。请补充相应参数，或上传包含接口定义的章节。` };
    const requestedAddress = topic?.[1] || address?.[1] || url?.[0];
    if (referencesDocuments && requestedAddress) {
      facts = facts.filter((fact) => fact.address === requestedAddress || (/^0x/i.test(fact.address) && Number(fact.address) === Number(requestedAddress)));
      if (!facts.length) return { message: `文档正文中未找到接口「${requestedAddress}」，请核对地址或补充对应章节。` };
    }
    const generated = facts.map((fact) => createToolFromFact(fact, request.hardwareModel));
    if (/调整|更新|替换|修改|改为|改成|设为|设置|当前|选中/.test(prompt) && !generation) {
      const targets = selectTargets(request);
      if (targets.length !== 1) return { message: '请先在左侧选中一个要根据文档调整的工具。' };
      const target = targets[0];
      const relevant = generated.filter((tool) => tool.addressOrCode === target.addressOrCode);
      if (relevant.length !== 1 && generated.length !== 1) return { message: '文档包含多个接口，请说明要使用的寄存器地址、Topic 或接口地址，再调整选中的工具。' };
      const replacement = relevant[0] || generated[0];
      next = next.map((tool) => tool.id === target.id ? { ...tool, ...replacement, id: tool.id, name: tool.name, enabled: tool.enabled } : tool);
    } else {
      for (const tool of generated) {
        const existing = next.find((item) => item.addressOrCode === tool.addressOrCode && (item.protocol || '').toLowerCase() === (tool.protocol || '').toLowerCase());
        if (existing) next = next.map((item) => item.id === existing.id ? { ...item, ...tool, id: item.id, name: item.name } : item);
        else next.push(tool);
      }
    }
    sources = facts.map((fact) => ({ name: fact.source, excerpt: fact.text }));
    message = `已从文档正文提取 ${facts.length} 个接口配置草案，请核对后确认应用。执行脚本与设备应答规则仍需按设备验证。`;
    return finish();
  }

  if (generation) {
    const knownRequest = /默认|标准|匹配|推荐|温度|湿度|传感|寄存器|线圈|继电器|状态|遥测|告警|报警|查询|采集|订阅|发布|mqtt|http|tcp|rs[ -]?[24][38][25]|modbus|AT\+/i.test(prompt);
    if (!knownRequest) return { message: '请补充要配置的设备能力和协议，例如“新增读取温度的 Modbus 工具，寄存器为 0x0010”，也可以上传接口说明。' };
    const generated = /默认|标准|匹配|推荐/.test(prompt)
      ? buildProtocolAiTools(protocol, request.hardwareModel)
      : generateMcpToolsFromPrompt(protocol, request.hardwareModel, prompt).tools;
    next = [...next];
    generated.forEach((tool) => {
      const candidate: McpToolItem = {
        ...tool,
        id: nextId(),
        name: generatedToolName(tool),
        description: tool.description || tool.name,
        addedAt: formatMcpTimestamp(),
        commandPayload: protocol === 'RS232' && /AT\+/i.test(prompt) ? prompt.match(/AT\+[A-Z0-9_?=,]+/i)?.[0] : undefined,
        responsePattern: undefined,
      };
      if (next.some((item) => item.name === candidate.name)) candidate.name = `${candidate.name}_${next.length + 1}`;
      next.push(candidate);
    });
    message = '已按本地协议模板整理配置草案；未提供的地址和参数为示例值，请核对后确认应用。';
    return finish();
  }

  return { message: '可以生成工具，或调整超时、启停、名称、协议、地址、QoS 和执行方式。请说明具体修改，也可以上传设备规格书或操作手册。' };
}
