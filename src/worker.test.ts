import { afterEach, assert, mockHost, mountWorker, test } from 'orca/testing'
import { detectSystemLocale, resolveLanguage } from './i18n.ts'
import type { RtkSnapshot } from './protocol.ts'
import {
  antigravityHooksPath,
  formatStatusBar,
  parseRtkGainJson,
  type ExecResult,
  type RtkRuntime
} from './rtk-core.ts'
import * as main from './worker.ts'

const HOME = '/mock-home'

const SAMPLE_GAIN_JSON = JSON.stringify({
  summary: {
    total_commands: 7,
    total_input: 190,
    total_output: 63,
    total_saved: 136,
    avg_savings_pct: 71.57894736842105,
    total_time_ms: 76,
    avg_time_ms: 15,
    oversized_excluded: 0
  },
  output_accounting: {
    scope: 'headline-eligible initial commands',
    retention_days: 90,
    measurement_complete: false,
    initial_input_tokens: 190,
    initial_output_tokens: 63,
    retrieved_output_tokens: 0,
    initial_oversized_excluded: 0,
    recall_events: 0,
    unattributed_recall_events: 0,
    commands_without_invocation_id: 0
  },
  commands: [
    {
      id: 7,
      timestamp: '2026-12-28T02:34:22.589451+00:00',
      invocation_id: 'inv-7',
      rtk_cmd: 'rtk git commit',
      input_tokens: 124,
      output_tokens: 3,
      saved_tokens: 121
    },
    {
      id: 6,
      timestamp: '2026-12-28T02:34:22.568838+00:00',
      invocation_id: 'inv-6',
      rtk_cmd: 'rtk git add -A',
      input_tokens: 1,
      output_tokens: 10,
      saved_tokens: -9
    },
    {
      id: 5,
      timestamp: '2026-12-28T02:34:12.003372+00:00',
      invocation_id: 'inv-5',
      rtk_cmd: 'rtk grep',
      input_tokens: 35,
      output_tokens: 20,
      saved_tokens: 15
    },
    {
      id: 4,
      timestamp: '2026-12-28T02:34:00.189083+00:00',
      invocation_id: 'inv-4',
      rtk_cmd: 'rtk ls -la /Users/ushio/Documents/personal/rtk-panel',
      input_tokens: 19,
      output_tokens: 19,
      saved_tokens: 0
    },
    {
      id: 3,
      timestamp: '2026-12-28T01:59:13.758273+00:00',
      invocation_id: 'inv-3',
      rtk_cmd: 'rtk:passthrough git diff --cached --stat',
      input_tokens: 0,
      output_tokens: 0,
      saved_tokens: 0
    }
  ],
  recall_events: [],
  daily: [
    {
      date: '2026-12-28',
      commands: 7,
      input_tokens: 190,
      output_tokens: 63,
      saved_tokens: 127,
      savings_pct: 66.84210526315789,
      total_time_ms: 76,
      avg_time_ms: 15
    }
  ],
  weekly: [
    {
      week_start: '2026-12-28',
      week_end: '2027-01-03',
      commands: 7,
      input_tokens: 190,
      output_tokens: 63,
      saved_tokens: 127,
      savings_pct: 66.84210526315789,
      total_time_ms: 76,
      avg_time_ms: 15
    }
  ],
  monthly: [
    {
      month: '2026-12',
      commands: 7,
      input_tokens: 190,
      output_tokens: 63,
      saved_tokens: 127,
      savings_pct: 66.84210526315789,
      total_time_ms: 76,
      avg_time_ms: 15
    }
  ]
})

const EMPTY_GAIN_JSON = JSON.stringify({
  summary: {
    total_commands: 0,
    total_input: 0,
    total_output: 0,
    total_saved: 0,
    avg_savings_pct: 0,
    total_time_ms: 0,
    avg_time_ms: 0,
    oversized_excluded: 0
  },
  commands: [],
  recall_events: [],
  daily: [],
  weekly: [],
  monthly: []
})

type FakeRuntimeHarness = {
  runtime: RtkRuntime
  files: Map<string, string>
  execCalls: Array<{ binary: string; args: string[] }>
}

