import { defineCheck } from 'orca/testing'
import type { AgentStatus, RtkSnapshot } from './protocol.ts'

const NOW = 1_766_918_400_000

function makeAgents(agyEnabled: boolean): AgentStatus[] {
  return [
    {
      id: 'antigravity',
      name: 'Antigravity',
      installed: true,
      enabled: agyEnabled,
      configPath: '~/.gemini/config/plugins/rtk/hooks.json',
      detailCode: agyEnabled ? 'antigravity.enabled' : 'antigravity.disabled',
      supportsLosslessToggle: true
    },
    {
      id: 'claude',
      name: 'Claude Code',
      installed: false,
      enabled: false,
      configPath: '~/.claude/settings.json',
      detailCode: 'not_configured',
      supportsLosslessToggle: false
    },
    {
      id: 'cursor',
      name: 'Cursor',
      installed: true,
      enabled: true,
      configPath: '~/.cursor/hooks.json',
      detailCode: 'cursor.configured',
      supportsLosslessToggle: false
    },
    {
      id: 'opencode',
      name: 'OpenCode',
      installed: true,
      enabled: true,
      configPath: '~/.config/opencode/plugins/rtk.ts',
      detailCode: 'opencode.configured',
      supportsLosslessToggle: false
    },
    {
      id: 'gemini',
      name: 'Gemini CLI',
      installed: true,
      enabled: true,
      configPath: '~/.gemini/settings.json',
      detailCode: 'gemini.configured',
      supportsLosslessToggle: false
    },
    {
      id: 'codex',
      name: 'Codex',
      installed: true,
      enabled: true,
      configPath: '~/.codex/hooks.json',
      detailCode: 'codex.configured',
      supportsLosslessToggle: false
    }
  ]
}

const activeSnapshot: RtkSnapshot = {
  rtkAvailable: true,
  rtkPath: '/opt/homebrew/bin/rtk',
  rtkVersion: 'rtk 1.4.0',
  agents: makeAgents(true),
  stats: {
    summary: {
      totalCommands: 42,
      totalInput: 16_320,
      totalOutput: 3_920,
      totalSaved: 12_400,
      avgSavingsPct: 75.98,
      totalTimeMs: 620,
      avgTimeMs: 15,
      oversizedExcluded: 0
    },
    daily: [
      {
        date: '2026-12-28',
        commands: 18,
        inputTokens: 7_200,
        outputTokens: 1_650,
        savedTokens: 5_550,
        savingsPct: 77.08,
        totalTimeMs: 260,
        avgTimeMs: 14
      },
      {
        date: '2026-12-27',
        commands: 24,
        inputTokens: 9_120,
        outputTokens: 2_270,
        savedTokens: 6_850,
        savingsPct: 75.11,
        totalTimeMs: 360,
        avgTimeMs: 15
      }
    ],
    weekly: [
      {
        weekStart: '2026-12-22',
        weekEnd: '2026-12-28',
        commands: 42,
        inputTokens: 16_320,
        outputTokens: 3_920,
        savedTokens: 12_400,
        savingsPct: 75.98,
        totalTimeMs: 620,
        avgTimeMs: 15
      }
    ],
    byCommand: [
      {
        command: 'git diff',
        count: 15,
        inputTokens: 8_400,
        outputTokens: 1_600,
        savedTokens: 6_800,
        savingsPct: 80.95
      },
      {
        command: 'ls',
        count: 12,
        inputTokens: 3_600,
        outputTokens: 980,
        savedTokens: 2_620,
        savingsPct: 72.78
      }
    ],
    recent: [
      {
        id: 42,
        timestamp: '2026-12-28T02:34:22.589451+00:00',
        timestampMs: NOW - 60_000,
        command: 'rtk git commit',
        inputTokens: 124,
        outputTokens: 3,
        savedTokens: 121,
        savingsPct: 97.58
      },
      {
        id: 41,
        timestamp: '2026-12-28T02:33:10.000000+00:00',
        timestampMs: NOW - 130_000,
        command: 'rtk grep',
        inputTokens: 350,
        outputTokens: 80,
        savedTokens: 270,
        savingsPct: 77.14
      }
    ]
  },
  statsError: null,
  updatedAt: NOW,
  refreshIntervalSeconds: 30,
  notice: null
}

const emptySnapshot: RtkSnapshot = {
  ...activeSnapshot,
  stats: {
    summary: {
      totalCommands: 0,
      totalInput: 0,
      totalOutput: 0,
      totalSaved: 0,
      avgSavingsPct: 0,
      totalTimeMs: 0,
      avgTimeMs: 0,
      oversizedExcluded: 0
    },
    daily: [],
    weekly: [],
    byCommand: [],
    recent: []
  }
}

const disabledSnapshot: RtkSnapshot = {
  ...activeSnapshot,
  agents: makeAgents(false),
  notice: 'Antigravity RTK 已关闭，新会话或重开会话生效。'
}

const missingSnapshot: RtkSnapshot = {
  rtkAvailable: false,
  rtkPath: null,
  rtkVersion: null,
  agents: makeAgents(false).map((a) => ({
    ...a,
    installed: false,
    enabled: false,
    detailCode: a.id === 'antigravity' ? 'antigravity.missing' : 'not_configured'
  })),
  stats: null,
  statsError: '未检测到 rtk 可执行文件',
  updatedAt: NOW,
  refreshIntervalSeconds: 30,
  notice: null
}

const missingSnapshotEn: RtkSnapshot = {
  ...missingSnapshot,
  statsError: 'rtk binary not found'
}

export default defineCheck({
  activeWithStats: {
    settings: { language: 'zh' },
    requests: {
      'rtk.getState': () => activeSnapshot
    }
  },
  activeWithStatsEn: {
    settings: { language: 'en' },
    requests: {
      'rtk.getState': () => activeSnapshot
    }
  },
  emptyStats: {
    settings: { language: 'zh' },
    requests: {
      'rtk.getState': () => emptySnapshot
    }
  },
  disabled: {
    settings: { language: 'zh' },
    requests: {
      'rtk.getState': () => disabledSnapshot
    }
  },
  rtkMissing: {
    settings: { language: 'zh' },
    requests: {
      'rtk.getState': () => missingSnapshot
    }
  },
  rtkMissingEn: {
    settings: { language: 'en' },
    requests: {
      'rtk.getState': () => missingSnapshotEn
    }
  }
})
