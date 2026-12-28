import { afterEach, assert, mockHost, mount, test, type TestPanel } from 'orca/testing'
import * as panelModule from './panel.tsx'
import type { AgentStatus, RtkSnapshot } from './protocol.ts'

let view: TestPanel | undefined
afterEach(async () => {
  if (view) {
    await view.unmount()
    view = undefined
  }
})

function buildAgents(agyEnabled: boolean, claudeEnabled = false): AgentStatus[] {
  return [
    {
      id: 'antigravity',
      name: 'Antigravity',
      installed: true,
      enabled: agyEnabled,
      configPath: '~/.gemini/config/plugins/rtk/hooks.json',
      detail: agyEnabled ? 'hooks.json 已开启' : 'hooks.json 已暂停',
      supportsLosslessToggle: true
    },
    {
      id: 'claude',
      name: 'Claude Code',
      installed: claudeEnabled,
      enabled: claudeEnabled,
      configPath: '~/.claude/settings.json',
      detail: claudeEnabled ? '已配置 PreToolUse Hook' : '未配置',
      supportsLosslessToggle: false
    },
    {
      id: 'cursor',
      name: 'Cursor',
      installed: true,
      enabled: true,
      configPath: '~/.cursor/hooks.json',
      detail: '已注册 hooks.json',
      supportsLosslessToggle: false
    },
    {
      id: 'opencode',
      name: 'OpenCode',
      installed: true,
      enabled: true,
      configPath: '~/.config/opencode/plugins/rtk.ts',
      detail: '已安装 rtk.ts 插件',
      supportsLosslessToggle: false
    },
    {
      id: 'gemini',
      name: 'Gemini CLI',
      installed: true,
      enabled: true,
      configPath: '~/.gemini/settings.json',
      detail: '已配置 BeforeTool Hook',
      supportsLosslessToggle: false
    },
    {
      id: 'codex',
      name: 'Codex',
      installed: true,
      enabled: true,
      configPath: '~/.codex/hooks.json',
      detail: '已注册 PreToolUse Hook',
      supportsLosslessToggle: false
    }
  ]
}

function buildSnapshot(overrides?: Partial<RtkSnapshot>): RtkSnapshot {
  return {
    rtkAvailable: true,
    rtkPath: '/opt/homebrew/bin/rtk',
    rtkVersion: 'rtk 1.4.0',
    agents: buildAgents(true),
    stats: {
      summary: {
        totalCommands: 12,
        totalInput: 16_000,
        totalOutput: 3_600,
        totalSaved: 12_400,
        avgSavingsPct: 77.5,
        totalTimeMs: 180,
        avgTimeMs: 15,
        oversizedExcluded: 0
      },
      daily: [
        {
          date: '2026-12-28',
          commands: 12,
          inputTokens: 16_000,
          outputTokens: 3_600,
          savedTokens: 12_400,
          savingsPct: 77.5,
          totalTimeMs: 180,
          avgTimeMs: 15
        }
      ],
      weekly: [
        {
          weekStart: '2026-12-22',
          weekEnd: '2026-12-28',
          commands: 12,
          inputTokens: 16_000,
          outputTokens: 3_600,
          savedTokens: 12_400,
          savingsPct: 77.5,
          totalTimeMs: 180,
          avgTimeMs: 15
        }
      ],
      byCommand: [
        {
          command: 'git diff',
          count: 7,
          inputTokens: 10_000,
          outputTokens: 2_000,
          savedTokens: 8_000,
          savingsPct: 80
        }
      ],
      recent: [
        {
          id: 12,
          timestamp: '2026-12-28T02:34:22.000Z',
          timestampMs: 1_766_918_000_000,
          command: 'rtk git diff',
          inputTokens: 1_200,
          outputTokens: 240,
          savedTokens: 960,
          savingsPct: 80
        }
      ]
    },
    statsError: null,
    updatedAt: 1_766_918_400_000,
    refreshIntervalSeconds: 30,
    notice: null,
    ...overrides
  }
}

