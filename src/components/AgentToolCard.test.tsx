import assert from 'node:assert/strict';
import test from 'node:test';
import React, { act } from 'react';
import TestRenderer from 'react-test-renderer';
import AgentToolCard from './AgentToolCard';
import type { McpToolItem } from '../lib/mcpTemplates';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const tool: McpToolItem = {
  id: 'temperature', name: 'read_temperature', enabled: true,
  description: '读取温度测点 LongIdentifierWithoutAnySpacesForDeviceTemperatureReadout，并返回采样值和单位。',
  interfaces: [],
};

function textButton(renderer: ReturnType<typeof TestRenderer.create>, text: string) {
  return renderer.root.findAllByType('button').find((node: any) => node.children.includes(text));
}

async function setup(dimensions: { clientWidth: number; clientHeight: number; scrollHeight: number }) {
  const original = globalThis.ResizeObserver;
  const callbacks = new Set<() => void>();
  globalThis.ResizeObserver = class {
    callback: () => void;
    constructor(callback: () => void) { this.callback = callback; callbacks.add(callback); }
    observe() {}
    unobserve() {}
    disconnect() { callbacks.delete(this.callback); }
  } as unknown as typeof ResizeObserver;
  const actions = { select: 0 };
  const props = {
    tool, selected: false,
    onSelect: () => { actions.select += 1; },
  };
  let renderer: ReturnType<typeof TestRenderer.create>;
  await act(async () => {
    renderer = TestRenderer.create(<AgentToolCard {...props} />, {
      createNodeMock: (node: any) => node.type === 'p' && node.props['aria-hidden'] === 'true' ? dimensions : null,
    });
  });
  return {
    renderer: renderer!, props, actions,
    resize: async () => { await act(async () => { callbacks.forEach((callback) => callback()); }); },
    cleanup: async () => { await act(async () => renderer!.unmount()); globalThis.ResizeObserver = original; },
  };
}

test('描述只有真实超出两行时显示更多，展开和收起不改变 AI 选中工具', async () => {
  const dimensions = { clientWidth: 160, clientHeight: 32, scrollHeight: 32 };
  const { renderer, actions, resize, cleanup } = await setup(dimensions);
  try {
    assert.deepEqual(renderer.root.findByProps({ 'aria-label': '工具来源' }).children, ['系统工具'], '旧工具未记录来源时按系统工具展示');
    assert.equal(textButton(renderer, '更多'), undefined);
    dimensions.scrollHeight = 96;
    await resize();
    const more = textButton(renderer, '更多')!;
    assert.ok(more);
    let stopped = false;
    await act(async () => more.props.onClick({ stopPropagation: () => { stopped = true; } }));
    assert.equal(stopped, true);
    assert.equal(actions.select, 0);
    const description = renderer.root.findAllByType('p').find((node: any) => !node.props['aria-hidden'])!;
    assert.equal(description.children.join(''), tool.description);
    assert.equal(description.props.className.includes('line-clamp-2'), false);
    assert.ok(textButton(renderer, '收起'));
    await act(async () => textButton(renderer, '收起')!.props.onClick({ stopPropagation() {} }));
    assert.equal(actions.select, 0);
    assert.deepEqual(renderer.root.findByProps({ 'aria-label': '工具来源' }).children, ['系统工具']);
    assert.ok(textButton(renderer, '更多'));
    await act(async () => renderer.root.findByProps({ 'aria-pressed': false }).props.onClick());
    assert.equal(actions.select, 1);
  } finally { await cleanup(); }
});

test('隐藏步骤不以零尺寸误判，显示或拖动改变宽度后重新检测描述', async () => {
  const dimensions = { clientWidth: 0, clientHeight: 0, scrollHeight: 0 };
  const { renderer, resize, cleanup } = await setup(dimensions);
  try {
    assert.equal(textButton(renderer, '更多'), undefined);
    Object.assign(dimensions, { clientWidth: 150, clientHeight: 32, scrollHeight: 80 });
    await resize();
    assert.ok(textButton(renderer, '更多'));
    Object.assign(dimensions, { clientWidth: 0, clientHeight: 0, scrollHeight: 0 });
    await resize();
    assert.ok(textButton(renderer, '更多'));
    Object.assign(dimensions, { clientWidth: 260, clientHeight: 32, scrollHeight: 32 });
    await resize();
    assert.equal(textButton(renderer, '更多'), undefined);
  } finally { await cleanup(); }
});

test('工具更新后重置描述展开并按最新来源显示系统或自定义标签', async () => {
  const dimensions = { clientWidth: 160, clientHeight: 32, scrollHeight: 96 };
  const { renderer, props, cleanup } = await setup(dimensions);
  try {
    await act(async () => textButton(renderer, '更多')!.props.onClick({ stopPropagation() {} }));
    assert.ok(textButton(renderer, '收起'));
    Object.assign(dimensions, { clientHeight: 16, scrollHeight: 16 });
    await act(async () => renderer.update(<AgentToolCard {...props} tool={{ ...tool, description: '读取温度', toolType: '用户自定义' }} />));
    assert.equal(textButton(renderer, '收起'), undefined);
    assert.equal(textButton(renderer, '更多'), undefined);
    assert.deepEqual(renderer.root.findByProps({ 'aria-label': '工具来源' }).children, ['自定义工具']);
    await act(async () => renderer.update(<AgentToolCard {...props} tool={{ ...tool, description: '读取温度', toolType: '系统内置' }} />));
    assert.deepEqual(renderer.root.findByProps({ 'aria-label': '工具来源' }).children, ['系统工具']);
  } finally { await cleanup(); }
});

test('未开启 AI 配置时标题静态展示，描述更多仍可使用且不提供启停或删除操作', async () => {
  const dimensions = { clientWidth: 160, clientHeight: 32, scrollHeight: 96 };
  const { renderer, props, cleanup } = await setup(dimensions);
  try {
    await act(async () => renderer.update(<AgentToolCard {...props} tool={{ ...tool, enabled: false }} onSelect={undefined} />));
    assert.equal(renderer.root.findAllByProps({ 'aria-pressed': false }).length, 0);
    assert.equal(renderer.root.findAllByProps({ role: 'switch' }).length, 0);
    assert.equal(renderer.root.findAllByType('button').some((node: any) => /删除|启用|停用/.test(node.props['aria-label'] || '')), false);
    assert.ok(textButton(renderer, '更多'));
    await act(async () => textButton(renderer, '更多')!.props.onClick({ stopPropagation() {} }));
    assert.ok(textButton(renderer, '收起'));
    assert.equal(renderer.root.findByType(AgentToolCard).props.tool.enabled, false);
    assert.deepEqual(renderer.root.findByProps({ 'aria-label': '工具来源' }).children, ['系统工具'], '停用状态不改变工具来源');
  } finally { await cleanup(); }
});
