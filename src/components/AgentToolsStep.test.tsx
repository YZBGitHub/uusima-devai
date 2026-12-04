import assert from 'node:assert/strict';
import test from 'node:test';
import React, { act, useState } from 'react';
import TestRenderer from 'react-test-renderer';
import AgentToolsStep from './AgentToolsStep';
import AgentToolCard from './AgentToolCard';
import AgentToolAssistant from './AgentToolAssistant';
import type { McpToolItem } from '../lib/mcpTemplates';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const initialTools: McpToolItem[] = Array.from({ length: 21 }, (_, index) => ({
  id: `sensor-${index + 1}`,
  name: `read_sensor_${String(index + 1).padStart(2, '0')}`,
  description: `读取传感器 ${index + 1} 的实时数据`,
  protocol: 'modbus',
  toolType: index % 3 === 0 ? '用户自定义' : index % 3 === 1 ? '系统内置' : undefined,
  enabled: index !== 0,
  interfaces: [],
}));

function textOf(node: any): string {
  return typeof node === 'string' ? node : (node.children || []).map(textOf).join('');
}

function toolList(renderer: any) {
  return renderer.root.findByProps({ 'aria-label': 'Agent 工具列表' });
}

function draftList(renderer: any) {
  return renderer.root.findByProps({ 'aria-label': '生成的自定义工具' });
}

function listedTools(renderer: any): McpToolItem[] {
  return renderer.root.findByType(AgentToolsStep).props.tools;
}

function sourceLabels(renderer: any): string[] {
  return toolList(renderer).findAllByType(AgentToolCard).map((card: any) => textOf(card.findByProps({ 'aria-label': '工具来源' })));
}

function assertSourceCounts(renderer: any, system: number, custom: number) {
  assert.ok(textOf(toolList(renderer)).includes(`系统工具 ${system} · 自定义工具 ${custom}`), '统计已加入列表的全部来源，不计入未确认草稿');
}

function button(renderer: any, label: string) {
  return renderer.root.findAllByType('button').find((node: any) => textOf(node) === label);
}

async function send(renderer: any, value: string) {
  await act(async () => renderer.root.findByProps({ 'aria-label': '描述 Agent 工具配置需求' }).props.onChange({ target: { value } }));
  await act(async () => renderer.root.findByProps({ 'aria-label': '发送配置需求' }).props.onClick());
}

const firstPageSources = ['自定义工具', '系统工具', '系统工具', '自定义工具', '系统工具', '系统工具', '自定义工具', '系统工具', '系统工具', '自定义工具'];

function Harness({ onPendingChange, initial }: { onPendingChange: (pending: boolean) => void; initial: McpToolItem[] }) {
  const [tools, setTools] = useState(initial);
  const [hidden, setHidden] = useState(false);
  return <>
    <button type="button" aria-label="切换当前向导步骤" onClick={() => setHidden((value) => !value)} />
    <div hidden={hidden}>
      <AgentToolsStep agentName="测试智能体" hardwareModel="RS485" protocol="RS485" tools={tools} onToolsChange={setTools} onPendingChange={onPendingChange} />
    </div>
  </>;
}

async function setup(initial = initialTools) {
  const pending: boolean[] = [];
  let renderer: ReturnType<typeof TestRenderer.create>;
  await act(async () => { renderer = TestRenderer.create(<Harness initial={initial} onPendingChange={(value) => pending.push(value)} />); });
  const setOpen = async (isOpen: boolean) => {
    const control = () => renderer!.root.findByProps({ role: 'switch', 'aria-label': '添加自定义工具' });
    if (control().props['aria-checked'] !== isOpen) {
      await act(async () => control().props.onClick());
    }
    assert.equal(control().props['aria-checked'], isOpen);
    assert.equal(control().props['aria-expanded'], isOpen);
    assert.ok(textOf(control()).includes(isOpen ? '开' : '关'));
  };
  const open = () => setOpen(true);
  const close = () => setOpen(false);
  const panel = (id: string) => renderer!.root.findByProps({ 'data-testid': id });
  return { renderer: renderer!, pending, open, close, panel };
}

