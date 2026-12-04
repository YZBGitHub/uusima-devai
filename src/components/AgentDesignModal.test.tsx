import assert from 'node:assert/strict';
import test from 'node:test';
import React, { act } from 'react';
import TestRenderer from 'react-test-renderer';
import AgentDesignModal, { createDefaultDesignConfig, type CommandTreeNode } from './AgentDesignModal';
import AgentToolsStep from './AgentToolsStep';
import AgentToolCard from './AgentToolCard';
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
  if (!renderer.root.findByType(AgentToolAssistant).props.isOpen) {
    await act(async () => renderer.root.findByProps({ 'aria-label': '添加自定义工具' }).props.onClick());
  }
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
    assert.equal(renderer.root.findByType(AgentToolAssistant).props.isOpen, false);
    const initialCards = renderer.root.findByProps({ 'aria-label': 'Agent 工具列表' }).findAllByType(AgentToolCard);
    assert.equal(initialCards.length, 10, '真实默认 mock 满首屏十项');
    assert.deepEqual(new Set(initialCards.map((card: any) => textOf(card.findByProps({ 'aria-label': '工具来源' })))), new Set(['系统工具', '自定义工具']));
    assert.equal(button(renderer, '所有工具超时改为 30 秒'), undefined);
    assert.equal(button(renderer, '只保留读取和查询工具'), undefined);
    await sendToolRequest(renderer, '新增读取温度的 Modbus 工具，寄存器为 0x0020');
    const generated = () => renderer.root.findByProps({ 'aria-label': '生成的自定义工具' }).findByType(AgentToolCard);
    await act(async () => generated().props.onSelect());
    await sendToolRequest(renderer, '把选中工具超时改为 30 秒');
    await sendToolRequest(renderer, '名称改为read_classroom_temperature');
    assert.equal(generated().props.tool.timeout_seconds, 30);
    assert.equal(generated().props.tool.name, 'read_classroom_temperature');
    assert.equal(button(renderer, '预览配置').props.disabled, true);
    assert.deepEqual(renderer.root.findByType(AgentToolsStep).props.tools, initialTools);
    await act(async () => renderer.root.findByProps({ 'aria-label': '关闭自定义工具配置' }).props.onClick());
    assert.equal(renderer.root.findByType(AgentToolAssistant).props.isOpen, false);
    assert.equal(button(renderer, '预览配置').props.disabled, true, '关闭 AI 面板不能跳过未确认工具建议');
    await act(async () => renderer.root.findByProps({ 'aria-label': '添加自定义工具' }).props.onClick());
    await click(renderer, '确认添加');
    const afterAppend = renderer.root.findByType(AgentToolsStep).props.tools;
    assert.deepEqual(afterAppend.slice(0, initialTools.length), initialTools);
    assert.equal(afterAppend.at(-1).name, 'read_classroom_temperature');
    assert.equal(afterAppend.at(-1).timeout_seconds, 30);
    assert.equal(afterAppend.at(-1).toolType, '用户自定义');
    while (!renderer.root.findByProps({ 'aria-label': '上一页工具' }).props.disabled) {
      await act(async () => renderer.root.findByProps({ 'aria-label': '上一页工具' }).props.onClick());
    }
    const existingCustom = renderer.root.findByProps({ 'aria-label': 'Agent 工具列表' }).findAllByType(AgentToolCard)
      .find((card: any) => card.props.tool.toolType === '用户自定义')!;
    const deletedId = existingCustom.props.tool.id;
    const remove = existingCustom.findAllByType('button').find((node: any) => (node.props['aria-label'] || '').startsWith('删除自定义工具：'))!;
    await act(async () => remove.props.onClick({ stopPropagation() {} }));
    const finalTools = renderer.root.findByType(AgentToolsStep).props.tools;
    assert.equal(finalTools.some((tool: any) => tool.id === deletedId), false);
    assert.deepEqual(finalTools.filter((tool: any) => tool.toolType !== '用户自定义'), initialTools.filter((tool: any) => tool.toolType !== '用户自定义'), '删除自定义工具不影响任何系统工具');
    await click(renderer, '预览配置');
    assert.equal(saved.length, 0);
    assert.equal(renderer.root.findByType(AgentDesignPreview).props.name, '已调整智能体');
    assert.equal(renderer.root.findByType(AgentDesignPreview).props.commandTree[0].label, '调整后的分类');
    assert.deepEqual(renderer.root.findByType(AgentDesignPreview).props.tools, finalTools);
    await click(renderer, '完成修改');
    assert.equal(saved.length, 1);
    assert.equal(saved[0].basic.name, '已调整智能体');
    assert.equal(saved[0].designConfig.commandTree[0].label, '调整后的分类');
    assert.equal(saved[0].designConfig.connectionFields.find((field: any) => field.id === 'cf-baud').defaultValue, '');
    assert.deepEqual(saved[0].designConfig.mcpConfig.tools, finalTools);
  } finally {
    await act(async () => renderer.unmount());
  }
});

