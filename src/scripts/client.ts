import type { TransitionBeforeSwapEvent } from 'astro:transitions/client';
import { format } from '../i18n/format';
import { articleTier, diaryScale, diaryTier } from '../lib/heat';
import { readClientMessages } from './client-messages';
import { THEME_COLORS } from './theme-colors';

const messages = readClientMessages();

const THEME_KEY = 'daybook-theme';

type Theme = 'light' | 'dark';
type ThemePreference = Theme | 'system';

function systemPrefersDark(): boolean {
  return typeof window.matchMedia === 'function' && window.matchMedia('(prefers-color-scheme: dark)').matches;
}

/** 把偏好解析成实际明暗；`system` 看当前系统设置。 */
function resolveTheme(preference: ThemePreference): Theme {
  if (preference !== 'system') return preference;
  return systemPrefersDark() ? 'dark' : 'light';
}

/** 页头主题按钮的切换顺序：浅色 → 深色 → 自动 → 浅色。 */
function nextPreference(preference: ThemePreference): ThemePreference {
  if (preference === 'light') return 'dark';
  if (preference === 'dark') return 'system';
  return 'light';
}

/**
 * 本次访问的主题偏好：localStorage 里的用户选择优先，其次 `siteConfig.theme`
 * （由 BaseLayout 写到 `<html data-theme-mode>`），最后跟随系统。
 * 与 BaseLayout 的 is:inline 脚本保持同一套规则。
 */
function readThemePreference(): ThemePreference {
  try {
    const stored = localStorage.getItem(THEME_KEY);
    if (stored === 'light' || stored === 'dark' || stored === 'system') return stored;
  } catch {
    /* localStorage 不可用时按配置/系统偏好 */
  }
  const mode = document.documentElement.dataset.themeMode;
  if (mode === 'light' || mode === 'dark') return mode;
  return 'system';
}

/** 同步浏览器地址栏/状态栏颜色，避免强制深色时仍是浅色主题色。 */
function syncThemeColor(theme: Theme): void {
  document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]').forEach((meta) => {
    meta.setAttribute('content', THEME_COLORS[theme]);
  });
}

function applyTheme(preference: ThemePreference): void {
  const theme = resolveTheme(preference);
  document.documentElement.classList.toggle('dark', theme === 'dark');
  document.documentElement.dataset.theme = theme;
  document.documentElement.dataset.themePref = preference;
  syncThemeColor(theme);
  syncThemeControls();
  document.dispatchEvent(new CustomEvent('daybook:theme-change', { detail: { theme } }));
}

function setTheme(preference: ThemePreference, persist = true): void {
  if (persist) {
    try {
      localStorage.setItem(THEME_KEY, preference);
    } catch {
      /* localStorage 不可用时只影响当前页 */
    }
  }
  applyTheme(preference);
}

function syncThemeControls(): void {
  const preference = readThemePreference();
  const next = nextPreference(preference);
  const label = next === 'light' ? messages.themeToLight : next === 'dark' ? messages.themeToDark : messages.themeToAuto;
  document.querySelectorAll<HTMLButtonElement>('[data-theme-btn]').forEach((button) => {
    button.setAttribute('aria-label', label);
  });
  document.querySelectorAll<HTMLButtonElement>('[data-theme-set]').forEach((button) => {
    button.setAttribute('aria-pressed', String(button.dataset.themeSet === preference));
  });
}

let themeWatcherBound = false;

/** 只跟随系统一次；用户手动选择 light/dark 后即使系统变化也不改。 */
function setupThemeWatcher(): void {
  if (themeWatcherBound || typeof window.matchMedia !== 'function') return;
  themeWatcherBound = true;
  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
    if (readThemePreference() === 'system') applyTheme('system');
  });
}

/**
 * ClientRouter 换页会用服务端 HTML 覆盖 <html>，运行时加上的 dark class 会丢失。
 * 在交换前把新文档的主题预设好，交换后立即重新套用（不写回 localStorage）。
 */
function prepareNextDocument(event: Event): void {
  const transition = event as TransitionBeforeSwapEvent;
  const { newDocument: next, to, swap } = transition;
  // 先按历史项重建整页折叠高度，再让 ClientRouter 恢复滚动，避免上方日记改变滚动锚点。
  if (transition.navigationType === 'traverse' && history.state?.diaryFolds) {
    transition.swap = () => {
      swap();
      setupDiaryPreviews();
    };
  }
  // ClientRouter 在交换 DOM 后立即恢复滚动，提前生成对应月份锚点和列表高度。
  initArchive(next, to);
  const preference = readThemePreference();
  const theme = resolveTheme(preference);
  next.documentElement.classList.toggle('dark', theme === 'dark');
  next.documentElement.dataset.theme = theme;
  next.documentElement.dataset.themePref = preference;
  next.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]').forEach((meta) => {
    meta.setAttribute('content', THEME_COLORS[theme]);
  });
}

