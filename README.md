# Akoder

本地 AI 编程工作台。选一个工作目录，用自己的模型发起任务；每个会话是一个独立的 Pi 会话，切换会话时其它任务可以继续跑。改文件之前会展示真实补丁，确认后才落盘。

## 运行

需要 Node.js 22.19 或更新版本。

```sh
npm install
npm run dev      # 开发
npm test         # 单元测试
npm run build    # 构建到 out/
npm start        # 运行构建产物
```

## 工作方式

- **工作区**：从侧栏「添加工作区」登记一个目录。移除工作区只会取消登记并删除它下面的会话，磁盘上的项目文件不动。
- **会话**：每个工作区可以开多个会话，彼此独立并行。会话标题默认取第一条指令，双击或 `F2` 可以重命名。
- **审批**：`write` / `edit` / `delete` / `move` 会先给出补丁预览，允许后才写入；`bash`、`git` 在只读沙箱里跑。
- **变更面板**：每轮结束记录本轮改动的文件，可以逐文件看 diff、一键提交到 Git（提交信息可由模型生成，失败可回滚）。

## 模型与供应商

设置 → 模型供应商，支持 OpenAI Chat Completions、OpenAI Responses、Anthropic Messages 三种接口格式，以及 DeepSeek 等中转站。中转需要支持流式回复和工具调用。

模型没填 `contextWindow` / `maxTokens` / `reasoning` 时，先用 **Pi 内置模型目录**里的值（例如 `deepseek-flash` 会拿到 1M 上下文 / 384k 输出预算和对应的 compat）；目录里没有的模型用推荐值 128k / 16k。需要覆盖时，在 `providers[].models[]` 里写这些字段，例如中转要求用 `max_tokens`：

```json
{ "id": "vendor/model", "compat": { "maxTokensField": "max_tokens" } }
```

只接受 Codex CLI 的中转站，把供应商的「客户端身份」切成 Codex CLI（等价于 `"client": { "preset": "codex" }`），请求会以 `codex_cli_rs/0.50.0` 作为 User-Agent 发出，可用 `"client": { "preset": "codex", "userAgent": "codex_cli_rs/x.y.z" }` 指定版本。只覆盖 User-Agent，pi 的其它身份字段保持不变。

模型回复被输出上限截断时会明确提示（并给「继续」按钮），不会静默结束。

## 设置

| 设置项 | 内容 |
| --- | --- |
| 外观 | 界面字体、代码字体、主题（浅色 / 深色 / 跟随系统） |
| 个人资料 | 侧栏底部显示的名字，留空用系统账号 |
| 系统提示词 | 名称、说明、正文；正文以 `AGENTS.md` 落盘，作为所有会话的追加系统提示 |
| 模型供应商 | 供应商、模型、密钥、客户端身份 |

工作区里的 `AGENTS.md` / `CLAUDE.md` 也会作为上下文加载，可以放项目规则。

### 配置存在哪

| 内容 | 位置 |
| --- | --- |
| 供应商（API Key 用 Electron safeStorage 加密）、主题、字体、个人资料、系统提示词的名称/说明 | `<userData>/settings.json` |
| 系统提示词正文 | `<userData>/pi/AGENTS.md` |
| 会话元数据（工作目录、模型、标题） | `<userData>/tasks/<id>/task.json` |
| 会话历史 | `<userData>/tasks/<id>/session/*.jsonl` |
| 侧栏宽度、是否收起 | 渲染进程 localStorage |

`<userData>` 在 macOS 上是 `~/Library/Application Support/akoder`。

## 快捷键

| 键 | 动作 |
| --- | --- |
| `⌘K` | 命令面板：搜索动作和会话 |
| `⌘B` | 收起 / 展开侧边栏 |
| `⌘L` | 打开 / 关闭右侧面板 |
| `⇧⌘D` | 打开变更面板 |
| `⌘N` | 在当前工作区新建会话 |
| `⌘,` | 打开设置 |
| `Enter` / `Shift+Enter` | 发送或插入 / 换行 |

## 会话交互

