import assert from 'node:assert/strict';
import test from 'node:test';
import React, { act } from 'react';
import TestRenderer from 'react-test-renderer';
import AgentDesignModal, { createDefaultDesignConfig, type CommandTreeNode } from './AgentDesignModal';
import AgentToolsStep from './AgentToolsStep';
import AgentToolAssistant from './AgentToolAssistant';
import AgentDesignPreview from './AgentDesignPreview';
import AgentDebugModal from './AgentDebugModal';
import DeviceConnectPreModal from './DeviceConnectPreModal';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function textOf(node: any): string {
  return typeof node === 'string' ? node : (node.children || []).map(textOf).join('');
}

function button(renderer: any, label: string): any {
  return renderer.root.findAllByType('button').find((node: any) => textOf(node) === label || textOf(node).replace(/^\d+/, '') === label);
}

async function click(renderer: any, label: string) {
  const target = button(renderer, label);
  assert.ok(target, `找不到按钮：${label}`);
  assert.ok(!target.props.disabled, `按钮不可用：${label}`);
  await act(async () => target.props.onClick());
}

async function sendToolRequest(renderer: any, prompt: string) {
  await act(async () => renderer.root.findByProps({ 'aria-label': '描述 Agent 工具配置需求' }).props.onChange({ target: { value: prompt } }));
  await act(async () => renderer.root.findByProps({ 'aria-label': '发送配置需求' }).props.onClick());
}

async function setup(commandTree?: CommandTreeNode[]) {
  const agent = {
    id: 1, name: '测试智能体', hardwareModel: 'USR-M100', desc: '测试配置',
    coverImage: '/assets/agents/usr-m100.png', schoolName: '测试学校', status: 'draft' as const,
  };
  const config = createDefaultDesignConfig(agent.hardwareModel, agent.name);
  if (commandTree) config.commandTree = commandTree;
  const saved: any[] = [];
  let renderer: ReturnType<typeof TestRenderer.create>;
  await act(async () => {
    renderer = TestRenderer.create(<AgentDesignModal
      agent={agent}
      designConfig={config}
      availableKnowledgeBases={[]}
      selectedKbIds={[]}
      onSaveDesign={(payload) => saved.push(payload)}
      onClose={() => {}}
    />);
  });
  return { renderer: renderer!, saved, config };
}

test('向导逐步校验，仅在工具确认并预览后完成保存', async () => {
  const { renderer, saved, config } = await setup();
  try {
    assert.equal(button(renderer, 'Agent 工具配置').props.disabled, true);
    assert.equal(button(renderer, '预览确认').props.disabled, true);
    const nameInput = renderer.root.findAllByType('input').find((node: any) => node.props.value === '测试智能体')!;
    await act(async () => nameInput.props.onChange({ target: { value: '' } }));
    await click(renderer, '下一步');
    assert.match(textOf(renderer.root.findByProps({ role: 'alert' })), /智能体名称/);
    await act(async () => nameInput.props.onChange({ target: { value: '已调整智能体' } }));
    await click(renderer, '下一步');

    const optionsInput = renderer.root.findAllByType('input').find((node: any) => node.props.value === '9600, 19200, 38400, 57600, 115200')!;
    await act(async () => optionsInput.props.onChange({ target: { value: '9600, 19200' } }));
    assert.equal(renderer.root.findByProps({ id: 'connection-default-cf-baud' }).props.value, '');
    await click(renderer, '下一步');

    const editCategory = renderer.root.findAllByType('button').find((node: any) => node.props.title === '编辑')!;
    await act(async () => editCategory.props.onClick());
    const labelInput = renderer.root.findAllByType('input').find((node: any) => node.props.value === config.commandTree[0].label)!;
    await act(async () => labelInput.props.onChange({ target: { value: '调整后的分类' } }));
    await click(renderer, '下一步');
    assert.equal(saved.length, 0);

    const initialTools = renderer.root.findByType(AgentToolsStep).props.tools;
    assert.equal(textOf(renderer.root.findByType(AgentToolAssistant).findByType('header')), 'AI工具配置');
    assert.equal(button(renderer, '所有工具超时改为 30 秒'), undefined);
    assert.equal(button(renderer, '只保留读取和查询工具'), undefined);
    await sendToolRequest(renderer, '所有工具超时改为 30 秒');
    assert.equal(button(renderer, '预览配置').props.disabled, true);
    assert.deepEqual(renderer.root.findByType(AgentToolsStep).props.tools, initialTools);
    await click(renderer, '确认应用');
    assert.ok(renderer.root.findByType(AgentToolsStep).props.tools.every((tool: any) => tool.timeout_seconds === 30));
    await click(renderer, '预览配置');
    assert.equal(saved.length, 0);
    assert.equal(renderer.root.findByType(AgentDesignPreview).props.name, '已调整智能体');
    assert.equal(renderer.root.findByType(AgentDesignPreview).props.commandTree[0].label, '调整后的分类');
    assert.ok(renderer.root.findByType(AgentDesignPreview).props.tools.every((tool: any) => tool.timeout_seconds === 30));
    await click(renderer, '完成修改');
    assert.equal(saved.length, 1);
    assert.equal(saved[0].basic.name, '已调整智能体');
    assert.equal(saved[0].designConfig.commandTree[0].label, '调整后的分类');
    assert.equal(saved[0].designConfig.connectionFields.find((field: any) => field.id === 'cf-baud').defaultValue, '');
    assert.ok(saved[0].designConfig.mcpConfig.tools.every((tool: any) => tool.timeout_seconds === 30));
  } finally {
    await act(async () => renderer.unmount());
  }
});

