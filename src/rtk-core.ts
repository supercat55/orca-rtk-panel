import { execFile } from 'node:child_process'
import { access, constants as fsConstants, mkdir, readFile, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { promisify } from 'node:util'
import type {
  AgentId,
  AgentStatus,
  CommandHistoryItem,
  CommandRankingItem,
  DailyStat,
  GainStats,
  GainSummary,
  ManagedAgentId,
  RtkSnapshot,
  WeeklyStat
} from './protocol.ts'

import { formatPercent, formatTokens } from './format.ts'
import { detectSystemLocale, getMessages, type ResolvedLanguage } from './i18n.ts'

export { formatPercent, formatTokens }

const execFileAsync = promisify(execFile)

export const STATUS_BAR_ID = 'rtk-status'
export const DEFAULT_REFRESH_SECONDS = 30
export const MIN_REFRESH_SECONDS = 10
export const MAX_REFRESH_SECONDS = 300

export type ExecResult = {
  stdout: string
  stderr: string
  exitCode: number
}

export type RtkRuntime = {
  homeDir: () => string
  envPath: () => string
  now: () => number
  systemLocale?: () => string
  isExecutable: (filePath: string) => Promise<boolean>
  fileExists: (filePath: string) => Promise<boolean>
  readTextFile: (filePath: string) => Promise<string | null>
  writeTextFile: (filePath: string, content: string) => Promise<void>
  exec: (binary: string, args: readonly string[], timeoutMs?: number) => Promise<ExecResult>
}

export function createNodeRuntime(): RtkRuntime {
  return {
    homeDir: () => os.homedir(),
    envPath: () => process.env.PATH ?? '',
    now: () => Date.now(),
    systemLocale: () => detectSystemLocale(),
    async isExecutable(filePath: string): Promise<boolean> {
      try {
        await access(filePath, fsConstants.X_OK)
        return true
      } catch {
        return false
      }
    },
    async fileExists(filePath: string): Promise<boolean> {
      try {
        await access(filePath, fsConstants.F_OK)
        return true
      } catch {
        return false
      }
    },
    async readTextFile(filePath: string): Promise<string | null> {
      try {
        return await readFile(filePath, 'utf8')
      } catch {
        return null
      }
    },
    async writeTextFile(filePath: string, content: string): Promise<void> {
      await mkdir(path.dirname(filePath), { recursive: true })
      await writeFile(filePath, content, 'utf8')
    },
    async exec(binary: string, args: readonly string[], timeoutMs = 15_000): Promise<ExecResult> {
      try {
        const { stdout, stderr } = await execFileAsync(binary, [...args], {
          timeout: timeoutMs,
          maxBuffer: 4 * 1024 * 1024,
          encoding: 'utf8'
        })
        return { stdout: stdout ?? '', stderr: stderr ?? '', exitCode: 0 }
      } catch (err: unknown) {
        const e = err as {
          stdout?: string
          stderr?: string
          code?: number | string
          message?: string
        }
        return {
          stdout: typeof e.stdout === 'string' ? e.stdout : '',
          stderr: typeof e.stderr === 'string' ? e.stderr : e.message ?? 'Command execution failed',
          exitCode: typeof e.code === 'number' ? e.code : 1
        }
      }
    }
  }
}

export function clampRefreshInterval(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return DEFAULT_REFRESH_SECONDS
  return Math.max(MIN_REFRESH_SECONDS, Math.min(MAX_REFRESH_SECONDS, Math.round(value)))
}

export async function resolveRtkBinary(runtime: RtkRuntime): Promise<string | null> {
  const preferred = ['/opt/homebrew/bin/rtk', '/usr/local/bin/rtk']
  for (const candidate of preferred) {
    if (await runtime.isExecutable(candidate)) return candidate
  }
  const seen = new Set(preferred)
  const pathDirs = runtime
    .envPath()
    .split(path.delimiter)
    .map((dir) => dir.trim())
    .filter(Boolean)

  for (const dir of pathDirs) {
    const candidate = path.join(dir, 'rtk')
    if (seen.has(candidate)) continue
    seen.add(candidate)
    if (await runtime.isExecutable(candidate)) return candidate
  }
  return null
}

function asNumber(value: unknown, fallback = 0): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback
}

function asString(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value : fallback
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null
}

