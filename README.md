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

退出工作台后，可以在 `providers[].models[]` 中填写 `contextWindow`、`maxTokens`、`reasoning` 和 Chat Completions 的 `compat` 参数。例如，中转接口要求使用 `max_tokens` 时，可在对应模型上添加 `"compat": { "maxTokensField": "max_tokens" }`。

文件搜索使用 ripgrep。Pi SDK 会查找本机的 `rg`，需要时将它安装到应用的数据目录。

```sh
npm test
npm run build
npm start
```

Web 端在 [src/renderer](src/renderer)，使用 React、Tailwind CSS 和 Animate UI。MemoryRouter 管理工作台和设置两个页面。各自的组件和 Zustand store 放在 [workbench](src/renderer/workbench) 与 [settings](src/renderer/settings)。主进程在 [src/main](src/main) 嵌入 Pi SDK、管理会话和处理文件审批。
