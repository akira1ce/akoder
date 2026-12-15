<div align="right">

[English](README.md) | **简体中文**

</div>

<div align="center">

<img src="build/icon.png" width="112" alt="Akoder" />

# Akoder

**本地 AI 编程工作台 —— 用自己的模型，改自己的文件，跑自己的命令**

Electron · React · Pi SDK

[![Platform](https://img.shields.io/badge/platform-macOS-blue?logo=apple)](#构建与运行)
[![Electron](https://img.shields.io/badge/Electron-44-47848F?logo=electron&logoColor=white)](#构建与运行)
[![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=white)](#构建与运行)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.9-3178C6?logo=typescript&logoColor=white)](#构建与运行)

</div>

## 功能

- 🗂 **工作区与会话** —— 登记一个目录，可以在上面开任意多个会话；每个会话是独立的 Pi 会话，切去看别的会话时它继续跑
- 🤖 **接入自己的模型** —— 支持 OpenAI Chat Completions、OpenAI Responses、Anthropic Messages，以及各类中转；上下文窗口和输出预算从 Pi 内置模型目录继承，只认 Codex CLI 的中转可以切换成对应的 `User-Agent`
- 🛡 **写入前先审批** —— `write` / `edit` / `delete` / `move` 会先给出真实补丁，允许后才落盘
- 🧾 **每轮变更** —— 每轮改动以列表或目录树呈现，行上有 `+N −M`，点开任意文件在大弹窗里看完整 diff
- 📊 **每轮花了多少** —— 一轮里所有模型请求的用量（请求次数、输入、缓存读写、输出，模型目录有价格时还有金额）汇总在最后一条回复上，悬停看明细
- 💻 **终端想开几个开几个** —— 每个 tab 都是会话工作区里独立的 PTY（`⇧⌘T`），颜色、`vim`、交互式提示都正常；tab 可拖动排序、中键关闭，⌘L 收起面板也不会杀掉 shell。不套沙箱：那是你在打字，不是 agent
- 🗂 **一块面板，多个 tab** —— 变更和终端共用一条 tab 条，各自的功能条放在面板内部，不会挤占 tab
- 🖥 **只读命令沙箱** —— `bash` 和只读 `git` 查询跑在 macOS Seatbelt 沙箱里：项目可读、写入只到 `TMPDIR`、没有网络，`~/.ssh`、`~/.codex` 等凭据目录被拒绝
- 💬 **运行中插话** —— agent 干活时可以继续输入：在下一个步骤插入，或排到本轮结束；排队的指令显示在输入框上方，可逐条移除
- 🧠 **长期有效的指令** —— 设置里编辑一份全局 `AGENTS.md`，工作区里的 `AGENTS.md` 也会一起加载，追加到系统提示
- 🧩 **技能就地读取** —— `~/.agents/skills` 下的技能会列进系统提示，任务匹配时用 `read` 打开；不扫描其它目录，提示词保持精简；设置里有只读列表
- ⌨️ **键盘优先** —— `⌘K` 命令面板（动作 + 会话，含面板开关）、`⌘B` 侧边栏、`⌘L` 右侧面板、`⇧⌘D` 变更、`⇧⌘T` 新建终端、`⌘N` 新建会话、`⌘,` 设置
- 🔔 **先不打扰，再跳出应用** —— 后台会话完成时右下角提示；装了 [Vibe Island](https://vibeisland.app/) 会在刘海上显示状态，点一下通过 `akoder://task/<id>` 回到那个会话
- 🔌 **MCP 工具** —— 整个应用共用一份 `mcp.json`：粘贴服务器的 `mcpServers` 片段即可合并，同名服务器直接拒绝、不会覆盖；同一页能看到已配置的服务器、打开配置文件手改、复制整份配置。工具以 `mcp__服务器__工具` 的形式交给模型，随会话启动、随会话关闭
- 🎨 **外观** —— 浅色 / 深色 / 跟随系统，可自定义界面字体和代码字体
- 💾 **全部留在本地** —— 设置和加密后的密钥在 `settings.json`，会话是 JSONL，提示词就是普通的 `AGENTS.md`
- 📦 **备份与迁移** —— 一个 JSON 带走模型供应商（可选带 API Key，明文有警告）、主题、字体和用户名；导入前会列清楚将覆盖什么

## 构建与运行

需要 **Node.js 22.19+**。

```bash
npm install
npm run dev      # 开发
npm test         # 单元测试
npm run build    # 构建到 out/
npm start        # 运行构建产物
```

### 打包

```bash
npm run dist:dir     # 未压缩的 .app，用于本地验证
npm run dist:local   # 同上，再用本机证书 SHA 补签
npm run dist         # macOS dmg（arm64 + x64）
```

配置在 [electron-builder.yml](electron-builder.yml)，图标在 [build](build)。分发的 DMG **不启用 App Sandbox** —— `/usr/bin/sandbox-exec` 需要能派生子进程，所以要用商店之外的方式签名；本机 Apple Development 证书就够，公证只在对外分发时需要。

## 数据

| 内容 | 位置 |
| --- | --- |
| 供应商（密钥由 `safeStorage` 加密）、主题、字体、个人资料、提示词的名称/说明 | `<userData>/settings.json` |
| 提示词正文 | `<userData>/pi/AGENTS.md` |
| 会话元数据（工作目录、模型、标题） | `<userData>/tasks/<id>/task.json` |
| 会话历史 | `<userData>/tasks/<id>/session/*.jsonl` |
| MCP 服务器 | `<userData>/mcp.json` |

`<userData>` 在 macOS 上是 `~/Library/Application Support/akoder`。

## 架构

`src/main` 内嵌 Pi SDK，负责所有碰到磁盘和网络的事情；`src/renderer` 是 Vite + React 应用，只通过 preload 暴露的 `WorkbenchApi` 与主进程通信。

```
src/
├─ main/
│  ├─ index.ts           # 窗口、IPC、主题、Vibe Island 转发
│  ├─ tasks.ts           # 会话：提示词、审批、事件、历史
│  ├─ providers.ts       # 模型目录、客户端身份、接口格式
│  ├─ file-tools.ts      # 工作区内的读写/编辑/移动/删除
│  ├─ command-tools.ts   # bash 与 git 的 Seatbelt 沙箱
│  ├─ turn-changes.ts    # 每轮差异收集
│  ├─ agent-prompt.ts    # AGENTS.md 读写
│  └─ vibe-island.ts     # 刘海桥接
├─ preload/index.ts      # WorkbenchApi 桥
├─ shared/               # 两端共用的类型
└─ renderer/
   ├─ workbench/         # 侧栏、对话、输入区、tab 式面板
   ├─ settings/          # 供应商、系统提示词、MCP、技能、外观、个人资料
   └─ components/        # 按钮、弹窗、主题、复制
```

## 说明

- 只支持 macOS：`bash` 和 `git` 依赖 macOS Seatbelt 沙箱，所以只在 macOS 上打包与提供支持。
- 沙箱对项目是只读的，所以 agent 执行 `git commit` 会失败 —— 这是有意的，提交请在编辑器或终端里做。
- 只加载 `~/.agents/skills` 一处技能，工作区的 `.pi/skills` 和 packages 都不扫描。
- MCP 只有 `mcp.json` 一处配置，不读项目里的 `.pi/mcp.json`；粘贴合并不覆盖同名服务器。
- PATH 启动时从登录 shell 取一次，nvm、fnm、Homebrew 装的命令在打包版里也能被 MCP 服务器找到。
- 终端依赖原生模块 `node-pty`。`npm run dist` 会自己按 Electron ABI 重建；如果 `npm run dev` 里开不出 shell，跑一次 `npx @electron/rebuild -f -w node-pty`。
- 进度和待办见 [TODO.md](TODO.md)。
