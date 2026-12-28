import {
  atom,
  Badge,
  Box,
  Button,
  Callout,
  Card,
  Collapsible,
  EmptyState,
  env,
  Grid,
  Heading,
  IconButton,
  List,
  ListItem,
  plugin,
  read,
  RelativeTime,
  Row,
  Separator,
  set,
  settings,
  Skeleton,
  Stack,
  Switch,
  Tab,
  Table,
  Tabs,
  Text,
  type PanelContext,
  type TableColumn,
  type TableRow
} from 'orca'
import { formatPercent, formatTokens } from './format.ts'
import {
  formatAgentDetail,
  getMessages,
  normalizeLanguageSetting,
  resolveLanguage,
  type LanguageSetting,
  type Messages,
  type ResolvedLanguage
} from './i18n.ts'
import type { AgentStatus, ManagedAgentId, RtkSnapshot } from './protocol.ts'

const SETTING_LANGUAGE = 'language'

const snapshotAtom = atom<RtkSnapshot | null>(null)
const loadingAtom = atom<boolean>(true)
const refreshingAtom = atom<boolean>(false)
const busyKeyAtom = atom<string | null>(null)
const confirmResetAtom = atom<boolean>(false)
const activeTabAtom = atom('activeStatsTab', 'daily', { persist: 'plugin' })
const noticeAtom = atom<string | null>(null)
const errorAtom = atom<string | null>(null)
const languageSettingAtom = atom<LanguageSetting>('auto')

function extractErrorMessage(err: unknown): string {
  if (err instanceof Error && err.message) return err.message
  return String(err)
}

function currentLanguage(): ResolvedLanguage {
  return resolveLanguage(read(languageSettingAtom), env.locale)
}

async function syncLanguageSetting(): Promise<void> {
  try {
    const raw = await settings.get(SETTING_LANGUAGE)
    set(languageSettingAtom, normalizeLanguageSetting(raw))
  } catch {
    set(languageSettingAtom, 'auto')
  }
}

async function fetchState(): Promise<void> {
  set(refreshingAtom, true)
  set(errorAtom, null)
  try {
    const data = await plugin.request('rtk.getState', {
      force: true,
      locale: env.locale
    })
    set(snapshotAtom, data)
    if (data.notice) set(noticeAtom, data.notice)
  } catch (err: unknown) {
    const t = getMessages(currentLanguage())
    set(errorAtom, t.loadStateFailed(extractErrorMessage(err)))
  } finally {
    set(loadingAtom, false)
    set(refreshingAtom, false)
  }
}

async function handleAntigravityToggle(nextEnabled: boolean): Promise<void> {
  set(busyKeyAtom, 'antigravity')
  set(errorAtom, null)
  try {
    const res = await plugin.request('rtk.toggleAntigravity', {
      enabled: nextEnabled,
      locale: env.locale
    })
    set(snapshotAtom, res.snapshot)
    set(noticeAtom, res.message)
  } catch (err: unknown) {
    set(errorAtom, extractErrorMessage(err))
  } finally {
    set(busyKeyAtom, null)
  }
}

async function handleManagedAgentToggle(agent: ManagedAgentId, nextEnabled: boolean): Promise<void> {
  set(busyKeyAtom, agent)
  set(errorAtom, null)
  try {
    const res = await plugin.request('rtk.toggleAgent', {
      agent,
      enabled: nextEnabled,
      locale: env.locale
    })
    set(snapshotAtom, res.snapshot)
    set(noticeAtom, res.message)
  } catch (err: unknown) {
    set(errorAtom, extractErrorMessage(err))
  } finally {
    set(busyKeyAtom, null)
  }
}

async function handleConfirmReset(): Promise<void> {
  set(busyKeyAtom, 'reset')
  set(errorAtom, null)
  try {
    const res = await plugin.request('rtk.resetStats', {
      locale: env.locale
    })
    set(snapshotAtom, res.snapshot)
    set(noticeAtom, res.message)
    set(confirmResetAtom, false)
  } catch (err: unknown) {
    set(errorAtom, extractErrorMessage(err))
  } finally {
    set(busyKeyAtom, null)
  }
}

export function setup(ctx: PanelContext): void {
  ctx.subscriptions.push(
    settings.onDidChange((change) => {
      if (change.key === SETTING_LANGUAGE) {
        void syncLanguageSetting()
      }
    }),
    plugin.on('rtk.updated', (next) => {
      set(snapshotAtom, next)
      set(loadingAtom, false)
      if (next.notice) set(noticeAtom, next.notice)
    })
  )
  void syncLanguageSetting()
  void fetchState()
}

function getDailyColumns(t: Messages): readonly TableColumn[] {
  return [
    { key: 'date', label: t.colDate, width: 'sm' },
    { key: 'commands', label: t.colRuns, align: 'end', width: 'xs' },
    { key: 'saved', label: t.colSaved, align: 'end', width: 'sm' },
    { key: 'pct', label: t.colRatio, align: 'end', width: 'xs' }
  ]
}

