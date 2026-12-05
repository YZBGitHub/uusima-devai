import assert from 'node:assert/strict';
import test from 'node:test';
import React, { act } from 'react';
import TestRenderer from 'react-test-renderer';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import Home from '../pages/Home';
import HardwareAgent from '../pages/HardwareAgent';
import { TENANT_LIST, TENANT_UPDATED_EVENT } from './UserTenantMenu';
import {
  AGENT_DESIGN_UPDATED_EVENT,
  AGENT_OPEN_COUNT_UPDATED_EVENT,
  INITIAL_SYSTEM_AGENTS,
  getAgentOpenCount,
  type HardwareAgentItem,
} from '../data/agents';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

type Renderer = ReturnType<typeof TestRenderer.create>;
const tenantA = TENANT_LIST[0];
const tenantB = TENANT_LIST[1];
const customKey = 'uusima_custom_agents_v1';
const tenantKey = 'uusima_active_tenant_id_v1';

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
  localStorage.setItem(tenantKey, tenantA.id);
  return {
    localStorage,
    window,
    restore() {
      for (const [key, descriptor] of descriptors) {
        if (descriptor) Object.defineProperty(globalThis, key, descriptor);
        else Reflect.deleteProperty(globalThis, key);
      }
    },
  };
}

function agent(id: number, overrides: Partial<HardwareAgentItem> = {}): HardwareAgentItem {
  return {
    ...INITIAL_SYSTEM_AGENTS[0],
    id,
    name: `回归设备 ${id}`,
    model: `CATALOG-${id}`,
    desc: '设备大厅回归测试设备',
    type: 'custom',
    status: 'published',
    industry: '物联网',
    schoolName: tenantA.name,
    author: '回归作者',
    openCount: 0,
    ...overrides,
  };
}

function LocationProbe() {
  const { pathname, state } = useLocation();
  return <output aria-label="测试路由">{JSON.stringify({ pathname, state })}</output>;
}

async function mount(path = '/agents'): Promise<Renderer> {
  let renderer: Renderer;
  await act(async () => {
    renderer = TestRenderer.create(
      <MemoryRouter initialEntries={[path]}>
        <LocationProbe />
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/agents" element={<HardwareAgent />} />
          <Route path="/agents/:id" element={<p>设备对话工作区</p>} />
        </Routes>
      </MemoryRouter>
    );
  });
  return renderer!;
}

function locationOf(renderer: Renderer) {
  return JSON.parse(textOf(renderer.root.findByProps({ 'aria-label': '测试路由' })));
}

function cards(renderer: Renderer, featured = false): any[] {
  const prefix = featured ? '立即体验：' : '开启智能体：';
  return renderer.root.findAllByType('button').filter((node: any) => node.props['aria-label']?.startsWith(prefix));
}

function names(renderer: Renderer, featured = false): string[] {
  return cards(renderer, featured).map((node) => node.props['aria-label'].split('：').slice(1).join('：'));
}

function button(renderer: Renderer, label: string): any {
  const found = renderer.root.findAllByType('button').find((node: any) => textOf(node) === label || node.props['aria-label'] === label);
  assert.ok(found, `应存在按钮：${label}`);
  return found;
}

async function click(node: any) {
  await act(async () => node.props.onClick());
}

async function filter(renderer: Renderer, group: string, label: string) {
  const found = renderer.root.findByProps({ 'aria-label': group }).findAllByType('button')
    .find((node: any) => textOf(node).startsWith(label));
  assert.ok(found, `应存在筛选项：${group}/${label}`);
  await click(found);
}

async function search(renderer: Renderer, query: string) {
  await act(async () => renderer.root.findByProps({ 'aria-label': '搜索设备智能体' }).props.onChange({ target: { value: query } }));
}

