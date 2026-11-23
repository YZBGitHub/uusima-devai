import assert from 'node:assert/strict';
import test from 'node:test';
import { createAgentToolProposal, getAgentToolChanges, readAgentToolDocument } from './agentToolAssistant';
import type { McpToolItem } from './mcpTemplates';

function fixture() {
  const tools: McpToolItem[] = [
    {
      id: 'reader', name: 'read_temperature', description: '读取温度保持寄存器',
      protocol: 'RS485', addressOrCode: '0x0010', enabled: true,
      timeout_seconds: 10, interfaces: [{ id: 'r1', methodName: 'read', paramSpec: 'address: 0x0010' }],
    },
    {
      id: 'writer', name: 'write_relay', description: '写入线圈控制继电器',
      protocol: 'RS485', addressOrCode: '0x0001', enabled: true,
      timeout_seconds: 15, interfaces: [],
    },
  ];
  return { hardwareModel: 'ECU-1251', protocol: 'RS485' as const, tools, selectedToolId: 'reader' };
}

test('单工具和全部工具超时修改均不自动改动原列表', () => {
  const request = fixture();
  const original = structuredClone(request.tools);
  const selected = createAgentToolProposal({ ...request, prompt: '把选中工具超时改为30秒' }).proposal!;
  assert.equal(selected.tools[0].timeout_seconds, 30);
  assert.equal(selected.tools[1].timeout_seconds, 15);
  assert.deepEqual(request.tools, original);
  const all = createAgentToolProposal({ ...request, prompt: '把所有工具超时时间设为 60 秒' }).proposal!;
  assert.ok(all.tools.every((tool) => tool.timeout_seconds === 60));
  assert.equal(all.changes.length, 2);
});

test('消息中明确指定的名称优先于左侧选中项', () => {
  const request = fixture();
  const proposal = createAgentToolProposal({ ...request, prompt: '停用 write_relay' }).proposal!;
  assert.equal(proposal.tools[0].enabled, true);
  assert.equal(proposal.tools[1].enabled, false);
  assert.equal(proposal.changes[0].name, 'write_relay');
});

test('未明确目标时询问用户，删除必须命中明确目标', () => {
  const request = { ...fixture(), selectedToolId: null };
  assert.equal(createAgentToolProposal({ ...request, prompt: '超时改为30秒' }).proposal, undefined);
  const removed = createAgentToolProposal({ ...request, prompt: '删除 write_relay' }).proposal!;
  assert.deepEqual(removed.tools.map((tool) => tool.id), ['reader']);
  assert.equal(removed.changes[0].type, '移除');
});

test('拒绝越界超时、无效QoS、从站地址', () => {
  for (const prompt of ['超时改为301秒', '超时改为0秒', '超时改为500毫秒', 'QoS改为9', '从站地址改为248']) {
    assert.equal(createAgentToolProposal({ ...fixture(), prompt }).proposal, undefined, prompt);
  }
  const milliseconds = createAgentToolProposal({ ...fixture(), prompt: '超时改为3000ms' }).proposal!;
  assert.equal(milliseconds.tools[0].timeout_seconds, 3);
});

test('工具重命名保留标识约束并拒绝重名', () => {
  const request = fixture();
  assert.equal(createAgentToolProposal({ ...request, prompt: '名称改为write_relay' }).proposal, undefined);
  assert.equal(createAgentToolProposal({ ...request, prompt: '名称改为温度工具' }).proposal, undefined);
  assert.equal(createAgentToolProposal({ ...request, prompt: '名称改为ReadTemp' }).proposal, undefined);
  const renamed = createAgentToolProposal({ ...request, prompt: '名称改为read_room_temperature' }).proposal!;
  assert.equal(renamed.tools[0].name, 'read_room_temperature');
  assert.equal(renamed.tools[0].id, 'reader');
});

test('只读配置排除写入控制工具，保留HTTP GET与MQTT订阅', () => {
  const request = fixture();
  const tools: McpToolItem[] = [
    ...request.tools,
    { id: 'http', name: 'get_status', description: '查询状态', protocol: 'HTTP', httpMethod: 'GET', interfaces: [] },
    { id: 'mqtt', name: 'subscribe_status', description: '订阅状态', protocol: 'MQTT', mqttDirection: 'subscribe', interfaces: [] },
  ];
  const result = createAgentToolProposal({ ...request, tools, prompt: '只保留读取和查询工具' }).proposal!;
  assert.deepEqual(result.tools.map((tool) => tool.id), ['reader', 'http', 'mqtt']);
});

