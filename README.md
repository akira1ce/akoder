# Akoder

Akoder 是本地 AI 编程工作台。选一个工作目录，使用自己配置的模型发起任务。每个任务有独立的 Pi 会话，切换任务时其他任务可以继续运行。写入前会展示实际补丁，确认后才应用。

## 运行

需要 Node.js 22.19 或更新版本。

```sh
npm install
npm run dev
```

从侧栏底部打开设置，在弹窗中添加或编辑模型供应商的名称、Base URL、API Key、接口格式和模型 ID。支持 OpenAI Chat Completions、OpenAI Responses 和 Anthropic Messages。接入 DeepSeek 中转时，填写中转站提供的 Base URL、接口格式和模型 ID。中转站需要支持流式回复和工具调用。

从左侧添加工作区，点击工作区右侧的 `+` 新建会话。输入区的模型菜单按供应商分组，选择的模型随会话保存。删除供应商后，使用该供应商的会话会保留历史，下次发送前需重新选择模型。Agent 读取的相关文件内容会随上下文发送到所选模型的接口地址。

配置保存在 Electron 应用数据目录的 `settings.json`，供应商存为 `providers` 数组。主进程按顺序合并并保存各设置板块的更新。API Key 通过 Electron 的系统密钥存储加密。

模型没填 `contextWindow`、`maxTokens`、`reasoning` 时，会先用 Pi 内置模型目录里的值（例如 `deepseek-flash` 会拿到 1M 上下文 / 384k 输出预算和对应的 compat），目录里没有的模型用推荐值 128k / 16k。需要覆盖时，可在 `providers[].models[]` 中写 `contextWindow`、`maxTokens`、`reasoning` 和 Chat Completions 的 `compat`。例如，中转接口要求使用 `max_tokens` 时，可在对应模型上添加 `"compat": { "maxTokensField": "max_tokens" }`。

只接受 Codex CLI 的中转站，可在供应商设置里把「客户端身份」切到 Codex CLI（等价于 `"client": { "preset": "codex" }`），请求会以 `codex_cli_rs/0.50.0` 作为 User-Agent 发出。需要别的版本时补 `"client": { "preset": "codex", "userAgent": "codex_cli_rs/x.y.z" }`。默认预设仍使用 pi 的 User-Agent，也只改 User-Agent。

文件搜索使用 ripgrep。Pi SDK 会查找本机的 `rg`，需要时将它安装到应用的数据目录。

装了 [Vibe Island](https://vibeisland.app/)（direct download 版，1.0.53 或更新）时，会话状态会同步到刘海：任务开始、工具调用、完成/失败、等待确认都会更新对应的卡片，删除会话时卡片消失。集成方式是一条 `~/.vibe-island/bin/vibe-island-bridge` 命令，没装就整个不生效，不影响任务。首次启动会把 `~/.vibe-island/integrations/akoder.json` 写好（只在缺失时写），其中包含点击回跳规则 `akoder://task/{raw_session_id}`。App 内部另有轻量提示：当另一个会话在后台完成或等待确认时，右下角出现一条可点击的提示，8 秒后自动消失。

点击刘海卡片能否回到具体会话，取决于安装包是否声明并注册了 `akoder://` URL scheme：`electron-builder.yml` 的 `mac.extendInfo.CFBundleURLTypes` 已声明，打包后把 `.app` 放到 `/Applications` 或 `~/Applications` 再打开一次即可注册（也可以 `lsregister -f` 手动注册）。签名只需要本机的 Apple Development 证书——LaunchServices 认的是有效签名，不是公证；本机自己 build 的包没有 quarantine，不会被 Gatekeeper 拦。

如果 keychain 里有两张同名的 Apple Development 证书，electron-builder 会报 `ambiguous`；用 `npm run dist:local`：先出未签名包，再用证书 SHA 补签（SHA 不会歧义）。验证方式：

```sh
codesign --verify --deep --strict dist/mac-arm64/Akoder.app   # 应无输出
open "akoder://task/<会话 uuid>"                                # 应把 Akoder 提到前台并选中该会话
```

```sh
npm test
npm run build
npm start
```

## 打包

使用 electron-builder，配置在 [electron-builder.yml](electron-builder.yml)，图标在 [build](build)（`icon.icns` 给 macOS，`icon.png` 与 `icons/` 给 Linux/Windows）。

```sh
npm run dist:dir     # 只出未压缩的 .app，用于本地验证
npm run dist:local   # 同上，但用本机证书 SHA 补签（证书重名时用这个）
npm run dist         # 出 macOS dmg（arm64 + x64）
```

几点约定：

- 主进程按依赖外置打包，`node_modules` 必须随包发布；渲染进程由 Vite 打包，所以 React 等前端依赖留在 `devDependencies`，不会进包。
- `@earendil-works/**` 通过 `asarUnpack` 解包到磁盘，因为 `file-tools.ts` 在运行时会用 `import.meta.resolve` 动态加载其中的 `utils/tools-manager.js`。
- `mac.identity: null` 表示当前不签名。本机只有 Apple Development 证书，自动查找会让 codesign 卡在钥匙串弹窗上；等有了 Developer ID 并配置好公证再删掉这一行。分发方式必须是 DMG（不启用 App Sandbox），否则 `/usr/bin/sandbox-exec` 无法派生子进程，`bash` / `git` 工具会失效。
- Electron 从 npmmirror 镜像下载（`electronDownload.mirror`）。如果打包工具自身的二进制（nsis、app-builder）下载失败，再设置 `ELECTRON_BUILDER_BINARIES_MIRROR=https://npmmirror.com/mirrors/electron-builder-binaries/`。

Web 端在 [src/renderer](src/renderer)，使用 React、Tailwind CSS 和 Animate UI。MemoryRouter 管理工作台和设置两个页面。各自的组件和 Zustand store 放在 [workbench](src/renderer/workbench) 与 [settings](src/renderer/settings)。主进程在 [src/main](src/main) 嵌入 Pi SDK、管理会话和处理文件审批。
