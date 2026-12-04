import assert from 'node:assert/strict';
import test from 'node:test';
import {
  ASSISTANT_CONVERSATIONS_STORAGE_PREFIX,
  appendAssistantExchange,
  buildGeneralAssistantReply,
  createAssistantConversation,
  loadAssistantConversations,
  saveAssistantConversations,
} from './assistantChat';
import { INITIAL_DEFAULT_KB_CONFIG, type DefaultAiConfig } from './defaultKnowledgeBase';

function withStorage(run: (entries: Map<string, string>) => void) {
  const originalWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
  const entries = new Map<string, string>();
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: {
      localStorage: {
        getItem(key: string) { return entries.get(key) ?? null; },
        setItem(key: string, value: string) { entries.set(key, value); },
      },
    },
  });
  try {
    run(entries);
  } finally {
    if (originalWindow) Object.defineProperty(globalThis, 'window', originalWindow);
    else Reflect.deleteProperty(globalThis, 'window');
  }
}

test('首问创建完整会话，续聊保留历史和标题且不修改其他会话', () => {
  const initial = createAssistantConversation('  ECU-1251 读取 Modbus 从站提示 CRC 校验失败  ');
  const independent = createAssistantConversation('另一个硬件问题');
  const original = structuredClone(initial);
  const next = appendAssistantExchange(initial, '继续检查接线', INITIAL_DEFAULT_KB_CONFIG);

  assert.equal(initial.messages.length, 2);
  assert.equal(initial.messages[0].sender, 'user');
  assert.equal(initial.messages[0].content, 'ECU-1251 读取 Modbus 从站提示 CRC 校验失败');
  assert.equal(initial.messages[1].sender, 'assistant');
  assert.ok(initial.messages[1].kbCitations?.some((citation) => citation.docName.includes('CRC')));
  assert.equal(next.messages.length, 4);
  assert.equal(next.title, initial.title);
  assert.deepEqual(initial, original);
  assert.equal(independent.messages.length, 2);
  const ids = [initial.id, independent.id, ...next.messages.map((message) => message.id)];
  assert.equal(new Set(ids).size, ids.length);
});

test('空会话在首问后命名，空白输入不会追加消息', () => {
  const draft = createAssistantConversation('   ');
  assert.equal(draft.messages.length, 0);
  assert.equal(draft.title, '新会话');
  assert.equal(appendAssistantExchange(draft, '\n  ', INITIAL_DEFAULT_KB_CONFIG), draft);
  const next = appendAssistantExchange(draft, '  MQTT\n心跳排查  ', INITIAL_DEFAULT_KB_CONFIG);
  assert.equal(next.title, 'MQTT 心跳排查');
  assert.equal(next.messages[0].content, 'MQTT\n心跳排查');
});

test('聊天页与浮层共享回复逻辑，使用传入的最新平台配置', () => {
  const cfg: DefaultAiConfig = {
    ...INITIAL_DEFAULT_KB_CONFIG,
    kbName: '测试知识库',
    docs: [],
    commandTree: [{
      id: 'custom-command', label: '自定义检查', nodeType: 'command',
      prompt: '检查测试终端', expectedReply: '请检查测试终端接线是否松动。',
    }],
  };
  const response = buildGeneralAssistantReply('检查测试终端', cfg);
  assert.match(response.content, /自定义检查/);
  assert.ok(response.steps?.some((step) => step.includes('请检查测试终端接线是否松动。')));
  const next = appendAssistantExchange(createAssistantConversation(), '检查测试终端', cfg);
  assert.equal(next.messages[1].content, response.content);
  assert.deepEqual(next.messages[1].steps, response.steps);
  const overridden = buildGeneralAssistantReply('检查测试终端', cfg, ['先关闭电源']);
  assert.deepEqual(overridden.steps, ['先关闭电源']);
});

