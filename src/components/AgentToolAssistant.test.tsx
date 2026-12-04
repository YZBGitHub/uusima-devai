import assert from 'node:assert/strict';
import test from 'node:test';
import React, { act, useState } from 'react';
import TestRenderer from 'react-test-renderer';
import AgentToolAssistant from './AgentToolAssistant';
import AgentToolCard from './AgentToolCard';
import type { McpToolItem } from '../lib/mcpTemplates';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const committedTools: McpToolItem[] = [
  { id: 'system', name: 'read_system_status', description: '系统状态', protocol: 'RS485', toolType: '系统内置', timeout_seconds: 10, interfaces: [] },
  { id: 'custom', name: 'read_existing_custom', description: '已加入自定义工具', protocol: 'RS485', toolType: '用户自定义', interfaces: [] },
];

interface HarnessProps {
  hardwareModel?: string;
  initialTools?: McpToolItem[];
  onPending: (pending: boolean) => void;
  onChange: (tools: McpToolItem[]) => void;
}

function Harness({ hardwareModel = 'ECU-1251', initialTools = committedTools, onPending, onChange }: HarnessProps) {
  const [tools, setTools] = useState(initialTools);
  const [isOpen, setIsOpen] = useState(true);
  return <>
    <button type="button" aria-label="打开自定义工具配置" onClick={() => setIsOpen(true)} />
    <AgentToolAssistant
      agentName="测试智能体" hardwareModel={hardwareModel} protocol="RS485" tools={tools}
      onToolsChange={(next) => { setTools(next); onChange(next); }} onPendingChange={onPending}
      isOpen={isOpen} onClose={() => setIsOpen(false)}
      toolList={<section aria-label="已加入 Agent 工具">{tools.map((tool) => <p key={tool.id}>{tool.name}</p>)}</section>}
    />
  </>;
}

async function setup(initialTools = committedTools) {
  const pending: boolean[] = [];
  const changes: McpToolItem[][] = [];
  const props = { initialTools, onPending: (value: boolean) => pending.push(value), onChange: (next: McpToolItem[]) => changes.push(next) };
  let renderer: ReturnType<typeof TestRenderer.create>;
  await act(async () => { renderer = TestRenderer.create(<Harness {...props} />); });
  const workspace = () => renderer!.root.findByProps({ 'aria-label': '自定义工具配置工作区' });
  const drafts = () => renderer!.root.findByProps({ 'data-testid': 'custom-tool-drafts' });
  const cards = () => drafts().findAllByType(AgentToolCard);
  const button = (label: string) => renderer!.root.findAllByType('button').find((node: any) => node.props['aria-label'] === label || node.children.includes(label))!;
  const send = async (value: string) => {
    await act(async () => renderer!.root.findByProps({ 'aria-label': '描述 Agent 工具配置需求' }).props.onChange({ target: { value } }));
    await act(async () => button('发送配置需求').props.onClick());
  };
  const current = () => renderer!.root.findByType(AgentToolAssistant).props.tools as McpToolItem[];
  return { renderer: renderer!, props, pending, changes, workspace, drafts, cards, button, send, current };
}

test('工作区按AI对话、生成草稿、Agent列表排列，关闭仅隐藏前两栏且保留未发送内容', async () => {
  const { renderer, workspace, button, drafts } = await setup();
  try {
    const children = workspace().children as any[];
    assert.equal(children[0].props['aria-label'], '自定义工具 AI 对话');
    assert.equal(children[1].props['aria-label'], '生成的自定义工具');
    assert.equal(children[2].findByProps({ 'aria-label': '已加入 Agent 工具' }).type, 'section');
    await act(async () => renderer.root.findByProps({ 'aria-label': '描述 Agent 工具配置需求' }).props.onChange({ target: { value: '尚未发送的自定义需求' } }));
    await act(async () => button('关闭自定义工具配置').props.onClick());
    const conversation = renderer.root.findByProps({ 'data-testid': 'custom-tool-conversation' });
    assert.equal(conversation.props.hidden, true);
    assert.equal(conversation.props.inert, true);
    assert.equal(drafts().props.hidden, true);
    assert.equal(drafts().props.inert, true);
    assert.equal(workspace().props.className.includes('lg:grid-cols-'), false);
    assert.equal(button('发送配置需求').props.disabled, true);
    await act(async () => button('打开自定义工具配置').props.onClick());
    assert.equal(renderer.root.findByProps({ 'aria-label': '描述 Agent 工具配置需求' }).props.value, '尚未发送的自定义需求');
  } finally { await act(async () => renderer.unmount()); }
});

