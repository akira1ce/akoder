# Akoder 待办

这份清单是唯一进度来源：新想法先写进来，不要只留在对话里。

**约定**

- 一次只做一项，做完勾掉并把「状态」改成 `已验收`，再开下一项。
- 每项动手前先给一段**不改代码的短设计**（改哪些文件、怎么验证），批准后再写代码。数据库/协议/权限类改动不走捷径。
- 提交前必过：`yarn typecheck && yarn test`。UI 改动另附手动验收步骤。
- 排序理由：`M0` 是发布底座，后面所有项都要在「已打包的真实环境」里验证（签名、通知权限、沙箱、快捷键、请求指纹都受打包方式影响），所以先做；`M1` 是补缝+高频收益；`M2` 动交互；`M3` 最深、风险最高。

**进度**

| 里程碑 | 项 | 状态 |
| --- | --- | --- |
| M0 | 打包分发 | 已验收（CSP / 签名 / URL scheme），dmg 安装路径未测 |
| M0 | Codex 客户端身份 | 已验收 |
| M1 | 完成后通知 | 已验收（Vibe Island + 应用内提示），点击回跳待真机确认 |
| M1 | 会话改名 | 已验收 |
| M1 | 工作区移除 | 已实现，待真机验收 |
| M1 | AGENTS.md / 系统提示 | 已实现，待真机验收 |
| M2 | 运行中引导（插话） | 已实现，待真机验收 |
| M2 | 快捷键 + 命令面板 | 已实现，待真机验收 |
| M2 | 终端 | 已实现，待装依赖 + 真机验收 |
| M2 | MCP 服务器 | 已实现（codegraph 真机跑通），待真机验收 |
| M3 | 回退 / 分支 | 待设计 |
| M3 | 跨平台命令能力 | macOS 已重做；Linux / Windows 未做 |

---

## M0 发布底座

### [~] T1 打包分发
- **状态**：配置与脚本完成，CSP / 签名 / URL scheme 已在真机验证；只剩 dmg 安装路径与打包环境里的 ripgrep、沙箱两项复查。
- **已完成**
  - electron-builder 26 + `electron-builder.yml`：appId `com.akoder.app`、产品名 `Akoder`、dmg（arm64 + x64）、Linux AppImage、Windows NSIS 目标。
  - 依赖分层：主进程外置依赖留在 `dependencies`，渲染进程依赖移到 `devDependencies`（React/streamdown/motion 等不进包）。
  - `asarUnpack: node_modules/@earendil-works/**`，满足 `file-tools.ts` 运行时 `import.meta.resolve` + 动态 import 的需要。
  - 图标改为项目自带的 `build/icon.icns` / `build/icon.png` / `build/icons/`（原 `build/macos/` 已归位）。
  - Electron 走 npmmirror 镜像（`electronDownload.mirror`）。
  - 修了一个被打包放大的旧问题：生产 CSP 是 `script-src 'self'`，而 `index.html` 里有一段内联主题脚本，打包后会被拦。现在由 `electron.vite.config.ts` 在构建时按脚本内容算 `sha256` 加进 CSP，开发环境仍用 `'unsafe-inline'`。
  - `app.setAppUserModelId("com.akoder.app")`，供 T3 通知使用（Windows 必需）。
  - 签名改为本机 Apple Development（够用于本地运行与 URL scheme 路由，公证另行）。`hardenedRuntime: false`。
  - `dist:local` 脚本：本机 keychain 有两张同名 Apple Development 证书（SHA `E4AA3D29…` 2026-09 / `7C8A365D…` 2026-11），electron-builder 会报 `ambiguous`；该脚本先出未签名包再用证书 SHA 补签。删掉其中一张旧证书后 `npm run dist` 也能直接签。
  - 已验证：`codesign --verify --deep --strict` 通过；`CFBundleIdentifier=com.akoder.app`、`CFBundleURLTypes=[akoder]`；装到 `~/Applications` 后 `open "akoder://task/<uuid>"` 能路由；app 启动会写 Vibe Island manifest。
