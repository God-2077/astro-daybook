import wasmUrl from '@cap.js/wasm/browser/cap_wasm_bg.wasm?url';
import hashwxUrl from '@cap.js/wasm/browser/hashwx.wasm?url';
import pakoUrl from 'pako/dist/pako_inflate.min.js?url';

// 必须先设置三个地址，再加载组件。否则 Cap 会回退到 jsDelivr。
window.CAP_CUSTOM_WASM_URL = wasmUrl;
window.CAP_CUSTOM_HASHWX_URL = hashwxUrl;
window.CAP_PAKO_URL = pakoUrl;

class DaybookCap extends HTMLElement {
  private observer?: IntersectionObserver;
  private revealTimer?: number;

  connectedCallback() {
    if (this.ownerDocument !== document) return;
    if (this.closest('.a-view[data-cap-verified]')) {
      this.reveal();
      return;
    }
    if (!('IntersectionObserver' in window)) {
      void this.mount();
      return;
    }
    this.observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return;
        this.observer?.disconnect();
        void this.mount();
      },
      { rootMargin: '120px' },
    );
    this.observer.observe(this);
  }

  disconnectedCallback() {
    this.observer?.disconnect();
    window.clearTimeout(this.revealTimer);
  }

  private async mount() {
    const mount = this.querySelector<HTMLElement>('.a-cap-mount');
    const retry = mount?.querySelector('button');
    const template = this.querySelector<HTMLTemplateElement>('template[data-widget]');
    if (!mount || !retry || !template) return;
    try {
      await import('cap-widget');
      if (!this.isConnected || mount.querySelector('cap-widget')) return;
      const widget = document.importNode(template.content, true).querySelector('cap-widget');
      if (!widget) throw new Error('Missing Cap widget');
      // 组件连接时会自动预取挑战。在捕获阶段为实际操作的复选框启用接口，
      // 避免长日记流中每个可见组件都向 Cap 发请求并启动预计算。
      const enable = () => {
        widget.dataset.capApiEndpoint = this.dataset.endpoint;
      };
      const host: HTMLElement = widget;
      host.addEventListener('click', enable, { capture: true, once: true });
      host.addEventListener(
        'keydown',
        (event) => {
          if (event.key === 'Enter' || event.key === ' ') enable();
        },
        true,
      );
      widget.addEventListener('solve', (event) => {
        const token = event.detail?.token;
        if (!this.isConnected || typeof token !== 'string' || !token.trim() || token !== widget.token) return;
        // 留出勾选反馈的时间。切页、重置或令牌失效后不再展开。
        window.clearTimeout(this.revealTimer);
        this.revealTimer = window.setTimeout(() => {
          if (this.isConnected && token === widget.token) this.revealPage();
        }, 200);
      });
      mount.append(widget);
    } catch {
      retry.hidden = false;
      retry.onclick = () => location.reload();
    }
  }

  private revealPage() {
    // Astro 切页会替换整个 .a-view。状态只属于本次打开的页面，不能由旧页面传递。
    const page = this.closest<HTMLElement>('.a-view');
    if (!page || this.ownerDocument !== document) return;
    page.dataset.capVerified = '';

    // 先展开其他验证块，包括尚未进入视口的日记，再把读者点选的位置留在原处。
    const top = this.getBoundingClientRect().top;
    for (const gate of page.querySelectorAll<DaybookCap>('daybook-cap')) {
      if (gate !== this) gate.reveal();
    }
    const delta = this.getBoundingClientRect().top - top;
    this.reveal();
    if (delta) window.scrollBy({ top: delta, behavior: 'instant' });
    page.dispatchEvent(new CustomEvent('daybook:content-unlocked', { bubbles: true }));
  }

  private reveal() {
    const scope = this.closest('.a-entry, .a-detail, .a-view');
    const payload = this.querySelector<HTMLTemplateElement>('template[data-content]');
    if (!scope || !payload) return;
    const binary = atob(payload.content.textContent ?? '');
    const html = new TextDecoder().decode(Uint8Array.from(binary, (char) => char.charCodeAt(0)));
    // 仅还原本页构建时生成的片段，保留 MDX 组件和脚本。验证码响应不参与 HTML 拼接。
    const range = document.createRange();
    range.selectNode(this);
    const fragment = range.createContextualFragment(html);
    const moveFocus = this.contains(document.activeElement);
    scope.setAttribute('data-cap-open', '');
    this.replaceWith(fragment);
    if (this.hasAttribute('data-password')) {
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
}

if (!customElements.get('daybook-cap')) customElements.define('daybook-cap', DaybookCap);