export function normalizeCommandGroup(rawCmd: string): string {
  const trimmed = rawCmd.trim()
  if (!trimmed) return 'unknown'
  if (trimmed.startsWith('rtk:passthrough ')) {
    const rest = trimmed.slice('rtk:passthrough '.length).trim().split(/\s+/)
    const key = rest[0] === 'git' && rest[1] ? `git ${rest[1]}` : rest[0] ?? 'passthrough'
    return `passthrough: ${key}`
  }
  const withoutPrefix = trimmed.startsWith('rtk ') ? trimmed.slice(4).trim() : trimmed
  const parts = withoutPrefix.split(/\s+/).filter(Boolean)
  if (parts.length === 0) return trimmed
  const first = parts[0]
  const second = parts[1]
  const twoWordTools = new Set([
    'git',
    'gh',
    'docker',
    'kubectl',
    'cargo',
    'npm',
    'pnpm',
    'yarn',
    'bun',
    'go',
    'python',
    'uv',
    'orca'
  ])
  if (twoWordTools.has(first) && second && !second.startsWith('-')) {
    return `${first} ${second}`
  }
  return first
}

export function parseRtkGainJson(rawJson: string): GainStats {
  const parsed: unknown = JSON.parse(rawJson)
  const root = asRecord(parsed)
  if (!root) {
    throw new Error('rtk gain returned non-object JSON')
  }

  const rawSummary = asRecord(root.summary) ?? {}
  const summary: GainSummary = {
    totalCommands: asNumber(rawSummary.total_commands),
    totalInput: asNumber(rawSummary.total_input),
    totalOutput: asNumber(rawSummary.total_output),
    totalSaved: asNumber(rawSummary.total_saved),
    avgSavingsPct: asNumber(rawSummary.avg_savings_pct),
    totalTimeMs: asNumber(rawSummary.total_time_ms),
    avgTimeMs: asNumber(rawSummary.avg_time_ms),
    oversizedExcluded: asNumber(rawSummary.oversized_excluded)
  }

  const daily: DailyStat[] = Array.isArray(root.daily)
    ? root.daily
        .map((item) => {
          const rec = asRecord(item)
          if (!rec) return null
          return {
            date: asString(rec.date),
            commands: asNumber(rec.commands),
            inputTokens: asNumber(rec.input_tokens),
            outputTokens: asNumber(rec.output_tokens),
            savedTokens: asNumber(rec.saved_tokens),
            savingsPct: asNumber(rec.savings_pct),
            totalTimeMs: asNumber(rec.total_time_ms),
            avgTimeMs: asNumber(rec.avg_time_ms)
          }
        })
        .filter((x): x is DailyStat => x !== null && x.date.length > 0)
        .sort((a, b) => b.date.localeCompare(a.date))
    : []

  const weekly: WeeklyStat[] = Array.isArray(root.weekly)
    ? root.weekly
        .map((item) => {
          const rec = asRecord(item)
          if (!rec) return null
          return {
            weekStart: asString(rec.week_start),
            weekEnd: asString(rec.week_end),
            commands: asNumber(rec.commands),
            inputTokens: asNumber(rec.input_tokens),
            outputTokens: asNumber(rec.output_tokens),
            savedTokens: asNumber(rec.saved_tokens),
            savingsPct: asNumber(rec.savings_pct),
            totalTimeMs: asNumber(rec.total_time_ms),
            avgTimeMs: asNumber(rec.avg_time_ms)
          }
        })
        .filter((x): x is WeeklyStat => x !== null && x.weekStart.length > 0)
        .sort((a, b) => b.weekStart.localeCompare(a.weekStart))
    : []

  const allCommands: CommandHistoryItem[] = Array.isArray(root.commands)
    ? root.commands
        .map((item, idx) => {
          const rec = asRecord(item)
          if (!rec) return null
          const timestamp = asString(rec.timestamp)
          const parsedMs = timestamp ? Date.parse(timestamp) : Number.NaN
          const inputTokens = asNumber(rec.input_tokens)
          const outputTokens = asNumber(rec.output_tokens)
          const savedTokens = asNumber(rec.saved_tokens)
          const savingsPct = inputTokens > 0 ? (savedTokens / inputTokens) * 100 : 0
          return {
            id: asNumber(rec.id, idx + 1),
            timestamp,
            timestampMs: Number.isFinite(parsedMs) ? parsedMs : null,
            command: asString(rec.rtk_cmd),
            inputTokens,
            outputTokens,
            savedTokens,
            savingsPct
          }
        })
        .filter((x): x is CommandHistoryItem => x !== null && x.command.length > 0)
    : []

  const groups = new Map<
    string,
    { count: number; inputTokens: number; outputTokens: number; savedTokens: number }
  >()
  for (const entry of allCommands) {
    const group = normalizeCommandGroup(entry.command)
    const prev = groups.get(group) ?? {
      count: 0,
      inputTokens: 0,
      outputTokens: 0,
      savedTokens: 0
    }
    prev.count += 1
    prev.inputTokens += entry.inputTokens
    prev.outputTokens += entry.outputTokens
    prev.savedTokens += entry.savedTokens
    groups.set(group, prev)
  }

  const byCommand: CommandRankingItem[] = [...groups.entries()]
    .map(([command, agg]) => ({
      command,
      count: agg.count,
      inputTokens: agg.inputTokens,
      outputTokens: agg.outputTokens,
      savedTokens: agg.savedTokens,
      savingsPct: agg.inputTokens > 0 ? (agg.savedTokens / agg.inputTokens) * 100 : 0
    }))
    .sort((a, b) => b.savedTokens - a.savedTokens || b.count - a.count)
    .slice(0, 20)

  const recent = allCommands.slice(0, 30)

  return {
    summary,
    daily,
    weekly,
    byCommand,
    recent
  }
}