function createFakeRuntime(options?: {
  executables?: string[]
  envPath?: string
  systemLocale?: string
  files?: Record<string, string>
  onExec?: (binary: string, args: readonly string[], files: Map<string, string>) => ExecResult
}): FakeRuntimeHarness {
  const executables = new Set(options?.executables ?? ['/opt/homebrew/bin/rtk'])
  const files = new Map<string, string>(Object.entries(options?.files ?? {}))
  const execCalls: Array<{ binary: string; args: string[] }> = []
  let nowTs = 1_766_918_400_000

  const runtime: RtkRuntime = {
    homeDir: () => HOME,
    envPath: () => options?.envPath ?? '/usr/bin:/bin',
    now: () => (nowTs += 1000),
    systemLocale: () => options?.systemLocale ?? 'zh-CN',
    async isExecutable(filePath: string) {
      return executables.has(filePath)
    },
    async fileExists(filePath: string) {
      return files.has(filePath)
    },
    async readTextFile(filePath: string) {
      return files.get(filePath) ?? null
    },
    async writeTextFile(filePath: string, content: string) {
      files.set(filePath, content)
    },
    async exec(binary: string, args: readonly string[]) {
      execCalls.push({ binary, args: [...args] })
      if (options?.onExec) return options.onExec(binary, args, files)
      if (args[0] === '--version') {
        return { stdout: 'rtk 1.4.0\n', stderr: '', exitCode: 0 }
      }
      if (args[0] === 'gain' && args.includes('--format')) {
        return { stdout: SAMPLE_GAIN_JSON, stderr: '', exitCode: 0 }
      }
      return { stdout: '', stderr: '', exitCode: 0 }
    }
  }

  return { runtime, files, execCalls }
}

const DEFAULT_AGY_HOOKS = JSON.stringify(
  {
    'rtk-rewrite': {
      enabled: true,
      PreToolUse: [
        {
          matcher: 'run_command',
          hooks: [
            {
              type: 'command',
              command: '/opt/homebrew/bin/rtk hook antigravity',
              timeout: 10
            }
          ]
        }
      ]
    }
  },
  null,
  2
)

afterEach(() => {
  main.setRuntimeForTest(null)
})

test('resolveLanguage and detectSystemLocale handle auto locales and explicit overrides', () => {
  assert.equal(resolveLanguage('auto', 'zh-CN'), 'zh')
  assert.equal(resolveLanguage('auto', 'zh-Hans'), 'zh')
  assert.equal(resolveLanguage('auto', 'zh-TW'), 'zh')
  assert.equal(resolveLanguage('auto', 'zh_CN.UTF-8'), 'zh')
  assert.equal(resolveLanguage('auto', 'zh'), 'zh')
  assert.equal(resolveLanguage('auto', 'en-US'), 'en')
  assert.equal(resolveLanguage('auto', 'ja-JP'), 'en')
  assert.equal(resolveLanguage('auto', ''), 'en')
  assert.equal(resolveLanguage('auto', null), 'en')

  // Manual overrides ignore locale
  assert.equal(resolveLanguage('zh', 'en-US'), 'zh')
  assert.equal(resolveLanguage('en', 'zh-CN'), 'en')

  // System locale detection
  assert.equal(detectSystemLocale({ LC_ALL: 'zh_CN.UTF-8', LANG: 'en_US.UTF-8' }), 'zh_CN.UTF-8')
  assert.equal(detectSystemLocale({ LANG: 'en_US.UTF-8' }), 'en_US.UTF-8')
  assert.ok(detectSystemLocale({ LC_ALL: 'C', LANG: 'POSIX' }).length > 0)
})

