import assert from 'node:assert/strict';
import test from 'node:test';
import React, { act } from 'react';
import TestRenderer from 'react-test-renderer';
import ResizableSplit from './ResizableSplit';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

async function setup() {
  const captured = new Set<number>();
  const target = {
    focus() {},
    setPointerCapture(id: number) { captured.add(id); },
    hasPointerCapture(id: number) { return captured.has(id); },
    releasePointerCapture(id: number) { captured.delete(id); },
  };
  let renderer: ReturnType<typeof TestRenderer.create>;
  await act(async () => {
    renderer = TestRenderer.create(<ResizableSplit left={<section>工具列表</section>} right={<section>AI 对话</section>} />, {
      createNodeMock(element) {
        if (element.props.style?.['--split-left']) return { getBoundingClientRect: () => ({ width: 1000 }) };
        return null;
      },
    });
  });
  return { renderer: renderer!, target, captured };
}

test('拖动分隔条调整两栏比例，限制最小宽度并在结束后释放捕获', async () => {
  const { renderer, target, captured } = await setup();
  const separator = () => renderer.root.findByProps({ role: 'separator' });
  try {
    await act(async () => separator().props.onPointerDown({ button: 0, isPrimary: true, pointerId: 1, clientX: 440, currentTarget: target, preventDefault() {} }));
    assert.equal(captured.has(1), true);
    await act(async () => separator().props.onPointerMove({ pointerId: 1, clientX: 620 }));
    assert.equal(separator().props['aria-valuenow'], 62);
    await act(async () => separator().props.onPointerMove({ pointerId: 1, clientX: 10000 }));
    assert.equal(separator().props['aria-valuenow'], separator().props['aria-valuemax']);
    await act(async () => separator().props.onPointerMove({ pointerId: 1, clientX: -10000 }));
    assert.equal(separator().props['aria-valuenow'], separator().props['aria-valuemin']);
    await act(async () => separator().props.onPointerUp({ pointerId: 1 }));
    assert.equal(captured.size, 0);
    const finalRatio = separator().props['aria-valuenow'];
    await act(async () => separator().props.onPointerMove({ pointerId: 1, clientX: 800 }));
    assert.equal(separator().props['aria-valuenow'], finalRatio);
  } finally {
    await act(async () => renderer.unmount());
  }
});

test('分隔条支持键盘调整、双击复位和取消拖动', async () => {
  const { renderer, target, captured } = await setup();
  const separator = () => renderer.root.findByProps({ role: 'separator' });
  try {
    await act(async () => separator().props.onKeyDown({ key: 'ArrowRight', preventDefault() {} }));
    assert.equal(separator().props['aria-valuenow'], 46);
    await act(async () => separator().props.onKeyDown({ key: 'End', preventDefault() {} }));
    assert.equal(separator().props['aria-valuenow'], separator().props['aria-valuemax']);
    await act(async () => separator().props.onDoubleClick());
    assert.equal(separator().props['aria-valuenow'], 44);
    await act(async () => separator().props.onPointerDown({ button: 0, pointerId: 2, clientX: 440, currentTarget: target, preventDefault() {} }));
    await act(async () => separator().props.onPointerCancel({ pointerId: 2 }));
    assert.equal(captured.size, 0);
  } finally {
    await act(async () => renderer.unmount());
  }
});
