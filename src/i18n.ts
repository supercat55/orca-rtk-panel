import type { AgentDetailCode } from './protocol.ts'

export type LanguageSetting = 'auto' | 'zh' | 'en'
export type ResolvedLanguage = 'zh' | 'en'

export function normalizeLanguageSetting(value: unknown): LanguageSetting {
  if (value === 'zh' || value === 'en' || value === 'auto') {
    return value
  }
  return 'auto'
}

export function resolveLanguage(
  setting: unknown,
  locale?: string | null
): ResolvedLanguage {
  const normalizedSetting = normalizeLanguageSetting(setting)
  if (normalizedSetting === 'zh') return 'zh'
  if (normalizedSetting === 'en') return 'en'

  if (typeof locale === 'string') {
    const trimmed = locale.trim().toLowerCase()
    if (/^zh(?=$|[-_.@])/.test(trimmed)) {
      return 'zh'
    }
  }
  return 'en'
}

export function detectSystemLocale(
  env: Record<string, string | undefined> = typeof process !== 'undefined' ? process.env : {}
): string {
  const envLocale = (env.LC_ALL || env.LC_MESSAGES || env.LANG || '').trim()
  if (envLocale && !/^(c|posix)(\.|$)/i.test(envLocale)) {
    return envLocale
  }
  try {
    const intlLocale = Intl.DateTimeFormat().resolvedOptions().locale
    if (intlLocale) return intlLocale
  } catch {
    // ignore Intl fallback errors
  }
  return 'en-US'
}

export type Messages = {
  // Header & status badges
  loading: string
  statusNotInstalled: string
  statusEnabled: string
  statusDisabled: string
  agentStatusEnabled: string
  agentStatusNotInstalled: string
  loadingStateLabel: string
  loadingAgentsLabel: string
  refreshLabel: string
  refreshTooltip: string
  refreshIntervalText: (seconds: number) => string
  updatedAtPrefix: string

  // Callouts
  errorTitle: string
  loadStateFailed: (detail: string) => string
  noticeTitle: string
  dismiss: string
  rtkMissingTitle: string
  rtkMissingBody: string
  rtkMissingHint: string

  // Controls card
  controlsTitle: string
  controlsDescription: string
  antigravitySwitchLabel: string
  antigravityInstalledDesc: string
  antigravityUninstalledDesc: string
  otherAgentsTitle: (enabled: number, total: number) => string
  otherAgentsDescription: string
  otherAgentsListLabel: string
  agentActionTooltip: (agentName: string, enabled: boolean) => string
  agentWorking: string
  agentUninstall: string
  agentInstall: string
  agentDetails: Record<AgentDetailCode, string>

  // Dashboard card
  dashboardTitle: string
  dashboardDescription: string
  statsUnavailableTitle: string
  kpiSavedLabel: string
  kpiAvgSavingsLabel: string
  kpiCommandsLabel: string
  kpiCommandsValue: (count: number) => string
  kpiAvgTimeSub: (ms: number) => string
  kpiRawCompressedLabel: string

  // Empty states
  emptyMissingTitle: string
  emptyMissingDescription: string
  emptyStatsTitle: string
  emptyStatsDescription: string

  // Tabs & tables
  statsTabsLabel: string
  tabDaily: string
  tabWeekly: string
  tabRanking: string
  tabRecent: string
  tableDailyLabel: string
  tableWeeklyLabel: string
  tableRankingLabel: string
  tableRecentLabel: string
  emptyDailyText: string
  emptyWeeklyText: string
  emptyRankingText: string
  emptyRecentText: string
  colDate: string
  colWeek: string
  colCommand: string
  colRuns: string
  colTokens: string
  colSaved: string
  colRatio: string
  colTime: string

  // Footer actions & reset confirmation
  confirmResetTitle: string
  confirmResetBody: string
  confirmResetAction: string
  resettingAction: string
  cancel: string
  manualRefresh: string
  refreshing: string
  resetStats: string

  // Status bar
  statusBarMissingText: string
  statusBarMissingTooltip: string
  statusBarOffText: string
  statusBarOffTooltip: (extraSaved: string, agentSummary: string) => string
  statusBarOffExtra: (saved: string, pct: string) => string
  statusBarOnEmptyText: string
  statusBarOnEmptyTooltip: (agentSummary: string) => string
  statusBarOnText: (saved: string, pct: string) => string
  statusBarOnTooltip: (
    saved: string,
    avgPct: string,
    totalCommands: number,
    agentSummary: string
  ) => string
  statusBarAgentsEnabled: (agents: string[]) => string
  statusBarAgentsNone: string

  // Worker action & error messages
  antigravityRemainsDisabled: string
  antigravityMissingRtkError: string
  antigravityInitFailed: (detail: string) => string
  antigravityInstalledAndEnabled: string
  antigravityEnabled: string
  antigravityDisabled: string
  managedAgentMissingRtkError: string
  managedAgentActionFailed: (name: string, enabled: boolean, detail: string) => string
  managedAgentActionSuccess: (name: string, enabled: boolean) => string
  resetMissingRtkError: string
  resetFailed: (detail: string) => string
  resetSuccess: string
  refreshNotice: string
  exitCodeDetail: (code: number) => string
  statsErrorRtkMissing: string
  statsErrorGainFailed: (detail: string) => string
  statsErrorParseFailed: (detail: string) => string
}

