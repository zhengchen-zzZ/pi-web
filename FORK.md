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
node --import ./test/preload.mjs --experimental-strip-types --test lib/package-identity.test.mjs
npx tsc --noEmit && npm run lint && npm test
```

`lib/package-identity.test.mjs` 最后那个用例会在 `bin/`、`lib/`、`app/api/app-update/` 里搜 `@agegr/pi-web`，漏改会直接红。

**`tsc` 是 i18n 的守卫，别跳过**：`en.ts` 的键就是 `MessageKey`，别的语言缺一个键就编译不过。上游每加一种语言（0.21 的 `ko`、0.22 之后的 `ru`、0.25 的 `ar`），都要把 fork 自己加的那组键补进新文件——目前是 `common.prompts` + `prompts.*`（41 条）和 `files.outline`。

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

### 上游代码在 Windows 上的两处必修

- **`import(<Windows 绝对路径>)` 会崩**。上游 0.22 的 `hooks/useDebouncedQuery.test.mjs` 用 `await import(react)` 直接吃 `C:\Users\…\react.mjs`，ESM loader 把它当成 `c:` 协议，整个测试文件 `ERR_UNSUPPORTED_ESM_URL_SCHEME`。改成 `pathToFileURL(react).href` 就好了（该文件里 jiti 的 `alias` 没问题，出问题的只有 `import()` 这一行）。0.25.0 在 `lib/extension-ui-theme.test.mjs` 又出现一处（jiti 的 `getPackageDir()` 拼出来的路径），同样包了 `pathToFileURL`。合并后再出现同类写法，搜 `await import(` 后面跟变量名的地方。

### 测试在这台机器上的既有失败（0.23.0 合并时确认）

全是环境问题，**不是合并带进来的**：在合并前的 HEAD 上逐条复现过，同样的用例也同样失败。跑 `npm test` 看到它们不用回头查代码。

- **符号链接建不出来（`EPERM: operation not permitted, symlink`）**。Windows 不给普通用户 `SeCreateSymbolicLinkPrivilege`，除非开发者模式打开。`app/api/files/manage-route`、`app/api/files` 的保存、`lib/worktree`、`lib/html-preview`、`lib/web-plugins`、`lib/project-trust`、`app/api/models-config` 里凡是 `symlink` 的用例都红在这一步，约 25 条。
- **路径分隔符**。上游按 POSIX 写断言（`repo_wt/named`、`/pkgs/ask/web/card.ts`），Windows 返回反斜杠。`lib/worktree.test.mjs` 的 `PI_WEB_WORKTREE_BASE_SUFFIX`、`lib/web-plugins.test.mjs` 的旧版解析用例都属这类。
- **`packaging/exit-with-app.test.mjs` 的「没有 app 的 pid」用例**：Windows 上没有 `/proc`，等不到它预期的信号。
- **`hooks/useSkipOffscreenRows.test.mjs` 的字体偏好用例**：`setFontWeight` 写回 localStorage 之后订阅没触发，与字体订阅的初始化顺序有关，合并前后一致（有待查）。
- **`lib/codemode-settings.test.mjs` 的 3 条**：文件长度断言（384 → 438）随上游默认值变长而失效，不是这次合并改的。
- **`components/SessionSidebar.test.mjs` 的「a deleted family's stored drafts go with it」**：Windows 上 jiti 按请求字符串缓存模块，`lib/sidebar-actions.ts` 里的 `./draft-store` 与测试里 `@/lib/draft-store`（`test-imports.test.mjs` 强制要求这个写法）是两个模块实例、两个 Map，测试写的草稿永远清不到。合并前后都红，Linux 上不复现（上游 CI 绿）。没改——改测试导入会撞 `test-imports.test.mjs`，改 `sidebar-actions` 的导入又超出合并范围。


另外，**合并会把工作区的文件写回 CRLF**：`.gitattributes` 写的是 `eol=lf`，但 git 只对「重新检出」的文件生效，merge 冲突解决后用编辑器/脚本写回的文件会变 CRLF，而 `components/**` 里有一批测试用严格 `\n` 的正则读源码。合并后先 `git ls-files --eol | grep w/crlf`，把命中的文件转回 LF（`python -c "...replace(b'\\r\\n', b'\\n')"`），否则会看到一堆假失败。

### 测试在这台机器上的既有失败（0.25.0 合并时确认）

同样是环境问题，逐条在合并后的工作树上单独跑过确认：

- **本机 shell 的 `PI_WEB_*` 变量会被测试继承**。这台机器的会话环境里有 `PI_WEB_HOSTNAME=0.0.0.0`、`PI_WEB_HOST=0.0.0.0`、`PI_WEB_PORT=9096`、`PI_WEB_AUTH=on`。`lib/pi-web-cli-commands.test.mjs` 的「a second start says the port is taken」里 `holdPort` 绑 `127.0.0.1`，测试 spawn 的 `pi-web.js` 却按 `0.0.0.0` 探测（Windows 上 `0.0.0.0` 的 bind 不会因为 `127.0.0.1` 被占而失败），于是它真的起了 Next 直到任务超时。跑测试前 `env -u PI_WEB_HOSTNAME -u PI_WEB_HOST -u PI_WEB_PORT -u PI_WEB_AUTH -u PI_WEB_IDLE_TIMEOUT_MS npm test` 就绿。
- **`lib/rotate-preview-secrets.test.mjs` 的 2 条**（`the launcher exits before starting Next if rotation fails`、`both npm start scripts require…`）：去掉上面那组变量后仍红（spawn 出来的进程立刻退出），手动用同样步骤跑能过，原因待查。
- **`app/api/models` 的 `honors ?scope=all`**：本机 `ZAI_API_KEY` 让 SDK 的内建 zai provider 也出模型，列表多出 `zai:glm-5.3*`。清空 `PI_CODING_AGENT_DIR` 也复现。
- **`app/api/plugins` 的 3 条开关用例**：路径分隔符类——写入 settings 的模式用 `/`，Windows 的 `path` 用 `\`，于是同一个扩展留下两条互相矛盾的覆盖项。
- **`lib/enabled-models-runtime.test.mjs` 的 `a project-level value…`**：`~\AppData\…` 与 `C:\Users\…` 的差别，HOME 展开在 Windows 上的既有分歧。
- **`lib/git-changes.test.mjs` 的「an aborted request stops its Git children」**：临时目录清理时 `EBUSY`，Git 子进程还没放开句柄。

### 构建（Windows 本地）

- **webpack 生产构建需要 ~20GB 堆**。默认 4GB 会 OOM，8GB 也不够（实测吃到 8.07GB 崩）。`npm run build` 现在走 `bin/build.js`（`lib/build-script.test.mjs` 锁住这条接线），由它替 Node 设 `--max-old-space-size`：32GB 机器上取 60%，即 19GB。**不用再手敲 NODE_OPTIONS**。
- 想自己指定堆大小：`NODE_OPTIONS="--max-old-space-size=20480" npm run build`——wrapper 发现已经设了就不覆盖。
- 实测峰值（本机，构建期间所有 node 进程加起来）：约 16GB，编译阶段最高，此时系统只剩 3GB 空闲。所以 16GB 内存的机器跑这个构建会吃紧。

  这台机器上耗时约 23–24 分钟（2026-07 实测：`Compiled successfully in 21.9min`，后面收集页面数据再 1 分钟左右）。上游从不在本地 build（CI 的 ubuntu runner 上跑），所以上游文档里没提这个。

- **build 前先删 `.next`**。留着的 dev 图缓存（`.next/dev`，约 766MB）会和生产构建抢内存。
- **先停 dev server**。上游 AGENTS.md 的原话：build 会污染 `.next/`，把 dev server 弄坏。

### 包体积：`.nft.json` 陷阱

首次 `npm pack` 出来的包是 **899MB 解压**，上游只有 36.5MB。原因不是打包配置，是 Next 的 build trace：

- 五个路由（`cwd/validate`、`models/default`、`models/enabled`、`cwd/browse`、`http-proxy`）会读 pi 的 agent 目录，trace 顺着 pi SDK 的 `homedir()` 走进整个用户目录。
- Linux 上 `$HOME` 几乎是空的，trace 只有约 2,900 条。
- Windows 上走进 `AppData`、`.conda`、`.vscode`、`C:/Program Files/WindowsApps`，单个路由 **1,170,481 条**，五个文件各 173MB。

**真实依赖是一样的**（node_modules 2,909 条 vs 上游 2,907），差的只是噪声。

- **`outputFileTracingExcludes` 修不了这个。** Next 把 glob 拼到项目根上做绝对路径匹配，`**/AppData/**` 变成 `D:/workspace/project/pi-web/**/AppData/**`，永远匹配不到 `C:/Users`。试过，重建 24 分钟，trace 一点没小。
- **正确的解法是 `package.json` 的 `files` 排除 trace**：`!.next/**/*.nft.json`、`!.next/trace`、`!.next/trace-build`。`next start` 直接读 `.next/server`，从不打开 trace（`node_modules/next/dist/server/` 里零引用 `.nft.json`）。
- 结果：704 个文件，**5.8MB 打包 / 19MB 解压**，比上游还小。`lib/pi-packages.test.mjs` 锁住这三条排除规则。

### 第一次发布

npm 的 Trusted Publishing 是**包的设置**，包不存在就配不了。所以首发必须手工：

```bash
npm login --registry=https://registry.npmjs.org   # 账号要有 @zhengchen-zzz scope
npm publish --registry=https://registry.npmjs.org
```

包存在之后，去 npmjs.com 配 Trusted Publisher，以后推 tag 就全自动了。

### tag 必须是附注 tag

`git tag v0.20.0-zc.1`（不加 `-a`）创建的是轻量 tag，而 `git push --follow-tags` **只推附注 tag**——会出现「分支上去了、tag 没上去」，而且不报错。

要么 `git tag -a`，要么用 `npm run release`（内部走 `npm version`，会创建附注 tag）。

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
- **说明写在 `docs/agents/chat-transcript.md`**（0.21.0 起上游把 Markdown 渲染那一节从 `sessions.md` 搬到了这个文件，锚点一节和这份大纲说明在同一处）。`OUTLINE_RAIL_MIN_WIDTH` 跟着上游的做法放进了 `lib/file-viewer-source.ts`，测试直接从那里 import。

## 功能二：Settings › 提示词模板（上游不做）

上游把 pi 的 `/name` 斜杠提示词模板当成「文件面板之外的东西」，只给 CLI 和 `/` 补全，web 里没有任何读写界面。这个 fork 里做了：`~/.pi/agent/prompts`（个人）和 `<cwd>/.pi/prompts`（当前项目）两个目录的列表、查看、编辑、新建、重命名、删除，外加一份手动"应用到当前会话"。

| 文件 | 作用 |
| --- | --- |
| `lib/prompts-service.ts` | 两个目录的所有权、`promptScopeOf()`（解析软链后在**真实路径**上判定归属）、`promptFileNameError()`、`describePromptFile()`（用 pi 自己的 `parseFrontmatter`）、`resolvePromptTarget()`（两个路由共用的唯一来源校验） |
| `app/api/prompts/route.ts` | GET 列表 / POST `create`·`rename`·`delete` / PUT 保存（带 `mtimeMs` 冲突检测） |
| `app/api/prompts/content/route.ts` | GET 单份内容 + `mtimeMs` |
| `components/PromptsConfig.tsx` | 列表、编辑页、新建面板、行内重命名、删除确认、应用到会话 |
| `lib/api-types.ts` | `PromptTemplateInfo` / `PromptsResponse` / `PromptContentResponse` |
| `lib/settings-navigation.ts` | 新增 `prompts` 分区；**不**在 `PROJECT_SECTIONS` 里（个人组无需项目），选择像 MCP 一样存裸键 |
| `components/SettingsPanel.tsx` | 分区项、图标、`sectionHost("prompts", ...)`（注意它不在 `cwd &&` 那批里） |
| `app/settings.css` | `.prompt-row*` / `.prompt-editor*` / `.prompt-create*` / `.config-sidebar-filter*` |
| `lib/i18n/messages/*` | 新增 `common.prompts` 与 `prompts.*` 一组 |
| `docs/agents/settings-ui.md` | 新增 `## Prompts` 一节 |
| `lib/prompts-service.test.mjs`、`components/PromptsConfig.test.mjs` | 服务端纯函数与组件纯函数的测试 |

要点（merge 上游时别丢）：

- **路由独立于 `/api/files`，这是安全边界**。`getAllowedFileRoots()` 只放会话目录；把 `~/.pi/agent` 加进去等于把 `auth.json` 交给通用文件 API。Skills 当初就是为这个原因单开路由，这里照办。
- **列表是自己扫两个目录，不是只信 `loadPromptTemplates()`**。那个函数会把 frontmatter 坏掉的文件**静默丢弃**，而"修好坏文件"恰恰是打开这个面板的理由；坏掉的行显示 `broken` 原因。
- **谁生效由 pi 回答**：`dedupePrompts()` 保留第一个，loader 先加项目级、后加用户级，所以**项目覆盖个人**。被覆盖的行仍然列出、仍然可编辑可删（那正是解除覆盖的方式），标 `shadowedBy`。**但项目未信任时 `getPrompts()` 根本不加载项目目录**，此时不能标覆盖，否则会指错赢家——这一步在 `loadPrompts()` 里用 `projectResourcesLoaded` 分流。
- **保存带 `mtimeMs`**：磁盘上的值变了就 409 并保留用户输入，给"放弃并重载 / 继续编辑"两个出口。13KB 的模板不能被旧面板覆盖掉。
- **`sectionHost("prompts", ...)` 不能包在 `cwd &&` 里**。这是本面板与 skills/agents/plugins 三节唯一的结构差异，上游若给 `SettingsPanel` 的 `sectionHost` 调用方式做重构，这里是最先冲突的一处。
- **重命名控件的按钮是行的兄弟节点，不是子节点**（button 不能嵌 button）。
- 删除确认的文案模板已含 `/`，传参只传裸命令名（曾因此渲染出 `//name`）。

## 发布链路的未完成项

**包已经发布过了**：`0.20.0-zc.1` 在 npm 上，`latest` 指向它，`npm install -g @zhengchen-zzz/pi-web` 能用。下面这些是**自动发布**链路缺的部分，它们全部是**静默失败**——不会报错，只会「没反应」，所以记在这里。

- [ ] **启用 fork 的 GitHub Actions**
  fork 仓库默认禁用 Actions。不启用时，推 `v*` tag **不会触发任何 workflow**，`github.com/zhengchen-zzZ/pi-web/actions` 会显示 `No workflow runs yet`，GitHub API 的 `actions/runs` 返回 `total_count: 0`。
  启用地址：`https://github.com/zhengchen-zzZ/pi-web/actions` → "I understand my workflows, go ahead and enable them"
  **注意**：启用后已存在的 tag 不会自动重跑，要删掉重推（见下面第 3 条）。

- [ ] **配置 Trusted Publisher**（卡在 2FA）
  npm 的 Trusted Publishing 走 OIDC，配好后推 tag 就能自动发布，不需要 token、不需要验证码。
  配置位置：`npmjs.com → @zhengchen-zzz/pi-web → Settings → Trusted Publisher`
  - Organization or user: `zhengchen-zzZ`（**末尾大写 Z**，必须与 GitHub 仓库名一致）
  - Repository: `pi-web`
  - Workflow filename: `publish.yml`
  - Environment: 留空

  **阻塞原因**：npm 规定发布/改设置需要「账号开启 2FA」或「token 带 bypass 2FA」，两者都不满足时返回 `E403`。尝试 `npm profile enable-2fa` 时验证器设备连不上。

  **恢复步骤**：
  ```bash
  npm login --registry=https://registry.npmjs.org
  npm profile enable-2fa auth-and-writes --registry=https://registry.npmjs.org
  # 二维码扫不上就手动输入它打印的 base32 密钥
  # recovery codes 存好，手机丢了靠它
  ```
  之后再去网页配 Trusted Publisher。

- [ ] **配好后重推 tag 验证链路**
  ```bash
  git push origin :refs/tags/v0.20.0-zc.1   # 删远端 tag
  git push origin v0.20.0-zc.1              # 重推，触发 Release
  ```
  成功的标志：`publish.yml` 的 `check-tag` 和 `npm` 两个 job 都绿。**不能靠命令退出码判断**——`npm publish` 返回 `202`/`info ok` 时版本可能根本没写进 registry（本仓库就遇到过一次，包里只剩 npm 自动建的 `0.0.0-stage` 占位）。唯一依据是 `npm view @zhengchen-zzz/pi-web versions` 能查到那个版本号。

## 待做

- [ ] 手机上能用的 minimap（上游 #1835，被拒）