export function antigravityHooksPath(homeDir: string): string {
  return path.join(homeDir, '.gemini', 'config', 'plugins', 'rtk', 'hooks.json')
}

function containsRtkReference(node: unknown): boolean {
  if (typeof node === 'string') {
    return /\brtk\b|rtk-hook|rtk-rewrite/i.test(node)
  }
  if (Array.isArray(node)) {
    return node.some(containsRtkReference)
  }
  const rec = asRecord(node)
  if (!rec) return false
  return Object.values(rec).some(containsRtkReference)
}

async function readJsonFile(runtime: RtkRuntime, filePath: string): Promise<Record<string, unknown> | null> {
  const raw = await runtime.readTextFile(filePath)
  if (!raw) return null
  try {
    return asRecord(JSON.parse(raw))
  } catch {
    return null
  }
}

export async function detectAntigravityStatus(runtime: RtkRuntime): Promise<AgentStatus> {
  const configPath = antigravityHooksPath(runtime.homeDir())
  const data = await readJsonFile(runtime, configPath)
  const rewrite = data ? asRecord(data['rtk-rewrite']) : null
  if (!rewrite) {
    return {
      id: 'antigravity',
      name: 'Antigravity',
      installed: false,
      enabled: false,
      configPath,
      detailCode: 'antigravity.missing',
      supportsLosslessToggle: true
    }
  }
  const enabled = rewrite.enabled === true
  return {
    id: 'antigravity',
    name: 'Antigravity',
    installed: true,
    enabled,
    configPath,
    detailCode: enabled ? 'antigravity.enabled' : 'antigravity.disabled',
    supportsLosslessToggle: true
  }
}