test('返回步骤保留工具建议，列表变化后阻止过期建议覆盖新配置', async () => {
  const { renderer, saved } = await setup();
  try {
    await click(renderer, '下一步');
    await click(renderer, '下一步');
    await click(renderer, '下一步');
    await sendToolRequest(renderer, '所有工具超时改为 30 秒');
    await click(renderer, '上一步');
    await click(renderer, '下一步');
    assert.equal(button(renderer, '预览配置').props.disabled, true);
    const workspace = renderer.root.findByType(AgentToolsStep);
    await act(async () => workspace.props.onToolsChange(workspace.props.tools.map((tool: any) => ({ ...tool, timeout_seconds: 50 }))));
    assert.equal(button(renderer, '确认应用').props.disabled, true);
    await click(renderer, '取消建议');
    await click(renderer, '预览配置');
    await click(renderer, '完成修改');
    assert.ok(saved[0].designConfig.mcpConfig.tools.every((tool: any) => tool.timeout_seconds === 50));
  } finally {
    await act(async () => renderer.unmount());
  }
});

test('指令提示词默认跟随名称，可单独修改，精简表单后仍保留已存底层配置', async () => {
  const checkDefaults = (nodes: CommandTreeNode[]) => {
    for (const node of nodes) {
      if (node.nodeType === 'command') assert.equal(node.prompt, node.label);
      checkDefaults(node.children || []);
    }
  };
  checkDefaults(createDefaultDesignConfig('USR-M100', '默认智能体').commandTree);
  const { renderer, saved } = await setup([
    { id: 'legacy', nodeType: 'command', label: '旧指令', commandCode: 'EXISTING_PAYLOAD', expectedReply: '已有响应模板' },
    { id: 'custom', nodeType: 'command', label: '自定义指令', prompt: '已保存的自定义提问' },
  ]);
  const nameInput = () => renderer.root.findByProps({ 'aria-label': '指令名称' });
  const promptInput = () => renderer.root.findByProps({ 'aria-label': '触发对话提示词' });
  const editCommand = async (label: string) => act(async () => renderer.root.findByProps({ 'aria-label': `编辑指令：${label}` }).props.onClick());
  const applyCommand = async () => act(async () => renderer.root.findByType('form').props.onSubmit({ preventDefault() {} }));
  try {
    await click(renderer, '下一步');
    await click(renderer, '下一步');
    await editCommand('旧指令');
    assert.equal(promptInput().props.value, '旧指令');
    assert.equal(renderer.root.findByType('form').findAllByType('textarea').length, 1);
    const editor = textOf(renderer.root.findByType('form'));
    assert.equal(editor.includes('下发底层指令载荷'), false);
    assert.equal(editor.includes('诊断参考响应模板'), false);
    await act(async () => nameInput().props.onChange({ target: { value: '重命名指令' } }));
    assert.equal(promptInput().props.value, '重命名指令');
    await act(async () => promptInput().props.onChange({ target: { value: '手动填写的提问' } }));
    await act(async () => nameInput().props.onChange({ target: { value: '再次重命名' } }));
    assert.equal(promptInput().props.value, '手动填写的提问');
    await applyCommand();

    await editCommand('自定义指令');
    assert.equal(promptInput().props.value, '已保存的自定义提问');
    await act(async () => nameInput().props.onChange({ target: { value: '自定义指令改名' } }));
    assert.equal(promptInput().props.value, '已保存的自定义提问');
    await applyCommand();

    await click(renderer, '新增默认指令');
    assert.equal(promptInput().props.value, nameInput().props.value);
    await act(async () => nameInput().props.onChange({ target: { value: '读取设备状态' } }));
    assert.equal(promptInput().props.value, '读取设备状态');
    await act(async () => promptInput().props.onChange({ target: { value: '   ' } }));
    await click(renderer, '下一步');
    await click(renderer, '预览配置');
    await click(renderer, '完成修改');
    const commands = saved[0].designConfig.commandTree;
    assert.equal(commands[0].label, '再次重命名');
    assert.equal(commands[0].prompt, '手动填写的提问');
    assert.equal(commands[0].commandCode, 'EXISTING_PAYLOAD');
    assert.equal(commands[0].expectedReply, '已有响应模板');
    assert.equal(commands[1].prompt, '已保存的自定义提问');
    assert.equal(commands[2].label, '读取设备状态');
    assert.equal(commands[2].prompt, '读取设备状态');
  } finally {
    await act(async () => renderer.unmount());
  }
});