test('formatStatusBar outputs localized Chinese and English telemetry', () => {
  const baseSnapshot: RtkSnapshot = {
    rtkAvailable: true,
    rtkPath: '/opt/homebrew/bin/rtk',
    rtkVersion: 'rtk 1.4.0',
    agents: [
      {
        id: 'antigravity',
        name: 'Antigravity',
        installed: true,
        enabled: true,
        configPath: '~/.gemini/config/plugins/rtk/hooks.json',
        detailCode: 'antigravity.enabled',
        supportsLosslessToggle: true
      },
      {
        id: 'cursor',
        name: 'Cursor',
        installed: true,
        enabled: true,
        configPath: '~/.cursor/hooks.json',
        detailCode: 'cursor.configured',
        supportsLosslessToggle: false
      }
    ],
    stats: {
      summary: {
        totalCommands: 18,
        totalInput: 3_530,
        totalOutput: 1_730,
        totalSaved: 1_800,
        avgSavingsPct: 50.99,
        totalTimeMs: 180,
        avgTimeMs: 10,
        oversizedExcluded: 0
      },
      daily: [],
      weekly: [],
      byCommand: [],
      recent: []
    },
    statsError: null,
    updatedAt: 1_766_918_400_000,
    refreshIntervalSeconds: 30,
    notice: null
  }

  const zhBar = formatStatusBar(baseSnapshot, 'zh')
  assert.equal(zhBar.text, 'RTK ON · 省 1.8K (51%)')
  assert.match(zhBar.tooltip, /累计节省 1.8K Token/)
  assert.match(zhBar.tooltip, /已启用：Antigravity、Cursor/)

  const enBar = formatStatusBar(baseSnapshot, 'en')
  assert.equal(enBar.text, 'RTK ON · 1.8K saved (51%)')
  assert.match(enBar.tooltip, /1.8K tokens saved/)
  assert.match(enBar.tooltip, /Enabled: Antigravity, Cursor/)

  const missingBarZh = formatStatusBar({ ...baseSnapshot, rtkAvailable: false }, 'zh')
  assert.equal(missingBarZh.text, 'RTK 未安装')
  const missingBarEn = formatStatusBar({ ...baseSnapshot, rtkAvailable: false }, 'en')
  assert.equal(missingBarEn.text, 'RTK Missing')

  const offSnapshot: RtkSnapshot = {
    ...baseSnapshot,
    agents: baseSnapshot.agents.map((a) =>
      a.id === 'antigravity' ? { ...a, enabled: false, detailCode: 'antigravity.disabled' } : a
    )
  }
  assert.equal(formatStatusBar(offSnapshot, 'zh').text, 'RTK OFF')
  assert.match(formatStatusBar(offSnapshot, 'zh').tooltip, /累计省 1.8K \(51%\)/)
  assert.equal(formatStatusBar(offSnapshot, 'en').text, 'RTK OFF')
  assert.match(formatStatusBar(offSnapshot, 'en').tooltip, /1.8K saved \(51%\)/)
})

test('parseRtkGainJson parses real rtk output and aggregates commands accurately', () => {
  const stats = parseRtkGainJson(SAMPLE_GAIN_JSON)
  assert.equal(stats.summary.totalCommands, 7)
  assert.equal(stats.summary.totalInput, 190)
  assert.equal(stats.summary.totalOutput, 63)
  assert.equal(stats.summary.totalSaved, 136)
  assert.equal(Math.round(stats.summary.avgSavingsPct), 72)
  assert.equal(stats.daily.length, 1)
  assert.equal(stats.daily[0]?.date, '2026-12-28')
  assert.equal(stats.weekly.length, 1)
  assert.equal(stats.weekly[0]?.weekStart, '2026-12-28')
  assert.equal(stats.byCommand[0]?.command, 'git commit')
  assert.equal(stats.byCommand[0]?.savedTokens, 121)
  assert.equal(stats.recent.length, 5)
  assert.equal(stats.recent[1]?.savedTokens, -9)
})

test('handles empty rtk gain stats cleanly and updates status bar', async () => {
  const harness = createFakeRuntime({
    systemLocale: 'zh-CN',
    files: {
      [antigravityHooksPath(HOME)]: DEFAULT_AGY_HOOKS
    },
    onExec(_binary, args) {
      if (args[0] === '--version') return { stdout: 'rtk 1.4.0\n', stderr: '', exitCode: 0 }
      if (args[0] === 'gain') return { stdout: EMPTY_GAIN_JSON, stderr: '', exitCode: 0 }
      return { stdout: '', stderr: '', exitCode: 0 }
    }
  })
  main.setRuntimeForTest(harness.runtime)

  const host = mockHost({ settings: { refreshIntervalSeconds: 45, language: 'auto' } })
  const worker = await mountWorker(main, { host })

  const state = await worker.request('rtk.getState')
  assert.equal(state.rtkAvailable, true)
  assert.equal(state.refreshIntervalSeconds, 45)
  assert.equal(state.stats?.summary.totalCommands, 0)
  assert.deepEqual(state.stats?.daily, [])
  assert.deepEqual(state.stats?.recent, [])

  const statusCalls = host.callsOf('statusBar.update')
  assert.ok(statusCalls.length >= 1)
  const latestStatus = statusCalls[statusCalls.length - 1] as Record<string, unknown>
  assert.equal(latestStatus.id, 'rtk-status')
  assert.equal(latestStatus.text, 'RTK ON · 0 条记录')
  assert.equal(latestStatus.tone, 'success')
  assert.deepEqual(worker.refusals, [])
  await worker.deactivate()
})

