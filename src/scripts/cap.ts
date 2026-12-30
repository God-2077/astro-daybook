import wasmUrl from '@cap.js/wasm/browser/cap_wasm_bg.wasm?url';
import hashwxUrl from '@cap.js/wasm/browser/hashwx.wasm?url';
import pakoUrl from 'pako/dist/pako_inflate.min.js?url';

// 必须先设置三个地址，再加载组件。否则 Cap 会回退到 jsDelivr。
window.CAP_CUSTOM_WASM_URL = wasmUrl;
window.CAP_CUSTOM_HASHWX_URL = hashwxUrl;
window.CAP_PAKO_URL = pakoUrl;

function workerCount(): number {
  const cores = navigator.hardwareConcurrency || 2;
  const mobile = navigator.maxTouchPoints > 0 || window.matchMedia('(pointer: coarse)').matches;
  return Math.min(cores, mobile ? 2 : 4);
}

// 仅主入口挂载官方 Widget。其余入口使用原生按钮，避免额外的挑战、定时器和 Worker。
function createProxy(gate: HTMLElement, start: () => void) {
  const control = document.createElement('div');
  control.className = 'a-cap-proxy';
  control.innerHTML = `
    <button type="button">
      <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2">
        <circle cx="12" cy="12" r="10"/>
        <circle cx="12" cy="12" r="10" pathLength="100" stroke-dasharray="100"/>
        <path d="m4 12 5 5 11-11"/>
        <path d="m5 5 14 14M19 5 5 19"/>
      </svg>
      <span></span>
    </button>
    <a href="https://trycap.dev/" target="_blank" rel="noopener noreferrer">Cap</a>`;
  const button = control.querySelector('button');
  const label = control.querySelector('span');
  const circle = control.querySelector('circle:last-of-type');
  if (!button || !label || !circle) throw new Error('Missing Cap control');
  button.addEventListener('click', start);
  gate.querySelector('.a-cap-mount')?.append(control);
  return { control, button, label, circle };
}

export async function mountCap(page: HTMLElement, signal: AbortSignal): Promise<void> {
  if (signal.aborted || !page.isConnected) return;
  const gates = [...page.querySelectorAll<HTMLElement>('daybook-cap')];
  if (page.hasAttribute('data-cap-verified')) {
    for (const gate of gates) reveal(gate);
    return;
  }
  await import('cap-widget');
  // Widget 挂载时会检查祖先透明度。避开 Astro 切页淡入的全透明首帧，无需等待滚动。
  while (!signal.aborted && page.isConnected && getComputedStyle(page).opacity === '0') {
    await new Promise(requestAnimationFrame);
  }
  if (signal.aborted || !page.isConnected || document.hidden) return;
  const primary = gates.find((gate) => gate.getClientRects().length > 0) ?? gates[0];
  const mount = primary?.querySelector('.a-cap-mount');
  const template = primary?.querySelector<HTMLTemplateElement>('template[data-widget]');
  const element = template?.content.querySelector('cap-widget');
  if (!mount || !element) throw new Error('Missing Cap widget');
  const widget = document.importNode(element, true);
  widget.dataset.capWorkerCount = String(workerCount());

  let source = primary;
  let timer: number | undefined;
  let busy = false;
  const proxies = gates
    .filter((gate) => gate !== primary)
    .map((gate) =>
      createProxy(gate, () => {
        if (busy || signal.aborted) return;
        source = gate;
        // 与官方复选框共用 solve、进度、失败重试和令牌校验。
        void widget.solve().catch(() => {});
      }),
    );

  const labels = widget.dataset;
  function update(state: 'idle' | 'verifying' | 'solved' | 'error') {
    busy = state === 'verifying' || state === 'solved';
    const text = {
      idle: labels.capI18nInitialState,
      verifying: labels.capI18nVerifyingLabel,
      solved: labels.capI18nSolvedLabel,
      error: `${navigator.onLine ? labels.capI18nErrorLabel : labels.capI18nOfflineLabel} · ${labels.capI18nRetryLabel}`,
    }[state];
    for (const { button, label } of proxies) {
      button.dataset.state = state;
      button.setAttribute('aria-disabled', String(busy));
      label.textContent = text ?? '';
    }
  }

  function reset(state: 'idle' | 'error') {
    window.clearTimeout(timer);
    source = primary;
    update(state);
  }

  widget.addEventListener('progress', ({ detail }) => {
    if (!busy) update('verifying');
    const offset = String(100 - detail.progress);
    for (const { circle } of proxies) circle.setAttribute('stroke-dashoffset', offset);
  });
  widget.addEventListener('error', () => reset('error'));
  widget.addEventListener('reset', () => reset('idle'));
  widget.addEventListener('solve', (event) => {
    const token = event.detail?.token;
    if (signal.aborted || typeof token !== 'string' || !token.trim() || token !== widget.token) return;
    update('solved');
    window.clearTimeout(timer);
    timer = window.setTimeout(() => {
      if (!signal.aborted && widget.isConnected && token === widget.token) revealPage(page, source);
    }, 100);
  });
  signal.addEventListener(
    'abort',
    () => {
      window.clearTimeout(timer);
      // 卸载由官方 disconnectedCallback 取消预取、兑换、预计算和 Worker。
      widget.remove();
      for (const { control } of proxies) control.remove();
    },
    { once: true },
  );
  update('idle');
  mount.append(widget);
}

function revealPage(page: HTMLElement, source: HTMLElement) {
  page.dataset.capVerified = '';

  // 先展开其他验证块，包括尚未进入视口的日记，再把读者点选的位置留在原处。
  const top = source.getBoundingClientRect().top;
  for (const gate of page.querySelectorAll<HTMLElement>('daybook-cap')) {
    if (gate !== source) reveal(gate);
  }
  const delta = source.getBoundingClientRect().top - top;
  reveal(source);
  if (delta) window.scrollBy({ top: delta, behavior: 'instant' });
  page.dispatchEvent(new CustomEvent('daybook:content-unlocked', { bubbles: true }));
}

function reveal(gate: HTMLElement) {
  const scope = gate.closest('.a-entry, .a-detail, .a-view');
  const payload = gate.querySelector<HTMLTemplateElement>('template[data-content]');
  if (!scope || !payload) return;
  const binary = atob(payload.content.textContent ?? '');
  const html = new TextDecoder().decode(Uint8Array.from(binary, (char) => char.charCodeAt(0)));
  // 仅还原本页构建时生成的片段，保留 MDX 组件和脚本。验证码响应不参与 HTML 拼接。
  const range = document.createRange();
  range.selectNode(gate);
  const fragment = range.createContextualFragment(html);
  const moveFocus = gate.contains(document.activeElement);
  scope.setAttribute('data-cap-open', '');
  gate.replaceWith(fragment);
  if (gate.hasAttribute('data-password')) {
    if (moveFocus) scope.querySelector<HTMLInputElement>('.a-lock-input')?.focus({ preventScroll: true });
    return;
  }
  scope.classList.add('is-unlocked');
  if (moveFocus) {
    const body = scope.querySelector<HTMLElement>('[data-article-body], [data-diary-body]');
    if (body) {
      body.tabIndex = -1;
      body.focus({ preventScroll: true });
    }
  }
}