- **打包提速（2026-12-12）**：`yarn dist` 会卡在 `signing file=…` 十几分钟——electron-builder 走 `@electron/osx-sign` 逐文件签名，每个文件都请求 Apple 时间戳服务器，这里网络下会长时间无进展。新增 `yarn dist:dmg`（`scripts/dist-dmg.sh`）：`identity=null` 出未签名包 → 整包一次 `codesign --deep`（不带 `--timestamp`）→ `hdiutil` 出 dmg，实测 21 秒、`codesign --verify --deep --strict` 通过、dmg 挂载正常、`akoder://` 仍在。
- **待验证（打包环境）**
  - 第一次 `grep` / 文件搜索：ripgrep 下载到应用数据目录能否成功。
  - 打包版里跑一轮含 `bash`、`git` 的任务（沙箱已在 dev 验证，打包后需再看一次）。
  - `npm run dist` 出 dmg → 装到 `/Applications` → 同样跑上面两项。
- **后续（有 Developer ID 时）**：补 hardened runtime + notarize，x64 包在 Intel / Rosetta 下再验一次。
- **验收**：安装后能添加工作区 → 新建会话 → 跑一轮含 `read`/`grep`/`bash` 的任务 → 提交变更。

### [x] T2 Codex 客户端身份
- **状态**：已实现，只改 `identity.userAgent`（按你的意见：不用 headers / attribution / `openai-codex-responses`）。剩下的是用真实中转验收。
- **实现**
  - `src/shared/providers.ts`：`ProviderConfig.client?: { preset: "default" | "codex"; userAgent?: string }`，默认 UA 常量为 `codexUserAgent`（`codex_cli_rs/0.50.0`）。
  - `src/main/providers.ts`：`parseClient` 校验预设与 UA（空白、换行、超 256 字符都拒；`default` 不允许自定义 UA）；`register()` 在 `streamSimple` 里合并 `identity: { ...options.identity, userAgent: { custom } }`，只覆盖 UA，保留 pi 自己的其它身份字段。
  - `src/renderer/settings/provider-editor.tsx`：新增「客户端身份」选择；选 Codex 时出现可编辑的 User-Agent（默认已填）；偏离默认值才写进 `settings.json`。
  - 测试：`test/providers.test.ts` 新增两条 —— 默认发出 `pi/` 、codex 发出预设/自定义 UA；非法预设与 UA 被拒。
- **已验收**：真实中转上能流式回复。
- **已知边界**：只伪装 User-Agent。若中转要求 `originator: codex_cli_rs` 或 Codex 特有的 `/responses` 载荷，需要返回这里加 headers 预设或新增 `openai-codex-responses` 接口格式（`pi-ai` 已自带该 API 实现）。

---

## M1 补缝与高频收益

### [x] T3 完成后通知
- **决定**：OS 通知不做了（做过一版已回退）。离开 app 时交给 Vibe Island 的刘海卡片，app 内只留一条轻量提示。
- **Vibe Island（`src/main/vibe-island.ts`）**
  - 走它的 custom agent 协议：`~/.vibe-island/bin/vibe-island-bridge --source akoder`，一条命令一个事件，JSON 走 stdin，2 秒超时、忽略输出、串行发送；bridge 不存在就整体 no-op。
  - `toVibeIslandEvent()` 把 `TaskEvent` 映射成它的字段：`started→SessionStart`、`prompt→UserPromptSubmit`、`tool→Pre/PostToolUse`、`settled→Stop/StopFailure`（带 `last_assistant_message`）、`approval→Notification(permission_prompt)`、`closed→SessionEnd`。
  - 会话 id 用 task 的 UUID、`cwd` 用 workspace（它的文档要求随机 UUID，否则点击可能串窗口）；source 名 `akoder` 符合命名规则且不撞内置 agent（有单测守着）。
  - 首次启动写入 `~/.vibe-island/integrations/akoder.json`（只在缺失时写）：`displayName` + `bundleIdentifier` + `jumpRule: akoder://task/{raw_session_id}`。
  - **点击回跳**：`electron-builder.yml` 声明 `CFBundleURLTypes`（scheme `akoder`）；主进程 `app.setAsDefaultProtocolClient` + `open-url` → `taskIdFromUrl()`（严格校验 `akoder://task/<uuid>`）→ `focusTask()`；冷启动时 URL 先于窗口到达，先存 `pendingFocus`，渲染进程挂载后 `consumeFocusRequest()` 取走。实测：Development 证书签名 + 装到 `~/Applications` + `lsregister -f` 后 `open "akoder://task/<uuid>"` 能路由并拉起 app；未签名包路由失败（对照组 `kLSApplicationNotFoundErr`）。
  - 本机 keychain 有两张同名 Apple Development 证书，electron-builder 签名会报 `ambiguous`；新增 `dist:local` 脚本：先出未签名包，再用证书 SHA 补签（`codesign --force --deep --sign <SHA>`，验证 `--verify --deep --strict` 通过）。
