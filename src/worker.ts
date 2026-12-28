import type { Disposable, OrcaWorkerApi } from 'orca/worker'
import type { ManagedAgentId, RtkSnapshot } from './protocol.ts'
import {
  clampRefreshInterval,
  collectSnapshot,
  createNodeRuntime,
  DEFAULT_REFRESH_SECONDS,
  formatStatusBar,
  resetRtkStats,
  setAntigravityEnabled,
  toggleManagedAgent,
  type RtkRuntime
} from './rtk-core.ts'

const STORAGE_LAST_SNAPSHOT = 'lastSnapshot'
const SETTING_REFRESH_INTERVAL = 'refreshIntervalSeconds'

let runtimeOverride: RtkRuntime | null = null

/** Test helper: inject a mock filesystem/CLI runtime so unit tests never touch host configs. */
export function setRuntimeForTest(runtime: RtkRuntime | null): void {
  runtimeOverride = runtime
}

function getRuntime(): RtkRuntime {
  return runtimeOverride ?? createNodeRuntime()
}

let active = false
let pollTimer: ReturnType<typeof setInterval> | null = null
let disposables: Disposable[] = []
let currentIntervalSeconds = DEFAULT_REFRESH_SECONDS

function clearPollTimer(): void {
  if (pollTimer !== null) {
    clearInterval(pollTimer)
    pollTimer = null
  }
}

async function notify(orca: OrcaWorkerApi, body: string): Promise<void> {
  if (!active) return
  try {
    await orca.host.call('notifications.show', {
      title: 'RTK Manager',
      body
    })
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err)
    orca.log(`通知发送失败: ${msg}`)
  }
}

async function syncAndPublish(
  orca: OrcaWorkerApi,
  notice: string | null = null
): Promise<RtkSnapshot> {
  const snapshot = await collectSnapshot(getRuntime(), currentIntervalSeconds, notice)
  if (!active) return snapshot

  try {
    await orca.host.call('statusBar.update', formatStatusBar(snapshot))
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err)
    orca.log(`状态栏更新失败: ${msg}`)
  }

  try {
    await orca.storage.set(STORAGE_LAST_SNAPSHOT, {
      updatedAt: snapshot.updatedAt,
      rtkAvailable: snapshot.rtkAvailable,
      totalSaved: snapshot.stats?.summary.totalSaved ?? 0,
      avgSavingsPct: snapshot.stats?.summary.avgSavingsPct ?? 0,
      totalCommands: snapshot.stats?.summary.totalCommands ?? 0
    })
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err)
    orca.log(`缓存写入失败: ${msg}`)
  }

  orca.panels.post('rtk.updated', snapshot)
  return snapshot
}

function schedulePolling(orca: OrcaWorkerApi, seconds: number): void {
  clearPollTimer()
  currentIntervalSeconds = seconds
  if (!active) return
  const timer = setInterval(() => {
    if (!active) return
    void syncAndPublish(orca, null)
  }, seconds * 1000)
  ;(timer as { unref?: () => void }).unref?.()
  pollTimer = timer
}

async function loadRefreshInterval(orca: OrcaWorkerApi): Promise<number> {
  try {
    const raw = await orca.settings.get(SETTING_REFRESH_INTERVAL)
    return clampRefreshInterval(raw)
  } catch {
    return DEFAULT_REFRESH_SECONDS
  }
}

export default async function activate(orca: OrcaWorkerApi): Promise<void> {
  await deactivate()
  active = true
  disposables = []

  currentIntervalSeconds = await loadRefreshInterval(orca)

  disposables.push(
    orca.settings.onDidChange((change) => {
      if (!active || change.key !== SETTING_REFRESH_INTERVAL) return
      void loadRefreshInterval(orca).then((nextSeconds) => {
        if (!active) return
        schedulePolling(orca, nextSeconds)
        void syncAndPublish(orca, null)
      })
    })
  )

  disposables.push(
    orca.panels.handle('rtk.getState', async () => {
      return syncAndPublish(orca, null)
    })
  )

  disposables.push(
    orca.panels.handle('rtk.toggleAntigravity', async (input) => {
      const res = await setAntigravityEnabled(getRuntime(), input?.enabled)
      const snapshot = await syncAndPublish(orca, res.message)
      await notify(orca, res.message)
      return { snapshot, message: res.message }
    })
  )

  disposables.push(
    orca.panels.handle('rtk.toggleAgent', async (input) => {
      const agent: ManagedAgentId = input.agent
      const message = await toggleManagedAgent(getRuntime(), agent, input.enabled)
      const snapshot = await syncAndPublish(orca, message)
      await notify(orca, message)
      return { snapshot, message }
    })
  )

  disposables.push(
    orca.panels.handle('rtk.resetStats', async () => {
      const message = await resetRtkStats(getRuntime())
      const snapshot = await syncAndPublish(orca, message)
      await notify(orca, message)
      return { snapshot, message }
    })
  )

  disposables.push(
    orca.commands.register('rtk.toggleAntigravity', async () => {
      const res = await setAntigravityEnabled(getRuntime())
      await syncAndPublish(orca, res.message)
      await notify(orca, res.message)
      return res.message
    })
  )

  disposables.push(
    orca.commands.register('rtk.refresh', async () => {
      const snapshot = await syncAndPublish(orca, '已刷新 RTK 用量统计')
      const status = formatStatusBar(snapshot)
      return status.text
    })
  )

  schedulePolling(orca, currentIntervalSeconds)
  await syncAndPublish(orca, null)
}

export async function deactivate(): Promise<void> {
  active = false
  clearPollTimer()
  for (const d of disposables) {
    try {
      d.dispose()
    } catch {
      // ignore cleanup errors
    }
  }
  disposables = []
}