test('多轮草案调整继承上一轮生成结果，确认差异为最终配置', () => {
  const request = { ...fixture(), tools: [], selectedToolId: null };
  const generated = createAgentToolProposal({ ...request, prompt: '新增读取温度的Modbus工具，寄存器为0x0020' }).proposal!;
  assert.equal(generated.tools.length, 1);
  const first = generated.tools[0];
  assert.match(first.name, /^[a-z][a-z0-9_]*$/);
  assert.equal(first.commandPayload, undefined);
  const adjusted = createAgentToolProposal({ ...request, tools: generated.tools, selectedToolId: first.id, prompt: '超时改为30秒' }).proposal!;
  const renamed = createAgentToolProposal({ ...request, tools: adjusted.tools, selectedToolId: first.id, prompt: '名称改为read_workshop_temperature' }).proposal!;
  assert.equal(renamed.tools[0].id, first.id);
  assert.equal(renamed.tools[0].timeout_seconds, 30);
  assert.equal(renamed.tools[0].name, 'read_workshop_temperature');
  assert.deepEqual(getAgentToolChanges([], renamed.tools).map((change) => change.type), ['新增']);
  assert.equal(request.tools.length, 0);
});

test('同名文档不同正文生成不同地址，并记录正文依据', () => {
  const request = fixture();
  const from = (address: string) => createAgentToolProposal({
    ...request, prompt: '根据手册生成工具',
    documents: [{ name: '同一份手册.md', text: `Modbus RTU\n温度保持寄存器地址：${address}，功能码：0x03` }],
  }).proposal!;
  const first = from('0x0020');
  const second = from('0x0040');
  assert.equal(first.tools.at(-1)?.addressOrCode, '0x0020');
  assert.equal(second.tools.at(-1)?.addressOrCode, '0x0040');
  assert.equal(first.changes.length, 1, '功能码不应被误识别成另一个寄存器地址');
  assert.equal(first.tools.at(-1)?.modbusFunctionCode, '0x03');
  assert.equal(first.tools.at(-1)?.commandPayload, undefined);
  assert.match(first.sources[0].excerpt, /0x0020/);
});

test('从文档正文读取MQTT实际Topic、发布方向与QoS', () => {
  const result = createAgentToolProposal({
    ...fixture(), prompt: '根据规格书生成工具',
    documents: [{ name: 'spec.txt', text: 'MQTT\n下行发布主题\nTopic: classroom/sensors/down\nQoS: 2' }],
  }).proposal!;
  const tool = result.tools.at(-1)!;
  assert.equal(tool.protocol, 'MQTT');
  assert.equal(tool.addressOrCode, 'classroom/sensors/down');
  assert.equal(tool.mqttDirection, 'publish');
  assert.equal(tool.mqttQos, '2');
  assert.equal(tool.payloadTemplate, undefined);
  assert.match(tool.name, /^[a-z][a-z0-9_]*$/);
});

test('保留文档中HTTP非api前缀路径和请求方法', () => {
  const result = createAgentToolProposal({
    ...fixture(), prompt: '根据手册生成工具',
    documents: [{ name: 'spec.txt', text: 'HTTP 接口\nGET /v1/status\nPOST /v1/control' }],
  }).proposal!;
  const status = result.tools.find((tool) => tool.addressOrCode === '/v1/status')!;
  const control = result.tools.find((tool) => tool.addressOrCode === '/v1/control')!;
  assert.equal(status.httpMethod, 'GET');
  assert.equal(control.httpMethod, 'POST');
});

test('无接口正文与未知需求不会悄悄生成模板', () => {
  const request = fixture();
  assert.equal(createAgentToolProposal({ ...request, prompt: '帮我写课程报告' }).proposal, undefined);
  assert.equal(createAgentToolProposal({ ...request, prompt: '生成一份报告' }).proposal, undefined);
  const noFacts = createAgentToolProposal({ ...request, prompt: '根据手册生成工具', documents: [{ name: 'manual.md', text: '本设备外形尺寸100毫米。' }] });
  assert.equal(noFacts.proposal, undefined);
  assert.match(noFacts.message, /尚未找到/);
});

test('明确引用手册的地址调整读取对应正文功能码，保留无关配置', () => {
  const request = fixture();
  const documents = [{ name: 'manual.md', text: 'Modbus RTU\n温度保持寄存器地址：0x0010，功能码：0x03\n湿度输入寄存器地址：0x0040，功能码：0x04' }];
  const result = createAgentToolProposal({ ...request, prompt: '根据手册把寄存器地址改为0x0040', documents }).proposal!;
  assert.equal(result.tools.length, request.tools.length);
  assert.equal(result.tools[0].id, 'reader');
  assert.equal(result.tools[0].addressOrCode, '0x0040');
  assert.equal(result.tools[0].modbusFunctionCode, '0x04');
  assert.equal(result.tools[0].timeout_seconds, 10);
  assert.match(result.sources[0].excerpt, /湿度输入寄存器/);
  assert.equal(createAgentToolProposal({ ...request, prompt: '根据手册把寄存器地址改为0x0099', documents }).proposal, undefined);
});