test('默认列表首屏满10项包含两类来源，仅已加入的自定义工具可以删除', async () => {
  const { renderer, panel } = await setup();
  try {
    const addSwitch = renderer.root.findByProps({ role: 'switch', 'aria-label': '添加自定义工具' });
    assert.equal(renderer.root.findAllByProps({ role: 'switch' }).length, 1, '仅添加自定义工具提供开关，单项工具不提供启停');
    assert.equal(addSwitch.props['aria-checked'], false);
    assert.equal(addSwitch.props['aria-expanded'], false);
    assert.ok(textOf(addSwitch).includes('关'));
    for (const id of ['custom-tool-conversation', 'custom-tool-drafts']) {
      assert.equal(panel(id).props.hidden, true);
      assert.equal(panel(id).props.inert, true);
    }
    assert.equal(toolList(renderer).findAllByType('article').length, 10);
    assert.deepEqual(sourceLabels(renderer), firstPageSources);
    assertSourceCounts(renderer, 14, 7);
    assert.equal(renderer.root.findAllByType('input').some((node: any) => node.props.type === 'search'), false);
    assert.equal(toolList(renderer).findAllByType(AgentToolCard).every((card: any) => card.props.onSelect === undefined), true, '已加入列表不会成为 AI 编辑目标');
    const cards = toolList(renderer).findAllByType(AgentToolCard);
    for (const card of cards) {
      const deletions = card.findAllByType('button').filter((node: any) => (node.props['aria-label'] || '').startsWith('删除自定义工具：'));
      assert.equal(deletions.length, card.props.tool.toolType === '用户自定义' ? 1 : 0);
    }
    assert.equal(toolList(renderer).findAllByType('button').some((node: any) => /启用|停用/.test(node.props['aria-label'] || '')), false);
    assert.equal(listedTools(renderer)[0].enabled, false);
  } finally { await act(async () => renderer.unmount()); }
});

test('开关控制左对话中草稿右列表，关开与步骤跳转保留输入、草稿和待确认状态，关闭按钮同步开关', async () => {
  const { renderer, pending, open, close, panel } = await setup();
  try {
    const original = structuredClone(listedTools(renderer));
    const originalAssistant = renderer.root.findByType(AgentToolAssistant);
    await open();
    await open();
    for (const id of ['custom-tool-conversation', 'custom-tool-drafts']) {
      assert.equal(panel(id).props.hidden, false);
      assert.equal(panel(id).props.inert, false);
    }
    const panelLabels = ['自定义工具 AI 对话', '生成的自定义工具', 'Agent 工具列表'];
    assert.deepEqual(renderer.root.findAllByType('section')
      .map((node: any) => node.props['aria-label'])
      .filter((label: string) => panelLabels.includes(label)), panelLabels);
    await send(renderer, '新增读取温度的 Modbus 工具，寄存器为 0x0020');
    const draft = draftList(renderer).findAllByType(AgentToolCard)[0];
    await act(async () => draft.props.onSelect());
    const draftId = draft.props.tool.id;
    assert.equal(pending.at(-1), true);
    await act(async () => renderer.root.findByProps({ 'aria-label': '描述 Agent 工具配置需求' }).props.onChange({ target: { value: '尚未发送的配置草稿' } }));
    await close();
    await close();
    assert.equal(panel('custom-tool-conversation').props.hidden, true);
    assert.equal(panel('custom-tool-drafts').props.inert, true);
    assert.equal(pending.at(-1), true, '关闭面板不会清除未确认草稿');
    await act(async () => renderer.root.findByProps({ 'aria-label': '切换当前向导步骤' }).props.onClick());
    await act(async () => renderer.root.findByProps({ 'aria-label': '切换当前向导步骤' }).props.onClick());
    await open();
    assert.equal(renderer.root.findByType(AgentToolAssistant), originalAssistant);
    assert.equal(renderer.root.findByProps({ 'aria-label': '描述 Agent 工具配置需求' }).props.value, '尚未发送的配置草稿');
    const restored = draftList(renderer).findAllByType(AgentToolCard).find((card: any) => card.props.tool.id === draftId)!;
    assert.equal(restored.props.selected, true);
    assert.equal(pending.at(-1), true);
    assert.deepEqual(listedTools(renderer), original);
    assert.deepEqual(sourceLabels(renderer), firstPageSources);
    assert.equal(draftList(renderer).findAllByType('button').some((node: any) => /删除/.test(node.props['aria-label'] || textOf(node))), false, '中间草稿不显示单项删除入口');
    await act(async () => renderer.root.findByProps({ 'aria-label': '关闭自定义工具配置' }).props.onClick());
    const addSwitch = renderer.root.findByProps({ role: 'switch', 'aria-label': '添加自定义工具' });
    assert.equal(addSwitch.props['aria-checked'], false, '左侧关闭按钮同步切换到关状态');
    assert.equal(addSwitch.props['aria-expanded'], false);
    assert.equal(panel('custom-tool-conversation').props.hidden, true);
    assert.equal(panel('custom-tool-drafts').props.inert, true);
    assert.equal(pending.at(-1), true);
    await open();
    assert.equal(renderer.root.findByProps({ 'aria-label': '描述 Agent 工具配置需求' }).props.value, '尚未发送的配置草稿');
    assert.equal(draftList(renderer).findAllByType(AgentToolCard).find((card: any) => card.props.tool.id === draftId)!.props.selected, true);
    assert.deepEqual(listedTools(renderer), original);
  } finally { await act(async () => renderer.unmount()); }
});