let loadbarStartTimer: number | undefined;
let loadbarSafetyTimer: number | undefined;
let loadbarResetTimer: number | undefined;
let loadbarActive = false;

function setLoadbarProgress(percent: number): void {
  const bar = document.querySelector<HTMLElement>('#a-loadbar span');
  if (bar) bar.style.width = `${percent}%`;
}

function setPageBusy(busy: boolean): void {
  document.querySelector<HTMLElement>('#main')?.setAttribute('aria-busy', String(busy));
}

function setStatus(text: string): void {
  const status = document.querySelector<HTMLElement>('#a-status');
  if (status) status.textContent = text;
}

function showLoadbar(): void {
  loadbarActive = true;
  document.documentElement.dataset.navLoading = 'true';
  setPageBusy(true);
  setStatus(messages.loading);
  setLoadbarProgress(8);
  window.requestAnimationFrame(() => {
    if (loadbarActive) setLoadbarProgress(72);
  });
}

/** 站内跳转开始：120ms 内完成则不闪进度条，超过则显示并给足 12s 兜底。 */
function startNavigation(): void {
  window.clearTimeout(loadbarStartTimer);
  window.clearTimeout(loadbarSafetyTimer);
  window.clearTimeout(loadbarResetTimer);
  if (!loadbarActive) {
    loadbarStartTimer = window.setTimeout(showLoadbar, 120);
  } else {
    setPageBusy(true);
    setStatus(messages.loading);
    setLoadbarProgress(8);
    window.requestAnimationFrame(() => {
      if (loadbarActive) setLoadbarProgress(72);
    });
  }
  loadbarSafetyTimer = window.setTimeout(() => finishNavigation(true), 12000);
}

function progressNavigation(percent: number): void {
  if (loadbarActive) setLoadbarProgress(percent);
}

function finishNavigation(timedOut = false): void {
  window.clearTimeout(loadbarStartTimer);
  window.clearTimeout(loadbarSafetyTimer);
  window.clearTimeout(loadbarResetTimer);
  if (!loadbarActive) {
    document.documentElement.removeAttribute('data-nav-loading');
    setPageBusy(false);
    if (timedOut) setLoadbarProgress(0);
    return;
  }
  loadbarActive = false;
  setLoadbarProgress(100);
  setPageBusy(false);
  setStatus(timedOut ? messages.slow : messages.loaded);
  loadbarResetTimer = window.setTimeout(() => {
    document.documentElement.removeAttribute('data-nav-loading');
    setLoadbarProgress(0);
    if (!timedOut) setStatus('');
  }, 260);
}

/** bfcache 恢复等场景强制复位，避免进度条卡住。 */
function resetNavigation(): void {
  window.clearTimeout(loadbarStartTimer);
  window.clearTimeout(loadbarSafetyTimer);
  window.clearTimeout(loadbarResetTimer);
  loadbarActive = false;
  document.documentElement.removeAttribute('data-nav-loading');
  setLoadbarProgress(0);
  setPageBusy(false);
  setStatus('');
}

/** 给正文图片挂骨架状态；已缓存/已加载的直接标记完成，避免闪一下。 */
function setupImages(): void {
  document.querySelectorAll<HTMLImageElement>('.a-frame img').forEach((img) => {
    const frame = img.closest<HTMLElement>('.a-frame');
    if (!frame || frame.dataset.imgBound === 'true') return;
    frame.dataset.imgBound = 'true';

    const retry = document.createElement('button');
    retry.type = 'button';
    retry.className = 'a-image-retry';
    retry.addEventListener('click', () => {
      if (retry.getAttribute('aria-busy') === 'true') return;
      retry.setAttribute('aria-busy', 'true');
      retry.textContent = messages.loading;
      // 失败态图片不可见，显式重试不等待 lazy 进入视口。
      img.loading = 'eager';
      img.setAttribute('src', img.src);
    });

    const markLoaded = () => {
      frame.classList.remove('is-pending', 'is-error');
      frame.classList.add('is-loaded');
      if (retry === document.activeElement) img.focus({ preventScroll: true });
      retry.remove();
    };
    const markError = () => {
      frame.classList.remove('is-pending', 'is-loaded');
      frame.classList.add('is-error');
      retry.removeAttribute('aria-busy');
      retry.textContent = [messages.imageFailed, img.alt.trim(), messages.retry].filter(Boolean).join(' · ');
      if (!retry.isConnected) frame.append(retry);
      const body = frame.closest<HTMLElement>('[data-diary-body]');
      if (body) measureDiary(body);
    };

    img.addEventListener('load', markLoaded);
    img.addEventListener('error', markError);
    if (!img.complete) frame.classList.add('is-pending');
    else if (img.naturalWidth > 0) markLoaded();
    else markError();
  });
}

