import assert from 'node:assert/strict';
import test from 'node:test';

import { copyPngWithFeedback } from '../../src/scripts/code-copy';

test('Mermaid image copy starts the clipboard write before PNG rendering finishes', async (t) => {
  const button = {
    dataset: { labelCopy: '复制图片', labelCopied: '已复制', labelFailed: '复制失败' },
    querySelector: () => null,
    setAttribute: () => {},
  } as unknown as HTMLButtonElement;
  class Item {
    constructor(readonly data: Record<string, Promise<Blob>>) {}
  }
  const windowMock = {
    isSecureContext: true,
    ClipboardItem: Item,
    clearTimeout: () => {},
    setTimeout: () => 1,
  };
  const png = Promise.withResolvers<Blob>();
  const write = t.mock.fn(async ([item]: Item[]) => {
    assert.deepEqual(Object.keys(item.data), ['image/png']);
    assert.equal(item.data['image/png'], png.promise);
    await item.data['image/png'];
  });
  const writeText = t.mock.fn();
  const globals = { window: windowMock, ClipboardItem: Item, navigator: { clipboard: { write, writeText } } };
  for (const [key, value] of Object.entries(globals)) {
    const original = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis, key, { value, configurable: true });
    t.after(() => {
      if (original) Object.defineProperty(globalThis, key, original);
      else Reflect.deleteProperty(globalThis, key);
    });
  }

  const copying = copyPngWithFeedback(button, () => png.promise);
  assert.equal(write.mock.callCount(), 1);
  assert.equal(button.dataset.copied, undefined);
  png.resolve(new Blob([], { type: 'image/png' }));
  await copying;
  assert.equal(button.dataset.copied, 'copied');

  write.mock.mockImplementation(async () => {
    throw new Error('denied');
  });
  await copyPngWithFeedback(button, () => png.promise);
  assert.equal(button.dataset.copied, 'failed');
  windowMock.isSecureContext = false;
  const render = t.mock.fn(() => png.promise);
  await copyPngWithFeedback(button, render);
  assert.equal(render.mock.callCount(), 0);
  assert.equal(writeText.mock.callCount(), 0);
});
