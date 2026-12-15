<div align="right">

**English** | [简体中文](README_CN.md)

</div>

<div align="center">

<img src="build/icon.png" width="112" alt="Akoder" />

# Akoder

**A local AI coding workbench — your models, your files, your shell**

Electron · React · Pi SDK

[![Platform](https://img.shields.io/badge/platform-macOS-blue?logo=apple)](#build--run)
[![Electron](https://img.shields.io/badge/Electron-44-47848F?logo=electron&logoColor=white)](#build--run)
[![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=white)](#build--run)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.9-3178C6?logo=typescript&logoColor=white)](#build--run)

</div>

## Features

- 🗂 **Workspaces & sessions** — register a folder, open as many sessions on it as you like; every session is its own Pi session and keeps running while you look at another one
- 🤖 **Bring your own model** — OpenAI Chat Completions, OpenAI Responses and Anthropic Messages, including relays; context window and output budget are inherited from Pi's model catalog, and relays that only accept the Codex CLI get a matching `User-Agent`
- 🛡 **Approve before anything is written** — `write` / `edit` / `delete` / `move` show the exact patch first; nothing touches disk until you allow it
- 🧾 **Per-turn changes** — every turn's files as a list or a directory tree, with row-level `+N −M`, and any file's diff one click away in a large dialog
- 📊 **What a turn cost** — each turn's provider usage (requests, input, cache read/write, output, and spend when the model catalog has a price) is summed onto its last reply; hover it for the breakdown
- 💻 **Terminals, as many as you need** — every tab is its own PTY in the session's workspace (`⇧⌘T`), so colours, `vim` and interactive prompts work; drag tabs to reorder, middle-click to close, and ⌘L hides the panel without killing a shell. Not sandboxed: that is you typing, not the agent
- 🗂 **One panel, tabs** — changes and terminals share a tab bar, and each view carries its own toolbar underneath instead of crowding the tabs
- 🖥 **Read-only shell** — `bash` and read-only `git` queries run inside a macOS Seatbelt sandbox: the project is readable, writes go to `TMPDIR`, there is no network, and credential stores (`~/.ssh`, `~/.codex`, …) are denied
- 💬 **Steer a running turn** — type while the agent works: send at the next step, or queue it for after the turn; queued instructions are listed above the composer and removable one by one
- 🧠 **Instructions that stick** — one global `AGENTS.md` edited in Settings, plus any `AGENTS.md` in the workspace, appended to the system prompt
- 🧩 **Skills, read in place** — every skill under `~/.agents/skills` is listed in the system prompt and loaded with `read` when a task matches; nothing else is scanned, so the prompt stays small; Settings lists them read-only
- ⌨️ **Keyboard first** — `⌘K` command palette for actions and sessions (including panel toggles), `⌘B` sidebar, `⌘L` panel, `⇧⌘D` changes, `⇧⌘T` new terminal, `⌘N` new session, `⌘,` settings
- 🔔 **Out of the way, then out of the app** — in-app notices when another session finishes, and a [Vibe Island](https://vibeisland.app/) notch card that clicks back into the exact session through `akoder://task/<id>`
- 🔌 **MCP tools** — one `mcp.json` for the whole app: paste a server's `mcpServers` snippet and it is merged in, with duplicates refused rather than overwritten; the same page shows what is configured, reveals the file for hand edits, and copies the config. Tools arrive as `mcp__server__tool`, start with the session and stop with it
- 🎨 **Appearance** — light, dark or system; custom UI and code fonts
- 💾 **Everything stays local** — settings and encrypted keys in `settings.json`, sessions as JSONL, prompts as plain `AGENTS.md`
- 📦 **Backup & migration** — one JSON with your providers (keys optional, with a plaintext warning), theme, fonts and profile; import previews what it will replace before you confirm

## Build & Run

Requires **Node.js 22.19+**.

```bash
npm install
npm run dev      # development
npm test         # unit tests
npm run build    # build to out/
npm start        # run the build
```

### Packaging

```bash
npm run dist:dmg     # arm64 .dmg: pack, sign in one pass, wrap (~20s)
npm run dist:dir     # unpacked .app, for a local check
npm run dist         # electron-builder's dmg path (arm64 + x64)
```

`dist:dmg` exists because electron-builder signs every file of the bundle through `@electron/osx-sign` and asks Apple's timestamp server each time — on some networks that stalls for minutes without progress. It packs unsigned (`identity=null`), signs the finished bundle with one `codesign --deep` pass, then wraps it with `hdiutil`. The result is an Apple Development signature: enough for LaunchServices to route `akoder://`, but other machines still need one Gatekeeper confirmation (right-click → Open).

Configuration lives in [electron-builder.yml](electron-builder.yml), icons in [build](build). Distribution is a DMG **without App Sandbox** — `/usr/bin/sandbox-exec` must be able to spawn child processes, so the shell tools need an app signed outside the store. A local Apple Development certificate is enough; notarization is only needed for downloads.

## Data

| What | Where |
| --- | --- |
| Providers (API keys encrypted by `safeStorage`), theme, fonts, profile, instruction labels | `<userData>/settings.json` |
| Instruction body | `<userData>/pi/AGENTS.md` |
| Session metadata (workspace, model, title) | `<userData>/tasks/<id>/task.json` |
| Session history | `<userData>/tasks/<id>/session/*.jsonl` |
| MCP servers | `<userData>/mcp.json` |

`<userData>` is `~/Library/Application Support/akoder` on macOS.

## Architecture

`src/main` embeds the Pi SDK and owns everything that touches disk or the network; `src/renderer` is a Vite + React app that talks to it only through the `WorkbenchApi` exposed by the preload script.

```
src/
├─ main/
│  ├─ index.ts           # window, IPC surface, theme, Vibe Island relay
│  ├─ tasks.ts           # sessions: prompts, approvals, events, history
│  ├─ providers.ts       # model catalog, client identity, API formats
│  ├─ file-tools.ts      # workspace-scoped read/write/edit/move/delete
│  ├─ command-tools.ts   # Seatbelt sandbox for bash and git
│  ├─ turn-changes.ts    # per-turn diff collection
│  ├─ agent-prompt.ts    # AGENTS.md read/write
│  ├─ mcp.ts             # mcp.json: parse, paste-merge, per-session config
│  ├─ shell-path.ts      # login-shell PATH, so a packaged app can spawn CLIs
│  └─ vibe-island.ts     # notch bridge
├─ preload/index.ts      # WorkbenchApi bridge
├─ shared/               # types shared by both sides
└─ renderer/
   ├─ workbench/         # sidebar, conversation, composer, tabbed panel
   ├─ settings/          # providers, instructions, MCP, skills, appearance, profile
   └─ components/        # buttons, dialogs, theme, copy
```

## Notes

- macOS only: `bash` and `git` rely on the macOS Seatbelt sandbox, so the app is packaged and supported for macOS alone.
- The sandbox is read-only for the project, so `git commit` from the agent fails by design — commit in your editor or terminal.
- `~/.agents/skills` is the only skill source; workspace `.pi/skills` and packages are not scanned.
- `mcp.json` is the only MCP config — a project's `.pi/mcp.json` is never read, and pasting never replaces a name that already exists.
- PATH is read once from a login shell, so commands installed with nvm, fnm or Homebrew resolve even when the app is launched from Finder.
- The terminal rides on `node-pty`, a native module. `npm run dist` rebuilds it for Electron on its own; if `npm run dev` cannot open a shell, run `npx @electron/rebuild -f -w node-pty` once.
- Progress and open work: [TODO.md](TODO.md).
