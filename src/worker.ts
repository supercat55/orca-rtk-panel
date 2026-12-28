import type { Disposable, OrcaWorkerApi } from 'orca/worker'
import {
  detectSystemLocale,
  getMessages,
  normalizeLanguageSetting,
  resolveLanguage,
  type LanguageSetting,
  type ResolvedLanguage
} from './i18n.ts'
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
const STORAGE_LAST_LOCALE = 'lastLocale'
const SETTING_REFRESH_INTERVAL = 'refreshIntervalSeconds'
const SETTING_LANGUAGE = 'language'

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
let currentLanguageSetting: LanguageSetting = 'auto'
let cachedLocale: string | null = null

function clearPollTimer(): void {
  if (pollTimer !== null) {
    clearInterval(pollTimer)
    pollTimer = null
  }
}

function resolveWorkerLanguage(): ResolvedLanguage {
  const runtime = getRuntime()
  const fallbackLocale = runtime.systemLocale ? runtime.systemLocale() : detectSystemLocale()
  const effectiveLocale = cachedLocale || fallbackLocale
  return resolveLanguage(currentLanguageSetting, effectiveLocale)
}

async function recordPanelLocale(orca: OrcaWorkerApi, locale: unknown): Promise<void> {
  if (typeof locale !== 'string') return
  const trimmed = locale.trim()
  if (!trimmed || trimmed === cachedLocale) return
  cachedLocale = trimmed
  try {
    await orca.storage.set(STORAGE_LAST_LOCALE, trimmed)
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err)
    orca.log(`Failed to persist locale: ${msg}`)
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
    orca.log(`Notification failed: ${msg}`)
  }
}

async function syncAndPublish(
  orca: OrcaWorkerApi,
  notice: string | null = null,
  lang: ResolvedLanguage = resolveWorkerLanguage()
): Promise<RtkSnapshot> {
  const snapshot = await collectSnapshot(getRuntime(), currentIntervalSeconds, notice, lang)
  if (!active) return snapshot

  try {
    await orca.host.call('statusBar.update', formatStatusBar(snapshot, lang))
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err)
    orca.log(`Status bar update failed: ${msg}`)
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
    orca.log(`Storage cache write failed: ${msg}`)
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

async function loadLanguageSetting(orca: OrcaWorkerApi): Promise<LanguageSetting> {
  try {
    const raw = await orca.settings.get(SETTING_LANGUAGE)
    return normalizeLanguageSetting(raw)
  } catch {
    return 'auto'
  }
}

async function loadCachedLocale(orca: OrcaWorkerApi): Promise<string | null> {
  try {
    const raw = await orca.storage.get(STORAGE_LAST_LOCALE)
    if (typeof raw === 'string' && raw.trim().length > 0) {
      return raw.trim()
    }
    return null
  } catch {
    return null
  }
}

export default async function activate(orca: OrcaWorkerApi): Promise<void> {
  await deactivate()
  active = true
  disposables = []

  const [intervalSeconds, languageSetting, storedLocale] = await Promise.all([
    loadRefreshInterval(orca),
    loadLanguageSetting(orca),
    loadCachedLocale(orca)
  ])
  currentIntervalSeconds = intervalSeconds
  currentLanguageSetting = languageSetting
  cachedLocale = storedLocale

  disposables.push(
    orca.settings.onDidChange((change) => {
      if (!active) return
      if (change.key === SETTING_REFRESH_INTERVAL) {
        void loadRefreshInterval(orca).then((nextSeconds) => {
          if (!active) return
          schedulePolling(orca, nextSeconds)
          void syncAndPublish(orca, null)
        })
        return
      }
      if (change.key === SETTING_LANGUAGE) {
        void loadLanguageSetting(orca).then((nextLang) => {
          if (!active) return
          currentLanguageSetting = nextLang
          void syncAndPublish(orca, null)
        })
      }
    })
  )

  disposables.push(
    orca.panels.handle('rtk.getState', async (input) => {
      await recordPanelLocale(orca, input?.locale)
      return syncAndPublish(orca, null)
    })
  )

  disposables.push(
    orca.panels.handle('rtk.toggleAntigravity', async (input) => {
      await recordPanelLocale(orca, input?.locale)
      const lang = resolveWorkerLanguage()
      const res = await setAntigravityEnabled(getRuntime(), input?.enabled, lang)
      const snapshot = await syncAndPublish(orca, res.message, lang)
      await notify(orca, res.message)
      return { snapshot, message: res.message }
    })
  )

  disposables.push(
    orca.panels.handle('rtk.toggleAgent', async (input) => {
      await recordPanelLocale(orca, input?.locale)
      const lang = resolveWorkerLanguage()
      const agent: ManagedAgentId = input.agent
      const message = await toggleManagedAgent(getRuntime(), agent, input.enabled, lang)
      const snapshot = await syncAndPublish(orca, message, lang)
      await notify(orca, message)
      return { snapshot, message }
    })
  )

  disposables.push(
    orca.panels.handle('rtk.resetStats', async (input) => {
      await recordPanelLocale(orca, input?.locale)
      const lang = resolveWorkerLanguage()
      const message = await resetRtkStats(getRuntime(), lang)
      const snapshot = await syncAndPublish(orca, message, lang)
      await notify(orca, message)
      return { snapshot, message }
    })
  )

  disposables.push(
    orca.commands.register('rtk.toggleAntigravity', async () => {
      const lang = resolveWorkerLanguage()
      const res = await setAntigravityEnabled(getRuntime(), undefined, lang)
      await syncAndPublish(orca, res.message, lang)
      await notify(orca, res.message)
      return res.message
    })
  )

  disposables.push(
    orca.commands.register('rtk.refresh', async () => {
      const lang = resolveWorkerLanguage()
      const snapshot = await syncAndPublish(orca, getMessages(lang).refreshNotice, lang)
      const status = formatStatusBar(snapshot, lang)
      return status.text
    })
  )

  schedulePolling(orca, currentIntervalSeconds)
  await syncAndPublish(orca, null)
}

export async function deactivate(): Promise<void> {
  active = false
  clearPollTimer()
  currentIntervalSeconds = DEFAULT_REFRESH_SECONDS
  currentLanguageSetting = 'auto'
  cachedLocale = null
  for (const d of disposables) {
    try {
      d.dispose()
    } catch {
      // ignore cleanup errors
    }
  }
  disposables = []
}
