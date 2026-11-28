# 这个 fork 改了什么

这是 [agegr/pi-web](https://github.com/agegr/pi-web) 的个人 fork，自己维护、自己发布。
上游明确不做的一些功能在这里实现。

**唯一原则：所有改动都记在这份文件里。** 上游发版要 merge 的时候，照着这份清单核对冲突。

## 上游是谁

```
origin    https://github.com/zhengchen-zzZ/pi-web.git   ← 我自己的 fork
upstream  https://github.com/agegr/pi-web.git           ← 原版
```

## 已经改的：包身份（fork 化）

原版把自己硬编码在好几个地方，直接发布会装成原版、去查原版的更新。做法是**把身份集中到两个文件**，调用点不再出现字面量。

| 文件 | 作用 |
| --- | --- |
| `lib/package-identity.ts` | 唯一真相：包名、命令名、仓库、npm URL、release URL |
| `bin/package-identity.js` | 上面那个的 CommonJS 镜像（`bin/` 不能 import TS） |
| `lib/package-identity.test.mjs` | 断言两者一致 + 包名没退回原版 |

值：

| 项 | 值 |
| --- | --- |
| npm 包名 | `@zhengchen-zzz/pi-web` |
| CLI 命令 | `pi-web-zc` |
| 仓库 | `zhengchen-zzZ/pi-web` |

被改成读上面那个文件的调用点：

- `bin/pi-web-update.js` — npm 查询 URL、安装命令、`getInstallKind()` 的 `<root>/<scope>/<dir>` 判定
- `bin/pi-web-options.js` — `--help` 的 Usage 行
- `bin/pi-web-commands.js` — `status` 输出
- `bin/run-records.js` — `No … server is running` / `Several … servers` 文案
- `lib/app-update.ts` — release notes 链接
- `app/api/app-update/route.ts` — 版本检查 URL

> **不改的**：`lib/session-liveness.ts` 里的 `@agegr/pi-web/session-liveness/v1`。
> 那是个跨进程握手用的 Symbol key，pi 扩展按原版名字注册。改了，扩展就找不到宿主了。

## 怎么跟上游同步

一次性配置（已做过）：

```bash
git remote add upstream https://github.com/agegr/pi-web.git
```

每次上游发版：

```bash
git fetch upstream
git log --oneline HEAD..upstream/main          # 看有什么新东西
git merge upstream/main
```

冲突大概率出在上面那张表里的文件。**解决冲突时保住这一条**：调用点必须读 `package-identity`，不能把 `@agegr/pi-web` 字面量带回来。

merge 完：

```bash
node --experimental-strip-types --test lib/package-identity.test.mjs
npx tsc --noEmit && npm run lint
```

`lib/package-identity.test.mjs` 最后那个用例会在 `bin/`、`lib/`、`app/api/app-update/` 里搜 `@agegr/pi-web`，漏改会直接红。

## 发布

上游用 GitHub Actions 的 Trusted Publishing 发到 `@agegr/pi-web`。fork 要自己发，走本地：

```bash
npm run build          # next build --webpack，产物进 .next/
npm publish --access public
```

前提：

1. `npm adduser`（或 `npm login`），账号要有 `@zhengchen-zzz` 这个 scope
2. `.npmrc` 里的 registry 是 `registry.npmjs.org` —— 当前机器配的是 `registry.npmmirror.com`，**发布前要临时切**，镜像站不收 publish：

```bash
npm publish --access public --registry=https://registry.npmjs.org
```

不发 npm 也能用：`npm install -g .` 或者直接 `npm run dev`。

## 已知的坑

- **`.github/workflows/publish.yml` 是上游的**，指向 `@agegr/pi-web` 和 `agegr/pi-web` 的 GHCR。推送 `v*` tag 会触发它并失败。要么删掉这个 workflow，要么别推 tag。现在**没删，也没推过 tag**。
- **`npm run build` 和 `npm run dev` 不能同时**。上游 AGENTS.md 的原话：build 会污染 `.next/`，把 dev server 弄坏。要 build 先停 dev。
- **`pi-web` 和 `pi-web-zc` 可以共存**。原版装在全局（`E:\program\nodejs\node_global`，端口 9096，开机自启），fork 用 `npm run dev`（端口 30141）。两者共用 `~/.pi/agent` 的会话和配置。
- **`getInstallKind()` 认得 scope**。如果以后换包名（比如改成 `@foo/bar`），`bin/pi-web-update.js` 的全局安装判定会自动跟着走，不用再改一遍。

## 功能一：Markdown 预览的文档大纲（上游 #1834，被拒）

上游理由：文件面板是只读的快速查看器，不做成文档阅读器。这个 fork 里做了。

| 文件 | 作用 |
| --- | --- |
| `lib/markdown-outline.ts` | 纯函数：`headingEntryOf`（读一个已渲染标题的层级/文字/锚点）、`outlineWorthShowing`（两个标题起才给大纲）、`activeOutlineIndex`、`readingLineOf` |
| `hooks/useMarkdownOutline.ts` | 从**已渲染的预览 DOM** 读标题、量位置、跟随滚动、跳转 |
| `components/MarkdownOutline.tsx` | 一份列表的两种版式：侧栏、手机浮层 |
| `components/FileViewer.tsx` | `OUTLINE_RAIL_MIN_WIDTH` 与 `useOutlineRailRoom()`（按面板自身宽度选版式）、工具栏按钮、预览外层 `.markdown-preview-shell` |
| `lib/markdown.ts` | `markdownPreviewRehypePlugins` 加进 `markdownHeadingAnchors`（标题写 `data-heading-anchor`，不写 id） |
| `app/globals.css` | `.markdown-preview-shell` / `.markdown-outline*`，只用现有 theme token |
| `lib/i18n/messages/*` | 新增 `files.outline` 一条 |

要点（merge 上游时别丢）：

- **标题来源是渲染结果，不是二次解析**。锚点由 `markdownHeadingAnchors` 写在标题上，大纲读同一个属性，所以代码块里的 `#` 不会被当成标题，重复标题的编号规则（`a`、`a-1`、`a-1-1`）与 Settings › Skills 的文档阅读器完全一致。
- **`rehypeMatchClobberedIds` 必须留在预览的插件列表里**：它让手写的 `<a id="x"></a>`+`[x](#x)` 和脚注链接继续生效。上游改这段时冲突概率高。
- **侧栏还是浮层由面板自身宽度决定**（和 `useDiffLayout` 同一套判断），不看窗口宽度；手机 390px 和桌面默认 538px 都是浮层，展开成全宽才是侧栏。
- **没有新增设置开关**，符合上游 CONTRIBUTING 的 UI 规则。

## 待做

- [ ] 手机上能用的 minimap（上游 #1835，被拒）
