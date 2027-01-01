# AGENTS.md · Daybook（纸页日记）

本文件是本仓库的协作规则，供 AI Agent 与人类贡献者共用。

配套文档：[项目入口](./README.md)、[文档索引](./docs/README.md)、[配置说明](./docs/configuration.md)、[写作指引](./docs/writing.md)、[Markdown 增强](./docs/markdown.md)、[部署指南](./docs/deployment.md)、[双仓库](./docs/dual-repo.md)、[开发期验收清单](./docs/developers/acceptance.md)。

---

## 1. 项目概述

Daybook 是一个以日记为主、文章为辅的静态博客：构建时生成纯静态 HTML，没有数据库，也没有服务端。

- 读者看到的是**一页可以慢慢读的日记内页**：日期栏、1px 细线、大块留白、淡粉点缀。
- 写作者只需要在 `src/content/` 里写 Markdown / MDX，`pnpm build` 之后把 `dist/` 交给任意静态托管；也可以把内容放到独立仓库，用 `pnpm dev:content` / `pnpm build:content` 构建。
- 站点是**单语言构建**：`siteConfig.lang` 决定这次输出哪种语言，`zh_CN` / `zh_TW` / `en` / `ja` 四种语言各有完整界面文案。

优先级：可读性 > 主题一致性 > 功能完整 > 视觉新鲜感。

## 2. 技术栈

| 层 | 选型 |
| --- | --- |
| 框架 | Astro 7（`output: 'static'`、`trailingSlash: 'never'`、`prefetch`） |
| 交互岛 | React 19（搜索面板、密码解锁、评论区及 MDX 中按需启用的组件） |
| 语言 | TypeScript 6 + Zod 4（配置与 frontmatter 校验） |
| 正文 | Markdown / MDX → remark + rehype；Shiki（github-light / github-dark）、KaTeX |
| 搜索 | Pagefind 1.5，主题模式由 `postbuild` 生成索引，内容模式由 `build:content` 直接生成 |
| 图片 | lightGallery 3（按需加载） |
| 人机验证 | Cap Checkbox（可选，`cap-widget`、`@cap.js/wasm` 和 `pako` 随站点打包） |
| 评论 | Twikoo / Waline / Artalk（本地依赖，按 `provider` 懒加载） |
| 工具 | pnpm（唯一包管理器）、Biome 2（lint + format） |

Node >= 22.23.4，pnpm >= 7.1.0。

## 3. 目录结构与职责

```text
src/
├─ assets/       fonts/（按语言加载的字体分片）、sprite.html（图标）
├─ pages/        路由，见下方「路由」
├─ layouts/      BaseLayout（html / head / 主题脚本 / 外壳）、PageLayout（content/pages 独立页面外壳）
├─ components/
│  ├─ layout/    Header / Footer / Drawer / BottomNav / Sprite
│  ├─ common/    PageHead / Icon / EmptyState / Pager
│  ├─ content/   DiaryEntry / PostRow / FeedHead / Toc / RenderedBody / Figure / MusicPlayer
│  │             CapGate / CapBlocks（整篇与局部验证）、PasswordGate / LockedContent（密码解锁）
│  ├─ views/     HomeFeed / PostIndex
│  ├─ search/    SearchPanel.tsx（React + Pagefind）
│  └─ comments/  Comments.tsx（provider 路由）+ providers/（Twikoo / Waline / Artalk）
├─ styles/       daybook.css（令牌 + 基础 + 组件 + 正文）、app.css、search.css ← 唯一写样式的地方
├─ scripts/      client.ts（页面初始化、切页与清理）、cap.ts、gallery.ts、music-player.ts 等
├─ config/       site.ts（站点配置）、links.ts、defaults.ts、schema.ts、define.ts、index.ts
├─ i18n/         构建时语言包（zh-CN / zh-TW / ja / en）与日期、复数格式化
├─ lib/          content/、markdown / markdown-pipeline、mdx/、feed / feed-build、pagination、nav、comments、music、time
├─ types/        公共类型
└─ content/      daily/（日记）、post/（文章）、pages/（独立页面，如 music.mdx）、spec/（关于页正文，如 about.mdx）
content/         可选独立内容仓库：post/、daily/、pages/、spec/、public/、config/；默认被 .gitignore 忽略
public/          主题模式的静态资源（favicon、头像、示例图片、OG 图）
                 内容模式改用 <内容根>/public，可由 pnpm og:content 生成 OG 图
docs/            用户文档（快速开始、配置、写作、Markdown、部署、双仓库、排错）
docs/developers/ 开发者文档（Meting API、Termux、PR-Agent、实现取舍、验收清单）
scripts/         make-og-image.ts、astro.mjs（Astro 包装器：模式参数与内容缓存切换）、site-context.ts、
                 read-content-config.ts、content-repo.ts / content-repo-lib.ts（clone/pull）、content-install.ts（依赖安装）
tests/           单元断言与构建产物断言
astro.config.ts  markdown 管线、env schema、集成、alias `@` → `src`；内容模式加载 content/config
```

