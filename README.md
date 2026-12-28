<p align="center">
  <img src="assets/cover.png" alt="RTK Manager for Orca" width="100%" />
</p>

<h1 align="center">RTK Manager</h1>

<p align="center">
  <strong>Token Savings Dashboard &amp; Multi-Agent RTK Switch for Orca</strong><br />
  原生 Orca 插件：直观管理多编码 Agent 的 RTK 开关状态，实时查看 Token 节省统计、命令排行与最近拦截记录。
</p>

<p align="center">
  <a href="#english">English</a> · <a href="#中文说明">中文说明</a> · <a href="https://github.com/supercat55/orca-rtk-panel">GitHub</a> · <a href="https://orca.dev/plugins/supercat55/orca-rtk-panel">Orca Plugin Status</a> · <a href="LICENSE">MIT License</a>
</p>

---

<a id="english"></a>

## English

**RTK Manager** (`rtk-panel`) is a native [Orca](https://www.onorca.dev) plugin that gives you one-click control over [RTK](https://github.com/rtk-ai/rtk) (Rust Token Killer) command-output compression across your coding agents, alongside a live token-savings dashboard and status bar telemetry.

### Core Features

- **Lossless Antigravity Main Toggle**: Reads and updates `rtk-rewrite.enabled` directly inside `~/.gemini/config/plugins/rtk/hooks.json` for instant, non-destructive toggling. If not yet installed, automatically initializes with `rtk init -g --agent antigravity --auto-patch` and hardens the hook to use an absolute `rtk` binary path.
- **Multi-Agent Integration Control**: Detects and manages RTK hooks for **Claude Code**, **Cursor**, **OpenCode**, **Gemini CLI**, and **Codex** with one-click install/uninstall actions.
- **Real-Time Token Savings Dashboard**: Resolves `rtk` automatically (`/opt/homebrew/bin/rtk` → `/usr/local/bin/rtk` → `PATH`) and queries `rtk gain --format json --all --history` to display:
  - Total tokens saved, average compression ratio, optimized command count & average latency, and raw vs. compressed token totals.
  - Interactive breakdown tabs: **Daily**, **Weekly**, **Command Ranking**, and **Recent Interceptions**.
  - Manual refresh and two-step confirmed statistics reset (`rtk gain --reset --yes`).
- **Bilingual Adaptive UI (English & 简体中文)**: Automatically follows Orca's UI language (`env.locale`) and system locale across the sidebar panel, status bar, and notifications, with an optional `language` setting (`auto` / `zh` / `en`, default `auto`) in Orca Settings for manual override.
- **Live Status Bar Indicator**: Always-on status bar telemetry (`RTK ON · 12.4K saved (76%)` / `RTK OFF` / `RTK Missing`, or `RTK ON · 省 12.4K (76%)` / `RTK 未安装` in Chinese) with configurable background refresh interval (`refreshIntervalSeconds`, `10–300s`, default `30s`).
- **Command Palette Actions**:
  - `RTK: Toggle Antigravity` (`rtk.toggleAntigravity`)
  - `RTK: Refresh Token Savings` (`rtk.refresh`)
  - `RTK: Open RTK Manager` (`rtk.openPanel`)

### Screenshots

| Dark Theme | Light Theme |
| :---: | :---: |
| ![RTK Manager Dark Theme](assets/screenshots/panel-dark.png) | ![RTK Manager Light Theme](assets/screenshots/panel-light.png) |

### Prerequisites

Install the [`rtk`](https://github.com/rtk-ai/rtk) CLI on your machine first:

```sh
brew install rtk
```

Verify installation:

```sh
rtk --version
```

RTK Manager automatically checks `/opt/homebrew/bin/rtk`, `/usr/local/bin/rtk`, and your `PATH`.

### Installation & Approval

1. **From Orca Community Plugins**: Open **Settings → Plugins** in Orca, search for **RTK Manager** (`supercat55.rtk-panel`), and click **Install**.
   - Check indexing status: [https://orca.dev/plugins/supercat55/orca-rtk-panel](https://orca.dev/plugins/supercat55/orca-rtk-panel)
2. **Via Orca CLI**:
   ```sh
   # Install directly from GitHub
   orca plugin install https://github.com/supercat55/orca-rtk-panel

   # Or install by plugin ID once indexed in Orca Community Plugins
   orca plugin install supercat55.rtk-panel
   ```
   Or from a local clone:
   ```sh
   orca plugin install /path/to/rtk-panel --json
   ```
3. **Consent & Approval**: Because RTK Manager runs a local worker process to invoke `rtk` and update local agent hook configs, Orca will present a transparent approval prompt showing the exact execution level and 3 capabilities before activation. Review and approve to enable the plugin.

### Permissions & Transparency

RTK Manager follows the principle of least privilege:

| Declaration | Why It Is Needed |
| --- | --- |
| `execution: "trusted-worker"` | Runs a local Node.js plugin worker to execute the local `rtk` binary (`rtk --version`, `rtk gain`, `rtk init`) and perform lossless JSON edits to `~/.gemini/config/plugins/rtk/hooks.json` and agent hook files. |
| `storage:own` | Persists the plugin's own cached snapshot, last observed Orca locale, and lightweight state inside its isolated plugin storage directory. |
| `settings:own` | Reads the user's `language` (`auto` / `zh` / `en`) and `refreshIntervalSeconds` preferences configured in Orca Settings. |
| `notifications:show` | Displays clear desktop notifications labeled with `RTK Manager` when toggles, installs, or resets complete (or fail). |

- **No remote network calls**: All telemetry and hook changes happen 100% locally on your machine.
- **No workspace file mutations**: Does not request `workspace:read`, `workspace:write`, `terminal:send`, or `secrets:own`.

### Development & Verification

```sh
# Regenerate Orca plugin TypeScript definitions
orca plugin types . --json

# Validate manifest, assets, dimensions, and host API usage
orca plugin validate . --json

# Run unit and component tests
orca plugin test . --json

# Render panel check scenarios against Orca's stand-in host
orca plugin check . --json

# Inspect declared contributions, grants, and content hash
orca plugin inspect . --json

# Watch and live-reload during development
orca plugin dev watch . --check --json
```

### Publishing to Orca Community Plugins

Repository: [https://github.com/supercat55/orca-rtk-panel](https://github.com/supercat55/orca-rtk-panel)

1. Push the committed `main` branch to `https://github.com/supercat55/orca-rtk-panel` (the GitHub owner `supercat55` becomes the publisher, giving the plugin ID `supercat55.rtk-panel`).
2. Tag the release commit matching `version` in `orca-plugin.json` and push the tag:
   ```sh
   git tag -f v0.1.0
   git push -u origin main
   git push origin v0.1.0
   ```
3. Add the `orca-plugin` repository topic:
   ```sh
   gh repo edit supercat55/orca-rtk-panel --add-topic orca-plugin
   ```
4. Check the indexing status at [https://orca.dev/plugins/supercat55/orca-rtk-panel](https://orca.dev/plugins/supercat55/orca-rtk-panel).
5. If submitting to a catalog (`orca-catalog.json`), generate the exact release block from `HEAD`:
   ```sh
   orca plugin release-entry . --json
   ```

---

<a id="中文说明"></a>

## 中文说明

**RTK Manager**（`rtk-panel`）是一款原生 [Orca](https://www.onorca.dev) 插件，帮助你在 Orca 中一键掌控各编码 Agent 的 [RTK](https://github.com/rtk-ai/rtk) 命令输出压缩开关，并实时查看 Token 节省统计、每日/每周趋势、命令排行与最近拦截记录。

### 核心功能

- **Antigravity 无损主开关**：直接读写 `~/.gemini/config/plugins/rtk/hooks.json` 中的 `rtk-rewrite.enabled` 字段实现秒切；若本机尚未初始化，首次开启会自动执行 `rtk init -g --agent antigravity --auto-patch` 并加固绝对路径。
- **多 Agent 统一管理**：自动检测并支持一键安装/卸载 **Claude Code**、**Cursor**、**OpenCode**、**Gemini CLI**、**Codex** 的 RTK 集成。
- **Token 节省用量看板**：自动探测 `rtk` 可执行文件路径（按 `/opt/homebrew/bin/rtk` → `/usr/local/bin/rtk` → `PATH` 顺序），调用 `rtk gain --format json --all --history` 实时呈现：
  - 累计节省 Token、平均压缩率、已优化命令次数与平均耗时、原始/压缩后 Token 对比。
  - 支持 **每日**、**每周**、**命令排行**、**最近拦截** 四个明细视图。
  - 支持手动刷新与带二次确认的统计重置（`rtk gain --reset --yes`）。
- **中英文自适应（i18n）**：面板、底部状态栏与桌面通知自动跟随 Orca 界面语言（`env.locale`）与系统语言切换，也可在 Orca 插件设置中通过 `language`（`auto` / `zh` / `en`，默认 `auto`）手动固定中文或英文。
- **底部状态栏常驻监控**：实时显示 `RTK ON · 省 12.4K (76%)` / `RTK OFF` / `RTK 未安装`（英文模式下为 `RTK ON · 12.4K saved (76%)` / `RTK Missing`），支持在设置中自定义后台刷新周期（`refreshIntervalSeconds`，10–300 秒，默认 30 秒）。
- **命令面板快捷操作**：
  - `RTK: Toggle Antigravity`（`rtk.toggleAntigravity`）
  - `RTK: Refresh Token Savings`（`rtk.refresh`）
  - `RTK: Open RTK Manager`（`rtk.openPanel`）

### 前置要求

使用前请确保本机已安装 `rtk` 命令行工具：

```sh
brew install rtk
rtk --version
```

### 安装与授权说明

1. **通过 Orca 社区插件市场**：打开 Orca **设置 → 插件（Plugins）**，搜索 **RTK Manager**（`supercat55.rtk-panel`）并安装。
   - 收录状态查看：[https://orca.dev/plugins/supercat55/orca-rtk-panel](https://orca.dev/plugins/supercat55/orca-rtk-panel)
2. **通过命令行安装**：
   ```sh
   # 从 GitHub 仓库直接安装
   orca plugin install https://github.com/supercat55/orca-rtk-panel

   # 或在社区市场收录后通过插件标识安装
   orca plugin install supercat55.rtk-panel

   # 或从本地目录安装
   orca plugin install /path/to/rtk-panel --json
   ```
3. **首次授权确认**：由于插件需要在本地调用 `rtk` CLI 并读写各 Agent 的 Hook 配置，首次启用时 Orca 会展示完整的执行级别与权限清单，确认授权后即可使用。

### 权限透明说明

本插件严格遵循最小权限原则，仅申请以下执行级别与 3 项最小能力：

| 声明项 | 用途说明 |
| --- | --- |
| `execution: "trusted-worker"` | 在独立 Node.js 插件进程中调用本机 `rtk` 命令（查询版本、统计与初始化）并读写本机 Agent 的 RTK Hook 配置文件。 |
| `storage:own` | 仅在插件专属存储目录中保存自身的状态缓存与最近一次界面语言记录。 |
| `settings:own` | 读取用户在 Orca 设置中配置的显示语言（`language`）与自动刷新间隔（`refreshIntervalSeconds`）。 |
| `notifications:show` | 在开关切换、Agent 安装/卸载或重置统计完成后，发送带插件标识的桌面通知提示。 |

- **纯本地运行，零外部网络请求**。
- **不申请**工作区读写（`workspace:*`）、终端注入（`terminal:*`）或凭据读取（`secrets:own`）权限。

### 开发与校验命令

```sh
orca plugin types . --json
orca plugin validate . --json
orca plugin test . --json
orca plugin check . --json
orca plugin inspect . --json
orca plugin release-entry . --json
```

### 上架 Community Plugins 推送与打 Tag 步骤

仓库地址：[https://github.com/supercat55/orca-rtk-panel](https://github.com/supercat55/orca-rtk-panel)

完成 `orca plugin validate . --json` 全部校验后，按以下步骤发布：

1. 将 `main` 分支推送至 `https://github.com/supercat55/orca-rtk-panel`（仓库所有者 `supercat55` 即为插件 Publisher，完整插件标识为 `supercat55.rtk-panel`）。
2. 为当前版本打上与 `orca-plugin.json` 中 `version` 一致的 Tag 并推送：
   ```sh
   git tag -f v0.1.0
   git push -u origin main
   git push origin v0.1.0
   ```
3. 为仓库添加 `orca-plugin` 主题标签（Topic）：
   ```sh
   gh repo edit supercat55/orca-rtk-panel --add-topic orca-plugin
   ```
4. 访问 [https://orca.dev/plugins/supercat55/orca-rtk-panel](https://orca.dev/plugins/supercat55/orca-rtk-panel) 查看收录与上架状态；若向插件目录（`orca-catalog.json`）提交条目，可运行 `orca plugin release-entry . --json` 生成精确的 Release 条目。

## License

[MIT](LICENSE) © 2026 zhangaolin