export async function detectAllAgents(runtime: RtkRuntime): Promise<AgentStatus[]> {
  const home = runtime.homeDir()
  const agy = await detectAntigravityStatus(runtime)

  // Claude Code: ~/.claude/settings.json (hooks.PreToolUse) or ~/.claude/hooks/rtk-rewrite.sh
  const claudeSettingsPath = path.join(home, '.claude', 'settings.json')
  const claudeHookScript = path.join(home, '.claude', 'hooks', 'rtk-rewrite.sh')
  const claudeSettings = await readJsonFile(runtime, claudeSettingsPath)
  const claudeHooksObj = claudeSettings ? asRecord(claudeSettings.hooks) : null
  const claudeInstalled =
    (claudeHooksObj !== null && containsRtkReference(claudeHooksObj.PreToolUse)) ||
    (await runtime.fileExists(claudeHookScript))

  // Cursor: ~/.cursor/hooks.json (hooks.preToolUse)
  const cursorHooksPath = path.join(home, '.cursor', 'hooks.json')
  const cursorJson = await readJsonFile(runtime, cursorHooksPath)
  const cursorHooksObj = cursorJson ? asRecord(cursorJson.hooks) : null
  const cursorInstalled =
    cursorHooksObj !== null &&
    (containsRtkReference(cursorHooksObj.preToolUse) ||
      containsRtkReference(cursorHooksObj.PreToolUse))

  // OpenCode: ~/.config/opencode/plugins/rtk.ts (or rtk.js)
  const opencodeTs = path.join(home, '.config', 'opencode', 'plugins', 'rtk.ts')
  const opencodeJs = path.join(home, '.config', 'opencode', 'plugins', 'rtk.js')
  const opencodeInstalled =
    (await runtime.fileExists(opencodeTs)) || (await runtime.fileExists(opencodeJs))

  // Gemini CLI: ~/.gemini/settings.json (hooks.BeforeTool) or ~/.gemini/hooks/rtk-hook-gemini.sh
  const geminiSettingsPath = path.join(home, '.gemini', 'settings.json')
  const geminiHookScript = path.join(home, '.gemini', 'hooks', 'rtk-hook-gemini.sh')
  const geminiJson = await readJsonFile(runtime, geminiSettingsPath)
  const geminiHooksObj = geminiJson ? asRecord(geminiJson.hooks) : null
  const geminiInstalled =
    (geminiHooksObj !== null && containsRtkReference(geminiHooksObj.BeforeTool)) ||
    (await runtime.fileExists(geminiHookScript))

  // Codex: ~/.codex/hooks.json (hooks.PreToolUse)
  const codexHooksPath = path.join(home, '.codex', 'hooks.json')
  const codexJson = await readJsonFile(runtime, codexHooksPath)
  const codexHooksObj = codexJson ? asRecord(codexJson.hooks) : null
  const codexInstalled =
    codexHooksObj !== null && containsRtkReference(codexHooksObj.PreToolUse)

  return [
    agy,
    {
      id: 'claude',
      name: 'Claude Code',
      installed: claudeInstalled,
      enabled: claudeInstalled,
      configPath: claudeSettingsPath,
      detailCode: claudeInstalled ? 'claude.configured' : 'not_configured',
      supportsLosslessToggle: false
    },
    {
      id: 'cursor',
      name: 'Cursor',
      installed: cursorInstalled,
      enabled: cursorInstalled,
      configPath: cursorHooksPath,
      detailCode: cursorInstalled ? 'cursor.configured' : 'not_configured',
      supportsLosslessToggle: false
    },
    {
      id: 'opencode',
      name: 'OpenCode',
      installed: opencodeInstalled,
      enabled: opencodeInstalled,
      configPath: opencodeTs,
      detailCode: opencodeInstalled ? 'opencode.configured' : 'not_configured',
      supportsLosslessToggle: false
    },
    {
      id: 'gemini',
      name: 'Gemini CLI',
      installed: geminiInstalled,
      enabled: geminiInstalled,
      configPath: geminiSettingsPath,
      detailCode: geminiInstalled ? 'gemini.configured' : 'not_configured',
      supportsLosslessToggle: false
    },
    {
      id: 'codex',
      name: 'Codex',
      installed: codexInstalled,
      enabled: codexInstalled,
      configPath: codexHooksPath,
      detailCode: codexInstalled ? 'codex.configured' : 'not_configured',
      supportsLosslessToggle: false
    }
  ]
}

export function hardenAntigravityHooksJson(
  doc: Record<string, unknown>,
  rtkPath: string | null,
  enabled: boolean
): Record<string, unknown> {
  const existing = asRecord(doc['rtk-rewrite']) ?? {}
  const targetCommand = rtkPath ? `${rtkPath} hook antigravity` : 'rtk hook antigravity'

  let preToolUse = existing.PreToolUse
  if (Array.isArray(preToolUse)) {
    preToolUse = preToolUse.map((entry) => {
      const entryRec = asRecord(entry)
      if (!entryRec || !Array.isArray(entryRec.hooks)) return entry
      const hooks = entryRec.hooks.map((hook) => {
        const hookRec = asRecord(hook)
        if (!hookRec || typeof hookRec.command !== 'string') return hook
        const cmd = hookRec.command.trim()
        if (
          rtkPath &&
          (cmd === 'rtk hook antigravity' ||
            cmd.endsWith('/rtk hook antigravity') ||
            /^rtk\s+hook\s+antigravity\b/.test(cmd))
        ) {
          return { ...hookRec, command: targetCommand }
        }
        return hook
      })
      return { ...entryRec, hooks }
    })
  } else {
    preToolUse = [
      {
        matcher: 'run_command',
        hooks: [
          {
            type: 'command',
            command: targetCommand,
            timeout: 10
          }
        ]
      }
    ]
  }

  return {
    ...doc,
    'rtk-rewrite': {
      ...existing,
      enabled,
      PreToolUse: preToolUse
    }
  }
}