test('聊天仅生成中间自定义草稿，多轮修改后确认才追加且重复确认不重复添加', async () => {
  const { renderer, send, cards, current, button, pending, changes } = await setup();
  try {
    const before = structuredClone(current());
    await send('把所有工具超时改为30秒');
    assert.equal(cards().length, 0);
    assert.deepEqual(current(), before);
    await send('新增读取温度的Modbus工具，寄存器为0x0020');
    assert.equal(cards().length, 1);
    assert.equal(cards()[0].props.tool.toolType, '用户自定义');
    assert.equal(changes.length, 0);
    assert.deepEqual(current(), before);
    assert.equal(pending.at(-1), true);
    await act(async () => cards()[0].props.onSelect());
    await send('把选中工具超时改为30秒');
    await send('名称改为read_classroom_temperature');
    assert.equal(cards()[0].props.tool.name, 'read_classroom_temperature');
    assert.equal(cards()[0].props.tool.timeout_seconds, 30);
    assert.deepEqual(current(), before);
    const apply = button('确认添加').props.onClick;
    await act(async () => { apply(); apply(); });
    assert.equal(changes.length, 1);
    assert.equal(current().length, before.length + 1);
    assert.deepEqual(current().slice(0, before.length), before);
    assert.equal(current().at(-1)?.name, 'read_classroom_temperature');
    assert.equal(current().at(-1)?.toolType, '用户自定义');
    assert.equal(cards().length, 0);
    assert.equal(pending.at(-1), false);
  } finally { await act(async () => renderer.unmount()); }
});

test('关闭配置仍保留待确认草稿与pending，取消不会改变已加入工具', async () => {
  const { renderer, send, cards, current, button, pending, changes } = await setup();
  try {
    await send('新增读取温度的Modbus工具，寄存器为0x0020');
    const generated = structuredClone(cards()[0].props.tool);
    await act(async () => button('关闭自定义工具配置').props.onClick());
    assert.equal(pending.at(-1), true);
    assert.equal(button('确认添加').props.disabled, true);
    await act(async () => button('打开自定义工具配置').props.onClick());
    assert.deepEqual(cards()[0].props.tool, generated);
    await act(async () => button('取消建议').props.onClick());
    assert.equal(cards().length, 0);
    assert.equal(pending.at(-1), false);
    assert.deepEqual(current(), committedTools);
    assert.equal(changes.length, 0);
  } finally { await act(async () => renderer.unmount()); }
});

test('添加到最新Agent列表，右侧删除不会使草稿失效，而型号变化会阻止过期提交', async () => {
  const { renderer, props, send, current, button, cards, pending } = await setup();
  try {
    await send('新增读取温度的Modbus工具，寄存器为0x0020');
    await act(async () => renderer.root.findByType(AgentToolAssistant).props.onToolsChange(current().filter((tool) => tool.id !== 'custom')));
    assert.equal(button('确认添加').props.disabled, false);
    await act(async () => button('确认添加').props.onClick());
    assert.equal(current().length, 2);
    assert.equal(current().some((tool) => tool.id === 'custom'), false);
    assert.equal(current()[0].id, 'system');
    await send('新增读取湿度的Modbus工具，寄存器为0x0030');
    assert.equal(cards().length, 1);
    await act(async () => renderer.update(<Harness {...props} hardwareModel="新型号" />));
    assert.equal(button('确认添加').props.disabled, true);
    assert.equal(pending.at(-1), true);
    const before = structuredClone(current());
    await act(async () => button('确认添加').props.onClick());
    assert.deepEqual(current(), before);
    assert.ok(renderer.root.findAllByProps({ role: 'alert' }).some((node: any) => node.children.join('').includes('重新生成')));
  } finally { await act(async () => renderer.unmount()); }
});

test('生成时自动避开已加入工具名称，确认时再次检查新冲突而不覆盖', async () => {
  const { renderer, send, cards, current, button } = await setup();
  try {
    await send('新增读取温度的Modbus工具，寄存器为0x0020');
    const first = cards()[0].props.tool;
    await act(async () => button('确认添加').props.onClick());
    await send('新增读取温度的Modbus工具，寄存器为0x0020');
    const second = cards()[0].props.tool;
    assert.notEqual(second.name, first.name);
    const concurrent: McpToolItem = { ...second, id: 'added-elsewhere', description: '另一处新增的同名配置' };
    await act(async () => renderer.root.findByType(AgentToolAssistant).props.onToolsChange([...current(), concurrent]));
    const before = structuredClone(current());
    await act(async () => button('确认添加').props.onClick());
    assert.deepEqual(current(), before);
    assert.equal(cards().length, 1);
    assert.ok(renderer.root.findAllByProps({ role: 'alert' }).some((node: any) => node.children.join('').includes('冲突')));
  } finally { await act(async () => renderer.unmount()); }
});

test('上传规格书后从正文生成草稿并保留来源依据，确认前不改Agent列表', async () => {
  const { renderer, send, cards, changes, current } = await setup();
  try {
    const file = new File(['Modbus RTU\n温度保持寄存器地址：0x0040，功能码：0x03'], 'device-spec.md');
    const input = renderer.root.findByProps({ type: 'file' });
    await act(async () => input.props.onChange({ target: { files: [file], value: 'device-spec.md' } }));
    await send('根据已上传规格书生成工具');
    assert.equal(cards().length, 1);
    assert.equal(cards()[0].props.tool.addressOrCode, '0x0040');
    assert.equal(cards()[0].props.tool.toolType, '用户自定义');
    assert.equal(changes.length, 0);
    assert.deepEqual(current(), committedTools);
    assert.ok(renderer.root.findAllByType('summary').some((node: any) => node.children.includes('查看文档依据')));
    assert.ok(renderer.root.findAllByType('blockquote').some((node: any) => node.findByType('b').children.includes('device-spec.md')));
  } finally { await act(async () => renderer.unmount()); }
});