function getWeeklyColumns(t: Messages): readonly TableColumn[] {
  return [
    { key: 'week', label: t.colWeek, width: 'md' },
    { key: 'commands', label: t.colRuns, align: 'end', width: 'xs' },
    { key: 'saved', label: t.colSaved, align: 'end', width: 'sm' },
    { key: 'pct', label: t.colRatio, align: 'end', width: 'xs' }
  ]
}

function getRankingColumns(t: Messages): readonly TableColumn[] {
  return [
    { key: 'command', label: t.colCommand, minWidth: 'sm' },
    { key: 'count', label: t.colRuns, align: 'end', width: 'xs' },
    { key: 'saved', label: t.colSaved, align: 'end', width: 'sm' },
    { key: 'pct', label: t.colRatio, align: 'end', width: 'xs', hideBelow: 'sm' }
  ]
}

function getRecentColumns(t: Messages): readonly TableColumn[] {
  return [
    { key: 'command', label: t.colCommand, minWidth: 'sm' },
    { key: 'tokens', label: t.colTokens, align: 'end', width: 'sm', hideBelow: 'sm' },
    { key: 'saved', label: t.colSaved, align: 'end', width: 'xs' },
    { key: 'time', label: t.colTime, align: 'end', width: 'sm' }
  ]
}

function MetricTile(props: {
  label: string
  value: string
  sub?: string
  tone?: 'neutral' | 'accent' | 'success' | 'warning' | 'danger'
}) {
  return (
    <Box padding="sm" border radius="md" background="muted" gap="xs">
      <Text size="xs" muted>
        {props.label}
      </Text>
      <Text size="md" weight="semibold" tone={props.tone ?? 'neutral'}>
        {props.value}
      </Text>
      {props.sub ? (
        <Text size="xs" muted truncate>
          {props.sub}
        </Text>
      ) : null}
    </Box>
  )
}

function renderManagedAgentRow(
  agent: AgentStatus,
  rtkAvailable: boolean,
  busyKey: string | null,
  lang: ResolvedLanguage,
  t: Messages
) {
  const isBusy = busyKey !== null
  const agentId = agent.id as ManagedAgentId
  const nextEnabled = !agent.enabled
  return (
    <ListItem
      key={agent.id}
      title={agent.name}
      description={formatAgentDetail(agent.detailCode, lang)}
      icon="bot"
    >
      <Row gap="xs" align="center" justify="end">
        <Badge tone={agent.enabled ? 'success' : 'neutral'}>
          {agent.enabled ? t.agentStatusEnabled : t.agentStatusNotInstalled}
        </Badge>
        <Button
          key={`agent-toggle-${agent.id}`}
          size="xs"
          variant={agent.enabled ? 'ghost' : 'outline'}
          tone={agent.enabled ? 'danger' : 'accent'}
          tooltip={t.agentActionTooltip(agent.name, agent.enabled)}
          disabled={!rtkAvailable || isBusy}
          onPress={() => handleManagedAgentToggle(agentId, nextEnabled)}
        >
          {busyKey === agent.id
            ? t.agentWorking
            : agent.enabled
              ? t.agentUninstall
              : t.agentInstall}
        </Button>
      </Row>
    </ListItem>
  )
}