test('编辑分类时删除下级，下一步自动保存不会恢复已删除指令', async () => {
  const { renderer, saved, config } = await setup();
  try {
    await click(renderer, '下一步');
    await click(renderer, '下一步');
    const removedId = config.commandTree[0].children![0].id;
    const editCategory = renderer.root.findAllByType('button').find((node: any) => node.props.title === '编辑')!;
    await act(async () => editCategory.props.onClick());
    const deleteChild = renderer.root.findAllByType('button').filter((node: any) => node.props.title === '删除')[1];
    await act(async () => deleteChild.props.onClick());
    await click(renderer, '下一步');
    await click(renderer, '预览配置');
    await click(renderer, '完成修改');
    const containsNode = (nodes: any[]): boolean => nodes.some((node) => node.id === removedId || containsNode(node.children || []));
    assert.equal(containsNode(saved[0].designConfig.commandTree), false);
  } finally {
    await act(async () => renderer.unmount());
  }
});

test('预览返回修改后再次进入时展示最新草稿，最终保存前不提交', async () => {
  const { renderer, saved } = await setup();
  try {
    await click(renderer, '下一步');
    await click(renderer, '下一步');
    await click(renderer, '下一步');
    await click(renderer, '预览配置');
    const preview = renderer.root.findByType(AgentDesignPreview);
    await act(async () => preview.props.onEditStep('basic'));
    const nameInput = renderer.root.findAllByType('input').find((node: any) => node.props.value === '测试智能体')!;
    await act(async () => nameInput.props.onChange({ target: { value: '预览后修改的名称' } }));
    await click(renderer, '预览确认');
    assert.equal(renderer.root.findByType(AgentDesignPreview).props.name, '预览后修改的名称');
    assert.equal(saved.length, 0);
    await click(renderer, '完成修改');
    assert.equal(saved[0].basic.name, '预览后修改的名称');
  } finally {
    await act(async () => renderer.unmount());
  }
});