- **应用内提示（`task-notices.tsx` + store）**：只在"你正看着别的会话"时出现——后台会话 running→idle/error 或转入 waiting；右下角卡片，点击切过去并自动清除，8 秒后消失，最多 3 条。
- **验证**：单测覆盖事件映射与提示触发条件；用真实 `Tasks` + faux 模型跑了一轮，`bridge.log` 里能看到 `event=UserPromptSubmit / Stop / SessionEnd`（source `akoder`），没有 `send failed`。
- **待真机确认**：刘海卡片出现、状态随工具调用变化、**点卡片能否把 Akoder 提到前台**（这一条 Vibe Island 没保证）。iPhone 转发按你的决定不使用。

### [x] T4 会话改名
- **实现**
  - `src/main/tasks.ts`：新增 `Tasks.rename()`（空白拒绝、超 80 字拒绝、压缩连续空白；写盘失败回滚）；`saveRecord` 现在把 `title` 一起写进 `task.json`；`Tasks.open` 读回；新会话首次创建时把名字同步给 Pi（`session.setSessionName`），改名时若有会话也同步。
  - IPC：`workbench:renameTask` → preload → `WorkbenchApi.renameTask` → `page.tsx` 里 `receiveTask`。
  - `workspace-sidebar.tsx`：双击或 `F2` 进入行内编辑，`Enter` 保存、`Esc` 取消、失焦保存；空名不算错误，直接保留原名；失败时在列表上方显示一条 `role="alert"`。
- **已验收**：真机确认改名、取消、重启保持。

### [~] T5 工作区移除
- **决定**（2026-12-12）：移除工作区时**连同其下会话一起删除**（磁盘上的项目文件不动）。
- **实现**
  - `src/main/tasks.ts`：`removeWorkspace(path)` —— 先逐个 `delete(task.id)`，再删 `workspaces/<sha256>.json` 并从 `registeredWorkspaces` 移除（顺序不能反：`delete()` 会重新登记工作区）。
  - IPC `workbench:removeWorkspace` → preload → `WorkbenchApi.removeWorkspace`。
  - `store.removeWorkspace(path)`：同时清掉该工作区下的 tasks/views/histories/drafts/notices，并把选中项落到剩下的第一个会话或工作区；`page.tsx` 顺带关掉 diff 面板。
  - `workspace-sidebar.tsx`：工作区「…」菜单加「移除工作区」（危险色），确认弹窗写明「会删除 N 个会话，磁盘文件不受影响」。
- **测试**：`test/tasks.test.ts` 覆盖 —— 移除后工作区不再登记、会话目录被清理、项目目录仍在、重开实例不复现；会话运行中时移除被拒（`请先停止会话再删除`）。
- **待真机验收**：侧栏「…」→ 移除工作区 → 确认后工作区与其会话消失，磁盘目录仍在；有会话在跑时提示先停止。
### [~] T6 AGENTS.md / 系统提示
- **决定**：系统提示词用「名称 + 说明 + 正文」三段，正文落盘成真正的 `AGENTS.md`，名称/说明留在 `settings.json`；不走 `SYSTEM.md`（那会**替换**掉 pi 内置提示，丢掉工具说明）。
- **实现**
  - `src/main/agent-prompt.ts`：读写 `<userData>/pi/AGENTS.md`（原子写），校验名称（必填 ≤80）、说明（≤200）；名称/说明写进 `settings.json` 的 `agent` 字段。
  - `src/main/tasks.ts` `session()`：读该文件并作为 `appendSystemPrompt` 追加；`noContextFiles` 改为 `false`，工作区的 `AGENTS.md`/`CLAUDE.md` 一起作为上下文文件加载。
  - 新增 `Tasks.reloadIdleSessions()`：保存后重建空闲会话（正在运行的不打断），下一条消息即生效。
  - IPC `getAgentPrompt` / `saveAgentPrompt`；设置页新增 `/settings/agent`「系统提示词」（名称、说明、正文、字数/大小、保存并覆盖 AGENTS.md、取消）。