test('大厅组合筛选保持交集，翻页后更改来源、领域或搜索均回到第一页，空态可重置', async () => {
  const browser = installBrowserMocks();
  let renderer: Renderer | undefined;
  try {
    const iot = Array.from({ length: 9 }, (_, index) => agent(1000 + index, { name: `组合物联 ${index + 1}` }));
    const vision = Array.from({ length: 9 }, (_, index) => agent(2000 + index, { name: `组合视觉 ${index + 1}`, industry: '人工智能' }));
    browser.localStorage.setItem(customKey, JSON.stringify([...iot, ...vision]));
    renderer = await mount();
    await filter(renderer, '智能体来源', '用户发布');
    assert.deepEqual(names(renderer), iot.slice(0, 8).map((item) => item.name));
    await click(button(renderer, '下一页'));
    assert.equal(names(renderer)[0], iot[8].name);

    await filter(renderer, '应用领域', '物联网');
    assert.deepEqual(names(renderer), iot.slice(0, 8).map((item) => item.name));
    await click(button(renderer, '下一页'));
    assert.deepEqual(names(renderer), [iot[8].name]);
    await search(renderer, '回归作者');
    assert.deepEqual(names(renderer), iot.slice(0, 8).map((item) => item.name), '发布者搜索保留来源和领域条件，并重置页码');
    await click(button(renderer, '下一页'));
    await click(button(renderer, '清空搜索'));
    assert.deepEqual(names(renderer), iot.slice(0, 8).map((item) => item.name));

    await filter(renderer, '应用领域', '全部');
    await click(button(renderer, '下一页'));
    await filter(renderer, '智能体来源', '全部');
    assert.equal(names(renderer)[0], INITIAL_SYSTEM_AGENTS[0].name, '来源改变后从全部列表第一页开始');
    await filter(renderer, '智能体来源', '用户发布');
    await filter(renderer, '应用领域', '人工智能');
    await search(renderer, vision[3].model.toLowerCase());
    assert.deepEqual(names(renderer), [vision[3].name], '型号搜索不区分大小写，并与来源、领域取交集');
    await search(renderer, '不会出现的设备');
    assert.deepEqual(names(renderer), []);
    assert.equal(renderer.root.findAllByProps({ 'aria-label': '智能体分页' }).length, 0);
    await click(button(renderer, '重置所有搜索选项'));
    assert.equal(names(renderer)[0], INITIAL_SYSTEM_AGENTS[0].name);
    assert.equal(renderer.root.findByProps({ 'aria-label': '搜索设备智能体' }).props.value, '');
    assert.equal(button(renderer, '上一页').props.disabled, true);
  } finally {
    if (renderer) await act(async () => renderer!.unmount());
    browser.restore();
  }
});

test('大厅仅展示当前租户已发布设备，租户、发布和跨标签存储事件即时同步', async () => {
  const browser = installBrowserMocks();
  let renderer: Renderer | undefined;
  try {
    const own = agent(3001);
    const other = agent(3002, { schoolName: tenantB.name });
    const shared = agent(3003, { schoolName: undefined });
    const draft = { ...agent(3004), status: 'draft' };
    browser.localStorage.setItem(customKey, JSON.stringify([own, other, shared, draft]));
    renderer = await mount();
    await filter(renderer, '智能体来源', '用户发布');
    assert.deepEqual(names(renderer), [own.name, shared.name]);
    await act(async () => {
      browser.localStorage.setItem(tenantKey, tenantB.id);
      browser.window.dispatchEvent(new Event(TENANT_UPDATED_EVENT));
    });
    assert.deepEqual(names(renderer), [other.name, shared.name]);
    const newlyPublished = agent(3005, { schoolName: tenantB.name });
    await act(async () => {
      browser.localStorage.setItem(customKey, JSON.stringify([own, other, shared, draft, newlyPublished]));
      browser.window.dispatchEvent(new Event(AGENT_DESIGN_UPDATED_EVENT));
    });
    assert.deepEqual(names(renderer), [other.name, shared.name, newlyPublished.name]);
    await act(async () => {
      browser.localStorage.setItem(customKey, JSON.stringify([own, newlyPublished]));
      browser.window.dispatchEvent(new Event('storage'));
    });
    assert.deepEqual(names(renderer), [newlyPublished.name]);
    await filter(renderer, '智能体来源', '系统发布');
    assert.deepEqual(names(renderer), INITIAL_SYSTEM_AGENTS.slice(0, 8).map((item) => item.name));
  } finally {
    if (renderer) await act(async () => renderer!.unmount());
    browser.restore();
  }
});