const ZH_MESSAGES: Messages = {
  loading: '加载中',
  statusNotInstalled: '未安装',
  statusEnabled: '已开启',
  statusDisabled: '已关闭',
  agentStatusEnabled: '已启用',
  agentStatusNotInstalled: '未安装',
  loadingStateLabel: '正在读取 RTK 状态与用量统计',
  loadingAgentsLabel: '正在加载 Agent 列表',
  refreshLabel: '手动刷新',
  refreshTooltip: '立即刷新 RTK 状态与统计',
  refreshIntervalText: (seconds) => `刷新周期 ${seconds}s`,
  updatedAtPrefix: '更新于 ',

  errorTitle: '操作失败',
  loadStateFailed: (detail) => `加载状态失败：${detail}`,
  noticeTitle: '状态提示',
  dismiss: '知道了',
  rtkMissingTitle: '未检测到 RTK',
  rtkMissingBody: '未在 /opt/homebrew/bin/rtk、/usr/local/bin/rtk 或 PATH 中找到 rtk 可执行文件。',
  rtkMissingHint: '请先安装 rtk（如 brew install rtk），完成后点击右上角刷新按钮。',

  controlsTitle: 'RTK 开关控制',
  controlsDescription: '管理各编码 Agent 的命令拦截与压缩插件',
  antigravitySwitchLabel: 'Antigravity（主开关）',
  antigravityInstalledDesc: '直接读写 hooks.json 无损秒切 · 切换后新会话或重开会话生效',
  antigravityUninstalledDesc: '首次开启将自动初始化插件并加固绝对路径 · 新会话生效',
  otherAgentsTitle: (enabled, total) => `其他 Agent（${enabled}/${total} 已启用）`,
  otherAgentsDescription: 'Claude Code、Cursor、OpenCode、Gemini CLI、Codex',
  otherAgentsListLabel: '其他 Agent RTK 状态',
  agentActionTooltip: (agentName, enabled) => `为 ${agentName} ${enabled ? '卸载' : '安装'} RTK`,
  agentWorking: '处理中…',
  agentUninstall: '卸载',
  agentInstall: '安装',
  agentDetails: {
    'antigravity.missing': '未检测到 hooks.json',
    'antigravity.enabled': 'hooks.json 已开启',
    'antigravity.disabled': 'hooks.json 已暂停',
    'claude.configured': '已配置 PreToolUse Hook',
    'cursor.configured': '已注册 hooks.json',
    'opencode.configured': '已安装 rtk.ts 插件',
    'gemini.configured': '已配置 BeforeTool Hook',
    'codex.configured': '已注册 PreToolUse Hook',
    not_configured: '未配置'
  },

  dashboardTitle: 'Token 节省用量看板',
  dashboardDescription: '实时统计 RTK 拦截压缩后的 Token 节省收益',
  statsUnavailableTitle: '统计暂不可用',
  kpiSavedLabel: '累计节省 Token',
  kpiAvgSavingsLabel: '平均压缩率',
  kpiCommandsLabel: '已优化命令',
  kpiCommandsValue: (count) => `${count} 次`,
  kpiAvgTimeSub: (ms) => `平均耗时 ${ms}ms`,
  kpiRawCompressedLabel: '原始 / 压缩后',

  emptyMissingTitle: '尚未安装 RTK',
  emptyMissingDescription: '安装并启用 RTK 后，此处将实时展示每日/每周节省趋势与命令排行。',
  emptyStatsTitle: '暂无 Token 节省统计',
  emptyStatsDescription: '启用 RTK 并在新会话中执行终端命令后，统计数据将自动汇集于此。',

  statsTabsLabel: '统计明细视图',
  tabDaily: '每日',
  tabWeekly: '每周',
  tabRanking: '命令排行',
  tabRecent: '最近拦截',
  tableDailyLabel: '每日节省统计',
  tableWeeklyLabel: '每周节省统计',
  tableRankingLabel: '按命令分组节省排行',
  tableRecentLabel: '最近拦截命令记录',
  emptyDailyText: '暂无每日数据',
  emptyWeeklyText: '暂无每周数据',
  emptyRankingText: '暂无命令排行',
  emptyRecentText: '暂无拦截记录',
  colDate: '日期',
  colWeek: '周期',
  colCommand: '命令',
  colRuns: '次数',
  colTokens: '原→压',
  colSaved: '节省',
  colRatio: '压缩率',
  colTime: '时间',

  confirmResetTitle: '确认重置全部统计？',
  confirmResetBody: '此操作将调用 rtk gain --reset --yes 清空所有历史节省数据，且不可撤销。',
  confirmResetAction: '确认重置',
  resettingAction: '重置中…',
  cancel: '取消',
  manualRefresh: '手动刷新',
  refreshing: '刷新中…',
  resetStats: '重置统计',

  statusBarMissingText: 'RTK 未安装',
  statusBarMissingTooltip: '未检测到 rtk 可执行文件，点击打开 RTK Manager 面板查看详情',
  statusBarOffText: 'RTK OFF',
  statusBarOffTooltip: (extraSaved, agentSummary) =>
    `Antigravity RTK 已关闭${extraSaved} · ${agentSummary}`,
  statusBarOffExtra: (saved, pct) => ` | 累计省 ${saved} (${pct})`,
  statusBarOnEmptyText: 'RTK ON · 0 条记录',
  statusBarOnEmptyTooltip: (agentSummary) => `Antigravity RTK 运行中（暂无命令统计） · ${agentSummary}`,
  statusBarOnText: (saved, pct) => `RTK ON · 省 ${saved} (${pct})`,
  statusBarOnTooltip: (saved, avgPct, totalCommands, agentSummary) =>
    `Antigravity RTK 运行中 · 累计节省 ${saved} Token（压缩率 ${avgPct}，${totalCommands} 次命令） · ${agentSummary}`,
  statusBarAgentsEnabled: (agents) => `已启用：${agents.join('、')}`,
  statusBarAgentsNone: '当前无已启用 Agent',

  antigravityRemainsDisabled: 'Antigravity RTK 尚未安装，已保持关闭状态。',
  antigravityMissingRtkError: '未找到 rtk 可执行文件，请先安装 rtk 后再开启 Antigravity 插件。',
  antigravityInitFailed: (detail) => `初始化 Antigravity RTK 失败：${detail}`,
  antigravityInstalledAndEnabled:
    '已安装并开启 Antigravity RTK（已加固绝对路径），新会话或重开会话生效。',
  antigravityEnabled: 'Antigravity RTK 已开启，新会话或重开会话生效。',
  antigravityDisabled: 'Antigravity RTK 已关闭，新会话或重开会话生效。',
  managedAgentMissingRtkError: '未找到 rtk 可执行文件，无法切换 Agent 配置。',
  managedAgentActionFailed: (name, enabled, detail) =>
    `${name} ${enabled ? '安装' : '卸载'}失败：${detail}`,
  managedAgentActionSuccess: (name, enabled) =>
    enabled ? `已为 ${name} 安装并启用 RTK，新会话生效。` : `已为 ${name} 卸载 RTK 配置。`,
  resetMissingRtkError: '未找到 rtk 可执行文件，无法重置统计数据。',
  resetFailed: (detail) => `重置统计失败：${detail}`,
  resetSuccess: '已清空 RTK Token 节省统计数据。',
  refreshNotice: '已刷新 RTK 用量统计',
  exitCodeDetail: (code) => `退出码 ${code}`,
  statsErrorRtkMissing:
    '未检测到 rtk 可执行文件（已检查 /opt/homebrew/bin/rtk、/usr/local/bin/rtk 与 PATH）',
  statsErrorGainFailed: (detail) => `读取统计失败：${detail}`,
  statsErrorParseFailed: (detail) => `解析统计数据失败：${detail}`
}

