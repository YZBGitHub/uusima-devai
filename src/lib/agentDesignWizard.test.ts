import assert from 'node:assert/strict';
import test from 'node:test';
import type { CommandTreeNode, ConnectionFieldConfig } from '../components/AgentDesignModal';
import type { McpToolItem } from './mcpTemplates';
import {
  getBasicStepError,
  getCommandTreeError,
  getConnectionStepError,
  inferAgentProtocol,
  matchDefaultAgentTools,
} from './agentDesignWizard';

test('基础配置要求名称与型号，接受两端空格并检查长度', () => {
  assert.match(getBasicStepError('  ', 'USR-M100') || '', /名称/);
  assert.match(getBasicStepError('温湿度智能体', ' ') || '', /型号/);
  assert.match(getBasicStepError('智'.repeat(51), 'USR-M100') || '', /50/);
  assert.match(getBasicStepError('温湿度智能体', 'x'.repeat(51)) || '', /50/);
  assert.equal(getBasicStepError(' 温湿度智能体 ', ' USR-M100 '), null);
});

const baudField: ConnectionFieldConfig = {
  id: 'baud',
  name: '波特率',
  key: 'baudRate',
  type: 'select',
  required: true,
  options: ['9600', '115200'],
  defaultValue: '9600',
};

test('连接 Key 按实际存储值校验，阻止空值、非法格式与重复', () => {
  assert.match(getConnectionStepError([{ ...baudField, key: '' }]) || '', /不能为空/);
  assert.match(getConnectionStepError([{ ...baudField, key: '1-port' }]) || '', /英文字母/);
  assert.match(getConnectionStepError([
    baudField,
    { ...baudField, id: 'another', key: ' baudRate ' },
  ]) || '', /重复/);
  assert.equal(getConnectionStepError([baudField, {
    id: 'ip', name: 'IP 地址', key: 'ip', type: 'input', required: true,
  }]), null);
});

test('下拉项必须有效，默认值必须对应选项，允许未指定默认值', () => {
  assert.match(getConnectionStepError([{ ...baudField, options: [] }]) || '', /选项/);
  assert.match(getConnectionStepError([{ ...baudField, options: ['9600', ' '] }]) || '', /选项/);
  assert.match(getConnectionStepError([{ ...baudField, defaultValue: '19200' }]) || '', /默认值/);
  assert.equal(getConnectionStepError([baudField]), null);
  assert.equal(getConnectionStepError([{ ...baudField, defaultValue: '' }]), null);
});

test('指令校验遍历嵌套分类，允许空指令库', () => {
  const nested: CommandTreeNode[] = [{
    id: 'root', label: '设备维护', nodeType: 'category', children: [{
      id: 'child', label: '日常巡检', nodeType: 'category', children: [{
        id: 'command', label: ' ', nodeType: 'command',
      }],
    }],
  }];
  assert.match(getCommandTreeError(nested) || '', /指令名称/);
  assert.match(getCommandTreeError([{ id: 'category', label: '', nodeType: 'category' }]) || '', /分类名称/);
  assert.equal(getCommandTreeError([]), null);
  assert.equal(getCommandTreeError([{ id: 'command', label: '读取温度', nodeType: 'command' }]), null);
});

const templateTools: McpToolItem[] = [
  { id: 'modbus-read', name: 'read_holding_registers', protocol: 'modbus', description: '读取寄存器', interfaces: [] },
  { id: 'modbus-reset', name: 'reset_channel', protocol: 'RS485', description: '复位通道', interfaces: [] },
  { id: 'mqtt', name: 'mqtt_subscribe', protocol: 'mqtt', description: '订阅遥测', interfaces: [] },
  { id: 'tcp', name: 'tcp_query', protocol: 'TCP', description: '查询工况', interfaces: [] },
  { id: 'serial', name: 'rs232_at_info_query', protocol: 'custom', description: '查询串口信息', interfaces: [] },
];

test('按接入协议选默认工具，归一化 Modbus 与大小写，不改动输入模板', () => {
  const before = structuredClone(templateTools);
  const mqtt = matchDefaultAgentTools('USR-M100', templateTools);
  assert.equal(mqtt.protocol, 'MQTT');
  assert.deepEqual(mqtt.tools.map((tool) => tool.id), ['mqtt']);
  const modbus = matchDefaultAgentTools('RS485 Modbus', templateTools);
  assert.equal(modbus.protocol, 'RS485');
  assert.deepEqual(modbus.tools.map((tool) => tool.id), ['modbus-read', 'modbus-reset']);
  assert.deepEqual(matchDefaultAgentTools('RS232', templateTools).tools.map((tool) => tool.id), ['serial']);
  assert.deepEqual(templateTools, before);
});

test('协议推断避免 TCP232 型号误判，未知型号与空模板有兜底', () => {
  assert.equal(inferAgentProtocol('USR-TCP232-410s'), 'TCP');
  assert.equal(inferAgentProtocol('USR-LG206'), 'MQTT');
  assert.equal(inferAgentProtocol('未知型号'), 'RS485');
  assert.equal(inferAgentProtocol('未知型号', 'HTTP'), 'HTTP');
  const fallback = matchDefaultAgentTools('未知型号', templateTools);
  assert.ok(fallback.tools.length > 0);
  assert.ok(matchDefaultAgentTools('MQTT', []).tools.length > 0);
  assert.ok(matchDefaultAgentTools('MQTT', []).tools.every((tool) => tool.toolType === '系统内置'));
});

test('默认匹配保留现有系统、自定义和缺省来源，空模板兜底按系统工具标记', () => {
  const tools: McpToolItem[] = [
    { id: 'system', name: 'read_status', protocol: 'MQTT', toolType: '系统内置', description: '', interfaces: [] },
    { id: 'custom', name: 'read_training_data', protocol: 'MQTT', toolType: '用户自定义', description: '', interfaces: [] },
    { id: 'legacy', name: 'read_legacy_data', protocol: 'MQTT', description: '', interfaces: [] },
  ];
  assert.deepEqual(matchDefaultAgentTools('MQTT', tools).tools, tools);
  for (const protocol of ['MQTT', 'TCP', 'HTTP', 'RS232', 'RS485']) {
    const fallback = matchDefaultAgentTools(protocol, []);
    assert.equal(fallback.protocol, protocol);
    assert.ok(fallback.tools.every((tool) => tool.toolType === '系统内置'));
  }
});