/** 图片放大按需加载：lightGallery 体积较大，页面没有正文图片时不引入。 */
function setupGallery(): void {
  if (!document.querySelector('img.a-img')) return;
  void import('./gallery').then(({ initGallery }) => {
    initGallery();
  });
}

function closeMenus(except?: Element | null): void {
  document.querySelectorAll<HTMLElement>('.a-navmenu').forEach((menu) => {
    if (except && menu === except) return;
    const button = menu.querySelector<HTMLButtonElement>('[data-menu-btn]');
    const panel = menu.querySelector<HTMLElement>('.a-subnav');
    if (!button || !panel) return;
    button.setAttribute('aria-expanded', 'false');
    panel.hidden = true;
  });
}

function openDrawer(): void {
  const drawer = document.querySelector<HTMLDialogElement>('#a-drawer');
  const toggle = document.querySelector<HTMLButtonElement>('#a-drawer-toggle');
  if (!drawer) return;
  drawer.hidden = false;
  drawer.showModal();
  drawer.oncancel = (event) => {
    event.preventDefault();
    closeDrawer();
  };
  document.body.classList.add('a-drawer-open');
  toggle?.setAttribute('aria-expanded', 'true');
  drawer.querySelector<HTMLButtonElement>('#a-drawer-close')?.focus();
}

function closeDrawer(restoreFocus = true): void {
  const drawer = document.querySelector<HTMLDialogElement>('#a-drawer');
  const toggle = document.querySelector<HTMLButtonElement>('#a-drawer-toggle');
  if (!drawer) return;
  drawer.close();
  drawer.hidden = true;
  for (const group of drawer.querySelectorAll('[data-drawer-group]')) {
    group.setAttribute('aria-expanded', 'false');
    if (group.nextElementSibling instanceof HTMLElement) group.nextElementSibling.hidden = true;
  }
  document.body.classList.remove('a-drawer-open');
  toggle?.setAttribute('aria-expanded', 'false');
  if (restoreFocus) toggle?.focus({ preventScroll: true });
}

/** TOC 观察带：视口上方 12%–30% 之间视为「正在阅读」，与 rootMargin 保持一致。 */
const TOC_BAND_TOP = 12;
const TOC_BAND_BOTTOM = 30;
/** 点击 / 带 hash 跳转后短暂忽略观察器回调：标题会停在 scroll-margin-top 处，下方很近的下一节不该抢走高亮。 */
const TOC_FOCUS_GRACE = 400;

let tocObserver: IntersectionObserver | null = null;
let tocCleanup: (() => void) | null = null;

function setupToc(): void {
  tocCleanup?.();
  tocCleanup = null;
  tocObserver?.disconnect();
  tocObserver = null;

  const links = [...document.querySelectorAll<HTMLAnchorElement>('.a-toc a[href^="#"], .a-toc-m a[href^="#"]')];
  if (links.length === 0) return;

  const byId = new Map<string, HTMLAnchorElement[]>();
  for (const link of links) {
    const id = decodeURIComponent(link.hash.slice(1));
    const list = byId.get(id) ?? [];
    list.push(link);
    byId.set(id, list);
  }

  const headings = [...byId.keys()]
    .map((id) => document.getElementById(id))
    .filter((heading): heading is HTMLElement => Boolean(heading));
  if (headings.length === 0) return;

  let activeId = '';
  const activate = (id: string) => {
    if (id === activeId) return;
    activeId = id;
    links.forEach((link) => {
      link.removeAttribute('aria-current');
    });
    byId.get(id)?.forEach((link) => {
      link.setAttribute('aria-current', 'true');
    });
  };

  // 按阅读带计算当前条目：首屏（带 hash / 恢复的滚动位置）、滚动与 resize 重算都走这里。
  const headingAtReadingBand = (): string => {
    const bandTop = (window.innerHeight * TOC_BAND_TOP) / 100;
    const bandBottom = (window.innerHeight * TOC_BAND_BOTTOM) / 100;
    let above = headings[0]?.id ?? '';
    let inBand = '';
    for (const heading of headings) {
      const top = heading.getBoundingClientRect().top;
      if (top < bandTop) above = heading.id;
      else if (top <= bandBottom) {
        inBand = heading.id;
        break;
      } else break;
    }
    // 页面到底时最后一节滚不到阅读带里，直接点亮最后一条。
    if (window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 2) {
      return headings[headings.length - 1]?.id ?? above;
    }
    return inBand || above;
  };

  let ignoreUntil = 0;
  let frame = 0;
  /** 按当前位置重算高亮；rAF 节流，滚动与 resize 共用。 */
  const sync = () => {
    frame = 0;
    // 点击 / hash 跳转后的短暂窗口内不重算：标题落在 scroll-margin-top 处，
    // 下方很近的下一节不该立刻抢走高亮。
    if (performance.now() < ignoreUntil) return;
    activate(headingAtReadingBand());
  };
  const scheduleSync = () => {
    if (!frame) frame = window.requestAnimationFrame(sync);
  };

  const focus = (id: string) => {
    if (!byId.has(id)) return;
    ignoreUntil = performance.now() + TOC_FOCUS_GRACE;
    activate(id);
  };
  const onTocClick = (event: MouseEvent) => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const link = (event.target as Element | null)?.closest<HTMLAnchorElement>('.a-toc a[href^="#"], .a-toc-m a[href^="#"]');
    if (!link) return;
    focus(decodeURIComponent(link.hash.slice(1)));
  };
  const onHashChange = () => {
    const id = decodeURIComponent(window.location.hash.slice(1));
    if (id) focus(id);
  };

  // 观察器只负责布局变化（图片、折叠块展开等）触发重算；滚动位置由 rAF 节流的 scroll 监听处理。
  // 观察器本身会漏掉「标题直接跳过观察带」的跳转（PageDown、Home/End、点击目录），
  // 这类跳转没有 intersection 变化，aria-current 会一直停在旧条目上。
  tocObserver = new IntersectionObserver(scheduleSync, {
    rootMargin: `-${TOC_BAND_TOP}% 0px -${100 - TOC_BAND_BOTTOM}% 0px`,
    threshold: [0, 1],
  });

  headings.forEach((heading) => {
    tocObserver?.observe(heading);
  });
  window.addEventListener('scroll', scheduleSync, { passive: true });
  window.addEventListener('resize', scheduleSync);
  document.addEventListener('click', onTocClick);
  window.addEventListener('hashchange', onHashChange);
  activate(headingAtReadingBand());

  tocCleanup = () => {
    tocObserver?.disconnect();
    tocObserver = null;
    window.removeEventListener('scroll', scheduleSync);
    window.removeEventListener('resize', scheduleSync);
    document.removeEventListener('click', onTocClick);
    window.removeEventListener('hashchange', onHashChange);
    if (frame) {
      window.cancelAnimationFrame(frame);
      frame = 0;
    }
  };
}