const EN_MESSAGES: Messages = {
  loading: 'Loading',
  statusNotInstalled: 'Not Installed',
  statusEnabled: 'Enabled',
  statusDisabled: 'Disabled',
  agentStatusEnabled: 'Enabled',
  agentStatusNotInstalled: 'Not Installed',
  loadingStateLabel: 'Loading RTK status and token savings',
  loadingAgentsLabel: 'Loading coding agents',
  refreshLabel: 'Refresh',
  refreshTooltip: 'Refresh RTK status and token savings',
  refreshIntervalText: (seconds) => `Refresh every ${seconds}s`,
  updatedAtPrefix: 'Updated ',

  errorTitle: 'Action Failed',
  loadStateFailed: (detail) => `Failed to load status: ${detail}`,
  noticeTitle: 'Status Update',
  dismiss: 'Dismiss',
  rtkMissingTitle: 'RTK Not Detected',
  rtkMissingBody:
    'Could not find the rtk binary in /opt/homebrew/bin/rtk, /usr/local/bin/rtk, or PATH.',
  rtkMissingHint: 'Install rtk first (e.g. brew install rtk), then click the refresh button above.',

  controlsTitle: 'RTK Controls',
  controlsDescription: 'Manage RTK command compression across coding agents',
  antigravitySwitchLabel: 'Antigravity (Primary)',
  antigravityInstalledDesc: 'Lossless toggle via hooks.json · Takes effect in new or reopened sessions',
  antigravityUninstalledDesc:
    'First enable auto-initializes with an absolute binary path · Takes effect in new sessions',
  otherAgentsTitle: (enabled, total) => `Other Agents (${enabled}/${total} enabled)`,
  otherAgentsDescription: 'Claude Code, Cursor, OpenCode, Gemini CLI, Codex',
  otherAgentsListLabel: 'Other Agents RTK Status',
  agentActionTooltip: (agentName, enabled) =>
    `${enabled ? 'Uninstall' : 'Install'} RTK for ${agentName}`,
  agentWorking: 'Working…',
  agentUninstall: 'Uninstall',
  agentInstall: 'Install',
  agentDetails: {
    'antigravity.missing': 'hooks.json not found',
    'antigravity.enabled': 'Enabled in hooks.json',
    'antigravity.disabled': 'Paused in hooks.json',
    'claude.configured': 'PreToolUse hook configured',
    'cursor.configured': 'Registered in hooks.json',
    'opencode.configured': 'rtk.ts plugin installed',
    'gemini.configured': 'BeforeTool hook configured',
    'codex.configured': 'PreToolUse hook registered',
    not_configured: 'Not configured'
  },

  dashboardTitle: 'Token Savings',
  dashboardDescription: 'Live token compression telemetry from RTK',
  statsUnavailableTitle: 'Stats Unavailable',
  kpiSavedLabel: 'Tokens Saved',
  kpiAvgSavingsLabel: 'Avg Savings',
  kpiCommandsLabel: 'Commands',
  kpiCommandsValue: (count) => `${count}`,
  kpiAvgTimeSub: (ms) => `Avg ${ms}ms`,
  kpiRawCompressedLabel: 'Raw / Compressed',

  emptyMissingTitle: 'RTK Not Installed',
  emptyMissingDescription:
    'Install and enable RTK to track daily/weekly savings trends and top commands here.',
  emptyStatsTitle: 'No Token Savings Yet',
  emptyStatsDescription:
    'Enable RTK and run terminal commands in a new session to start collecting stats.',

  statsTabsLabel: 'Statistics Breakdown',
  tabDaily: 'Daily',
  tabWeekly: 'Weekly',
  tabRanking: 'Top Commands',
  tabRecent: 'Recent',
  tableDailyLabel: 'Daily Savings',
  tableWeeklyLabel: 'Weekly Savings',
  tableRankingLabel: 'Top Commands by Savings',
  tableRecentLabel: 'Recent Intercepted Commands',
  emptyDailyText: 'No daily data yet',
  emptyWeeklyText: 'No weekly data yet',
  emptyRankingText: 'No command rankings yet',
  emptyRecentText: 'No recent commands yet',
  colDate: 'Date',
  colWeek: 'Week',
  colCommand: 'Command',
  colRuns: 'Runs',
  colTokens: 'Raw→Out',
  colSaved: 'Saved',
  colRatio: 'Ratio',
  colTime: 'Time',

  confirmResetTitle: 'Reset all statistics?',
  confirmResetBody:
    'This runs rtk gain --reset --yes to permanently clear all historical savings data.',
  confirmResetAction: 'Confirm Reset',
  resettingAction: 'Resetting…',
  cancel: 'Cancel',
  manualRefresh: 'Refresh',
  refreshing: 'Refreshing…',
  resetStats: 'Reset Stats',

  statusBarMissingText: 'RTK Missing',
  statusBarMissingTooltip: 'rtk binary not found. Click to open RTK Manager for details.',
  statusBarOffText: 'RTK OFF',
  statusBarOffTooltip: (extraSaved, agentSummary) =>
    `Antigravity RTK is off${extraSaved} · ${agentSummary}`,
  statusBarOffExtra: (saved, pct) => ` | ${saved} saved (${pct})`,
  statusBarOnEmptyText: 'RTK ON · 0 cmds',
  statusBarOnEmptyTooltip: (agentSummary) =>
    `Antigravity RTK active (no commands recorded yet) · ${agentSummary}`,
  statusBarOnText: (saved, pct) => `RTK ON · ${saved} saved (${pct})`,
  statusBarOnTooltip: (saved, avgPct, totalCommands, agentSummary) =>
    `Antigravity RTK active · ${saved} tokens saved (${avgPct} avg across ${totalCommands} commands) · ${agentSummary}`,
  statusBarAgentsEnabled: (agents) => `Enabled: ${agents.join(', ')}`,
  statusBarAgentsNone: 'No agents enabled',

  antigravityRemainsDisabled: 'Antigravity RTK is not installed and remains disabled.',
  antigravityMissingRtkError:
    'rtk binary not found. Install rtk before enabling the Antigravity plugin.',
  antigravityInitFailed: (detail) => `Failed to initialize Antigravity RTK: ${detail}`,
  antigravityInstalledAndEnabled:
    'Installed and enabled Antigravity RTK (absolute binary path hardened). Takes effect in new or reopened sessions.',
  antigravityEnabled: 'Antigravity RTK enabled. Takes effect in new or reopened sessions.',
  antigravityDisabled: 'Antigravity RTK disabled. Takes effect in new or reopened sessions.',
  managedAgentMissingRtkError: 'rtk binary not found. Cannot update agent configuration.',
  managedAgentActionFailed: (name, enabled, detail) =>
    `Failed to ${enabled ? 'install' : 'uninstall'} RTK for ${name}: ${detail}`,
  managedAgentActionSuccess: (name, enabled) =>
    enabled
      ? `Installed and enabled RTK for ${name}. Takes effect in new sessions.`
      : `Uninstalled RTK for ${name}.`,
  resetMissingRtkError: 'rtk binary not found. Cannot reset statistics.',
  resetFailed: (detail) => `Failed to reset statistics: ${detail}`,
  resetSuccess: 'Cleared all RTK token savings statistics.',
  refreshNotice: 'Refreshed RTK token savings',
  exitCodeDetail: (code) => `exit code ${code}`,
  statsErrorRtkMissing:
    'rtk binary not found (checked /opt/homebrew/bin/rtk, /usr/local/bin/rtk, and PATH)',
  statsErrorGainFailed: (detail) => `Failed to read statistics: ${detail}`,
  statsErrorParseFailed: (detail) => `Failed to parse statistics: ${detail}`
}

export function getMessages(lang: ResolvedLanguage): Messages {
  return lang === 'zh' ? ZH_MESSAGES : EN_MESSAGES
}

export function formatAgentDetail(code: AgentDetailCode, lang: ResolvedLanguage): string {
  return getMessages(lang).agentDetails[code]
}