export async function setAntigravityEnabled(
  runtime: RtkRuntime,
  targetEnabled?: boolean,
  lang: ResolvedLanguage = 'en'
): Promise<{ enabled: boolean; installedNow: boolean; message: string }> {
  const t = getMessages(lang)
  const configPath = antigravityHooksPath(runtime.homeDir())
  const current = await detectAntigravityStatus(runtime)
  const nextEnabled = targetEnabled ?? !current.enabled
  const rtkPath = await resolveRtkBinary(runtime)

  if (!current.installed) {
    if (!nextEnabled) {
      return {
        enabled: false,
        installedNow: false,
        message: t.antigravityRemainsDisabled
      }
    }
    if (!rtkPath) {
      throw new Error(t.antigravityMissingRtkError)
    }
    const initRes = await runtime.exec(rtkPath, [
      'init',
      '-g',
      '--agent',
      'antigravity',
      '--auto-patch'
    ])
    if (initRes.exitCode !== 0) {
      throw new Error(t.antigravityInitFailed((initRes.stderr || initRes.stdout).trim()))
    }
    const created = (await readJsonFile(runtime, configPath)) ?? {}
    const hardened = hardenAntigravityHooksJson(created, rtkPath, true)
    await runtime.writeTextFile(configPath, `${JSON.stringify(hardened, null, 2)}\n`)
    return {
      enabled: true,
      installedNow: true,
      message: t.antigravityInstalledAndEnabled
    }
  }

  const rawDoc = (await readJsonFile(runtime, configPath)) ?? {}
  const updated = hardenAntigravityHooksJson(rawDoc, nextEnabled ? rtkPath : null, nextEnabled)
  await runtime.writeTextFile(configPath, `${JSON.stringify(updated, null, 2)}\n`)
  return {
    enabled: nextEnabled,
    installedNow: false,
    message: nextEnabled ? t.antigravityEnabled : t.antigravityDisabled
  }
}

export function getAgentCliArgs(agent: ManagedAgentId, enabled: boolean): string[] {
  switch (agent) {
    case 'claude':
      return enabled
        ? ['init', '-g', '--agent', 'claude', '--auto-patch']
        : ['init', '-g', '--agent', 'claude', '--uninstall']
    case 'cursor':
      return enabled
        ? ['init', '-g', '--agent', 'cursor', '--auto-patch']
        : ['init', '-g', '--agent', 'cursor', '--uninstall']
    case 'opencode':
      return enabled
        ? ['init', '-g', '--opencode', '--auto-patch']
        : ['init', '-g', '--opencode', '--uninstall']
    case 'gemini':
      return enabled
        ? ['init', '-g', '--gemini', '--auto-patch']
        : ['init', '-g', '--gemini', '--uninstall']
    case 'codex':
      // rtk 1.4.0 refuses --auto-patch together with --codex
      return enabled ? ['init', '-g', '--codex'] : ['init', '-g', '--codex', '--uninstall']
  }
}

const AGENT_DISPLAY_NAMES: Record<AgentId, string> = {
  antigravity: 'Antigravity',
  claude: 'Claude Code',
  cursor: 'Cursor',
  opencode: 'OpenCode',
  gemini: 'Gemini CLI',
  codex: 'Codex'
}

export async function toggleManagedAgent(
  runtime: RtkRuntime,
  agent: ManagedAgentId,
  enabled: boolean,
  lang: ResolvedLanguage = 'en'
): Promise<string> {
  const t = getMessages(lang)
  const rtkPath = await resolveRtkBinary(runtime)
  if (!rtkPath) {
    throw new Error(t.managedAgentMissingRtkError)
  }
  const args = getAgentCliArgs(agent, enabled)
  const res = await runtime.exec(rtkPath, args)
  if (res.exitCode !== 0) {
    const detail = (res.stderr || res.stdout).trim() || t.exitCodeDetail(res.exitCode)
    throw new Error(t.managedAgentActionFailed(AGENT_DISPLAY_NAMES[agent], enabled, detail))
  }
  const label = AGENT_DISPLAY_NAMES[agent]
  return t.managedAgentActionSuccess(label, enabled)
}

export async function resetRtkStats(
  runtime: RtkRuntime,
  lang: ResolvedLanguage = 'en'
): Promise<string> {
  const t = getMessages(lang)
  const rtkPath = await resolveRtkBinary(runtime)
  if (!rtkPath) {
    throw new Error(t.resetMissingRtkError)
  }
  const res = await runtime.exec(rtkPath, ['gain', '--reset', '--yes'])
  if (res.exitCode !== 0) {
    const detail = (res.stderr || res.stdout).trim() || t.exitCodeDetail(res.exitCode)
    throw new Error(t.resetFailed(detail))
  }
  return t.resetSuccess
}

