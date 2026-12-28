# RTK Manager (`rtk-panel`)

原生 Orca 插件，用于在 Orca 中直观控制各编码 Agent 的 RTK 开关，并实时查看 Token 节省统计、每日/每周趋势、命令排行与最近拦截记录。

## 功能概览

- **右侧边栏面板（`src/panel.tsx`）**：
  - **Antigravity 主开关**：直接读写 `~/.gemini/config/plugins/rtk/hooks.json` 的 `rtk-rewrite.enabled` 实现无损秒切；未安装时自动执行 `rtk init -g --agent antigravity --auto-patch` 并加固绝对路径。
  - **多 Agent 集成管理**：检测本机 Claude Code、Cursor、OpenCode、Gemini CLI、Codex 状态，支持一键安装/卸载。
  - **Token 节省用量看板**：自动解析 `rtk` 路径（优先 `/opt/homebrew/bin/rtk`、`/usr/local/bin/rtk`，再查 `PATH`），调用 `rtk gain --format json --all --history` 展示累计节省 Token、平均压缩率、已优化命令数、原始/压缩后对比，以及每日、每周、命令排行与最近拦截记录；支持手动刷新与带二次确认的统计重置（`rtk gain --reset --yes`）。
- **底部状态栏**：常驻显示 `RTK ON · 省 12.4K (76%)` / `RTK OFF` / `RTK 未安装`，支持自定义后台自动刷新周期（`refreshIntervalSeconds`，默认 30 秒）。
- **命令面板指令**：
  - `RTK: 切换 Antigravity RTK 开关`
  - `RTK: 刷新 RTK 用量统计`
  - `RTK: 打开 RTK Manager 面板`

## 开发与检查

```sh
orca plugin types . --json
orca plugin validate . --json
orca plugin test . --json
orca plugin check . --json
orca plugin inspect . --json
```