/** 受保护的标题只在对应内容可见时加入目录。局部解锁后需要按正文顺序重建。 */
function buildVisibleToc(): void {
  const prose = document.querySelector<HTMLElement>('.a-detail:is(.is-locked, [data-cap-blocks]) .a-prose');
  if (!prose) return;

  const items = [...prose.querySelectorAll<HTMLElement>('h2[id]')]
    .map((heading) => {
      const label = heading.cloneNode(true) as HTMLElement;
      label.querySelectorAll('.a-h-anchor, .a-h2-anchor, .a-h2-star').forEach((anchor) => {
        anchor.remove();
      });
      return {
        slug: heading.id,
        text: (label.textContent ?? '').trim(),
      };
    })
    .filter((item) => item.text.length > 0);

  for (const list of document.querySelectorAll<HTMLOListElement>('.a-toc-m ol, .a-toc ol')) {
    list.replaceChildren();
    for (const item of items) {
      const li = document.createElement('li');
      const link = document.createElement('a');
      link.href = `#${item.slug}`;
      link.textContent = item.text;
      li.append(link);
      list.append(li);
    }
  }
}

interface HeatData {
  current: { year: number; month: number };
  counts: Record<'articles' | 'diary', { years: number[]; counts: Record<string, number[]> }>;
}

function renderHeat(root: Document, mode: 'articles' | 'diary'): void {
  const grid = root.querySelector<HTMLElement>('#a-heat-grid');
  if (!grid?.dataset.heat) return;

  let data: HeatData;
  try {
    data = JSON.parse(grid.dataset.heat) as HeatData;
  } catch {
    return;
  }

  const months = Array.from({ length: 12 }, (_, index) => index + 1);
  const star = '<svg class="a-heat-star" aria-hidden="true"><use href="#i-star"></use></svg>';
  let html = '<div class="a-heat-months" aria-hidden="true"><span></span>';
  for (const month of months) html += `<span>${month}</span>`;
  html += '</div>';

  const modeData = data.counts[mode];
  for (const year of modeData?.years ?? []) {
    const row = modeData?.counts?.[String(year)] ?? [];
    const scale = mode === 'diary' ? diaryScale(row) : null;
    html += `<div class="a-heat-row" data-year="${year}">`;
    html += `<span class="a-heat-year">${year}</span>`;
    for (const month of months) {
      const count = row[month - 1] ?? 0;
      const tier = mode === 'articles' ? articleTier(count) : diaryTier(count, scale);
      const key = `${year}-${String(month).padStart(2, '0')}`;
      const label = format(count === 1 ? messages.heatLabelOne : messages.heatLabelOther, {
        year,
        monthNumber: month,
        monthName: messages.months[month - 1] ?? '',
        count,
      });
      const future = year > data.current.year || (year === data.current.year && month > data.current.month);
      if (future) {
        html += '<span class="a-heat-cell" data-tier="future" aria-hidden="true"></span>';
      } else if (count > 0) {
        html += `<a class="a-heat-cell" data-tier="${tier}" href="#month-${key}" data-label="${label}" aria-label="${label}">${tier === 4 ? star : ''}</a>`;
      } else {
        html += `<span class="a-heat-cell" data-tier="0" data-label="${label}" role="img" aria-label="${label}"></span>`;
      }
    }
    html += '</div>';
  }

  grid.innerHTML = html;
}