test('读取真实DOCX包内正文，正文可用于生成工具', async () => {
  // Minimal OOXML document: MQTT / Topic: workshop/sensors/up / QoS: 1.
  const bytes = Buffer.from('UEsDBBQAAAAIAFCec13MVIwQ4AAAAJwBAAATAAAAW0NvbnRlbnRfVHlwZXNdLnhtbH2Qy07DMBBFf8XyFsUTukAIJekCyhJYlA+w7Eli4Zc8bil/z6QtXaDC0r6PM7rd+hC82GMhl2Ivb1UrBUaTrItTL9+3z829XA/d9isjCbZG6uVca34AIDNj0KRSxsjKmErQlZ9lgqzNh54QVm17BybFirE2demQQ/eEo975KjYH/j5hC3qS4vFkXFi91Dl7Z3RlHfbR/qI0Z4Li5NFDs8t0wwYJVwmL8jfgnHvlHYqzKN50qS86sAs+U7Fgk9kFTqr/a67cmcbRGbzkl7ZckkEiHjh4dVGCdvHnfjjOPXwDUEsDBBQAAAAIAFCec102V97cogAAABgBAAALAAAAX3JlbHMvLnJlbHONzzsOwjAMBuCrRN6pCwNCqGkXhNQVlQNEiZtGNA8l4XV7MjBQxMBo+/dnuekedmY3isl4x2Fd1cDISa+M0xzOw3G1g65tTjSLXBJpMiGxsuIShynnsEdMciIrUuUDuTIZfbQilzJqDEJehCbc1PUW46cBS5P1ikPs1RrY8Az0j+3H0Ug6eHm15PKPE1+JIouoKXO4+6hQvdtVYQHbBhcvti9QSwMEFAAAAAgAUJ5zXSbAGRCvAAAAHgEAABEAAAB3b3JkL2RvY3VtZW50LnhtbIWPzwrCMAzGX6X07jI9iJT9uXnzMKwPMLu6DdemNJ3Tt7cVRBDByy/5yJePpKjvZmI37WlEW/J1lnOmrcJutH3JT3K/2vG6KhbRoZqNtoFFvyWxlHwIwQkAUoM2LWXotI2zC3rThih9Dwv6znlUmijGmQk2eb4F046Wp8gzdo9UXYJPCNWhkbKA1CX6F923SaIblWAx/koDOiBtCT3B7P6uNngUbP3DBu974PNr9QRQSwECFAMUAAAACABQnnNdzFSMEOAAAACcAQAAEwAAAAAAAAAAAAAAgAEAAAAAW0NvbnRlbnRfVHlwZXNdLnhtbFBLAQIUAxQAAAAIAFCec102V97cogAAABgBAAALAAAAAAAAAAAAAACAAREBAABfcmVscy8ucmVsc1BLAQIUAxQAAAAIAFCec10mwBkQrwAAAB4BAAARAAAAAAAAAAAAAACAAdwBAAB3b3JkL2RvY3VtZW50LnhtbFBLBQYAAAAAAwADALkAAAC6AgAAAAA=', 'base64');
  const text = await readAgentToolDocument(new File([bytes], 'real-manual.docx'));
  assert.match(text, /Topic: workshop\/sensors\/up/);
  const generated = createAgentToolProposal({ ...fixture(), prompt: '根据手册生成工具', documents: [{ name: 'real-manual.docx', text }] }).proposal!;
  assert.equal(generated.tools.at(-1)?.addressOrCode, 'workshop/sensors/up');
  assert.equal(generated.tools.at(-1)?.mqttQos, '1');
});

test('TXT和MD读取真实正文，拒绝空文件、旧DOC及超限文件', async () => {
  assert.equal(await readAgentToolDocument(new File(['Topic: room/air/up'], 'spec.txt')), 'Topic: room/air/up');
  assert.equal(await readAgentToolDocument(new File(['# 操作手册\n寄存器 0x0010'], 'manual.md')), '# 操作手册\n寄存器 0x0010');
  await assert.rejects(readAgentToolDocument(new File([''], 'empty.md')), /未读取到正文/);
  await assert.rejects(readAgentToolDocument(new File(['binary'], 'legacy.doc')), /请选择/);
  await assert.rejects(readAgentToolDocument({ name: 'huge.pdf', size: 20 * 1024 * 1024 + 1 } as File), /超过 20MB/);
});