- 任务运行时输入框仍可用：默认「本轮结束后」发送，可切成「插一句」在下一个步骤插入当前轮；排队中的指令显示在输入框上方，可以逐条移除。
- 每条消息下面有复制按钮和时间，AI 回复的复制常显、时间悬停显示。
- 侧栏有搜索（`⌘K`）、工作区/会话的 `⋯` 菜单（新建会话、复制路径、移除工作区、重命名、删除）。
- 后台会话完成或等待确认时，右下角出现一条可点击的提示。

## Vibe Island

装了 [Vibe Island](https://vibeisland.app/)（direct download 版 1.0.53+）时，会话状态会同步到刘海：开始、工具调用、完成/失败、等待确认都会更新卡片，删除会话时卡片消失。没装就完全跳过，不影响任务。

首次启动会写一份 `~/.vibe-island/integrations/akoder.json`（只在缺失时写），其中包含点击回跳规则 `akoder://task/{raw_session_id}`。点击能否回到具体会话，取决于安装包是否注册了 `akoder://` URL scheme：`electron-builder.yml` 已声明，把 `.app` 放进 `/Applications` 或 `~/Applications` 打开一次即可注册（也可 `lsregister -f`）。

## 安全模型

- 文件读写限制在工作区内，写入前必须审批。
- `bash` / `git` 跑在 macOS Seatbelt 沙箱里：**读全开、写只到临时目录、无网络**，凭据目录（`~/.ssh`、`~/.codex` 等）被显式拒绝。因为 macOS 会在 `deny default` 下要求进程能读 `/`，这里不用"读白名单"。
- 命令以只读方式看工作区，所以 `git commit` 这类修改仓库的命令会失败并给出提示——提交请用变更面板。
- 文件搜索使用 ripgrep，Pi SDK 会优先找本机的 `rg`，没有时安装到应用数据目录。

macOS 以外的平台目前没有命令沙箱，`bash` / `git` 工具不会注册。

## 打包

使用 electron-builder，配置在 [electron-builder.yml](electron-builder.yml)，图标在 [build](build)。

```sh
npm run dist:dir     # 只出未压缩的 .app，用于本地验证
npm run dist:local   # 同上，但用本机证书 SHA 补签（keychain 里有重名证书时用这个）
npm run dist         # 出 macOS dmg（arm64 + x64）
```

几点约定：

- 主进程依赖是外置的，`node_modules` 必须随包发布；渲染进程由 Vite 打包，React 等前端依赖留在 `devDependencies`，不会进包。
- `@earendil-works/**` 通过 `asarUnpack` 解包到磁盘，因为 `file-tools.ts` 运行时会用 `import.meta.resolve` 动态加载其中的 `utils/tools-manager.js`。
- 分发方式是 DMG，**不启用 App Sandbox**：否则 `/usr/bin/sandbox-exec` 无法派生子进程，`bash` / `git` 工具失效。签名只要本机 Apple Development 证书即可（LaunchServices 认有效签名，不认公证）。
- Electron 从 npmmirror 镜像下载；打包工具自身的二进制下载失败时，再设 `ELECTRON_BUILDER_BINARIES_MIRROR=https://npmmirror.com/mirrors/electron-builder-binaries/`。

## 代码结构

Web 端在 [src/renderer](src/renderer)，使用 React、Tailwind CSS 和 Animate UI，`MemoryRouter` 管理工作台和设置两个页面；组件与 Zustand store 放在 [workbench](src/renderer/workbench) 与 [settings](src/renderer/settings)。

主进程在 [src/main](src/main)：`tasks.ts` 管理会话与事件，`file-tools.ts` / `command-tools.ts` 是受限工具，`turn-changes.ts` / `turn-git.ts` 负责每轮变更与提交，`providers.ts` 注册模型供应商，`vibe-island.ts` 是刘海集成，`agent-prompt.ts` 读写系统提示词。IPC 只在 `index.ts` 注册，渲染进程通过 [preload](src/preload/index.ts) 暴露的 `WorkbenchApi` 调用。

进度与待办见 [TODO.md](TODO.md)。