路由（`src/pages`）：`/`、`/page/[page]`、`/posts`、`/posts/page/[page]`、`/[...slug]`（日记/文章详情）、`/[...page]`（`content/pages` 独立页面，如 `/music`）、`/panel`（仅启用 Studio 时）、`/about`、`/friends`、`/archives`、`/categories`(+`/[category]`)、`/tags`(+`/[tag]`)、`/404`，以及 `feed.xml` / `feed-diary.xml` / `feed-posts.xml`、`sitemap.xml`、`robots.txt`。

订阅由 `[feed].xml.ts` 按总开关和子开关生成。导航校验使用可见条目、实际分页和已启用的订阅路径。

数据流：当前模式的内容根（默认 `src/content/`，内容模式为 `CONTENT_REPO`）里的 frontmatter 经 Zod 校验 → `src/lib/content/` 解析、排序、筛选 → `src/pages/` 在构建期取数并渲染 Astro 模板 → 静态 HTML + 少量交互岛 → Pagefind 对 `dist/` 建立索引。

约定：

- 集合定义在 `src/content.config.ts`，schema 在 `src/lib/content/schema.ts`。`daily`、`post`、`pages` 拒绝未知字段，`spec` 只取正文。日记使用单值 `category`，文章使用数组 `categories`、`tags`、`keywords`。
- 日期用 `src/lib/content/date.ts` 按站点时区解析原始 frontmatter。无标题日记用 `getEntryTitle` 按展示位置回退。
- 快速编辑由 `studio.enabled` 控制，启用时 `studio.url` 与 `studio.repo` 必填。`/panel` 只控制本机显示，密码保护页的源路径也会公开。详见 [配置说明](./docs/configuration.md#快速编辑-studio)。
- 站点配置由 `src/config/schema.ts` 校验结构，`define.ts` 合并默认值并校验语义。新增字段时同步核对 [配置类型](./src/types/config.ts)、默认值和[配置层导读](./src/config/README.md)。
- 改动配置字段、路由或内容 schema 时，同步更新对应文档和本文件。新增界面文案时补齐 `src/i18n/locales/` 下的四种语言。
- **`docs/developers/` 只存放开发者文档，不得包含任何完整的验证或测试记录。** 需要补充验收要求时，只在 `acceptance.md` 中简述检查项和预期结果，不附单次测试的过程、日志或实测数据。
- 内容目录与 publicDir 不硬编码：统一用 `src/lib/content/paths.ts` 的 `contentBase` / `contentGlobBase` / `relativePathForCollection` / `resolvePublicDir`；新增读取内容路径的代码时不要写死 `src/content/` 或 `public/`。
- 内容模式下 `src/config/site.ts` / `links.ts` 会被插件替换为内容仓库配置，页面代码继续从这两个模块导入即可；配置加载与校验在 `scripts/site-context.ts`。
- 内容仓库配置只允许通过 `import type` 复用主题的 `SiteConfigInput` / `LinksConfigInput`，不要 import 主题运行时模块；类型在 tsx 读取时擦除。内容文件的修改由 content layer 热更新，内容配置的修改由 Astro dev 自动重启，不要提示用户手动重启。
- 组件里不写 `<style>`，样式与类名规则见下一节。

### 正文可见性

- 日记和文章可用 `cap: true` 验证整篇 Markdown 或 MDX，也可用 [`:::cap` 局部验证块](./docs/markdown.md#局部-cap-验证)。两者并用时只验证整篇。独立页面和关于页仅支持局部验证。使用 Cap 需配置 [`cap.baseUrl` 和 `cap.siteKey`](./docs/configuration.md#cap-人机验证)。
- `password` 仅支持 Markdown 日记和文章。日记流不下发加密日记的密文。详情页同时启用整篇 Cap 和密码时先验证再输密码。若密码只搭配局部验证块，则先解密再验证片段。
- 整篇保护用 `src/lib/content/access.ts` 的 `isProtected` 判断，摘要只用公开的 `description` 或固定提示。局部验证用 `src/lib/content/public-markdown.ts` 从自动摘要和全文 RSS 中排除验证块。页面元数据和 Pagefind 索引也不能包含受保护的正文。
- `src/scripts/client.ts` 仅在页面有验证入口时加载 `cap.ts`。同页共用一个 Widget，隐藏标签页时保留会话，在 Astro 换页或 `pagehide` 时清理未完成的请求和 Worker，验证状态不跨页保存。

## 4. 样式与布局说明

一句话：**像一页可以慢慢读的日记内页，而不是一叠卡片。**

- **主题样式只写在 `src/styles/*.css`**。`daybook.css` 管令牌、基础、组件与正文，`app.css` 管折叠、密码解锁、Cap 验证、Shiki / KaTeX、抽屉、加载条和图片占位，`search.css` 管搜索面板。评论提供商的第三方 CSS 仍在 `src/components/comments/providers/` 里用 `?inline` 引入。
- **颜色只用令牌**：`daybook.css` 顶部的 HSL 三元组，使用时写成 `hsl(var(--rose))`。粉色分两档——装饰用 `--pink-decor`，可读文字必须用 `--rose`。不新增颜色，不硬编码 HEX。
- **纸页结构**：纸面元素一律 `border-radius: 0`、无阴影，边框只有 `1px solid hsl(var(--border))` 一种；圆角与阴影只留给浮层（搜索面板、评论弹层、音乐卡片）。
- **版式尺**：`--wrap` 1080、列表与详情列 `--feed` 740（日期栏 152 + 间隙 28 + 正文 560）、首页时间流 `--feed-stream` 710、索引页 `--index` 900；详情页正文 `max-width: 34em`。
- **字体**使用 `--font-sans`（正文）、`--font-bold`（标题与按钮）、`--font-mono`（代码）。`BaseLayout` 为日语加载 Gen Jyuu Gothic P，其他语言加载寒蝉全圆体。保留现有分片，不引入新字体或新字重。
- **装饰语言只有两种**：`✦` 四角星与 1.6px 铅笔线稿；不出现 emoji、图标包、位图装饰。
- **动效要安静**：只动 `opacity` / `transform` / `color` / `background-color`，时长 160–240ms，缓动统一 `var(--ease)`，并且必须能被 `prefers-reduced-motion: reduce` 关掉。
- **类名 `a-` 前缀**；每个页面恰好渲染一个 `<section class="a-view" data-view="…">`，内部包一层 `.a-wrap`。
- **沿用现有断点**。详情页默认三栏，≤1199px 隐藏日期栏，≤1023px 将目录移到正文上方、导航收进抽屉并按配置显示底部导航，≤767px 日期横排、隐藏线稿。≥1024px 隐藏抽屉。用 `hover: hover` 管悬停态，优先用 `clamp()` 解决中间态，不新增断点。

改样式前先问一句：改完之后，这一屏是否仍然像一页可以慢慢读的日记内页？需要新增颜色、字体、图标，或要改动页面骨架、阅读列宽时，先停下来和用户确认。

## 5. 常用命令

| 命令 | 用途 |
| --- | --- |
| `pnpm dev` | 主题模式开发服务器（:4321） |
| `pnpm build` | 主题模式静态构建，并由 `postbuild` 生成 Pagefind 索引 |
| `pnpm dev:content` / `pnpm build:content` | 内容模式开发 / 构建（`build:content` 含 Pagefind） |
| `pnpm check:content` / `pnpm preview:content` | 内容模式类型检查 / 预览 |
| `pnpm preview` | 预览 `dist/` |
| `pnpm check` | `astro check`（类型、模板、内容 schema；经 `scripts/astro.mjs` 包装器） |
| `pnpm content:clone` / `pnpm content:pull` | 按 `.env` 克隆 / 快进拉取内容仓库 |
| `pnpm content:install` | 安装内容仓库自己的 `package.json` 依赖（`dev` / `build` / `check` 的内容模式命令也会自动执行） |
| `pnpm lint` / `pnpm format` | Biome 检查 / 格式化 |
| `pnpm test:unit` | 单独运行 `tests/unit/` 中的单元测试 |
| `pnpm test:build` | 用 `tests/build/assert-dist.ts` 检查已有的主题模式构建产物 |
| `pnpm test` | 依次运行 `test:unit` 和 `test:build`，不会自动构建 |
| `pnpm fix:termux` | 修复 [Termux / Android 构建环境](./docs/developers/termux.md) |
| `pnpm og` | 重新生成主题 `public/og-default.png` |
| `pnpm og:content` | 为内容仓库生成 `<内容根>/public/og-default.png` |

- 包管理器只用 pnpm：不要用 npm / yarn，也不要更换 lockfile。
- `postbuild` 依赖 `.npmrc` 里的 `enable-pre-post-scripts=true`，不要删除或覆盖。
- `scripts/astro.mjs` 在 `--content` 模式下读取 `CONTENT_REPO_DIR`（默认 `content`），把路径传给 `CONTENT_REPO`。未指定模式时会保留环境中的 `CONTENT_REPO`，可用 `--theme` 强制切回主题模式。
- 两种模式共用 `dist/`。运行 `pnpm test` 或 `pnpm test:build` 前，确保最近一次构建是主题模式的 `pnpm build`。
- Biome 不覆盖 `docs/`、`*.md`、`src/styles/`、`src/content/`、`src/assets/fonts/`、`public/` 和 `content/`，这些文件手动保持格式一致。

## 6. 安全与约束

- **静态站点不提供服务端鉴权**。仅启用 Cap 时，正文以可还原的 Base64 随 HTML 分发。密码保护页的密文也可被下载并离线尝试解密。不要发布敏感内容，详见[安全边界](./docs/configuration.md#安全边界)。
- **不要把密钥写进站点配置或客户端环境变量**。Cap 配置只填服务地址和公开的 Site Key，切勿填写 Secret Key。`PUBLIC_` 前缀的环境变量对访客可见，见 `astro.config.ts` 的 `env.schema` 与 `.env.example`。
- **`inject.headEnd` / `inject.bodyEnd` 原样输出**，不做转义与清洗，只放站点所有者自己维护的可信 HTML。
- **样式硬禁令**：新增颜色 / 渐变 / 字体 / 图标包；给纸面元素加卡片描边、圆角、投影；用 `--pink-decor` 写可读小字；emoji 与位图装饰；在组件里写 `<style>` 或内联 `style`；弹跳、视差、自动播放等强动效。
- **改依赖、升级框架、改 Astro 配置**要单独提交，动手前先说明影响范围；样式任务里不要顺带升级依赖。
- 示例歌单的音频、封面与歌词托管在外部 CDN（地址见 `src/content/pages/music.mdx`），仓库不含这些文件；曲目版权归各自权利人，正式使用前替换成自己的资源。
- **不要提交 `.env`**：`CONTENT_REPO_URL` 可能内联 HTTP token，`CONTENT_REPO_SSH_KEY` 指向私钥；`content:clone` / `content:pull` 会脱敏日志，但不要手动把凭据贴进文档、issue 或提交。

## 7. Git 提交规范

- 仅在用户明确要求时创建提交；不要修改或 rebase 已推送的历史。
- 每次提交只包含一个逻辑变更，不混入无关格式化、重构或依赖升级。
- 提交信息遵循 Conventional Commits，标题中的描述和正文均使用中文。

  `<type>(<scope>): <description>`

  - `type` 必填且小写：`feat`、`fix`、`docs`、`style`、`refactor`、`perf`、`test`、`chore`、`ci`
  - `scope` 可选，用小写英文表示影响范围，如 `content`、`search`、`cap`
  - `description` 用中文简述改动，以动词开头，末尾不加句号，尽量不超过 50 个字符
- 正文与标题之间空一行，用中文说明改动原因及必要背景，避免重复标题。
- 关联 Issue 使用脚注，如 `Closes #123`。
- 破坏性变更必须在 type/scope 后加 `!`，或在脚注中写 `BREAKING CHANGE: <说明>`。
- 禁止使用「更新」「修复问题」「修改代码」等未说明具体改动的描述。
- 若 commitlint / Husky 校验失败，修正提交信息，不要使用 `--no-verify` 绕过。

示例：

```text
feat(search): 支持按内容类型筛选搜索结果

日记和文章常用相同的关键词，按类型筛选可以帮助读者更快找到目标内容。

Closes #123
```

```text
refactor(api)!: 移除旧版用户查询接口

BREAKING CHANGE: 已移除 `/v1/users`，请改用 `/v2/users`。
```

## 8. 提交前验证

```bash
pnpm check      # 类型、模板与内容 schema
pnpm lint       # Biome
pnpm build      # 静态构建 + Pagefind 索引
pnpm test       # 涉及 src/lib/、内容可见性、分页、RSS 或页面结构时
```

- 改动内容模式时，完成主题模式验证后，用本地内容仓库补跑 `pnpm check:content` 和 `pnpm build:content`。
- 改了页面或样式时，用 `pnpm dev` 或 `pnpm preview` 人工过一遍浅色 / 深色，以及 375 / 768 / 1024 / 1440 四个宽度。
- 改动 Cap 或密码保护时，按[可见性矩阵](./docs/developers/acceptance.md#可见性矩阵)核对日记流、详情页和公开输出。
- 不要提交 `dist/`、`.astro/`、`node_modules/`、`.env`。
