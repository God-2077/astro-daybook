const seen = new WeakSet<HTMLButtonElement>();

// execCommand 已废弃，但非安全上下文里没有 clipboard API，只能靠它兜底。
type LegacyDocument = { execCommand?: (commandId: string) => boolean };

function fallbackCopy(text: string): boolean {
  const buffer = document.createElement('textarea');
  buffer.className = 'a-copy-buffer';
  buffer.value = text;
  buffer.setAttribute('readonly', '');
  (document.fullscreenElement ?? document.body).append(buffer);
  buffer.select();
  let ok = false;
  try {
    ok = (document as unknown as LegacyDocument).execCommand?.('copy') ?? false;
  } catch {
    ok = false;
  }
  buffer.remove();
  return ok;
}

async function copyText(text: string): Promise<boolean> {
  if (navigator.clipboard && window.isSecureContext) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // 浏览器拒绝剪贴板权限时继续走 execCommand 兜底。
    }
  }
  return fallbackCopy(text);
}

const feedbackTimers = new WeakMap<HTMLButtonElement, number>();

export function resetCopyFeedback(button: HTMLButtonElement): void {
  window.clearTimeout(feedbackTimers.get(button));
  delete button.dataset.copied;
  button.title = button.dataset.labelCopy ?? '';
  button.setAttribute('aria-label', button.title);
  button.querySelector('use')?.setAttribute('href', '#i-copy');
}

function setFeedback(button: HTMLButtonElement, state: 'copied' | 'failed'): void {
  const use = button.querySelector('use');
  const copyLabel = button.dataset.labelCopy ?? button.getAttribute('aria-label') ?? '';
  const label = state === 'copied' ? (button.dataset.labelCopied ?? copyLabel) : (button.dataset.labelFailed ?? copyLabel);
  button.dataset.copied = state;
  button.setAttribute('aria-label', label);
  button.title = label;
  use?.setAttribute('href', state === 'copied' ? '#i-check' : '#i-x');
  window.clearTimeout(feedbackTimers.get(button));
  feedbackTimers.set(
    button,
    window.setTimeout(() => resetCopyFeedback(button), 1800),
  );
}

export async function copyPngWithFeedback(button: HTMLButtonElement, makePng: () => Promise<Blob>): Promise<void> {
  const label = button.dataset.labelCopy;
  try {
    if (!window.isSecureContext || !navigator.clipboard?.write || !window.ClipboardItem) {
      setFeedback(button, 'failed');
      return;
    }
    // 在点击事件内发起写入，避免异步渲染后丢失用户激活状态。
    const png = makePng();
    void png.catch(() => {}); // 权限先被拒绝时，浏览器可能不会读取这个 Promise。
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': png })]);
    if (button.dataset.labelCopy === label) setFeedback(button, 'copied');
  } catch {
    if (button.dataset.labelCopy === label) setFeedback(button, 'failed');
  }
}

async function copyBlock(button: HTMLButtonElement): Promise<void> {
  const block = button.closest<HTMLElement>('.a-code-block');
  const pre = block?.querySelector<HTMLElement>('pre');
  if (!pre) return;
  const text = pre.textContent ?? '';
  await copyWithFeedback(button, text);
}

export async function copyWithFeedback(button: HTMLButtonElement, text: string): Promise<void> {
  if (!text) return;
  const label = button.dataset.labelCopy;
  const copied = await copyText(text);
  if (button.dataset.labelCopy === label) setFeedback(button, copied ? 'copied' : 'failed');
}

function initButton(button: HTMLButtonElement): void {
  if (seen.has(button)) return;
  seen.add(button);
  button.hidden = false;
  button.addEventListener('click', () => {
    void copyBlock(button);
  });
}

/** 代码块复制按钮只在需要时加载；重复调用幂等。 */
export function initCodeCopy(): void {
  for (const button of document.querySelectorAll<HTMLButtonElement>('[data-code-copy]')) initButton(button);
}