test('预览直接展示草稿对话效果，工具按需展开且保留对话输入', async () => {
  const config = createDefaultDesignConfig('USR-M100', '预览测试');
  const secret = 'preview-secret-should-not-render';
  const fields = config.connectionFields.map((field) => field.inputMode === 'password' ? { ...field, defaultValue: secret } : field);
  const editedSteps: string[] = [];
  let renderer: ReturnType<typeof TestRenderer.create>;
  await act(async () => {
    renderer = TestRenderer.create(<AgentDesignPreview
      name="预览测试" hardwareModel="USR-M100" coverImage="/assets/agents/usr-m100.png" desc="已修改的描述"
      knowledgeBases={[{ id: 'kb', name: '设备操作手册', description: '', updatedAt: '', docs: [] }]}
      connectionFields={fields} commandTree={config.commandTree} protocol={config.mcpConfig.protocol} tools={config.mcpConfig.tools}
      onEditStep={(step) => editedSteps.push(step)}
    />);
  });
  try {
    const rendered = JSON.stringify(renderer!.toJSON());
    assert.equal(rendered.includes(secret), false);
    assert.ok(rendered.includes('已修改的描述'));
    assert.ok(rendered.includes(config.commandTree[0].label));
    const conversation = renderer!.root.findByType(AgentDebugModal);
    assert.equal(conversation.props.mode, 'preview');
    assert.equal(conversation.props.knowledgeBases[0].name, '设备操作手册');
    assert.equal(conversation.props.designConfig.connectionFields, fields);
    assert.ok(button(renderer!, '新建对话'));
    assert.equal(renderer!.root.findByProps({ title: '连接设备功能需在硬件终端侧进行' }).props.disabled, true);
    assert.equal(button(renderer!, '退出调试'), undefined);
    assert.equal(renderer!.root.findAllByProps({ 'aria-label': 'Agent 工具列表' }).length, 0);
    assert.equal(renderer!.root.findAllByType('article').length, 0);

    await act(async () => renderer!.root.findByType('textarea').props.onChange({ target: { value: '预览中输入的问题' } }));
    const toggle = () => renderer!.root.findByProps({ 'aria-label': '查看工具' });
    await act(async () => toggle().props.onClick());
    assert.equal(toggle().props['aria-expanded'], true);
    assert.equal(renderer!.root.findAllByType('article').length, config.mcpConfig.tools.length);
    assert.equal(renderer!.root.findAllByProps({ 'aria-label': 'Agent 工具列表' }).length, 1);
    await act(async () => renderer!.root.findByProps({ 'aria-label': '关闭工具列表' }).props.onClick());
    assert.equal(toggle().props['aria-expanded'], false);
    assert.equal(renderer!.root.findAllByType('article').length, 0);
    assert.equal(renderer!.root.findByType('textarea').props.value, '预览中输入的问题');

    await click(renderer!, '返回修改');
    for (const title of ['基础配置', '连接配置', '指令库配置', 'Agent 工具配置']) {
      assert.ok(renderer!.root.findByProps({ 'aria-label': `返回修改${title}` }));
    }
    await act(async () => renderer!.root.findByProps({ 'aria-label': '返回修改连接配置' }).props.onClick());
    assert.deepEqual(editedSteps, ['connection']);
  } finally {
    await act(async () => renderer!.unmount());
  }
});

test('对话预览不会自动连接或补入示例指令，普通调试仍能打开连接弹窗', async () => {
  const agent = {
    id: 42, name: '空配置预览', hardwareModel: 'USR-M100', desc: '预览描述',
    coverImage: '/assets/agents/usr-m100.png', schoolName: '', status: 'draft' as const,
  };
  const config = { ...createDefaultDesignConfig(agent.hardwareModel, agent.name), commandTree: [] };
  let renderer: ReturnType<typeof TestRenderer.create>;
  await act(async () => {
    renderer = TestRenderer.create(<AgentDebugModal agent={agent} knowledgeBases={[]} designConfig={config} mode="preview" initialAutoConnect onClose={() => {}} />);
  });
  try {
    assert.ok(JSON.stringify(renderer!.toJSON()).includes('暂无指令'));
    assert.equal(button(renderer!, '连接设备').props.disabled, true);
    assert.equal(renderer!.root.findByType(DeviceConnectPreModal).props.open, false);
    assert.equal(button(renderer!, '寄存器读写异常与状态码诊断'), undefined);
    assert.equal(button(renderer!, '返回智能体管理'), undefined);
    await act(async () => button(renderer!, '连接设备').props.onClick());
    assert.equal(renderer!.root.findByType(DeviceConnectPreModal).props.open, false);
    await act(async () => renderer!.update(<AgentDebugModal agent={agent} knowledgeBases={[]} designConfig={config} onClose={() => {}} />));
    assert.ok(button(renderer!, '返回智能体管理'));
    assert.equal(button(renderer!, '连接设备').props.disabled, false);
    await click(renderer!, '连接设备');
    assert.equal(renderer!.root.findByType(DeviceConnectPreModal).props.open, true);
  } finally {
    await act(async () => renderer!.unmount());
  }
});