test('大厅启动只计数一次，连接参数只读且优先使用已保存配置，取消和跳过分别保持或进入路由', async () => {
  const browser = installBrowserMocks();
  let renderer: Renderer | undefined;
  try {
    const target = agent(4001, { openCount: 20 });
    browser.localStorage.setItem(customKey, JSON.stringify([target]));
    browser.localStorage.setItem('uusima_agent_design_configs_v1', JSON.stringify({
      [target.id]: { connectionFields: [{ id: 'saved-host', key: 'savedHost', name: '已保存主机地址', type: 'input', defaultValue: '10.1.2.3' }] },
    }));
    renderer = await mount();
    await search(renderer, target.model);
    await click(cards(renderer)[0]);
    assert.equal(getAgentOpenCount(target), 21);
    assert.equal(locationOf(renderer).pathname, '/agents');
    assert.equal(renderer.root.findByType('fieldset').props.disabled, true);
    assert.equal(renderer.root.findByProps({ id: 'pre-connect-savedHost' }).props.value, '10.1.2.3');
    assert.ok(textOf(renderer.root.findByProps({ role: 'note' })).includes('硬件终端侧'));
    await click(button(renderer, '取 消'));
    assert.equal(renderer.root.findAllByType('fieldset').length, 0);
    assert.equal(locationOf(renderer).pathname, '/agents');
    assert.equal(getAgentOpenCount(target), 21, '取消不额外计数');
    await click(cards(renderer)[0]);
    assert.equal(getAgentOpenCount(target), 22);
    await click(button(renderer, '暂不连接，直接进入对话'));
    assert.deepEqual(locationOf(renderer), { pathname: `/agents/${target.id}`, state: { connectMode: 'skip' } });
    assert.equal(getAgentOpenCount(target), 22, '进入对话不重复计数');
  } finally {
    if (renderer) await act(async () => renderer!.unmount());
    browser.restore();
  }
});

test('首页热卡按使用量排序且隔离租户，次数事件更新排序，并复用单次启动与跳过连接流程', async () => {
  const browser = installBrowserMocks();
  let renderer: Renderer | undefined;
  try {
    const own = agent(5001, { openCount: 30000 });
    const other = agent(5002, { schoolName: tenantB.name, openCount: 90000 });
    browser.localStorage.setItem(customKey, JSON.stringify([own, other]));
    renderer = await mount('/');
    assert.equal(names(renderer, true).length, 4);
    assert.equal(names(renderer, true)[0], own.name);
    assert.ok(!names(renderer, true).includes(other.name));
    const promoted = INITIAL_SYSTEM_AGENTS.at(-1)!;
    await act(async () => {
      browser.localStorage.setItem('uusima_agent_open_counts_v1', JSON.stringify({ [promoted.id]: 100000 }));
      browser.window.dispatchEvent(new Event(AGENT_OPEN_COUNT_UPDATED_EVENT));
    });
    assert.equal(names(renderer, true)[0], promoted.name);
    await act(async () => {
      browser.localStorage.setItem(tenantKey, tenantB.id);
      browser.window.dispatchEvent(new Event(TENANT_UPDATED_EVENT));
    });
    assert.ok(names(renderer, true).includes(other.name));
    assert.ok(!names(renderer, true).includes(own.name));
    const targetCard = cards(renderer, true).find((node) => node.props['aria-label'] === `立即体验：${other.name}`)!;
    await click(targetCard);
    assert.equal(getAgentOpenCount(other), 90001);
    assert.equal(renderer.root.findByType('fieldset').props.disabled, true);
    await click(button(renderer, '暂不连接，直接进入对话'));
    assert.deepEqual(locationOf(renderer), { pathname: `/agents/${other.id}`, state: { connectMode: 'skip' } });
    assert.equal(getAgentOpenCount(other), 90001);
  } finally {
    if (renderer) await act(async () => renderer!.unmount());
    browser.restore();
  }
});