function syncArcAnchors(root: Document): void {
  for (const container of root.querySelectorAll<HTMLElement>('#a-arc-articles, #a-arc-diary')) {
    const visible = !container.hidden;
    const seen = new Set<string>();
    for (const section of container.querySelectorAll<HTMLElement>('.a-arc-year[data-arc-year]')) {
      const year = section.dataset.arcYear;
      if (visible && year) section.id = `year-${year}`;
      else section.removeAttribute('id');
    }
    for (const entry of container.querySelectorAll<HTMLElement>('.a-arc-entry[data-arc-month]')) {
      const month = entry.dataset.arcMonth;
      if (!month) continue;
      if (visible && !seen.has(month)) {
        entry.id = `month-${month}`;
        seen.add(month);
      } else {
        entry.removeAttribute('id');
      }
    }
  }
}

function initArchive(root: Document, url: URL): void {
  const tabs = root.querySelector<HTMLElement>('.a-arc-switch');
  if (!tabs) return;
  const requested = url.searchParams.get('mode');
  const selected = requested === 'diary' || requested === 'articles' ? requested : tabs.dataset.mode;
  const arcMode = tabs.querySelector<HTMLButtonElement>(`[data-arc-mode="${selected}"]`);
  if (!arcMode) return;
  const mode = arcMode.dataset.arcMode === 'diary' ? 'diary' : 'articles';
  root.querySelectorAll<HTMLButtonElement>('[data-arc-mode]').forEach((button) => {
    button.setAttribute('aria-pressed', String(button.dataset.arcMode === mode));
  });
  const switchEl = arcMode.closest<HTMLElement>('.a-arc-switch');
  if (switchEl) {
    switchEl.dataset.mode = mode;
    const modeButtons = [...switchEl.querySelectorAll<HTMLButtonElement>('[data-arc-mode]')];
    switchEl.dataset.index = String(modeButtons.indexOf(arcMode));
  }
  const articles = root.querySelector<HTMLElement>('#a-arc-articles');
  const diary = root.querySelector<HTMLElement>('#a-arc-diary');
  if (articles) articles.hidden = mode !== 'articles';
  if (diary) diary.hidden = mode !== 'diary';
  const total = root.querySelector<HTMLElement>('#a-arc-total');
  const unit = root.querySelector<HTMLElement>('#a-arc-unit');
  const noun = root.querySelector<HTMLElement>('#a-arc-noun');
  const range = root.querySelector<HTMLElement>('#a-arc-range');
  if (total) total.textContent = arcMode.dataset.arcTotal ?? total.textContent;
  if (unit) unit.textContent = arcMode.dataset.arcUnit ?? unit.textContent;
  if (noun) noun.textContent = arcMode.dataset.arcNoun ?? noun.textContent;
  if (range) range.textContent = arcMode.dataset.arcRange ?? range.textContent;
  syncArcAnchors(root);
  renderHeat(root, mode);
}

/**
 * 正文扩展的客户端增强：按 DOM 中的标记按需加载对应模块。
 *
 * 加密正文在解锁前不在 DOM 里，页面加载时这些条件全部不成立；解锁后必须再调用一次，
 * 否则 Mermaid、GitHub 卡片、嵌入、播放器、复制按钮与 :hidden 都不会初始化。
 */
function setupContentEnhancements(): void {
  if (document.querySelector('[data-music]')) {
    void import('./music-player').then(({ initMusicPlayers }) => {
      initMusicPlayers();
    });
  }
  if (document.querySelector('[data-meting-source]')) {
    void import('./meting-player').then(({ initMetingPlayers }) => {
      initMetingPlayers();
    });
  }
  if (document.querySelector('[data-mermaid]')) {
    void import('./mermaid').then(({ initMermaid }) => {
      initMermaid();
    });
  }
  if (document.querySelector('[data-github-card]')) {
    void import('./github-card').then(({ initGithubCards }) => {
      initGithubCards();
    });
  }
  if (document.querySelector('[data-embed]')) {
    void import('./embed').then(({ initEmbeds }) => {
      initEmbeds();
    });
  }
  if (document.querySelector('[data-code-copy]')) {
    void import('./code-copy').then(({ initCodeCopy }) => {
      initCodeCopy();
    });
  }
  if (document.querySelector('.a-md-hidden')) {
    void import('./hidden-text').then(({ initHiddenText }) => {
      initHiddenText();
    });
  }
}

