import {
  atom,
  Badge,
  Box,
  Button,
  Callout,
  Card,
  Collapsible,
  EmptyState,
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
import type { AgentStatus, ManagedAgentId, RtkSnapshot } from './protocol.ts'

const snapshotAtom = atom<RtkSnapshot | null>(null)
const loadingAtom = atom<boolean>(true)
const refreshingAtom = atom<boolean>(false)
const busyKeyAtom = atom<string | null>(null)
const confirmResetAtom = atom<boolean>(false)
const activeTabAtom = atom('activeStatsTab', 'daily', { persist: 'plugin' })
const noticeAtom = atom<string | null>(null)
const errorAtom = atom<string | null>(null)

function extractErrorMessage(err: unknown): string {
  if (err instanceof Error && err.message) return err.message
  return String(err)
}

async function fetchState(): Promise<void> {
  set(refreshingAtom, true)
  set(errorAtom, null)
  try {
    const data = await plugin.request('rtk.getState', { force: true })
    set(snapshotAtom, data)
    if (data.notice) set(noticeAtom, data.notice)
  } catch (err: unknown) {
    set(errorAtom, `加载状态失败：${extractErrorMessage(err)}`)
  } finally {
    set(loadingAtom, false)
    set(refreshingAtom, false)
  }
}

async function handleAntigravityToggle(nextEnabled: boolean): Promise<void> {
  set(busyKeyAtom, 'antigravity')
  set(errorAtom, null)
  try {
    const res = await plugin.request('rtk.toggleAntigravity', { enabled: nextEnabled })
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
    const res = await plugin.request('rtk.toggleAgent', { agent, enabled: nextEnabled })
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
    const res = await plugin.request('rtk.resetStats')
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
    plugin.on('rtk.updated', (next) => {
      set(snapshotAtom, next)
      set(loadingAtom, false)
      if (next.notice) set(noticeAtom, next.notice)
    })
  )
  void fetchState()
}

const DAILY_COLUMNS: readonly TableColumn[] = [
  { key: 'date', label: '日期', width: 'sm' },
  { key: 'commands', label: '次数', align: 'end', width: 'xs' },
  { key: 'saved', label: '节省', align: 'end', width: 'sm' },
  { key: 'pct', label: '压缩率', align: 'end', width: 'xs' }
]

const WEEKLY_COLUMNS: readonly TableColumn[] = [
  { key: 'week', label: '周期', width: 'md' },
  { key: 'commands', label: '次数', align: 'end', width: 'xs' },
  { key: 'saved', label: '节省', align: 'end', width: 'sm' },
  { key: 'pct', label: '压缩率', align: 'end', width: 'xs' }
]

const RANKING_COLUMNS: readonly TableColumn[] = [
  { key: 'command', label: '命令', minWidth: 'sm' },
  { key: 'count', label: '次数', align: 'end', width: 'xs' },
  { key: 'saved', label: '节省', align: 'end', width: 'sm' },
  { key: 'pct', label: '压缩率', align: 'end', width: 'xs', hideBelow: 'sm' }
]

const RECENT_COLUMNS: readonly TableColumn[] = [
  { key: 'command', label: '命令', minWidth: 'sm' },
  { key: 'tokens', label: '原→压', align: 'end', width: 'sm', hideBelow: 'sm' },
  { key: 'saved', label: '节省', align: 'end', width: 'xs' },
  { key: 'time', label: '时间', align: 'end', width: 'sm' }
]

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
  busyKey: string | null
) {
  const isBusy = busyKey !== null
  const agentId = agent.id as ManagedAgentId
  const nextEnabled = !agent.enabled
  return (
    <ListItem
      key={agent.id}
      title={agent.name}
      description={agent.detail}
      icon="bot"
    >
      <Row gap="xs" align="center" justify="end">
        <Badge tone={agent.enabled ? 'success' : 'neutral'}>
          {agent.enabled ? '已启用' : '未安装'}
        </Badge>
        <Button
          key={`agent-toggle-${agent.id}`}
          size="xs"
          variant={agent.enabled ? 'ghost' : 'outline'}
          tone={agent.enabled ? 'danger' : 'accent'}
          tooltip={`为 ${agent.name} ${agent.enabled ? '卸载' : '安装'} RTK`}
          disabled={!rtkAvailable || isBusy}
          onPress={() => handleManagedAgentToggle(agentId, nextEnabled)}
        >
          {busyKey === agent.id ? '处理中…' : agent.enabled ? '卸载' : '安装'}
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

  if (loading && snapshot === null) {
    return (
      <Stack gap="md">
        <Row justify="between" align="center">
          <Heading level={2}>RTK Manager</Heading>
          <Badge tone="neutral">加载中</Badge>
        </Row>
        <Skeleton shape="block" label="正在读取 RTK 状态与用量统计" />
        <Skeleton shape="text" lines={3} label="正在加载 Agent 列表" />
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
  const headerStatus = !rtkAvailable ? '未安装' : agy?.enabled ? '已开启' : '已关闭'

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
          label="手动刷新"
          tooltip="立即刷新 RTK 状态与统计"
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
            刷新周期 {snapshot.refreshIntervalSeconds}s
          </Text>
          <Text size="xs" muted>
            更新于 <RelativeTime at={snapshot.updatedAt} format="short" muted />
          </Text>
        </Row>
      ) : null}

      {error ? (
        <Callout tone="danger" title="操作失败" icon="error">
          <Text size="xs">{error}</Text>
        </Callout>
      ) : null}

      {notice ? (
        <Callout tone="accent" title="状态提示" icon="info">
          <Row justify="between" align="center" gap="xs">
            <Text size="xs">{notice}</Text>
            <Button size="xs" variant="ghost" onPress={() => set(noticeAtom, null)}>
              知道了
            </Button>
          </Row>
        </Callout>
      ) : null}

      {!rtkAvailable ? (
        <Callout tone="warning" title="未检测到 RTK" icon="warning">
          <Stack gap="xs">
            <Text size="xs">
              未在 /opt/homebrew/bin/rtk、/usr/local/bin/rtk 或 PATH 中找到 rtk 可执行文件。
            </Text>
            <Text size="xs" muted>
              请先安装 rtk（如 brew install rtk），完成后点击右上角刷新按钮。
            </Text>
          </Stack>
        </Callout>
      ) : null}

      <Card title="RTK 开关控制" description="管理各编码 Agent 的命令拦截与压缩插件">
        <Stack gap="sm">
          <Box padding="sm" border={agy?.enabled ? 'success' : true} radius="md" gap="xs">
            <Row justify="between" align="center" gap="sm">
              <Switch
                label="Antigravity（主开关）"
                checked={agy?.enabled ?? false}
                disabled={busyKey !== null || (!agy?.installed && !rtkAvailable)}
                onChange={(checked) => {
                  void handleAntigravityToggle(checked)
                }}
              />
              <Badge tone={agy?.enabled ? 'success' : agy?.installed ? 'neutral' : 'warning'}>
                {agy?.enabled ? '已开启' : agy?.installed ? '已关闭' : '未安装'}
              </Badge>
            </Row>
            <Text size="xs" muted>
              {agy?.installed
                ? '直接读写 hooks.json 无损秒切 · 切换后新会话或重开会话生效'
                : '首次开启将自动初始化插件并加固绝对路径 · 新会话生效'}
            </Text>
          </Box>

          <Collapsible
            title={`其他 Agent（${enabledOtherCount}/${otherAgents.length} 已启用）`}
            description="Claude Code、Cursor、OpenCode、Gemini CLI、Codex"
            defaultOpen
          >
            <List label="其他 Agent RTK 状态">
              {otherAgents.map((agent) => renderManagedAgentRow(agent, rtkAvailable, busyKey))}
            </List>
          </Collapsible>
        </Stack>
      </Card>

      <Card title="Token 节省用量看板" description="实时统计 RTK 拦截压缩后的 Token 节省收益">
        <Stack gap="sm">
          {snapshot?.statsError && rtkAvailable ? (
            <Callout tone="warning" title="统计暂不可用" icon="warning">
              <Text size="xs">{snapshot.statsError}</Text>
            </Callout>
          ) : null}

          <Grid columns={2} gap="sm">
            <MetricTile
              label="累计节省 Token"
              value={summary ? formatTokens(summary.totalSaved) : '0'}
              tone={summary && summary.totalSaved > 0 ? 'success' : 'neutral'}
            />
            <MetricTile
              label="平均压缩率"
              value={summary ? formatPercent(summary.avgSavingsPct) : '0%'}
              tone={summary && summary.avgSavingsPct > 0 ? 'accent' : 'neutral'}
            />
            <MetricTile
              label="已优化命令"
              value={summary ? `${summary.totalCommands} 次` : '0 次'}
              sub={
                summary && summary.avgTimeMs > 0 ? `平均耗时 ${summary.avgTimeMs}ms` : undefined
              }
            />
            <MetricTile
              label="原始 / 压缩后"
              value={
                summary
                  ? `${formatTokens(summary.totalInput)} / ${formatTokens(summary.totalOutput)}`
                  : '0 / 0'
              }
            />
          </Grid>

          {!rtkAvailable ? (
            <EmptyState
              title="尚未安装 RTK"
              description="安装并启用 RTK 后，此处将实时展示每日/每周节省趋势与命令排行。"
              icon="zap"
            />
          ) : !summary || summary.totalCommands === 0 ? (
            <EmptyState
              title="暂无 Token 节省统计"
              description="启用 RTK 并在新会话中执行终端命令后，统计数据将自动汇集于此。"
              icon="bar-chart-3"
            />
          ) : (
            <Tabs
              label="统计明细视图"
              value={activeTab}
              onChange={(value) => set(activeTabAtom, value)}
            >
              <Tab value="daily" label="每日" icon="calendar">
                <Table
                  label="每日节省统计"
                  columns={DAILY_COLUMNS}
                  rows={dailyRows}
                  emptyText="暂无每日数据"
                  maxHeight="md"
                />
              </Tab>
              <Tab value="weekly" label="每周" icon="bar-chart-3">
                <Table
                  label="每周节省统计"
                  columns={WEEKLY_COLUMNS}
                  rows={weeklyRows}
                  emptyText="暂无每周数据"
                  maxHeight="md"
                />
              </Tab>
              <Tab value="ranking" label="命令排行" icon="activity">
                <Table
                  label="按命令分组节省排行"
                  columns={RANKING_COLUMNS}
                  rows={rankingRows}
                  emptyText="暂无命令排行"
                  maxHeight="md"
                />
              </Tab>
              <Tab value="recent" label="最近拦截" icon="terminal">
                <Table
                  label="最近拦截命令记录"
                  columns={RECENT_COLUMNS}
                  rows={recentRows}
                  emptyText="暂无拦截记录"
                  maxHeight="md"
                />
              </Tab>
            </Tabs>
          )}

          <Separator />

          {confirmReset ? (
            <Callout tone="warning" title="确认重置全部统计？" icon="warning">
              <Stack gap="xs">
                <Text size="xs">
                  此操作将调用 rtk gain --reset --yes 清空所有历史节省数据，且不可撤销。
                </Text>
                <Row gap="xs">
                  <Button
                    size="xs"
                    tone="danger"
                    disabled={busyKey !== null}
                    onPress={handleConfirmReset}
                  >
                    {busyKey === 'reset' ? '重置中…' : '确认重置'}
                  </Button>
                  <Button
                    size="xs"
                    variant="ghost"
                    disabled={busyKey !== null}
                    onPress={() => set(confirmResetAtom, false)}
                  >
                    取消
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
                {refreshing ? '刷新中…' : '手动刷新'}
              </Button>
              <Button
                size="sm"
                variant="outline"
                tone="danger"
                icon="delete"
                disabled={!rtkAvailable || busyKey !== null || !summary || summary.totalCommands === 0}
                onPress={() => set(confirmResetAtom, true)}
              >
                重置统计
              </Button>
            </Row>
          )}
        </Stack>
      </Card>
    </Stack>
  )
}