test('toggles Antigravity hooks.json losslessly while preserving structure and updating status bar', async () => {
  const hooksFile = antigravityHooksPath(HOME)
  const harness = createFakeRuntime({
    systemLocale: 'zh-CN',
    files: {
      [hooksFile]: DEFAULT_AGY_HOOKS,
      [`${HOME}/.cursor/hooks.json`]: JSON.stringify({
        hooks: { preToolUse: [{ command: 'rtk hook cursor', matcher: 'Shell' }] }
      }),
      [`${HOME}/.config/opencode/plugins/rtk.ts`]: '// opencode plugin',
      [`${HOME}/.gemini/settings.json`]: JSON.stringify({
        hooks: { BeforeTool: [{ hooks: [{ command: '/mock-home/.gemini/hooks/rtk-hook-gemini.sh' }] }] }
      }),
      [`${HOME}/.codex/hooks.json`]: JSON.stringify({
        hooks: { PreToolUse: [{ hooks: [{ command: 'rtk hook codex' }] }] }
      })
    }
  })
  main.setRuntimeForTest(harness.runtime)

  const host = mockHost()
  const worker = await mountWorker(main, { host })

  // Startup status bar shows ON + savings in Chinese
  const initialStatus = host.callsOf('statusBar.update')[0] as Record<string, unknown>
  assert.equal(initialStatus.text, 'RTK ON · 省 136 (72%)')
  assert.equal(initialStatus.tone, 'success')

  // Disable Antigravity
  const offRes = await worker.request('rtk.toggleAntigravity', { enabled: false })
  assert.match(offRes.message, /新会话或重开会话生效/)
  const afterOffJson = JSON.parse(harness.files.get(hooksFile) ?? '{}')
  assert.equal(afterOffJson['rtk-rewrite'].enabled, false)
  assert.equal(afterOffJson['rtk-rewrite'].PreToolUse[0].matcher, 'run_command')
  assert.equal(
    afterOffJson['rtk-rewrite'].PreToolUse[0].hooks[0].command,
    '/opt/homebrew/bin/rtk hook antigravity'
  )

  const offStatusCalls = host.callsOf('statusBar.update')
  const offStatus = offStatusCalls[offStatusCalls.length - 1] as Record<string, unknown>
  assert.equal(offStatus.text, 'RTK OFF')
  assert.equal(offStatus.tone, 'neutral')

  // Verify structured detailCode and agent detection
  const byId = new Map(offRes.snapshot.agents.map((a) => [a.id, a]))
  assert.equal(byId.get('antigravity')?.enabled, false)
  assert.equal(byId.get('antigravity')?.detailCode, 'antigravity.disabled')
  assert.equal(byId.get('claude')?.enabled, false)
  assert.equal(byId.get('claude')?.detailCode, 'not_configured')
  assert.equal(byId.get('cursor')?.enabled, true)
  assert.equal(byId.get('cursor')?.detailCode, 'cursor.configured')
  assert.equal(byId.get('opencode')?.enabled, true)
  assert.equal(byId.get('opencode')?.detailCode, 'opencode.configured')
  assert.equal(byId.get('gemini')?.enabled, true)
  assert.equal(byId.get('gemini')?.detailCode, 'gemini.configured')
  assert.equal(byId.get('codex')?.enabled, true)
  assert.equal(byId.get('codex')?.detailCode, 'codex.configured')

  // Command palette toggle turns it back ON
  const cmdResult = await worker.command('rtk.toggleAntigravity')
  assert.match(String(cmdResult), /已开启/)
  const afterOnJson = JSON.parse(harness.files.get(hooksFile) ?? '{}')
  assert.equal(afterOnJson['rtk-rewrite'].enabled, true)
  assert.ok(host.callsOf('notifications.show').length >= 2)
  assert.deepEqual(worker.refusals, [])
  await worker.deactivate()
})