const STUDIO_KEY = 'daybook:studio-edit';

function syncStudio(): void {
  const control = document.querySelector<HTMLInputElement>('[data-studio-toggle]');
  const link = document.querySelector<HTMLElement>('[data-studio-edit]');
  if (!control && !link) return;

  try {
    const enabled = localStorage.getItem(STUDIO_KEY) === '1';
    if (link) link.hidden = !enabled;
    if (control) {
      control.checked = enabled;
      control.disabled = false;
    }
  } catch {
    if (link) link.hidden = true;
    document.querySelector('[data-studio-error]')?.removeAttribute('hidden');
  }
}

function changeStudio(event: Event): void {
  const control = event.target;
  if (!(control instanceof HTMLInputElement && control.matches('[data-studio-toggle]'))) return;
  const error = document.querySelector<HTMLElement>('[data-studio-error]');
  try {
    localStorage.setItem(STUDIO_KEY, control.checked ? '1' : '0');
    if (error) error.hidden = true;
  } catch {
    control.checked = !control.checked;
    if (error) error.hidden = false;
  }
}

let capSession: AbortController | undefined;

function disposeCap(): void {
  capSession?.abort();
  capSession = undefined;
}

function setupCap(): void {
  const page = document.querySelector('daybook-cap')?.closest<HTMLElement>('.a-view');
  if (!page) {
    disposeCap();
    return;
  }
  if (capSession) return;
  capSession = new AbortController();
  const { signal } = capSession;
  void import('./cap')
    .then(({ mountCap }) => mountCap(page, signal))
    .catch(() => {
      if (signal.aborted || !page.isConnected) return;
      for (const button of page.querySelectorAll<HTMLButtonElement>('daybook-cap .a-cap-mount > button')) {
        button.hidden = false;
        button.onclick = () => location.reload();
      }
    });
}

// 折叠到最后一个完整块或文字行的底部，不保留下一段的段前空白。
function diaryCut(body: HTMLElement, top: number, limit: number): number {
  const edge = top + limit;
  const walker = document.createTreeWalker(body, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  let bottom = top;
  let cut = edge;
  let lastLine: { rect: DOMRect; parent: Element } | undefined;
  scan: for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (node instanceof Element) {
      const rect = node.getBoundingClientRect();
      // 隐藏元素的空矩形位于视口原点，滚动后不能用它判断截断位置。
      if (!rect.height) continue;
      if (rect.top >= edge) break;
      if (rect.bottom <= edge) {
        bottom = Math.max(bottom, rect.bottom);
      } else if (node.matches('img, video, audio, iframe, canvas, svg')) {
        // 图片等媒体仍可局部显示。
        return limit;
      }
      continue;
    }
    if (!node.textContent?.trim() || !node.parentElement) continue;
    range.selectNodeContents(node);
    for (const rect of range.getClientRects()) {
      if (!rect.height) continue;
      if (rect.bottom > edge) {
        if (rect.top > top) cut = Math.min(edge, rect.top);
        break scan;
      }
      if (rect.bottom > bottom) lastLine = { rect, parent: node.parentElement };
    }
  }
  // 段内截断时，Range 只覆盖字形，补回最后一行下半边的留白。
  if (lastLine && lastLine.rect.bottom > bottom) {
    const { rect, parent } = lastLine;
    const lineHeight = Number.parseFloat(getComputedStyle(parent).lineHeight) || rect.height;
    bottom = rect.bottom + Math.max(0, lineHeight - rect.height) / 2;
  }
  return Math.min(cut, bottom > top ? bottom : edge) - top;
}

function measureDiary(body: HTMLElement): void {
  const preview = body.parentElement;
  const toggle = preview?.closest('.a-entry')?.querySelector<HTMLButtonElement>('.a-fold-toggle');
  if (!preview || !toggle) return;
  const limit = Number.parseFloat(getComputedStyle(preview).getPropertyValue('--diary-limit'));
  const { height, top } = body.getBoundingClientRect();
  toggle.hidden = height <= limit;
  const collapsed = !toggle.hidden && toggle.getAttribute('aria-expanded') === 'false';
  if (collapsed) preview.style.setProperty('--diary-cut', `${diaryCut(body, top, limit)}px`);
  preview.classList.toggle('is-collapsed', collapsed);

  // inert 不改变元素原本的 tabindex，也能挡住鼠标和脚本聚焦。
  const edge = preview.getBoundingClientRect().bottom;
  for (const item of body.querySelectorAll<HTMLElement>(
    'a[href],button,input,select,textarea,summary,iframe,[controls],[contenteditable],[tabindex],img.a-img,[data-cut-inert]',
  )) {
    if (item.inert && !item.hasAttribute('data-cut-inert')) continue;
    const clipped = collapsed && item.getBoundingClientRect().bottom > edge + 0.5;
    item.toggleAttribute('data-cut-inert', clipped);
    item.inert = clipped;
  }
}