export default function Panel() {
  const snapshot = read(snapshotAtom)
  const loading = read(loadingAtom)
  const refreshing = read(refreshingAtom)
  const busyKey = read(busyKeyAtom)
  const confirmReset = read(confirmResetAtom)
  const activeTab = read(activeTabAtom)
  const notice = read(noticeAtom)
  const error = read(errorAtom)
  const languageSetting = read(languageSettingAtom)

  const lang = resolveLanguage(languageSetting, env.locale)
  const t = getMessages(lang)

  if (loading && snapshot === null) {
    return (
      <Stack gap="md">
        <Row justify="between" align="center">
          <Heading level={2}>RTK Manager</Heading>
          <Badge tone="neutral">{t.loading}</Badge>
        </Row>
        <Skeleton shape="block" label={t.loadingStateLabel} />
        <Skeleton shape="text" lines={3} label={t.loadingAgentsLabel} />
      </Stack>
    )
  }

  const agy = snapshot?.agents.find((a) => a.id === 'antigravity')
  const otherAgents = snapshot?.agents.filter((a) => a.id !== 'antigravity') ?? []
  const enabledOtherCount = otherAgents.filter((a) => a.enabled).length
  const rtkAvailable = snapshot?.rtkAvailable ?? false
  const stats = snapshot?.stats ?? null
  const summary = stats?.summary ?? null

  const headerTone = !rtkAvailable ? 'warning' : agy?.enabled ? 'success' : 'neutral'
  const headerStatus = !rtkAvailable
    ? t.statusNotInstalled
    : agy?.enabled
      ? t.statusEnabled
      : t.statusDisabled

  const dailyRows: TableRow[] = (stats?.daily ?? []).map((item) => ({
    key: item.date,
    cells: {
      date: item.date,
      commands: item.commands,
      saved: formatTokens(item.savedTokens),
      pct: formatPercent(item.savingsPct)
    }
  }))

  const weeklyRows: TableRow[] = (stats?.weekly ?? []).map((item) => ({
    key: `${item.weekStart}_${item.weekEnd}`,
    cells: {
      week: `${item.weekStart.slice(5)} ~ ${item.weekEnd.slice(5)}`,
      commands: item.commands,
      saved: formatTokens(item.savedTokens),
      pct: formatPercent(item.savingsPct)
    }
  }))

  const rankingRows: TableRow[] = (stats?.byCommand ?? []).map((item) => ({
    key: item.command,
    cells: {
      command: item.command,
      count: item.count,
      saved: formatTokens(item.savedTokens),
      pct: formatPercent(item.savingsPct)
    }
  }))

  const recentRows: TableRow[] = (stats?.recent ?? []).map((item) => ({
    key: String(item.id),
    cells: {
      command: item.command,
      tokens: `${formatTokens(item.inputTokens)}→${formatTokens(item.outputTokens)}`,
      saved: formatTokens(item.savedTokens),
      time:
        item.timestampMs !== null
          ? { type: 'relative', at: item.timestampMs, format: 'short' }
          : item.timestamp.slice(11, 19) || '-'
    }
  }))

  return (
    <Stack gap="md">
      <Row justify="between" align="center">
        <Row gap="xs" align="center">
          <Heading level={2}>RTK Manager</Heading>
          <Badge tone={headerTone}>{headerStatus}</Badge>
        </Row>
        <IconButton
          icon="refresh"
          label={t.refreshLabel}
          tooltip={t.refreshTooltip}
          variant="ghost"
          size="sm"
          disabled={refreshing || busyKey !== null}
          onPress={fetchState}
        />
      </Row>

      {snapshot ? (
        <Row justify="between" align="center" wrap>
          <Text size="xs" muted>
            {snapshot.rtkVersion ? `${snapshot.rtkVersion} · ` : ''}
            {t.refreshIntervalText(snapshot.refreshIntervalSeconds)}
          </Text>
          <Text size="xs" muted>
            {t.updatedAtPrefix}
            <RelativeTime at={snapshot.updatedAt} format="short" muted />
          </Text>
        </Row>
      ) : null}

      {error ? (
        <Callout tone="danger" title={t.errorTitle} icon="error">
          <Text size="xs">{error}</Text>
        </Callout>
      ) : null}

      {notice ? (
        <Callout tone="accent" title={t.noticeTitle} icon="info">
          <Row justify="between" align="center" gap="xs">
            <Text size="xs">{notice}</Text>
            <Button size="xs" variant="ghost" onPress={() => set(noticeAtom, null)}>
              {t.dismiss}
            </Button>
          </Row>
        </Callout>
      ) : null}

      {!rtkAvailable ? (
        <Callout tone="warning" title={t.rtkMissingTitle} icon="warning">
          <Stack gap="xs">
            <Text size="xs">{t.rtkMissingBody}</Text>
            <Text size="xs" muted>
              {t.rtkMissingHint}
            </Text>
          </Stack>
        </Callout>
      ) : null}

      <Card title={t.controlsTitle} description={t.controlsDescription}>
        <Stack gap="sm">
          <Box padding="sm" border={agy?.enabled ? 'success' : true} radius="md" gap="xs">
            <Row justify="between" align="center" gap="sm">
              <Switch
                label={t.antigravitySwitchLabel}
                checked={agy?.enabled ?? false}
                disabled={busyKey !== null || (!agy?.installed && !rtkAvailable)}
                onChange={(checked) => {
                  void handleAntigravityToggle(checked)
                }}
              />
              <Badge tone={agy?.enabled ? 'success' : agy?.installed ? 'neutral' : 'warning'}>
                {agy?.enabled
                  ? t.statusEnabled
                  : agy?.installed
                    ? t.statusDisabled
                    : t.statusNotInstalled}
              </Badge>
            </Row>
            <Text size="xs" muted>
              {agy?.installed ? t.antigravityInstalledDesc : t.antigravityUninstalledDesc}
            </Text>
          </Box>

          <Collapsible
            title={t.otherAgentsTitle(enabledOtherCount, otherAgents.length)}
            description={t.otherAgentsDescription}
            defaultOpen
          >
            <List label={t.otherAgentsListLabel}>
              {otherAgents.map((agent) =>
                renderManagedAgentRow(agent, rtkAvailable, busyKey, lang, t)
              )}
            </List>
          </Collapsible>
        </Stack>
      </Card>

      <Card title={t.dashboardTitle} description={t.dashboardDescription}>
        <Stack gap="sm">
          {snapshot?.statsError && rtkAvailable ? (
            <Callout tone="warning" title={t.statsUnavailableTitle} icon="warning">
              <Text size="xs">{snapshot.statsError}</Text>
            </Callout>
          ) : null}

          <Grid columns={2} gap="sm">
            <MetricTile
              label={t.kpiSavedLabel}
              value={summary ? formatTokens(summary.totalSaved) : '0'}
              tone={summary && summary.totalSaved > 0 ? 'success' : 'neutral'}
            />
            <MetricTile
              label={t.kpiAvgSavingsLabel}
              value={summary ? formatPercent(summary.avgSavingsPct) : '0%'}
              tone={summary && summary.avgSavingsPct > 0 ? 'accent' : 'neutral'}
            />
            <MetricTile
              label={t.kpiCommandsLabel}
              value={summary ? t.kpiCommandsValue(summary.totalCommands) : t.kpiCommandsValue(0)}
              sub={
                summary && summary.avgTimeMs > 0 ? t.kpiAvgTimeSub(summary.avgTimeMs) : undefined
              }
            />
            <MetricTile
              label={t.kpiRawCompressedLabel}
              value={
                summary
                  ? `${formatTokens(summary.totalInput)} / ${formatTokens(summary.totalOutput)}`
                  : '0 / 0'
              }
            />
          </Grid>

          {!rtkAvailable ? (
            <EmptyState
              title={t.emptyMissingTitle}
              description={t.emptyMissingDescription}
              icon="zap"
            />
          ) : !summary || summary.totalCommands === 0 ? (
            <EmptyState
              title={t.emptyStatsTitle}
              description={t.emptyStatsDescription}
              icon="bar-chart-3"
            />
          ) : (
            <Tabs
              label={t.statsTabsLabel}
              value={activeTab}
              onChange={(value) => set(activeTabAtom, value)}
            >
              <Tab value="daily" label={t.tabDaily} icon="calendar">
                <Table
                  label={t.tableDailyLabel}
                  columns={getDailyColumns(t)}
                  rows={dailyRows}
                  emptyText={t.emptyDailyText}
                  maxHeight="md"
                />
              </Tab>
              <Tab value="weekly" label={t.tabWeekly} icon="bar-chart-3">
                <Table
                  label={t.tableWeeklyLabel}
                  columns={getWeeklyColumns(t)}
                  rows={weeklyRows}
                  emptyText={t.emptyWeeklyText}
                  maxHeight="md"
                />
              </Tab>
              <Tab value="ranking" label={t.tabRanking} icon="activity">
                <Table
                  label={t.tableRankingLabel}
                  columns={getRankingColumns(t)}
                  rows={rankingRows}
                  emptyText={t.emptyRankingText}
                  maxHeight="md"
                />
              </Tab>
              <Tab value="recent" label={t.tabRecent} icon="terminal">
                <Table
                  label={t.tableRecentLabel}
                  columns={getRecentColumns(t)}
                  rows={recentRows}
                  emptyText={t.emptyRecentText}
                  maxHeight="md"
                />
              </Tab>
            </Tabs>
          )}

          <Separator />

          {confirmReset ? (
            <Callout tone="warning" title={t.confirmResetTitle} icon="warning">
              <Stack gap="xs">
                <Text size="xs">{t.confirmResetBody}</Text>
                <Row gap="xs">
                  <Button
                    size="xs"
                    tone="danger"
                    disabled={busyKey !== null}
                    onPress={handleConfirmReset}
                  >
                    {busyKey === 'reset' ? t.resettingAction : t.confirmResetAction}
                  </Button>
                  <Button
                    size="xs"
                    variant="ghost"
                    disabled={busyKey !== null}
                    onPress={() => set(confirmResetAtom, false)}
                  >
                    {t.cancel}
                  </Button>
                </Row>
              </Stack>
            </Callout>
          ) : (
            <Row justify="between" align="center" gap="xs">
              <Button
                size="sm"
                variant="outline"
                icon="refresh"
                disabled={refreshing || busyKey !== null}
                onPress={fetchState}
              >
                {refreshing ? t.refreshing : t.manualRefresh}
              </Button>
              <Button
                size="sm"
                variant="outline"
                tone="danger"
                icon="delete"
                disabled={
                  !rtkAvailable || busyKey !== null || !summary || summary.totalCommands === 0
                }
                onPress={() => set(confirmResetAtom, true)}
              >
                {t.resetStats}
              </Button>
            </Row>
          )}
        </Stack>
      </Card>
    </Stack>
  )
}
