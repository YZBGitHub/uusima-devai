import assert from 'node:assert/strict';
import test from 'node:test';
import React, { act, useState } from 'react';
import TestRenderer from 'react-test-renderer';
import AgentToolsStep from './AgentToolsStep';
import type { McpToolItem } from '../lib/mcpTemplates';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const initialTools: McpToolItem[] = Array.from({ length: 21 }, (_, index) => ({
  id: `sensor-${index + 1}`,
  name: `read_sensor_${String(index + 1).padStart(2, '0')}`,
  description: `读取传感器 ${index + 1} 的实时数据`,
  protocol: 'modbus',
  enabled: true,
  interfaces: [],
}));

function Harness() {
  const [tools, setTools] = useState(initialTools);
  return <AgentToolsStep agentName="测试智能体" hardwareModel="RS485" protocol="RS485" tools={tools} onToolsChange={setTools} onPendingChange={() => {}} />;
}

async function setup() {
  let renderer: ReturnType<typeof TestRenderer.create>;
  await act(async () => { renderer = TestRenderer.create(<Harness />); });
  return renderer!;
}

test('工具卡片固定每页10项，删除最后一页后退回有效页且保留其他工具', async () => {
  const renderer = await setup();
  try {
    assert.equal(renderer.root.findAllByType('article').length, 10);
    assert.equal(renderer.root.findAllByType('button').some((node: any) => node.children.includes('手动新增') || node.props.title === '编辑工具'), false);
    for (let index = 0; index < 2; index += 1) {
      await act(async () => renderer.root.findByProps({ 'aria-label': '下一页工具' }).props.onClick());
    }
    assert.equal(renderer.root.findAllByType('article').length, 1);
    assert.equal(renderer.root.findByProps({ 'aria-label': '下一页工具' }).props.disabled, true);
    await act(async () => renderer.root.findByProps({ title: '删除工具' }).props.onClick());
    const confirm = renderer.root.findAllByType('button').find((node: any) => node.children.includes('确认删除'))!;
    await act(async () => confirm.props.onClick());
    assert.equal(renderer.root.findByType(AgentToolsStep).props.tools.length, 20);
    assert.equal(renderer.root.findAllByType('article').length, 10);
    assert.equal(renderer.root.findByProps({ 'aria-label': '下一页工具' }).props.disabled, true);
    assert.equal(renderer.root.findByProps({ 'aria-label': '上一页工具' }).props.disabled, false);
    assert.equal(renderer.root.findByType(AgentToolsStep).props.tools.some((tool: McpToolItem) => tool.id === 'sensor-21'), false);
  } finally {
    await act(async () => renderer.unmount());
  }
});

test('工具搜索回到第一页，卡片启停只更新目标工具', async () => {
  const renderer = await setup();
  try {
    await act(async () => renderer.root.findByProps({ 'aria-label': '下一页工具' }).props.onClick());
    await act(async () => renderer.root.findByProps({ 'aria-label': '搜索 Agent 工具' }).props.onChange({ target: { value: 'read_sensor_03' } }));
    assert.equal(renderer.root.findAllByType('article').length, 1);
    assert.equal(renderer.root.findByProps({ 'aria-label': '上一页工具' }).props.disabled, true);
    const toggle = renderer.root.findByProps({ role: 'switch' });
    await act(async () => toggle.props.onClick());
    const tools: McpToolItem[] = renderer.root.findByType(AgentToolsStep).props.tools;
    assert.equal(tools.find((tool) => tool.id === 'sensor-3')?.enabled, false);
    assert.equal(tools.filter((tool) => tool.enabled !== false).length, 20);
    assert.equal(renderer.root.findByProps({ role: 'switch' }).props['aria-checked'], false);
  } finally {
    await act(async () => renderer.unmount());
  }
});