test('adapts worker status bar, notifications, and persisted panel locale between English and Chinese', async () => {
  const hooksFile = antigravityHooksPath(HOME)
  const harness = createFakeRuntime({
    systemLocale: 'en-US',
    files: { [hooksFile]: DEFAULT_AGY_HOOKS }
  })
  main.setRuntimeForTest(harness.runtime)

  // 1. Auto mode with en-US system locale -> English output
  const enHost = mockHost({ settings: { language: 'auto' } })
  const enWorker = await mountWorker(main, { host: enHost })

  const enStatus = enHost.callsOf('statusBar.update')[0] as Record<string, unknown>
  assert.equal(enStatus.text, 'RTK ON · 136 saved (72%)')
  assert.match(String(enStatus.tooltip), /136 tokens saved/)

  const toggleOffEn = await enWorker.request('rtk.toggleAntigravity', {
    enabled: false,
    locale: 'en-US'
  })
  assert.match(toggleOffEn.message, /Antigravity RTK disabled/)
  assert.equal(enHost.data().storage.lastLocale, 'en-US')

  // Panel sends zh-CN locale -> worker persists lastLocale and switches to Chinese in auto mode
  const stateZh = await enWorker.request('rtk.getState', { locale: 'zh-CN' })
  assert.equal(stateZh.rtkAvailable, true)
  assert.equal(enHost.data().storage.lastLocale, 'zh-CN')
  const toggleOnZh = await enWorker.command('rtk.toggleAntigravity')
  assert.match(String(toggleOnZh), /Antigravity RTK 已开启/)
  assert.deepEqual(enWorker.refusals, [])
  await enWorker.deactivate()

  // 2. Manual override: language = 'en' overrides zh-CN system & cached locale
  const overrideEnHost = mockHost({
    settings: { language: 'en' },
    storage: { lastLocale: 'zh-CN' }
  })
  const overrideEnWorker = await mountWorker(main, { host: overrideEnHost })
  const overrideEnStatus = overrideEnHost.callsOf('statusBar.update')[0] as Record<string, unknown>
  assert.equal(overrideEnStatus.text, 'RTK ON · 136 saved (72%)')
  const refreshEn = await overrideEnWorker.command('rtk.refresh')
  assert.equal(refreshEn, 'RTK ON · 136 saved (72%)')
  assert.deepEqual(overrideEnWorker.refusals, [])
  await overrideEnWorker.deactivate()

  // 3. Manual override: language = 'zh' overrides en-US system & cached locale
  const overrideZhHost = mockHost({
    settings: { language: 'zh' },
    storage: { lastLocale: 'en-US' }
  })
  const overrideZhWorker = await mountWorker(main, { host: overrideZhHost })
  const overrideZhStatus = overrideZhHost.callsOf('statusBar.update')[0] as Record<string, unknown>
  assert.equal(overrideZhStatus.text, 'RTK ON · 省 136 (72%)')
  const refreshZh = await overrideZhWorker.command('rtk.refresh')
  assert.equal(refreshZh, 'RTK ON · 省 136 (72%)')
  assert.deepEqual(overrideZhWorker.refusals, [])
  await overrideZhWorker.deactivate()
})

test('installs Antigravity plugin via rtk init and hardens absolute command path when missing', async () => {
  const hooksFile = antigravityHooksPath(HOME)
  const harness = createFakeRuntime({
    systemLocale: 'zh-CN',
    files: {},
    onExec(_binary, args, files) {
      if (args[0] === '--version') return { stdout: 'rtk 1.4.0\n', stderr: '', exitCode: 0 }
      if (args[0] === 'gain') return { stdout: EMPTY_GAIN_JSON, stderr: '', exitCode: 0 }
      if (args[0] === 'init' && args.includes('antigravity')) {
        files.set(
          hooksFile,
          JSON.stringify({
            'rtk-rewrite': {
              enabled: true,
              PreToolUse: [
                {
                  matcher: 'run_command',
                  hooks: [{ type: 'command', command: 'rtk hook antigravity', timeout: 10 }]
                }
              ]
            }
          })
        )
        return { stdout: 'initialized\n', stderr: '', exitCode: 0 }
      }
      return { stdout: '', stderr: '', exitCode: 0 }
    }
  })
  main.setRuntimeForTest(harness.runtime)

  const host = mockHost()
  const worker = await mountWorker(main, { host })

  const res = await worker.request('rtk.toggleAntigravity', { enabled: true })
  assert.match(res.message, /加固绝对路径/)
  assert.ok(
    harness.execCalls.some(
      (c) =>
        c.binary === '/opt/homebrew/bin/rtk' &&
        c.args.join(' ') === 'init -g --agent antigravity --auto-patch'
    )
  )

  const written = JSON.parse(harness.files.get(hooksFile) ?? '{}')
  assert.equal(written['rtk-rewrite'].enabled, true)
  assert.equal(
    written['rtk-rewrite'].PreToolUse[0].hooks[0].command,
    '/opt/homebrew/bin/rtk hook antigravity'
  )
  assert.deepEqual(worker.refusals, [])
  await worker.deactivate()
})

