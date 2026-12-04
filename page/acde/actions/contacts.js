import { api, fail, navigate, pick, scope, session, text } from '../gauzy.js'

export const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const PAGE_SIZE = '100'

const fullName = (user) => [user?.firstName, user?.lastName].filter(Boolean).join(' ')

export async function clientsOf(ctx) {
  const { items } = await api(ctx, `/organization-contact/pagination?${scope(ctx, { take: PAGE_SIZE })}`)
  return items
    .filter((contact) => contact.contactType === 'CLIENT')
    .map((contact) => ({ id: contact.id, name: contact.name, email: contact.primaryEmail ?? null }))
}

export async function employeesOf(ctx) {
  const { items } = await api(ctx, `/employee/pagination?${scope(ctx, { take: PAGE_SIZE, 'relations[]': 'user' })}`)
  return items.map((employee) => ({
    id: employee.id,
    userId: employee.user?.id ?? null,
    name: fullName(employee.user),
    email: employee.user?.email ?? null,
  }))
}

export const findClient = async (ctx, wanted) => pick(await clientsOf(ctx), wanted, '客户')

export async function myEmployee(ctx) {
  const mine = (await employeesOf(ctx)).find((employee) => employee.userId === ctx.userId)
  if (!mine) fail('not_employee', '当前账号在这个组织里没有员工身份，不能记工时')
  return mine
}

export async function add_employee(args) {
  const firstName = text(args, 'first_name', { max: 60 })
  const lastName = text(args, 'last_name', { required: false, max: 60 }) ?? ''
  const email = text(args, 'email', { max: 120, pattern: EMAIL, hint: '应为电子邮件地址' })
  const password = text(args, 'password', { max: 100 })
  if (password.length < 6) fail('bad_args', '参数 password 至少 6 个字符')
  const ctx = await session()
  const made = await api(ctx, '/employee', {
    method: 'POST',
    body: {
      user: { firstName, lastName, email, tenantId: ctx.tenantId },
      password,
      organizationId: ctx.organization.id,
      tenantId: ctx.tenantId,
      startedWorkOn: new Date().toISOString(),
    },
  })
  navigate('employees')
  const name = [firstName, lastName].filter(Boolean).join(' ')
  return { id: made.id, name, email, summary: `已在“${ctx.organization.name}”添加员工 ${name}（${email}），可用该邮箱和密码登录` }
}

export const createClient = (ctx, { name, email, phone }) =>
  api(ctx, '/organization-contact', {
    method: 'POST',
    body: {
      name,
      primaryEmail: email,
      primaryPhone: phone,
      contactType: 'CLIENT',
      organizationId: ctx.organization.id,
      tenantId: ctx.tenantId,
    },
  })

export async function add_client(args) {
  const name = text(args, 'name', { max: 100 })
  const email = text(args, 'email', { required: false, max: 120, pattern: EMAIL, hint: '应为电子邮件地址' })
  const phone = text(args, 'phone', { required: false, max: 40 })
  const ctx = await session()
  const made = await createClient(ctx, { name, email, phone })
  navigate('contacts/clients')
  return { id: made.id, name, summary: `已在“${ctx.organization.name}”添加客户 ${name}` }
}

export async function find_contacts(args) {
  const name = text(args, 'name', { required: false, max: 100 })?.toLowerCase()
  const kind = args.kind ?? 'all'
  if (!['client', 'employee', 'all'].includes(kind)) fail('bad_args', '参数 kind 只能是 client、employee 或 all')
  const ctx = await session()
  const clients = kind === 'employee' ? [] : (await clientsOf(ctx)).map((c) => ({ ...c, kind: 'client' }))
  const employees =
    kind === 'client' ? [] : (await employeesOf(ctx)).map(({ userId, ...e }) => ({ ...e, kind: 'employee' }))
  const contacts = [...clients, ...employees].filter((c) => !name || c.name.toLowerCase().includes(name))
  return { contacts, summary: `找到 ${contacts.length} 个联系人` }
}
