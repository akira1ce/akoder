# Akoder

Akoder 是本地 AI 编程工作台。选一个工作目录，使用自己的 DeepSeek API Key 发起任务。每个任务有独立的 Pi 会话，切换任务时其他任务可以继续运行。写入前会展示实际补丁，确认后才应用。

## 运行

需要 Node.js 22.19 或更新版本。

```sh
npm install
npm run dev
```

从右上角进入设置页并配置 DeepSeek API Key，再从左侧添加工作区。点击工作区右侧的 `+` 新建会话。密钥通过 Electron 的系统密钥存储加密。Agent 读取的相关文件内容会随上下文发送给 DeepSeek。

文件搜索使用 ripgrep。Pi SDK 会查找本机的 `rg`，需要时将它安装到应用的数据目录。

```sh
npm test
npm run build
npm start
```

Web 端在 [src/renderer](src/renderer)，使用 React、Tailwind CSS 和 Animate UI。MemoryRouter 管理工作台和设置两个页面。各自的组件和 Zustand store 放在 [workbench](src/renderer/workbench) 与 [settings](src/renderer/settings)。主进程在 [src/main](src/main) 嵌入 Pi SDK、管理会话和处理文件审批。