- **验证**：单测覆盖读写与校验（正文不进 settings.json）；用真实 `Tasks` + faux 模型跑一轮，确认 `systemPrompt` 同时包含全局指令、工作区 `AGENTS.md`，且 pi 的内置提示仍在（长度 3020）。
- **待真机验收**：设置里填「回答一律使用中文」→ 保存 → 新开一个会话确认生效；改文件后用编辑器直接改内容，重新打开设置页能看到。

## M2 交互## M2 交互

### [~] T7 运行中引导（插话）
- **实现**
  - `src/main/tasks.ts`：`steer(id, text)` 调 `session.steer()` 把指令插进当前轮；若会话还没建好（一轮刚开始），先存到 `pendingSteer`，会话就绪后自动灌进去。`clearQueue(id)` 清空排队。`session` 的 `queue_update` 事件映射成 `TaskUpdate.queue`（steering / followUp），轮次结束时清零。
  - IPC `steerTask` / `clearTaskQueue` → preload → `WorkbenchApi`。
  - 输入区：运行中不再禁用输入；`Enter`/发送按钮变成「插入」（默认「立即插入」，可切成「本轮结束后」，走 `followUp`），旁边单独一个「停止」按钮（不再二选一）。排队条移到**输入框上方**（参考 Codex），按插入方式分别计数并可「清空」。
  - 对话区：排队指令以虚线气泡追加在最后，标注「待插入」/「本轮结束后」。
- **测试**：`test/tasks.test.ts` 新增一条 —— 运行中插话进入队列、`clearQueue` 清空、轮次结束后队列归零、结束后再插话报「没有运行中的任务」。
- **待真机验收**：跑长任务时中途插一句「改用 pnpm」，确认下一轮工具调用前生效；插两条后点「清空」；停止按钮仍能中断。

### [~] T8 快捷键 + 命令面板
- **实现**
  - `command-palette.tsx`：⌘K 打开，一个输入框同时筛「动作」和「会话」，↑↓ 选择、Enter 执行、Esc 关闭；动作可以带快捷键提示或禁用态。
  - 动作来源在 `page.tsx` 里组装：新建会话（⌘N）、收起/展开侧边栏（⌘B）、打开设置（⌘,）、添加工作区、打开变更面板（⇧⌘D）、压缩上下文、逐个模型的「切换模型」。
  - 原来侧栏里的「搜索会话」弹窗（`session-search.tsx`）删掉，统一进命令面板；侧栏按钮改为打开面板。
  - `src/main/index.ts` 装默认应用菜单（appMenu / editMenu / windowMenu）：补回 macOS 的标准剪贴板加速键，避免某些输入框里 ⌘C/⌘V 失灵；不放应用自定义项，快捷键仍由渲染进程负责。
- **快捷键总表**：⌘K 命令面板 · ⌘B 侧边栏 · ⌘L 右侧面板 · ⇧⌘D 变更面板 · ⌘N 新建会话 · ⌘, 设置 · Enter 发送/插入 · Shift+Enter 换行。
- **待真机验收**：⌘K 能搜命令和会话并执行；⌘C/⌘V 在输入框、终端输出、diff 里都正常。

### [~] T9 终端
- **状态**：代码写完，依赖未装（`node-pty` 是原生模块，需 rebuild 后才有类型），**尚未跑起来过**。
- **实现**
  - 选型：`node-pty` + `@xterm/xterm`（真 PTY）。备选 `script -q /dev/null $SHELL -i` 无原生依赖但做不到 resize，故未采用。
  - `src/main/terminal.ts`：`openTerminal(id, cwd, cols, rows)` / `write` / `resize` / `close` / `closeTerminals()`；一个 id 一个 shell，`cwd` 必须是已存在的绝对目录；`before-quit` 时全部 kill。
  - IPC：`startTerminal` / `writeTerminal` / `resizeTerminal` / `closeTerminal`，输出走 `workbench:terminalData`、`workbench:terminalExit` 两个事件；沿用 `handle()` 的 sender 校验。
  - `terminal-panel.tsx`：xterm + FitAddon，`ResizeObserver` → `resize`，主题跟随深浅色（配色对齐 index.html 背景）。
  - `panel-tools.tsx` 加 `terminal` 条目，`⇧⌘T` / 命令面板都能打开；右侧面板改为常驻挂载（`hidden` 切换），⌘L 收起再展开、切到「变更」都保留同一个 shell 和滚动历史。
  - `electron-builder.yml`：`node-pty` 进 `asarUnpack`。
  - 多终端 + tab 排序：`tabs` 从「工具种类」改成实例列表（`PanelTab { id, tool, title }`），「变更」是单例 tab，每次新建终端多一个 `terminal-N` tab；tab 条从各面板里提到 `<aside>` 顶部统一渲染，每个终端 panel 常驻挂载、`hidden` 切换，所以切 tab / ⌘L 都不会重启 shell。拖动排序用原生 HTML5 drag（`onDragOver` 实时重排），另给键盘用户 `⌥←` / `⌥→`。
