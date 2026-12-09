export class ActionFailure extends Error {
  constructor(code, message) {
    super(message)
    this.code = code
  }
}

export const fail = (code, message) => {
  throw new ActionFailure(code, message)
}

const STORE_KEY = '_gauzyStore'
const PAGE = 'app.html'

const parse = (text) => {
  try {
    return text ? JSON.parse(text) : null
  } catch {
    return text
  }
}

const messageOf = (data) => {
  if (Array.isArray(data?.message)) return data.message.join('; ')
  if (typeof data?.message === 'string') return data.message
  return typeof data === 'string' && data ? data.slice(0, 300) : null
}

export async function session({ organizationRequired = true } = {}) {
  const store = parse(localStorage.getItem(STORE_KEY)) ?? {}
  const token = store.persist?.token
  const user = store.app?.user
  if (!token || !user) fail('not_signed_in', '请先在 Gauzy 窗口里登录')
  const me = await fetch('/api/user/me', { headers: { Authorization: `Bearer ${token}` } })
  if (!me.ok) fail('not_signed_in', '登录已失效，请先在 Gauzy 窗口里重新登录')
  const ctx = { token, userId: user.id, tenantId: user.tenantId, organization: null }
  const selected = store.app?.selectedOrganization
  ctx.organization = selected?.id ? selected : ((await organizationsOf(ctx)).find((item) => item.isDefault) ?? null)
  if (organizationRequired && !ctx.organization) fail('no_organization', '还没有组织，先建一个组织')
  return ctx
}

const request = async (ctx, path, { method = 'GET', body } = {}) => {
  const res = await fetch(`/api${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${ctx.token}`,
      'Tenant-Id': ctx.tenantId,
      ...(ctx.organization && { 'Organization-Id': ctx.organization.id }),
      'Content-Type': 'application/json',
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  if (res.ok) return res
  const data = parse(await res.text())
  if (res.status === 401) fail('not_signed_in', '登录已失效，请先在 Gauzy 窗口里重新登录')
  if (res.status === 403) fail('forbidden', messageOf(data) ?? '当前账号没有权限做这件事')
  fail('upstream_error', messageOf(data) ?? `Gauzy 返回 ${res.status}`)
}

export const api = async (ctx, path, options) => parse(await (await request(ctx, path, options)).text())

export const apiBytes = async (ctx, path) => new Uint8Array(await (await request(ctx, path)).arrayBuffer())

export const scope = (ctx, extra = {}) =>
  new URLSearchParams({
    'where[organizationId]': ctx.organization.id,
    'where[tenantId]': ctx.tenantId,
    ...extra,
  }).toString()

export function pick(items, wanted, kind, nameOf = (item) => item.name) {
  const key = String(wanted).trim()
  const byId = items.find((item) => item.id === key)
  if (byId) return byId
  const named = items.filter((item) => nameOf(item).toLowerCase() === key.toLowerCase())
  if (named.length === 1) return named[0]
  if (named.length > 1) {
    fail('ambiguous', `有 ${named.length} 个${kind}叫“${key}”，请用编号：${named.map((i) => i.id).join('、')}`)
  }
  const known = items.map(nameOf).slice(0, 20).join('、')
  fail('not_found', `没有叫“${key}”的${kind}${known ? `；现有：${known}` : ''}`)
}

export function text(args, key, { required = true, max = 255, pattern, hint } = {}) {
  const value = args[key]
  if (value === undefined || value === null || value === '') {
    if (required) fail('bad_args', `缺少参数 ${key}`)
    return undefined
  }
  if (typeof value !== 'string') fail('bad_args', `参数 ${key} 应为文字`)
  const trimmed = value.trim()
  if (!trimmed || trimmed.length > max) fail('bad_args', `参数 ${key} 不能为空，且不超过 ${max} 个字符`)
  if (pattern && !pattern.test(trimmed)) fail('bad_args', `参数 ${key} 格式不对${hint ? `：${hint}` : ''}`)
  return trimmed
}

export function time(args, key, { required = true } = {}) {
  const value = text(args, key, { required, max: 40 })
  if (value === undefined) return undefined
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) fail('bad_args', `参数 ${key} 应为日期时间，如 2026-12-04T09:00:00+08:00`)
  return date
}

export function navigate(route) {
  history.pushState(null, '', `/${PAGE}#/pages/${route}`)
  dispatchEvent(new PopStateEvent('popstate', { state: null }))
}

export function reloadAt(route, prepare) {
  setTimeout(() => {
    prepare?.()
    history.replaceState(null, '', `/${PAGE}#/pages/${route}`)
    location.reload()
  }, 300)
}

function saveTimer(change) {
  const store = parse(localStorage.getItem(STORE_KEY)) ?? {}
  store.timer = { ...store.timer, ...change(store.timer ?? {}) }
  localStorage.setItem(STORE_KEY, JSON.stringify(store))
}

export const rememberRunningTimer = (config) =>
  saveTimer((timer) => ({ running: true, timerConfig: { ...timer.timerConfig, ...config } }))

export const forgetRunningTimer = () => saveTimer(() => ({ running: false }))

export async function organizationsOf(ctx) {
  const query = new URLSearchParams({
    'relations[]': 'organization',
    'where[userId]': ctx.userId,
    'where[tenantId]': ctx.tenantId,
  })
  const { items } = await api(ctx, `/user-organization?${query}`)
  return items.map((item) => item.organization).filter(Boolean)
}
