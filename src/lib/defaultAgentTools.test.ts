import assert from 'node:assert/strict';
import test from 'node:test';
import { populateDefaultAgentTools } from './defaultAgentTools';
import { getAgentToolDisplayName, getAgentToolSourceLabel } from './agentToolPresentation';
import type { McpProtocol, McpToolItem } from './mcpTemplates';

const protocols: McpProtocol[] = ['MQTT', 'TCP', 'HTTP', 'RS232', 'RS485'];

test('五种协议的新设计均补足30项，系统和自定义只读示例在第一页即可区分', () => {
  for (const protocol of protocols) {
    const tools = populateDefaultAgentTools([], protocol, '测试终端');
    assert.equal(tools.length, 30, protocol);
    assert.equal(new Set(tools.map((tool) => tool.id)).size, 30, protocol);
    assert.equal(new Set(tools.map((tool) => tool.name)).size, 30, protocol);
    assert.equal(tools.filter((tool) => tool.toolType === '系统内置').length, 20, protocol);
    assert.equal(tools.filter((tool) => tool.toolType === '用户自定义').length, 10, protocol);
    assert.deepEqual(new Set(tools.slice(0, 10).map(getAgentToolSourceLabel)), new Set(['系统工具', '自定义工具']), protocol);
    assert.ok(tools.every((tool) => tool.protocol === protocol && tool.risk === 'low'), protocol);
    assert.ok(tools.every((tool) => /^read_[a-z0-9_]+$/.test(tool.name)), protocol);
    assert.ok(tools.some((tool) => tool.category === 'diagnostics'), protocol);
    assert.ok(tools.some((tool) => tool.category === 'teaching'), protocol);
    assert.ok(tools.every((tool) => /[\u3400-\u9fff]/.test(getAgentToolDisplayName(tool))), protocol);
    assert.ok(tools.every((tool) => !getAgentToolDisplayName(tool).includes('测试终端')), '显示名称应来自中文映射，而非截取描述');
  }
});

test('新增示例只声明待填写的协议参数，不捏造地址或可执行报文', () => {
  const expectedParam = { MQTT: 'topic', HTTP: 'endpoint_url', TCP: 'query', RS232: 'command', RS485: 'register_address' };
  for (const protocol of protocols) {
    for (const tool of populateDefaultAgentTools([], protocol, '测试终端')) {
      const property = tool.parameters?.properties[expectedParam[protocol]];
      assert.ok(property?.description?.includes('按设备手册填写'), `${protocol}/${tool.name}`);
      assert.equal(tool.addressOrCode, undefined);
      assert.equal(tool.commandPayload, undefined);
      assert.equal(tool.slaveAddress, undefined);
      assert.equal(tool.modbusFunctionCode, undefined);
      assert.equal(tool.script, undefined);
      if (protocol === 'MQTT') assert.equal(tool.mqttDirection, 'subscribe');
      if (protocol === 'HTTP') assert.equal(tool.httpMethod, 'GET');
    }
  }
});

test('填充保留现有模板和来源，不修改输入，重复调用不追加重复工具', () => {
  for (const protocol of protocols) {
    const templates: McpToolItem[] = [
      { id: 'existing-system', name: 'READ_TEMPERATURE', description: '用户调整过的系统模板', protocol, toolType: '系统内置', enabled: false, timeout_seconds: 23, addressOrCode: '用户已填地址', interfaces: [] },
      { id: 'existing-custom', name: 'custom_read_status', description: '已保存的自定义模板', protocol, toolType: '用户自定义', interfaces: [] },
      { id: 'existing-legacy', name: 'legacy_query', description: '旧版模板', protocol, interfaces: [] },
    ];
    const before = structuredClone(templates);
    const populated = populateDefaultAgentTools(templates, protocol, '新型号');
    assert.equal(populated.length, 30);
    assert.deepEqual(templates, before);
    assert.deepEqual(populated.slice(0, templates.length), before);
    assert.equal(populated[0], templates[0], '现有模板应原样保留');
    assert.equal(populated.filter((tool) => tool.name.toLowerCase() === 'read_temperature').length, 1);
    assert.deepEqual(populateDefaultAgentTools(populated, protocol, '又一个型号'), populated);
  }
});

test('现有模板占用默认ID时分配唯一ID，达到目标后不截断或覆盖已有数据', () => {
  const template: McpToolItem = {
    id: 'default-rs485-read_device_identity', name: 'already_configured_tool',
    description: '占用默认 ID 的已有配置', toolType: '用户自定义', interfaces: [],
  };
  const result = populateDefaultAgentTools([template], 'RS485', '测试终端');
  assert.equal(result.length, 30);
  assert.equal(new Set(result.map((tool) => tool.id)).size, 30);
  assert.equal(result[0], template);
  assert.ok(result.some((tool) => tool.name === 'read_device_identity'));
  const more = [...result, { ...template, id: 'additional', name: 'additional_user_tool' }];
  assert.deepEqual(populateDefaultAgentTools(more, 'RS485', '测试终端'), more);
});

test('工具来源标签兼容系统、自定义与缺省旧记录', () => {
  const tool: McpToolItem = { id: 'source', name: 'read_status', description: '', interfaces: [] };
  assert.equal(getAgentToolSourceLabel(tool), '系统工具');
  assert.equal(getAgentToolSourceLabel({ ...tool, toolType: '系统内置' }), '系统工具');
  assert.equal(getAgentToolSourceLabel({ ...tool, toolType: '用户自定义' }), '自定义工具');
  assert.equal(getAgentToolSourceLabel({ ...tool, name: 'custom_read_status' }), '系统工具', '来源按保存字段判断，不能从名称猜测');
});