function setDiaryExpanded(body: HTMLElement, toggle: HTMLButtonElement, expanded: boolean): void {
  toggle.setAttribute('aria-expanded', String(expanded));
  const label = toggle.querySelector<HTMLElement>('.a-fold-text');
  if (label) label.textContent = expanded ? messages.collapse : messages.expand;
  measureDiary(body);
}

function revealDiaryTarget(hash: string): void {
  if (!hash) return;
  let id: string;
  try {
    id = decodeURIComponent(hash.slice(1));
  } catch {
    return;
  }
  const target = document.getElementById(id);
  const preview = target?.closest<HTMLElement>('.a-diary-preview.is-collapsed');
  const body = preview?.querySelector<HTMLElement>('[data-diary-body]');
  const toggle = preview?.closest('.a-entry')?.querySelector<HTMLButtonElement>('.a-fold-toggle');
  if (!target || !preview || !body || !toggle) return;
  if (target.getBoundingClientRect().bottom <= preview.getBoundingClientRect().bottom) return;
  setDiaryExpanded(body, toggle, true);
  target.scrollIntoView({ behavior: 'instant', block: 'center' });
}

let diaryObserver: ResizeObserver | undefined;

function setupDiaryPreviews(): void {
  diaryObserver?.disconnect();
  const bodies = document.querySelectorAll<HTMLElement>('.a-diary-preview > [data-diary-body]');
  if (!bodies.length || !window.ResizeObserver) return;
  // 观察未裁切的内层，避免改变外层高度后反复触发测量。
  diaryObserver ??= new ResizeObserver((entries) => {
    for (const { target } of entries) {
      if (target instanceof HTMLElement) measureDiary(target);
    }
  });
  const folds: Record<string, boolean> | undefined = history.state?.diaryFolds;
  for (const body of bodies) {
    const entry = folds && body.closest<HTMLElement>('.a-entry');
    const href = entry?.querySelector('.a-entry-more')?.getAttribute('href');
    const toggle = entry?.querySelector('.a-fold-toggle');
    if (href && folds && typeof folds[href] === 'boolean' && toggle instanceof HTMLButtonElement) {
      setDiaryExpanded(body, toggle, folds[href]);
    } else {
      measureDiary(body);
    }
    diaryObserver.observe(body);
  }
  revealDiaryTarget(location.hash);
}

function initPage(): void {
  setupCap();
  buildVisibleToc();
  syncStudio();
  syncThemeControls();
  closeMenus();
  closeDrawer(false);
  setupToc();
  setupImages();
  setupGallery();
  initArchive(document, new URL(location.href));
  setupContentEnhancements();
  setupDiaryPreviews();
}

function onClick(event: MouseEvent): void {
  const target = event.target as Element | null;
  if (!target) return;

  const themeButton = target.closest<HTMLButtonElement>('[data-theme-btn]');
  if (themeButton) {
    setTheme(nextPreference(readThemePreference()));
    return;
  }

  const themeSet = target.closest<HTMLButtonElement>('[data-theme-set]');
  if (themeSet) {
    const value = themeSet.dataset.themeSet;
    const preference: ThemePreference = value === 'light' || value === 'dark' || value === 'system' ? value : 'system';
    setTheme(preference);
    return;
  }

  const drawerToggle = target.closest<HTMLButtonElement>('#a-drawer-toggle');
  if (drawerToggle) {
    openDrawer();
    return;
  }
  const drawerClose = target.closest<HTMLButtonElement>('#a-drawer-close');
  if (drawerClose) {
    closeDrawer();
    return;
  }

  const groupToggle = target.closest<HTMLButtonElement>('[data-drawer-group]');
  if (groupToggle) {
    const panel = groupToggle.nextElementSibling as HTMLElement | null;
    const expanded = groupToggle.getAttribute('aria-expanded') === 'true';
    groupToggle.setAttribute('aria-expanded', String(!expanded));
    if (panel) panel.hidden = expanded;
    return;
  }

  const foldToggle = target.closest<HTMLButtonElement>('.a-fold-toggle');
  if (foldToggle) {
    const entry = foldToggle.closest('.a-entry');
    const text = entry?.querySelector<HTMLElement>('[data-diary-body]');
    if (text) {
      const collapsed = foldToggle.getAttribute('aria-expanded') === 'true';
      const top = foldToggle.getBoundingClientRect().top;
      setDiaryExpanded(text, foldToggle, !collapsed);
      // 只记在当前历史项，保留 ClientRouter 的索引和滚动坐标。
      const href = entry?.querySelector('.a-entry-more')?.getAttribute('href');
      if (href) {
        const diaryFolds = { ...history.state?.diaryFolds, [href]: !collapsed };
        history.replaceState({ ...history.state, diaryFolds }, '');
      }
      if (collapsed) {
        // 浏览器可能已因文档变短而滚动，只补偿剩余偏移，给下一篇留出空间。
        const anchor = Math.max(0, Math.min(top, window.innerHeight - 160));
        window.scrollBy({ top: foldToggle.getBoundingClientRect().top - anchor, behavior: 'instant' });
      }
    }
    return;
  }

  const arcMode = target.closest<HTMLButtonElement>('[data-arc-mode]');
  if (arcMode) {
    const url = new URL(location.href);
    url.searchParams.set('mode', arcMode.dataset.arcMode ?? 'articles');
    history.replaceState(history.state, '', url);
    initArchive(document, url);
    return;
  }

  const menuButton = target.closest<HTMLButtonElement>('[data-menu-btn]');
  if (menuButton) {
    const menu = menuButton.closest('.a-navmenu');
    const panel = menu?.querySelector<HTMLElement>('.a-subnav');
    const expanded = menuButton.getAttribute('aria-expanded') === 'true';
    closeMenus(menu);
    menuButton.setAttribute('aria-expanded', String(!expanded));
    if (panel) panel.hidden = expanded;
    return;
  }

  if (!target.closest('.a-navmenu')) closeMenus();

  if (target.closest('#a-search a[href]')) {
    document.querySelector<HTMLButtonElement>('#a-search-close')?.click();
  }
}

