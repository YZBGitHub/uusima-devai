import assert from 'node:assert/strict';
import test from 'node:test';
import React, { act } from 'react';
import TestRenderer from 'react-test-renderer';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import Layout from './Layout';
import Home from '../pages/Home';
import Chat from '../pages/Chat';
import { getActiveTenant, TENANT_LIST, TENANT_UPDATED_EVENT } from './UserTenantMenu';
import {
  ASSISTANT_CONVERSATIONS_STORAGE_PREFIX,
  createAssistantConversation,
  loadAssistantConversations,
  saveAssistantConversations,
} from '../lib/assistantChat';
import { collectDefaultCommandsFromTree, loadDefaultKbConfig } from '../lib/defaultKnowledgeBase';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function textOf(node: any): string {
  return typeof node === 'string' ? node : (node.children || []).map(textOf).join('');
}

function installBrowserMocks() {
  const values = new Map<string, string>();
  const localStorage = {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => { values.set(key, value); },
    removeItem: (key: string) => { values.delete(key); },
    clear: () => values.clear(),
  };
  const window = Object.assign(new EventTarget(), { localStorage });
  const document = new EventTarget();
  const descriptors = new Map(['window', 'document', 'localStorage'].map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
  for (const [key, value] of Object.entries({ window, document, localStorage })) {
    Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
  }
  return {
    window,
    localStorage,
    restore() {
      for (const [key, descriptor] of descriptors) {
        if (descriptor) Object.defineProperty(globalThis, key, descriptor);
        else Reflect.deleteProperty(globalThis, key);
      }
    },
  };
}

function LocationProbe() {
  const { pathname } = useLocation();
  return <output aria-label="当前测试路径">{pathname}</output>;
}

async function mount(path = '/') {
  let renderer: ReturnType<typeof TestRenderer.create>;
  await act(async () => {
    renderer = TestRenderer.create(
      <MemoryRouter initialEntries={[path]}>
        <LocationProbe />
        <Routes>
          <Route path="/" element={<Layout />}>
            <Route index element={<Home />} />
            <Route path="chat/:conversationId?" element={<Chat />} />
          </Route>
        </Routes>
      </MemoryRouter>,
      {
        createNodeMock(element) {
          if (element.type === 'textarea') return { focus() {} };
          if (element.props.role === 'log') return { scrollTop: 0, scrollHeight: 400 };
          return null;
        },
      }
    );
  });
  return renderer!;
}

function pathOf(renderer: any): string {
  return textOf(renderer.root.findByProps({ 'aria-label': '当前测试路径' }));
}

function messages(renderer: any, sender: 'user' | 'assistant'): string[] {
  return renderer.root.findAllByType('article')
    .filter((node: any) => node.props['aria-label'] === (sender === 'user' ? '我的提问' : '助手回复'))
    .map(textOf);
}

function historyLinks(renderer: any): any[] {
  return renderer.root.findByProps({ 'aria-label': '会话列表' }).findAllByType('a');
}

async function clickLink(link: any) {
  const event = {
    button: 0, defaultPrevented: false, metaKey: false, altKey: false, ctrlKey: false, shiftKey: false,
    preventDefault() { this.defaultPrevented = true; },
  };
  await act(async () => link.props.onClick(event));
}

async function submit(renderer: any, query: string, home = false) {
  const label = home ? '向 AI 智能助手提问' : '输入聊天内容';
  await act(async () => renderer.root.findByProps({ 'aria-label': label }).props.onChange({ target: { value: query } }));
  await act(async () => renderer.root.findByType('form').props.onSubmit({ preventDefault() {} }));
}

test('首页发送进入独立聊天页，续问、新建、历史切换、返回和刷新保留各自消息', async () => {
  const browser = installBrowserMocks();
  let renderer: ReturnType<typeof TestRenderer.create> | undefined;
  try {
    renderer = await mount();
    assert.equal(renderer.root.findAllByProps({ title: 'AI 硬件智能助手' }).length, 0, '首页不显示右下角浮动助手');
    await submit(renderer, '  如何排查 RS485 通信故障？  ', true);
    const firstPath = pathOf(renderer);
    assert.match(firstPath, /^\/chat\/[^/]+$/);
    assert.deepEqual(messages(renderer, 'user'), ['如何排查 RS485 通信故障？']);
    assert.equal(messages(renderer, 'assistant').length, 1);
    assert.equal(historyLinks(renderer).length, 1);
    assert.equal(renderer.root.findAllByProps({ title: 'AI 硬件智能助手' }).length, 0, '聊天页不叠加浮动助手');

    await submit(renderer, '波特率应该如何配置？');
    assert.equal(pathOf(renderer), firstPath);
    assert.deepEqual(messages(renderer, 'user'), ['如何排查 RS485 通信故障？', '波特率应该如何配置？']);
    assert.equal(messages(renderer, 'assistant').length, 2);

    await act(async () => renderer!.root.findByProps({ 'aria-label': '新建会话' }).props.onClick());
    assert.equal(pathOf(renderer), '/chat');
    assert.deepEqual(messages(renderer, 'user'), []);
    assert.equal(historyLinks(renderer).length, 1, '空白会话不污染历史');
    await submit(renderer, 'MQTT 订阅不到温度数据');
    const secondPath = pathOf(renderer);
    assert.notEqual(secondPath, firstPath);
    assert.deepEqual(messages(renderer, 'user'), ['MQTT 订阅不到温度数据']);
    assert.equal(historyLinks(renderer).length, 2);

    await clickLink(historyLinks(renderer).find((link) => link.props.href === firstPath));
    assert.deepEqual(messages(renderer, 'user'), ['如何排查 RS485 通信故障？', '波特率应该如何配置？']);
    assert.equal(historyLinks(renderer).find((link) => link.props.href === firstPath).props['aria-current'], 'page');
    await clickLink(renderer.root.findAllByType('a').find((link: any) => link.props['aria-label'] === '返回首页'));
    assert.equal(pathOf(renderer), '/');
    await submit(renderer, '设备无法上电怎么办？', true);
    const thirdPath = pathOf(renderer);
    assert.notEqual(thirdPath, firstPath);
    assert.notEqual(thirdPath, secondPath);
    assert.deepEqual(messages(renderer, 'user'), ['设备无法上电怎么办？']);
    assert.equal(historyLinks(renderer).length, 3);

    await act(async () => renderer!.unmount());
    renderer = await mount(firstPath);
    assert.equal(historyLinks(renderer).length, 3);
    assert.deepEqual(messages(renderer, 'user'), ['如何排查 RS485 通信故障？', '波特率应该如何配置？']);
    assert.equal(messages(renderer, 'assistant').length, 2);
    const history = loadAssistantConversations(getActiveTenant().id);
    assert.equal(history.length, 3);
    assert.equal(history.find((item) => firstPath.endsWith(item.id))?.messages.length, 4, '刷新不会重复发送首页问题');
  } finally {
    if (renderer) await act(async () => renderer!.unmount());
    browser.restore();
  }
});

test('首页快捷提问进入聊天页，历史支持搜索消息正文', async () => {
  const browser = installBrowserMocks();
  let renderer: ReturnType<typeof TestRenderer.create> | undefined;
  try {
    renderer = await mount();
    const { node } = collectDefaultCommandsFromTree(loadDefaultKbConfig().commandTree)[0];
    const preset = renderer.root.findAllByType('button').find((button: any) => textOf(button) === node.label);
    assert.ok(preset, '首页应显示平台配置的默认提问');
    await act(async () => preset.props.onClick());
    assert.match(pathOf(renderer), /^\/chat\/[^/]+$/);
    assert.deepEqual(messages(renderer, 'user'), [(node.prompt || node.label).trim()]);
    await submit(renderer, '仅正文包含的独特搜索词');
    await act(async () => renderer!.root.findByProps({ 'aria-label': '搜索历史会话' }).props.onChange({ target: { value: '独特搜索词' } }));
    assert.equal(historyLinks(renderer).length, 1);
    await act(async () => renderer!.root.findByProps({ 'aria-label': '搜索历史会话' }).props.onChange({ target: { value: '不会出现的内容90817' } }));
    assert.equal(historyLinks(renderer).length, 0);
    assert.ok(JSON.stringify(renderer.toJSON()).includes('没有找到相关会话'));
  } finally {
    if (renderer) await act(async () => renderer!.unmount());
    browser.restore();
  }
});

test('输入法确认和换行不触发发送，普通 Enter 发送且移动端历史可以开关', async () => {
  const browser = installBrowserMocks();
  let renderer: ReturnType<typeof TestRenderer.create> | undefined;
  try {
    renderer = await mount('/chat');
    await submit(renderer, '   ');
    assert.equal(historyLinks(renderer).length, 0);
    await act(async () => renderer!.root.findByProps({ 'aria-label': '输入聊天内容' }).props.onChange({ target: { value: '中文输入法提问' } }));
    const input = () => renderer!.root.findByProps({ 'aria-label': '输入聊天内容' });
    for (const flags of [{ shiftKey: true, isComposing: false, keyCode: 13 }, { shiftKey: false, isComposing: true, keyCode: 13 }, { shiftKey: false, isComposing: false, keyCode: 229 }]) {
      await act(async () => input().props.onKeyDown({ key: 'Enter', shiftKey: flags.shiftKey, keyCode: flags.keyCode, nativeEvent: { isComposing: flags.isComposing }, preventDefault() { assert.fail('换行和输入法确认不应被阻止'); } }));
      assert.deepEqual(messages(renderer, 'user'), []);
      assert.equal(input().props.value, '中文输入法提问');
    }
    let prevented = false;
    await act(async () => input().props.onKeyDown({ key: 'Enter', shiftKey: false, keyCode: 13, nativeEvent: { isComposing: false }, preventDefault() { prevented = true; } }));
    assert.equal(prevented, true);
    assert.deepEqual(messages(renderer, 'user'), ['中文输入法提问']);
    assert.equal(input().props.value, '');

    const toggle = () => renderer!.root.findByProps({ 'aria-label': '打开历史会话' });
    assert.equal(toggle().props['aria-expanded'], false);
    await act(async () => toggle().props.onClick());
    assert.equal(toggle().props['aria-expanded'], true);
    await act(async () => browser.window.dispatchEvent(Object.assign(new Event('keydown'), { key: 'Escape' })));
    assert.equal(toggle().props['aria-expanded'], false);
  } finally {
    if (renderer) await act(async () => renderer!.unmount());
    browser.restore();
  }
});

test('切换租户后展示独立历史，切回原租户仍能恢复原会话', async () => {
  const browser = installBrowserMocks();
  let renderer: ReturnType<typeof TestRenderer.create> | undefined;
  try {
    renderer = await mount();
    const firstTenant = getActiveTenant();
    const secondTenant = TENANT_LIST.find((item) => item.id !== firstTenant.id)!;
    await submit(renderer, '原租户的设备排查', true);
    const firstPath = pathOf(renderer);
    await act(async () => {
      browser.localStorage.setItem('uusima_active_tenant_id_v1', secondTenant.id);
      browser.window.dispatchEvent(new Event(TENANT_UPDATED_EVENT));
    });
    assert.equal(pathOf(renderer), '/chat');
    assert.equal(historyLinks(renderer).length, 0);
    assert.deepEqual(messages(renderer, 'user'), []);
    await submit(renderer, '另一个租户的问题');
    assert.equal(historyLinks(renderer).length, 1);
    await act(async () => {
      browser.localStorage.setItem('uusima_active_tenant_id_v1', firstTenant.id);
      browser.window.dispatchEvent(new Event(TENANT_UPDATED_EVENT));
    });
    assert.equal(historyLinks(renderer).length, 1);
    await clickLink(historyLinks(renderer)[0]);
    assert.equal(pathOf(renderer), firstPath);
    assert.deepEqual(messages(renderer, 'user'), ['原租户的设备排查']);
    assert.equal(loadAssistantConversations(secondTenant.id)[0].messages[0].content, '另一个租户的问题');
  } finally {
    if (renderer) await act(async () => renderer!.unmount());
    browser.restore();
  }
});

test('其他标签新增会话同步到历史，当前会话续问保留两边记录', async () => {
  const browser = installBrowserMocks();
  let renderer: ReturnType<typeof TestRenderer.create> | undefined;
  try {
    const tenantId = getActiveTenant().id;
    const firstConversation = createAssistantConversation('当前标签的 RS485 问题');
    const firstPath = `/chat/${firstConversation.id}`;
    saveAssistantConversations(tenantId, [firstConversation]);
    renderer = await mount(firstPath);
    assert.equal(historyLinks(renderer).length, 1);

    const otherConversation = createAssistantConversation('其他标签的 MQTT 问题');
    saveAssistantConversations(tenantId, [otherConversation]);
    const storageEvent = new Event('storage');
    Object.defineProperty(storageEvent, 'key', {
      value: ASSISTANT_CONVERSATIONS_STORAGE_PREFIX + encodeURIComponent(tenantId),
    });
    await act(async () => browser.window.dispatchEvent(storageEvent));
    assert.equal(historyLinks(renderer).length, 2);
    assert.ok(historyLinks(renderer).some((link) => link.props.href === `/chat/${otherConversation.id}`));
    assert.equal(pathOf(renderer), firstPath);
    assert.deepEqual(messages(renderer, 'user'), ['当前标签的 RS485 问题']);

    await submit(renderer, '当前标签继续排查波特率');
    const savedHistory = loadAssistantConversations(tenantId);
    assert.equal(savedHistory.length, 2);
    assert.deepEqual(
      savedHistory.find((item) => item.id === firstConversation.id)?.messages.filter((message) => message.sender === 'user').map((message) => message.content),
      ['当前标签的 RS485 问题', '当前标签继续排查波特率']
    );
    assert.deepEqual(savedHistory.find((item) => item.id === otherConversation.id), otherConversation);
  } finally {
    if (renderer) await act(async () => renderer!.unmount());
    browser.restore();
  }
});