- **安全**：终端**不套沙箱**——它是用户自己的 shell，不是 agent 的只读 `bash`；因此能写工作区、能联网，这是预期行为。
- **待验证**：`yarn add node-pty @xterm/xterm @xterm/addon-fit` → `npx @electron/rebuild -f -w node-pty` → `yarn typecheck && yarn test`；手动：开 tab 跑 `ls`/`vim`、拖面板宽度、⌘L 往返、关 tab 后 `ps` 无残留；`yarn dist:local` 后再验一遍。

## M3 深度能力

### [ ] T10 回退 / 分支
- **目标**：从任意一条用户消息「从这里重来」：截断后续内容、恢复当时的输入、可以带一句说明（走 pi 的分支摘要）。也可只读回看旧分支。
- **改动点**：`src/main/tasks.ts` 用 `getUserMessagesForForking()` + `navigateTree(entryId, { summarize, customInstructions })`；IPC `forkTask`；`src/renderer/workbench/components/task-conversation.tsx` 每条用户消息加操作；`src/renderer/workbench/store.ts` 历史缓存要能整体替换（现在是 append-only）。
- **风险**：`turnChangesType` 的自定义 entry 在旧分支上仍存在，回退后本轮的「变更行」语义要对齐（建议回退时同时截断即可，不要试图复用）。`getTaskHistory` 的分页游标也要能失效重取。
- **验收**：从第 2 轮重来后，第 3 轮及之后不可见但未丢失（切回旧分支能看到）；再次运行产生新分支；变更面板不展示被抛弃分支的文件变更。

### [ ] T11 跨平台命令能力
- **macOS 已重做（2026-12-12）**：原来的"读白名单"在 macOS 26/27 上会让进程启动即 SIGABRT（`deny default` 下读 `/` 被拒 → 退出码 134、无 stderr）。现在改成 Codex 的思路：`(allow file-read*)` + `(deny file-read* <凭据目录>)` + 写只到 TMPDIR + 不写任何 `network-*` 规则（= 禁网）。实测 bash / git / node / python3 / npm 全部可用，工作区与 `~` 写入被拒，`~/.ssh`、`~/.codex` 读取被拒，DNS 被拒。
  - 取舍：agent 能读工作区外的普通文件（凭据目录除外）。原来的隔离更严但会崩，且要跟着 macOS 版本追平台面。
  - 待办：`(allow process-exec)` 现在不限制可执行文件（Codex 同款），后续可收窄；`sysctl-read` 仍是全开。
- **命令走了真实的 Git 二进制（2026-12-12）**：`/usr/bin/git` 是 Xcode 桩，会先起 `xcrun` 并往 stderr 打 DVT/xcodebuild 噪音。现在 `src/main/git-binary.ts` 统一解析出 CLT/Homebrew 的 git，命令 PATH 和提交流程都用它。
- **只读被拒时给出可执行的下一步**：沙箱拒绝后会追加提示（写文件用 write/edit/delete/move，提交让用户在「变更」面板操作），并写进 bash 工具的描述与 prompt guidelines，避免模型反复尝试 `git commit`。
- **目标**：Linux（至少）能用 bash/git 工具；Windows 给出明确降级提示而不是静默缺失。
- **现状**：`src/main/command-tools.ts` 在非 macOS 直接 `return []`，等于 Linux/Windows 上 agent 没有命令能力，UI 无任何提示。
- **改动点**：抽一层 `createSandbox(platform)`；Linux 走 `bwrap`（bubblewrap）实现同样的「只读工作区 + 可写 TMPDIR + 禁网」策略，存在性探测 + 缺失时降级；Windows 先降级为「只读工具集 + 明示」；`src/renderer/workbench/constant.ts` / 顶栏加能力提示。
- **验收**：Linux 上 `bash` 能跑 `ls`、不能写工作区、能写 `TMPDIR`；无 bwrap 时 UI 明确说明且任务仍可运行（只能改文件）。

