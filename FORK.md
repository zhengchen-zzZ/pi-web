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

## 版本号

`<上游基线>-zc.<fork 计数>`：

| 版本 | 含义 |
| --- | --- |
| `0.20.0-zc.1` | 基于上游 0.20.0 的第 1 次 fork 发布 |
| `0.20.0-zc.2` | 同基线的第 2 次 |
| `0.20.0-zc.10` | 第 10 次（不补零） |
| `0.21.0-zc.1` | 合了上游 0.21.0，计数归 1 |

**为什么不用 `0.20.0+zc.1`（build metadata）**：semver 排序看不见它，
`semver.compare("0.20.0+zc.1", "0.20.0+zc.2")` 是 0。内建更新检查靠排序判断新旧，
用 build metadata 会永久显示「已是最新」。

**为什么不用 `npm version patch`**：它会把后缀吃掉。`npm version patch` 作用在
`0.20.0-zc.1` 上得到 `0.20.0`，也就是上游的正常版本号，会发成跟上游同名的正式版。
所以 `npm run release` 走 `bin/bump-fork-version.js`。

规则集中在 `lib/version-scheme.ts` + `bin/version-scheme.js`（CJS 镜像，
bin 不能 import TS），`lib/version-scheme.test.mjs` 断言两者一致并锁住排序行为。

## 发布

```bash
npm run release              # 0.20.0-zc.1 -> 0.20.0-zc.2，自动 commit + tag
npm run release 0.21.0       # 合了上游 0.21.0 之后：-> 0.21.0-zc.1
git push origin main --follow-tags
```

推 `v*` tag 触发 `.github/workflows/publish.yml`，把包发到 npm。

### 一次性配置（必须先做，否则 npm job 授权失败）

npm 的 Trusted Publishing 走 OIDC，不需要 token，但要在 npmjs.com 上配一次：

1. 账号要有 `@zhengchen-zzz` 这个 scope
2. npmjs.com → 包 → Settings → Trusted Publisher
   - Repository: `zhengchen-zzZ/pi-web`
   - Workflow file: `publish.yml`

### 为什么 `publishConfig.tag` 是 `latest`

fork 版本是 prerelease 字符串。npm 默认**拒绝**给 prerelease 打 tag，不打 tag 就
`npm install -g @zhengchen-zzz/pi-web@latest` 解析不到。所以 package.json 里写死
`"publishConfig": { "access": "public", "tag": "latest" }`。

### 本地发布（不走 CI 时）

```bash
npm run build          # 先停 dev server，build 会污染 .next/
npm publish            # tag 与 access 都在 publishConfig 里
```

当前机器 `.npmrc` 指向 `registry.npmmirror.com`，镜像站不收 publish，发布前要临时切：

```bash
npm publish --registry=https://registry.npmjs.org
```

不发 npm 也能用：`npm install -g .` 或者直接 `npm run dev`。

## 已知的坑

- **`publish.yml` 已经是 fork 自己的了**（包名、镜像路径、Trusted Publisher 都指向 zhengchen-zzZ/pi-web）。它的 check-tag 会拒绝任何不是 `v<base>-zc.<n>` 的 tag：推错格式会在 CI 红，但不会误发。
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