export async function collectSnapshot(
  runtime: RtkRuntime,
  refreshIntervalSeconds: number,
  notice: string | null = null,
  lang: ResolvedLanguage = 'en'
): Promise<RtkSnapshot> {
  const t = getMessages(lang)
  const rtkPath = await resolveRtkBinary(runtime)
  const agents = await detectAllAgents(runtime)
  const updatedAt = runtime.now()

  if (!rtkPath) {
    return {
      rtkAvailable: false,
      rtkPath: null,
      rtkVersion: null,
      agents,
      stats: null,
      statsError: t.statsErrorRtkMissing,
      updatedAt,
      refreshIntervalSeconds,
      notice
    }
  }

  const [versionRes, gainRes] = await Promise.all([
    runtime.exec(rtkPath, ['--version'], 5_000),
    runtime.exec(rtkPath, ['gain', '--format', 'json', '--all', '--history'], 10_000)
  ])

  const rtkVersion =
    versionRes.exitCode === 0 ? versionRes.stdout.trim().split('\n')[0] || null : null

  if (gainRes.exitCode !== 0) {
    const detail = (gainRes.stderr || gainRes.stdout).trim() || t.exitCodeDetail(gainRes.exitCode)
    return {
      rtkAvailable: true,
      rtkPath,
      rtkVersion,
      agents,
      stats: null,
      statsError: t.statsErrorGainFailed(detail),
      updatedAt,
      refreshIntervalSeconds,
      notice
    }
  }

  try {
    const stats = parseRtkGainJson(gainRes.stdout)
    return {
      rtkAvailable: true,
      rtkPath,
      rtkVersion,
      agents,
      stats,
      statsError: null,
      updatedAt,
      refreshIntervalSeconds,
      notice
    }
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err)
    return {
      rtkAvailable: true,
      rtkPath,
      rtkVersion,
      agents,
      stats: null,
      statsError: t.statsErrorParseFailed(msg),
      updatedAt,
      refreshIntervalSeconds,
      notice
    }
  }
}

export type StatusBarPayload = {
  id: string
  text: string
  icon: 'zap' | 'warning'
  tone: 'neutral' | 'accent' | 'success' | 'warning' | 'danger'
  tooltip: string
}

export function formatStatusBar(
  snapshot: RtkSnapshot,
  lang: ResolvedLanguage = 'en'
): StatusBarPayload {
  const t = getMessages(lang)
  const agy = snapshot.agents.find((a) => a.id === 'antigravity')
  const enabledAgents = snapshot.agents.filter((a) => a.enabled).map((a) => a.name)
  const agentSummary =
    enabledAgents.length > 0 ? t.statusBarAgentsEnabled(enabledAgents) : t.statusBarAgentsNone

  if (!snapshot.rtkAvailable) {
    return {
      id: STATUS_BAR_ID,
      text: t.statusBarMissingText.slice(0, 64),
      icon: 'warning',
      tone: 'warning',
      tooltip: t.statusBarMissingTooltip.slice(0, 256)
    }
  }

  const agyEnabled = agy?.enabled === true
  const summary = snapshot.stats?.summary

  if (!agyEnabled) {
    const extra =
      summary && summary.totalCommands > 0
        ? t.statusBarOffExtra(
            formatTokens(summary.totalSaved),
            formatPercent(summary.avgSavingsPct, 0)
          )
        : ''
    return {
      id: STATUS_BAR_ID,
      text: t.statusBarOffText.slice(0, 64),
      icon: 'zap',
      tone: 'neutral',
      tooltip: t.statusBarOffTooltip(extra, agentSummary).slice(0, 256)
    }
  }

  if (!summary || summary.totalCommands === 0) {
    return {
      id: STATUS_BAR_ID,
      text: t.statusBarOnEmptyText.slice(0, 64),
      icon: 'zap',
      tone: 'success',
      tooltip: t.statusBarOnEmptyTooltip(agentSummary).slice(0, 256)
    }
  }

  const savedLabel = formatTokens(summary.totalSaved)
  const pctLabel = formatPercent(summary.avgSavingsPct, 0)
  const text = t.statusBarOnText(savedLabel, pctLabel).slice(0, 64)
  const tooltip = t
    .statusBarOnTooltip(
      savedLabel,
      formatPercent(summary.avgSavingsPct),
      summary.totalCommands,
      agentSummary
    )
    .slice(0, 256)

  return {
    id: STATUS_BAR_ID,
    text,
    icon: 'zap',
    tone: 'success',
    tooltip
  }
}