test('supports toggling other agents and resetting stats via rtk CLI', async () => {
  let resetCalled = false
  const harness = createFakeRuntime({
    systemLocale: 'zh-CN',
    files: { [antigravityHooksPath(HOME)]: DEFAULT_AGY_HOOKS },
    onExec(_binary, args) {
      if (args[0] === '--version') return { stdout: 'rtk 1.4.0\n', stderr: '', exitCode: 0 }
      if (args[0] === 'gain' && args.includes('--reset')) {
        resetCalled = true
        return { stdout: 'reset ok\n', stderr: '', exitCode: 0 }
      }
      if (args[0] === 'gain') {
        return { stdout: resetCalled ? EMPTY_GAIN_JSON : SAMPLE_GAIN_JSON, stderr: '', exitCode: 0 }
      }
      return { stdout: 'ok\n', stderr: '', exitCode: 0 }
    }
  })
  main.setRuntimeForTest(harness.runtime)

  const host = mockHost()
  const worker = await mountWorker(main, { host })

  await worker.request('rtk.toggleAgent', { agent: 'codex', enabled: true })
  assert.ok(
    harness.execCalls.some((c) => c.args.join(' ') === 'init -g --codex'),
    'codex install must not pass --auto-patch'
  )

  await worker.request('rtk.toggleAgent', { agent: 'cursor', enabled: false })
  assert.ok(harness.execCalls.some((c) => c.args.join(' ') === 'init -g --agent cursor --uninstall'))

  const resetRes = await worker.request('rtk.resetStats')
  assert.ok(harness.execCalls.some((c) => c.args.join(' ') === 'gain --reset --yes'))
  assert.equal(resetRes.snapshot.stats?.summary.totalCommands, 0)

  const refreshText = await worker.command('rtk.refresh')
  assert.equal(refreshText, 'RTK ON · 0 条记录')
  assert.deepEqual(worker.refusals, [])
  await worker.deactivate()
})

test('degrades gracefully when rtk binary is missing or gain output is malformed', async () => {
  const missingHarness = createFakeRuntime({ executables: [], systemLocale: 'zh-CN' })
  main.setRuntimeForTest(missingHarness.runtime)

  const host = mockHost()
  const worker = await mountWorker(main, { host })
  const missingState = await worker.request('rtk.getState')
  assert.equal(missingState.rtkAvailable, false)
  assert.equal(missingState.stats, null)
  assert.ok(missingState.statsError)

  const barZh = formatStatusBar(missingState, 'zh')
  assert.equal(barZh.text, 'RTK 未安装')
  assert.equal(barZh.tone, 'warning')
  const barEn = formatStatusBar(missingState, 'en')
  assert.equal(barEn.text, 'RTK Missing')
  assert.equal(barEn.tone, 'warning')
  assert.deepEqual(worker.refusals, [])
  await worker.deactivate()

  // Malformed JSON fallback in English
  const badJsonHarness = createFakeRuntime({
    systemLocale: 'en-US',
    files: { [antigravityHooksPath(HOME)]: DEFAULT_AGY_HOOKS },
    onExec(_binary, args) {
      if (args[0] === '--version') return { stdout: 'rtk 1.4.0\n', stderr: '', exitCode: 0 }
      if (args[0] === 'gain') return { stdout: '{not-json', stderr: '', exitCode: 0 }
      return { stdout: '', stderr: '', exitCode: 0 }
    }
  })
  main.setRuntimeForTest(badJsonHarness.runtime)

  const host2 = mockHost()
  const worker2 = await mountWorker(main, { host: host2 })
  const badState = await worker2.request('rtk.getState')
  assert.equal(badState.rtkAvailable, true)
  assert.equal(badState.stats, null)
  assert.match(badState.statsError ?? '', /Failed to parse statistics/)
  assert.deepEqual(worker2.refusals, [])
  await worker2.deactivate()
})