test('会话刷新后可恢复，按租户隔离并按最近更新排序', () => {
  withStorage(() => {
    const older = { ...createAssistantConversation('旧会话'), updatedAt: '2026-01-01T00:00:00.000Z' };
    const newer = { ...createAssistantConversation('新会话'), updatedAt: '2026-12-04T00:00:00.000Z' };
    const otherTenant = createAssistantConversation('另一个租户的会话');
    assert.equal(saveAssistantConversations('租户 / A', [older, newer]), true);
    assert.equal(saveAssistantConversations('租户 / B', [otherTenant]), true);
    assert.deepEqual(loadAssistantConversations('租户 / A'), [newer, older]);
    assert.deepEqual(loadAssistantConversations('租户 / B'), [otherTenant]);
    assert.deepEqual(loadAssistantConversations('不存在的租户'), []);
  });
});

test('两个标签页从旧快照分别新建会话时，保存不会丢失另一标签页的历史', () => {
  withStorage(() => {
    const existing = { ...createAssistantConversation('已有历史'), updatedAt: '2026-01-01T00:00:00.000Z' };
    saveAssistantConversations('tenant', [existing]);
    const tabA = loadAssistantConversations('tenant');
    const tabB = loadAssistantConversations('tenant');
    const fromA = { ...createAssistantConversation('标签 A 新会话'), updatedAt: '2027-01-01T00:00:00.000Z' };
    const fromB = { ...createAssistantConversation('标签 B 新会话'), updatedAt: '2027-01-02T00:00:00.000Z' };
    saveAssistantConversations('tenant', [fromA, ...tabA]);
    saveAssistantConversations('tenant', [fromB, ...tabB]);
    assert.deepEqual(loadAssistantConversations('tenant'), [fromB, fromA, existing]);
  });
});

test('旧标签页的会话版本不会覆盖较新内容，更新时间相同则以本次保存为准', () => {
  withStorage(() => {
    const original = { ...createAssistantConversation('初始问题'), updatedAt: '2026-01-01T00:00:00.000Z' };
    const continued = {
      ...appendAssistantExchange(original, '新标签页的补充问题', INITIAL_DEFAULT_KB_CONFIG),
      updatedAt: '2027-01-01T00:00:00.000Z',
    };
    saveAssistantConversations('tenant', [continued]);
    saveAssistantConversations('tenant', [original]);
    assert.deepEqual(loadAssistantConversations('tenant'), [continued]);
    const sameTimestamp = { ...continued, title: '本次保存的标题' };
    saveAssistantConversations('tenant', [sameTimestamp]);
    assert.deepEqual(loadAssistantConversations('tenant'), [sameTimestamp]);
  });
});

test('损坏的本地记录不会阻止聊天，过滤无效会话且保留有效历史', () => {
  withStorage((entries) => {
    const key = ASSISTANT_CONVERSATIONS_STORAGE_PREFIX + encodeURIComponent('测试租户');
    entries.set(key, '{broken json');
    assert.deepEqual(loadAssistantConversations('测试租户'), []);
    entries.set(key, JSON.stringify({ messages: [] }));
    assert.deepEqual(loadAssistantConversations('测试租户'), []);
    const valid = createAssistantConversation('有效问题');
    entries.set(key, JSON.stringify([
      null,
      { ...valid, id: 'invalid-timestamp', updatedAt: '昨日' },
      { ...valid, id: 'invalid-message', messages: [{ ...valid.messages[0], sender: 'system' }] },
      { ...valid, id: 'invalid-steps', messages: [{ ...valid.messages[1], steps: [null] }] },
      { ...valid, id: 'duplicate-message', messages: [valid.messages[0], valid.messages[0]] },
      valid,
      valid,
    ]));
    assert.deepEqual(loadAssistantConversations('测试租户'), [valid]);
  });
});

test('浏览器存储被禁用时返回可处理的失败结果', () => {
  const originalWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: {
      get localStorage() { throw new Error('Storage blocked'); },
    },
  });
  try {
    assert.deepEqual(loadAssistantConversations('tenant'), []);
    assert.equal(saveAssistantConversations('tenant', []), false);
  } finally {
    if (originalWindow) Object.defineProperty(globalThis, 'window', originalWindow);
    else Reflect.deleteProperty(globalThis, 'window');
  }
});