test('多轮只调整中间草稿，确认后追加且不会重复添加或覆盖已加入的工具', async () => {
  const { renderer, pending, open } = await setup();
  try {
    const original = structuredClone(listedTools(renderer));
    await open();
    await send(renderer, '所有工具超时改为 30 秒');
    assert.deepEqual(listedTools(renderer), original, '尚无草稿时不能编辑已加入的工具');
    assert.equal(draftList(renderer).findAllByType(AgentToolCard).length, 0);
    await send(renderer, '新增读取温度的 Modbus 工具，寄存器为 0x0020');
    const firstDraft = draftList(renderer).findByType(AgentToolCard).props.tool;
    assert.equal(firstDraft.toolType, '用户自定义');
    await act(async () => draftList(renderer).findByType(AgentToolCard).props.onSelect());
    await send(renderer, '把选中工具超时改为 30 秒');
    await send(renderer, '名称改为read_lab_temperature');
    const refined = draftList(renderer).findByType(AgentToolCard).props.tool;
    assert.equal(refined.id, firstDraft.id);
    assert.equal(refined.timeout_seconds, 30);
    assert.equal(refined.name, 'read_lab_temperature');
    assert.equal(refined.toolType, '用户自定义');
    assert.equal(pending.at(-1), true);
    assert.deepEqual(listedTools(renderer), original);
    assertSourceCounts(renderer, 14, 7);
    const confirm = button(renderer, '确认添加')!;
    assert.ok(confirm);
    await act(async () => { confirm.props.onClick(); confirm.props.onClick(); });
    const added = listedTools(renderer);
    assert.deepEqual(added.slice(0, original.length), original);
    assert.equal(added.length, original.length + 1);
    assert.equal(added.at(-1)?.name, 'read_lab_temperature');
    assert.equal(added.at(-1)?.timeout_seconds, 30);
    assert.equal(new Set(added.map((tool) => tool.id)).size, added.length);
    assert.equal(pending.at(-1), false);
    assert.equal(draftList(renderer).findAllByType(AgentToolCard).length, 0);
    assert.equal(button(renderer, '确认添加'), undefined);
    assertSourceCounts(renderer, 14, 8);
    assert.deepEqual(sourceLabels(renderer), ['系统工具', '自定义工具'], '确认后自动翻到新增工具所在的最后页');
  } finally { await act(async () => renderer.unmount()); }
});

test('取消建议丢弃中间草稿，已加入的系统与自定义工具保持不变', async () => {
  const { renderer, pending, open, close } = await setup();
  try {
    const original = structuredClone(listedTools(renderer));
    await open();
    await send(renderer, '新增读取温度的 Modbus 工具，寄存器为 0x0020');
    await close();
    assert.equal(pending.at(-1), true);
    await open();
    const cancel = button(renderer, '取消建议')!;
    assert.ok(cancel);
    await act(async () => cancel.props.onClick());
    assert.equal(pending.at(-1), false);
    assert.equal(draftList(renderer).findAllByType(AgentToolCard).length, 0);
    assert.deepEqual(listedTools(renderer), original);
    assertSourceCounts(renderer, 14, 7);
  } finally { await act(async () => renderer.unmount()); }
});

test('固定每页10项，添加跳末页、直接删除最后一个自定义工具后退页且保留所有系统工具', async () => {
  const { renderer, open } = await setup(initialTools.slice(0, 20));
  try {
    const original = structuredClone(listedTools(renderer));
    assert.equal(toolList(renderer).findAllByType('article').length, 10);
    await act(async () => renderer.root.findByProps({ 'aria-label': '下一页工具' }).props.onClick());
    assert.deepEqual(listedTools(renderer), original);
    assert.equal(toolList(renderer).findAllByType('article').length, 10);
    assert.equal(renderer.root.findByProps({ 'aria-label': '下一页工具' }).props.disabled, true);
    await open();
    await send(renderer, '新增读取温度的 Modbus 工具，寄存器为 0x0020');
    await act(async () => button(renderer, '确认添加')!.props.onClick());
    assert.equal(listedTools(renderer).length, 21);
    const lastCard = toolList(renderer).findByType(AgentToolCard);
    assert.equal(lastCard.props.tool.toolType, '用户自定义');
    assert.equal(renderer.root.findByProps({ 'aria-label': '下一页工具' }).props.disabled, true);
    const remove = lastCard.findAllByType('button').find((node: any) => (node.props['aria-label'] || '').startsWith('删除自定义工具：'))!;
    assert.ok(remove);
    await act(async () => remove.props.onClick({ stopPropagation() {} }));
    assert.deepEqual(listedTools(renderer), original, '删除修改设计草稿，仅移除目标自定义工具');
    assert.equal(toolList(renderer).findAllByType('article').length, 10);
    assert.equal(renderer.root.findByProps({ 'aria-label': '下一页工具' }).props.disabled, true);
    assert.equal(renderer.root.findByProps({ 'aria-label': '上一页工具' }).props.disabled, false);
    assertSourceCounts(renderer, 13, 7);
    assert.equal(button(renderer, '确认删除'), undefined, '已加入的自定义工具点击后直接移除');
  } finally { await act(async () => renderer.unmount()); }
});