---

## 已完成的小改进

- MCP：`<userData>/mcp.json` 一处配置（不读项目 `.pi/mcp.json`），设置页列表 + 「新增」弹窗粘贴 `mcpServers` 片段后合并进文件，同名一律拒绝、不覆盖；`previewMcp` / `mergeMcp` / `revealMcp` 三个 IPC，合并后 `reloadIdleSessions()`。会话侧两步缺一不可：`session.bindExtensions()` 才会触发 MCP 扩展的 `session_start`，`tools` 白名单要带 `mcp__*` 否则工具注册了也不给模型看；`stopSession()` 先发 `session_shutdown` 再 `dispose()`，否则 `codegraph` 之类的子进程会残留。
- PATH：`src/main/shell-path.ts` 启动时从登录 shell 取一次 PATH（5s 超时、输出不像 PATH 就丢弃），打包版从 Finder 启动也能拉起 nvm/fnm/Homebrew 装的命令。
- 技能：只读 `~/.agents/skills`（`additionalSkillPaths`），文件通过 `read` 读取（`createFileTools` 增加只读根目录）；不扫描工作区 `.pi/skills` 与 packages，避免系统提示膨胀。
- 侧栏：窗口拖拽区、折叠状态记住、每行一个悬停「…」菜单（工作区：复制路径 / 移除工作区；会话：重命名 / 删除）、会话缩进表示层级、运行中状态点呼吸、空工作区给「新建会话」、虚线「添加工作区」、头部无 logo（词标 + 搜索 + 收起）、可拖拽改宽度并记住、底部头像/用户名 + 主题/设置图标。

- 模型没填限制时从 Pi 内置模型目录继承（`src/main/providers.ts` 的 `catalogModel`/`modelConfig`）：`deepseek-flash` 现在自动拿到 1M 上下文 / 384k 输出预算和 DeepSeek 的 compat；目录里没有的模型用 128k / 16k 兜底。界面不再要求填 token。
- 被输出上限截断时不再静默：`TaskUpdate.truncated` + 对话里的提示和「继续」按钮（`run()` 记录 `stopReason`）。
- 变更面板与审批卡片的 diff 现在有 +/− 底色和按文件语言的高亮（`patch-view.tsx`，用 Pi 已带的 shiki 实例，折叠时跳过、超 1200 行不highlight）。
- 审批卡片可以用键盘决定：`⌘/Ctrl + Enter` 允许、`Esc` 拒绝（按钮上有提示，`defaultPrevented` 时不抢事件）。
- 工具输出加了复制按钮（悬停出现，复制后短暂变勾）。
- 工具组列表去掉了 `overscroll-y-contain`：之前在内层滚到边界后，滚轮接力被掐断，会话正文不再滚动。同类的 `overscroll-contain` 还留在输入框和 @ 候选列表上（有意为之，未改）。

## 后续候选（未排期）

- 自动压缩开关、推理档位（`setThinkingLevel`）、自动重试状态展示。
- 默认模型可选（现在是第一个已配置供应商的第一个模型，`providers.ts:210`）。
- 模型高级参数：`reasoning` / `compat` 仍只能改 `settings.json`（`contextWindow` / `maxTokens` 已由目录继承兜底）。
- 用量统计（`getSessionStats` 的 token/cost）、会话导出（`exportToHtml` / `exportToJsonl`）。
- 文件树浏览、会话全文搜索。
- 图片输入（模型 `input: ["image"]`，现在靠「粘贴存文件 → 让模型 read」绕过）。
- 自动更新（`electron-updater`）与打包产物瘦身（pi 的 docs/examples、Streamdown 语法包）。
- 应用菜单与 `Cmd+C/V` 兜底（并入 T8 一起做更合适）。
