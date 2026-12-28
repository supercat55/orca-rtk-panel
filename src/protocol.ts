export type AgentId = 'antigravity' | 'claude' | 'cursor' | 'opencode' | 'gemini' | 'codex'

export type ManagedAgentId = Exclude<AgentId, 'antigravity'>

export type AgentDetailCode =
  | 'antigravity.missing'
  | 'antigravity.enabled'
  | 'antigravity.disabled'
  | 'claude.configured'
  | 'cursor.configured'
  | 'opencode.configured'
  | 'gemini.configured'
  | 'codex.configured'
  | 'not_configured'

export type AgentStatus = {
  id: AgentId
  name: string
  installed: boolean
  enabled: boolean
  configPath: string
  detailCode: AgentDetailCode
  supportsLosslessToggle: boolean
}

export type GainSummary = {
  totalCommands: number
  totalInput: number
  totalOutput: number
  totalSaved: number
  avgSavingsPct: number
  totalTimeMs: number
  avgTimeMs: number
  oversizedExcluded: number
}

export type DailyStat = {
  date: string
  commands: number
  inputTokens: number
  outputTokens: number
  savedTokens: number
  savingsPct: number
  totalTimeMs: number
  avgTimeMs: number
}

export type WeeklyStat = {
  weekStart: string
  weekEnd: string
  commands: number
  inputTokens: number
  outputTokens: number
  savedTokens: number
  savingsPct: number
  totalTimeMs: number
  avgTimeMs: number
}

export type CommandRankingItem = {
  command: string
  count: number
  inputTokens: number
  outputTokens: number
  savedTokens: number
  savingsPct: number
}

export type CommandHistoryItem = {
  id: number
  timestamp: string
  timestampMs: number | null
  command: string
  inputTokens: number
  outputTokens: number
  savedTokens: number
  savingsPct: number
}

export type GainStats = {
  summary: GainSummary
  daily: DailyStat[]
  weekly: WeeklyStat[]
  byCommand: CommandRankingItem[]
  recent: CommandHistoryItem[]
}

export type RtkSnapshot = {
  rtkAvailable: boolean
  rtkPath: string | null
  rtkVersion: string | null
  agents: AgentStatus[]
  stats: GainStats | null
  statsError: string | null
  updatedAt: number
  refreshIntervalSeconds: number
  notice: string | null
}

export type ActionResult = {
  snapshot: RtkSnapshot
  message: string
}

declare module 'orca' {
  interface PluginRequests {
    'rtk.getState': { input?: { force?: boolean; locale?: string }; output: RtkSnapshot }
    'rtk.toggleAntigravity': {
      input?: { enabled?: boolean; locale?: string }
      output: ActionResult
    }
    'rtk.toggleAgent': {
      input: { agent: ManagedAgentId; enabled: boolean; locale?: string }
      output: ActionResult
    }
    'rtk.resetStats': { input?: { locale?: string }; output: ActionResult }
  }
  interface PluginPanelEvents {
    'rtk.updated': RtkSnapshot
  }
}
