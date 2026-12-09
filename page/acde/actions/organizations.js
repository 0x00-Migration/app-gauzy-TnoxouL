import { api, navigate, organizationsOf, session, text } from '../gauzy.js'

const CURRENCY = /^[A-Z]{3}$/

export async function list_organizations() {
  const ctx = await session({ organizationRequired: false })
  const organizations = (await organizationsOf(ctx)).map((organization) => ({
    id: organization.id,
    name: organization.name,
    currency: organization.currency,
    current: organization.id === ctx.organization?.id,
  }))
  navigate('organizations')
  return {
    organizations,
    summary: `共 ${organizations.length} 个组织，${ctx.organization ? `当前是“${ctx.organization.name}”` : '还没有选中组织'}`,
  }
}

export async function create_organization(args) {
  const name = text(args, 'name', { max: 100 })
  const currency =
    text(args, 'currency', { required: false, max: 3, pattern: CURRENCY, hint: '三个大写字母，如 CNY、USD' }) ?? 'CNY'
  const ctx = await session({ organizationRequired: false })
  const made = await api(ctx, '/organization', { method: 'POST', body: { name, currency, tenantId: ctx.tenantId } })
  navigate('organizations')
  return { id: made.id, name: made.name, currency: made.currency, summary: `已建组织“${made.name}”（币种 ${made.currency}）` }
}