function onKey(event: KeyboardEvent): void {
  const drawer = document.querySelector<HTMLDialogElement>('#a-drawer[open]');
  if (drawer) {
    // showModal 隔离背景，首尾显式循环，避免 Tab 移到浏览器工具栏。
    if (event.key !== 'Tab') return;
    const items = Array.from(drawer.querySelectorAll<HTMLElement>('a[href], button:enabled')).filter(
      (item) => item.getClientRects().length,
    );
    const first = items[0];
    const last = items.at(-1);
    if (document.activeElement === (event.shiftKey ? first : last)) {
      event.preventDefault();
      (event.shiftKey ? last : first)?.focus();
    }
    return;
  }
  if (event.key !== 'Escape') return;
  const openMenu = document.querySelector<HTMLButtonElement>('[data-menu-btn][aria-expanded="true"]');
  closeMenus();
  openMenu?.focus();
}

function boot(): void {
  if (!document.documentElement.dataset.daybookBound) {
    document.documentElement.dataset.daybookBound = 'true';
    document.addEventListener('click', onClick);
    // ClientRouter 的同页跳转不一定触发 hashchange，在其处理前先让目标可见。
    document.addEventListener(
      'click',
      (event) => {
        if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        const link = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>('a[href^="#"]') : null;
        if (link && !link.target) revealDiaryTarget(link.hash);
      },
      true,
    );
    window.addEventListener('hashchange', () => revealDiaryTarget(location.hash));
    document.addEventListener('change', changeStudio);
    window.addEventListener('storage', (event) => {
      if (event.key === STUDIO_KEY || event.key === null) syncStudio();
    });
    document.addEventListener('keydown', onKey);
    document.addEventListener('astro:before-preparation', startNavigation);
    document.addEventListener('astro:after-preparation', () => progressNavigation(86));
    document.addEventListener('astro:before-swap', disposeCap);
    document.addEventListener('astro:before-swap', () => diaryObserver?.disconnect());
    window.matchMedia('(max-width: 1023px)').addEventListener('change', (event) => {
      if (!event.matches) closeDrawer(false);
    });
    window.matchMedia('(max-width: 767px)').addEventListener('change', setupDiaryPreviews);
    document.addEventListener('astro:before-swap', prepareNextDocument);
    window.addEventListener('pagehide', disposeCap);
    document.addEventListener('astro:after-swap', () => {
      progressNavigation(96);
      // ClientRouter 换页会以服务端 HTML 覆盖 <html>，运行时切到深色的 class 会丢失，
      // 这里在每次文档交换后立刻按用户偏好重新套用主题（不写回 localStorage）。
      applyTheme(readThemePreference());
    });
    document.addEventListener('astro:page-load', () => {
      finishNavigation();
      initPage();
    });
    window.addEventListener('pageshow', (event) => {
      syncStudio();
      if (event.persisted) {
        resetNavigation();
        if (document.querySelector('[data-cap-open]')) location.reload();
        else setupCap();
      }
    });
    document.addEventListener('daybook:content-unlocked', () => {
      setupCap();
      if (document.querySelector('.a-detail')) {
        buildVisibleToc();
        setupToc();
      }
      setupImages();
      setupGallery();
      setupContentEnhancements();
      setupDiaryPreviews();
    });
    setupThemeWatcher();
  }
  initPage();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', boot, { once: true });
} else {
  boot();
}