test('返回步骤保留自定义草稿，右侧删除旧工具后确认仍只追加并保留最新列表', async () => {
  const { renderer, saved } = await setup();
  try {
    await click(renderer, '下一步');
    await click(renderer, '下一步');
    await click(renderer, '下一步');
    await sendToolRequest(renderer, '新增读取温度的 Modbus 工具，寄存器为 0x0020');
    const generated = () => renderer.root.findByProps({ 'aria-label': '生成的自定义工具' }).findByType(AgentToolCard);
    const generatedId = generated().props.tool.id;
    await sendToolRequest(renderer, '所有工具超时改为 30 秒');
    assert.equal(generated().props.tool.timeout_seconds, 30);
    await click(renderer, '上一步');
    await click(renderer, '下一步');
    assert.equal(button(renderer, '预览配置').props.disabled, true);
    assert.equal(generated().props.tool.id, generatedId);
    assert.equal(generated().props.tool.timeout_seconds, 30);
    const initialTools = renderer.root.findByType(AgentToolsStep).props.tools;
    const customCard = renderer.root.findByProps({ 'aria-label': 'Agent 工具列表' }).findAllByType(AgentToolCard)
      .find((card: any) => card.props.tool.toolType === '用户自定义')!;
    const removedId = customCard.props.tool.id;
    const remove = customCard.findAllByType('button').find((node: any) => (node.props['aria-label'] || '').startsWith('删除自定义工具：'))!;
    await act(async () => remove.props.onClick({ stopPropagation() {} }));
    assert.equal(button(renderer, '预览配置').props.disabled, true);
    await click(renderer, '确认添加');
    const finalTools = renderer.root.findByType(AgentToolsStep).props.tools;
    assert.deepEqual(finalTools.slice(0, -1), initialTools.filter((tool: any) => tool.id !== removedId));
    assert.equal(finalTools.at(-1).id, generatedId);
    assert.equal(finalTools.at(-1).timeout_seconds, 30);
    assert.equal(button(renderer, '预览配置').props.disabled, false);
    await click(renderer, '预览配置');
    await click(renderer, '完成修改');
    assert.deepEqual(saved[0].designConfig.mcpConfig.tools, finalTools);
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

test('已有设计保留工具配置，不补入默认数据，预览按保存的来源显示标签', async () => {
  const agent = {
    id: 7, name: '已有设计', hardwareModel: 'USR-M100', desc: '已保存的硬件配置',
    coverImage: '/assets/agents/usr-m100.png', schoolName: '', status: 'draft' as const,
  };
  const config = createDefaultDesignConfig(agent.hardwareModel, agent.name);
  const baseTool = config.mcpConfig.tools[0];
  const tools = [
    { ...baseTool, id: 'saved-system', name: 'read_saved_status', toolType: '系统内置' as const, timeout_seconds: 37 },
    { ...baseTool, id: 'saved-custom', name: 'read_saved_classroom', toolType: '用户自定义' as const },
  ];
  config.mcpConfig.tools = tools;
  const original = structuredClone(tools);
  const saved: any[] = [];
  let renderer: ReturnType<typeof TestRenderer.create>;
  await act(async () => {
    renderer = TestRenderer.create(<AgentDesignModal
      agent={agent} designConfig={config} availableKnowledgeBases={[]} selectedKbIds={[]}
      onSaveDesign={(payload) => saved.push(payload)} onClose={() => {}}
    />);
  });
  try {
    await click(renderer!, '下一步');
    await click(renderer!, '下一步');
    await click(renderer!, '下一步');
    assert.deepEqual(renderer!.root.findByType(AgentToolsStep).props.tools, original);
    await click(renderer!, '预览配置');
    const preview = renderer!.root.findByType(AgentDesignPreview);
    await act(async () => preview.findByProps({ 'aria-label': '查看工具' }).props.onClick());
    const labels = preview.findAllByType('span').filter((node: any) => node.props['aria-label'] === '工具来源');
    assert.deepEqual(labels.map(textOf), ['系统工具', '自定义工具']);
    await click(renderer!, '完成修改');
    assert.equal(saved.length, 1);
    assert.deepEqual(saved[0].designConfig.mcpConfig.tools, original);
    assert.deepEqual(config.mcpConfig.tools, original);
  } finally {
    await act(async () => renderer!.unmount());
  }
});

test('预览只展示草稿对话效果，禁用业务操作且仍可查看工具和返回修改', async () => {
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
    assert.ok(JSON.stringify(renderer!.toJSON()).includes('仅预览'));
    const debugView = renderer!.root.findByType(AgentDebugModal);
    const newChat = button(renderer!, '新建对话');
    assert.equal(newChat?.props.disabled, true);
    assert.equal(renderer!.root.findByProps({ title: '连接设备功能需在硬件终端侧进行' }).props.disabled, true);
    assert.equal(button(renderer!, '退出调试'), undefined);
    assert.equal(renderer!.root.findAllByProps({ 'aria-label': 'Agent 工具列表' }).length, 0);
    assert.equal(renderer!.root.findAllByType('article').length, 0);

    const textarea = () => debugView.findByType('textarea');
    assert.equal(textarea().props.disabled, true);
    const send = debugView.findByProps({ 'aria-label': '发送调试消息' });
    assert.equal(send.props.disabled, true);
    const commands = debugView.findAllByType('button').filter((node: any) =>
      /^发送(?:默认|设备)指令：/.test(node.props['aria-label'] || ''));
    const sessions = debugView.findAllByType('button').filter((node: any) =>
      (node.props['aria-label'] || '').startsWith('切换调试会话：'));
    assert.ok(commands.length > 0);
    assert.ok(sessions.length > 0);
    for (const item of [...commands, ...sessions]) assert.equal(item.props.disabled, true);
    const controls = ['语音快速输入', '上传报错截图', '插入排错模板', '附加日志文件', '开启语音播报', '有帮助', '待改进']
      .flatMap((title) => debugView.findAllByProps({ title }));
    for (const control of controls) assert.equal(control.props.disabled, true);
    const fileInput = debugView.findByProps({ type: 'file' });
    assert.equal(fileInput.props.disabled, true);
    const snapshot = JSON.stringify(renderer!.toJSON());
    await act(async () => {
      textarea().props.onChange?.({ target: { value: '预览中输入的问题' } });
      textarea().props.onKeyDown?.({ key: 'Enter', shiftKey: false, nativeEvent: { isComposing: false }, preventDefault() {} });
      newChat?.props.onClick?.();
      send.props.onClick?.();
      for (const control of [...commands, ...sessions, ...controls]) control.props.onClick?.();
      fileInput.props.onChange?.({ target: { files: [{ name: 'preview.log' }], value: 'preview.log' } });
    });
    assert.equal(textarea().props.value, '');
    assert.equal(JSON.stringify(renderer!.toJSON()), snapshot, '预览事件不能改变对话状态');
    const toggle = () => renderer!.root.findByProps({ 'aria-label': '查看工具' });
    await act(async () => toggle().props.onClick());
    assert.equal(toggle().props['aria-expanded'], true);
    assert.equal(renderer!.root.findAllByType('article').length, config.mcpConfig.tools.length);
    assert.equal(renderer!.root.findAllByProps({ 'aria-label': 'Agent 工具列表' }).length, 1);
    await act(async () => renderer!.root.findByProps({ 'aria-label': '关闭工具列表' }).props.onClick());
    assert.equal(toggle().props['aria-expanded'], false);
    assert.equal(renderer!.root.findAllByType('article').length, 0);
    assert.equal(textarea().props.value, '');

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
    assert.equal(button(renderer!, '新建对话').props.disabled, false);
    const input = () => renderer!.root.findByProps({ 'aria-label': '调试消息输入' });
    assert.equal(input().props.disabled, false);
    await act(async () => input().props.onChange({ target: { value: '普通调试仍可输入' } }));
    assert.equal(input().props.value, '普通调试仍可输入');
    assert.equal(renderer!.root.findByProps({ 'aria-label': '发送调试消息' }).props.disabled, false);
    await click(renderer!, '连接设备');
    assert.equal(renderer!.root.findByType(DeviceConnectPreModal).props.open, true);
  } finally {
    await act(async () => renderer!.unmount());
  }
});
