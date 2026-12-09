import {
  api,
  fail,
  forgetRunningTimer,
  navigate,
  reloadAt,
  rememberRunningTimer,
  session,
  text,
  time,
} from '../gauzy.js'
import { clientsOf, findClient, myEmployee } from './contacts.js'

const DAY = 86_400_000
const TIMESHEET = 'employees/timesheets/daily'

export const statusOf = (ctx) => {
  const query = new URLSearchParams({ tenantId: ctx.tenantId, organizationId: ctx.organization.id, source: 'BROWSER' })
  return api(ctx, `/timesheet/timer/status?${query}`)
}

const base = (ctx) => ({
  tenantId: ctx.tenantId,
  organizationId: ctx.organization.id,
  logType: 'TRACKED',
  source: 'BROWSER',
})

const spoken = (total) => {
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const s = total % 60
  return [h && `${h} 小时`, m && `${m} 分`, (s || (!h && !m)) && `${s} 秒`].filter(Boolean).join(' ')
}

const seconds = (from, to) => Math.max(0, Math.round((new Date(to) - new Date(from)) / 1000))

export async function timer_status() {
  const ctx = await session()
  const status = await statusOf(ctx)
  const log = status.lastLog
  const running = Boolean(status.running)
  const clients = running && log?.organizationContactId ? await clientsOf(ctx) : []
  const client = clients.find((c) => c.id === log?.organizationContactId)?.name ?? null
  return {
    running,
    started_at: running ? log?.startedAt : null,
    description: running ? (log?.description ?? null) : null,
    client,
    seconds_today: status.duration ?? 0,
    summary: running ? `正在计时${client ? `（客户 ${client}）` : ''}，开始于 ${log?.startedAt}` : '当前没有在计时',
  }
}

export async function start_timer(args) {
  const description = text(args, 'description', { required: false, max: 500 })
  const wanted = text(args, 'client', { required: false, max: 100 })
  const ctx = await session()
  if ((await statusOf(ctx)).running) fail('already_running', '已经在计时，先停止再开始新的计时')
  const client = wanted ? await findClient(ctx, wanted) : null
  const config = {
    ...base(ctx),
    organizationContactId: client?.id ?? null,
    projectId: null,
    taskId: null,
    organizationTeamId: null,
    description: description ?? '',
    isBillable: true,
    startedAt: new Date().toISOString(),
  }
  await api(ctx, '/timesheet/timer/start', { method: 'POST', body: config })
  reloadAt('dashboard', () => rememberRunningTimer(config))
  const summary = `已开始计时${client ? `（客户 ${client.name}）` : ''}`
  return { started_at: config.startedAt, client: client?.name ?? null, summary }
}

export async function stop_timer() {
  const ctx = await session()
  const status = await statusOf(ctx)
  const log = status.lastLog
  if (!status.running || !log) fail('not_running', '当前没有在计时')
  const stoppedAt = new Date().toISOString()
  await api(ctx, '/timesheet/timer/stop', {
    method: 'POST',
    body: {
      ...base(ctx),
      organizationContactId: log.organizationContactId ?? undefined,
      projectId: log.projectId ?? undefined,
      description: log.description ?? undefined,
      isBillable: log.isBillable ?? true,
      startedAt: log.startedAt,
      stoppedAt,
    },
  })
  reloadAt(TIMESHEET, forgetRunningTimer)
  const spent = seconds(log.startedAt, stoppedAt)
  return { seconds: spent, summary: `已停止计时，这段记了 ${spoken(spent)}` }
}

export async function log_time(args) {
  const start = time(args, 'start')
  const end = time(args, 'end')
  if (end <= start) fail('bad_args', '结束时间要晚于开始时间')
  if (end - start > DAY) fail('bad_args', '一段工时不能超过 24 小时')
  const description = text(args, 'description', { required: false, max: 500 })
  const wanted = text(args, 'client', { required: false, max: 100 })
  const ctx = await session()
  const [employee, client] = await Promise.all([myEmployee(ctx), wanted ? findClient(ctx, wanted) : null])
  const made = await api(ctx, '/timesheet/time-log', {
    method: 'POST',
    body: {
      ...base(ctx),
      logType: 'MANUAL',
      employeeId: employee.id,
      organizationContactId: client?.id,
      description,
      isBillable: true,
      startedAt: start.toISOString(),
      stoppedAt: end.toISOString(),
    },
  })
  navigate(TIMESHEET)
  const spent = seconds(start, end)
  return { id: made.id, seconds: spent, summary: `已补记 ${spoken(spent)}${client ? `（客户 ${client.name}）` : ''}` }
}

export async function list_time_logs(args) {
  const to = time(args, 'to', { required: false }) ?? new Date()
  const from = time(args, 'from', { required: false }) ?? new Date(to - 7 * DAY)
  if (to <= from) fail('bad_args', '参数 to 要晚于 from')
  const wanted = text(args, 'client', { required: false, max: 100 })
  const ctx = await session()
  const client = wanted ? await findClient(ctx, wanted) : null
  const query = new URLSearchParams({
    organizationId: ctx.organization.id,
    tenantId: ctx.tenantId,
    startDate: from.toISOString(),
    endDate: to.toISOString(),
    'relations[]': 'organizationContact',
  })
  const logs = (await api(ctx, `/timesheet/time-log?${query}`))
    .filter((log) => !client || log.organizationContactId === client.id)
    .map((log) => ({
      id: log.id,
      description: log.description ?? null,
      client: log.organizationContact?.name ?? null,
      start: log.startedAt,
      end: log.stoppedAt,
      seconds: log.duration ?? seconds(log.startedAt, log.stoppedAt),
      type: log.logType,
    }))
  navigate(TIMESHEET)
  const total = logs.reduce((sum, log) => sum + log.seconds, 0)
  return { logs, summary: `${logs.length} 条工时，共 ${spoken(total)}` }
}