test('renders metrics, switches stats tabs, and handles Antigravity & agent toggles', async () => {
  let current = buildSnapshot()
  const toggledAgents: Array<{ agent: string; enabled: boolean }> = []

  const host = mockHost({
    requests: {
      'rtk.getState': () => current,
      'rtk.toggleAntigravity': (input) => {
        const nextEnabled = input?.enabled ?? false
        const message = nextEnabled
          ? 'Antigravity RTK 已开启，新会话或重开会话生效。'
          : 'Antigravity RTK 已关闭，新会话或重开会话生效。'
        current = buildSnapshot({ agents: buildAgents(nextEnabled), notice: message })
        return { snapshot: current, message }
      },
      'rtk.toggleAgent': ({ agent, enabled }) => {
        toggledAgents.push({ agent, enabled })
        const message = `已为 ${agent} ${enabled ? '安装' : '卸载'} RTK`
        current = buildSnapshot({
          agents: buildAgents(true, agent === 'claude' ? enabled : false),
          notice: message
        })
        return { snapshot: current, message }
      }
    }
  })

  view = await mount(panelModule, { host })

  assert.ok(view.find({ text: '12.4K' }))
  assert.ok(view.find({ text: '77.5%' }))
  assert.ok(view.find({ text: '12 次' }))
  assert.equal(view.valueOf({ label: 'Antigravity（主开关）' }), true)

  // Switch stats tabs
  await view.select({ label: '统计明细视图' }, 'ranking')
  assert.deepEqual(view.rowsOf({ label: '按命令分组节省排行' }), ['git diff'])

  await view.select({ label: '统计明细视图' }, 'recent')
  assert.deepEqual(view.rowsOf({ label: '最近拦截命令记录' }), ['12'])

  // Toggle Antigravity OFF
  await view.toggle({ label: 'Antigravity（主开关）' })
  assert.equal(view.valueOf({ label: 'Antigravity（主开关）' }), false)
  assert.ok(view.find({ text: /新会话或重开会话生效/ }))

  // Install Claude Code RTK
  await view.press({ testId: 'agent-toggle-claude' })
  assert.deepEqual(toggledAgents, [{ agent: 'claude', enabled: true }])

  assert.deepEqual(view.errors, [])
  assert.deepEqual(view.warnings, [])
  assert.deepEqual(view.refusals, [])
})

test('supports two-step reset confirmation and updates when worker posts rtk.updated', async () => {
  let resetCount = 0
  let current = buildSnapshot()

  const host = mockHost({
    requests: {
      'rtk.getState': () => current,
      'rtk.resetStats': () => {
        resetCount += 1
        current = buildSnapshot({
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
          },
          notice: '已清空 RTK Token 节省统计数据。'
        })
        return { snapshot: current, message: '已清空 RTK Token 节省统计数据。' }
      }
    }
  })

  view = await mount(panelModule, { host })

  // Step 1: open confirmation, then cancel -> must NOT call resetStats
  await view.press({ text: '重置统计' })
  assert.ok(view.find({ label: '确认重置全部统计？' }))
  await view.press({ text: '取消' })
  assert.equal(resetCount, 0)

  // Step 2: open confirmation and confirm
  await view.press({ text: '重置统计' })
  await view.press({ text: '确认重置' })
  assert.equal(resetCount, 1)
  assert.ok(view.find({ label: '暂无 Token 节省统计' }))

  // Receive worker broadcast with fresh stats
  await view.post('rtk.updated', buildSnapshot())
  assert.ok(view.find({ text: '12.4K' }))
  assert.deepEqual(view.errors, [])
  assert.deepEqual(view.warnings, [])
  assert.deepEqual(view.refusals, [])
})

test('renders clean empty and rtk-missing states without errors', async () => {
  const emptyHost = mockHost({
    requests: {
      'rtk.getState': () =>
        buildSnapshot({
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
        })
    }
  })

  view = await mount(panelModule, { host: emptyHost })
  assert.ok(view.find({ label: '暂无 Token 节省统计' }))
  assert.deepEqual(view.errors, [])
  assert.deepEqual(view.warnings, [])
  await view.unmount()

  const missingHost = mockHost({
    requests: {
      'rtk.getState': () =>
        buildSnapshot({
          rtkAvailable: false,
          rtkPath: null,
          rtkVersion: null,
          agents: buildAgents(false).map((a) => ({
            ...a,
            installed: false,
            enabled: false,
            detail: '未配置'
          })),
          stats: null,
          statsError: '未检测到 rtk 可执行文件'
        })
    }
  })

  view = await mount(panelModule, { host: missingHost })
  assert.ok(view.find({ label: '未检测到 RTK' }))
  assert.ok(view.find({ label: '尚未安装 RTK' }))
  assert.deepEqual(view.errors, [])
  assert.deepEqual(view.warnings, [])
  assert.deepEqual(view.refusals, [])
})
