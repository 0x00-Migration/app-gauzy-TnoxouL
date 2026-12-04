import { api, fail, navigate, scope, session, text, time } from '../gauzy.js'
import { findClient } from './contacts.js'

const DAY = 86_400_000
const MAX_ITEMS = 100
const STATUSES = ['DRAFT', 'SENT', 'VIEWED', 'FULLY_PAID', 'PARTIALLY_PAID', 'OVERPAID', 'VOID', 'ACCEPTED', 'REJECTED']

const isNumber = (value) => typeof value === 'number' && Number.isFinite(value)
const round = (value) => Math.round(value * 100) / 100

const itemsOf = (args) => {
  const { items } = args
  if (!Array.isArray(items) || !items.length || items.length > MAX_ITEMS) {
    fail('bad_args', `参数 items 应为 1 到 ${MAX_ITEMS} 项 {description, price, quantity}`)
  }
  return items.map((item, index) => {
    const description = text(item ?? {}, 'description', { max: 500 })
    const { price, quantity } = item
    if (!isNumber(price) || price < 0) fail('bad_args', `items[${index}].price 应为不小于 0 的数`)
    if (!isNumber(quantity) || quantity <= 0) fail('bad_args', `items[${index}].quantity 应为大于 0 的数`)
    return { description, price, quantity, totalValue: round(price * quantity) }
  })
}


export async function create_invoice(args) {
  const wanted = text(args, 'client', { max: 100 })
  const items = itemsOf(args)
  const due = time(args, 'due_date', { required: false }) ?? new Date(Date.now() + 30 * DAY)
  const ctx = await session()
  const { id: clientId } = await findClient(ctx, wanted)
  const [contact, highest] = await Promise.all([
    api(ctx, `/organization-contact/${clientId}`),
    api(ctx, `/invoices/highest?organizationId=${ctx.organization.id}&tenantId=${ctx.tenantId}`),
  ])
  const total = round(items.reduce((sum, item) => sum + item.totalValue, 0))
  const scoped = { organizationId: ctx.organization.id, tenantId: ctx.tenantId }
  const invoice = await api(ctx, '/invoices', {
    method: 'POST',
    body: {
      ...scoped,
      invoiceNumber: Number(highest?.max ?? 0) + 1,
      invoiceDate: new Date().toISOString(),
      dueDate: due.toISOString(),
      currency: ctx.organization.currency,
      discountValue: 0,
      discountType: 'PERCENT',
      tax: 0,
      tax2: 0,
      taxType: 'PERCENT',
      tax2Type: 'PERCENT',
      taxCalculationType: 'SIMPLE',
      terms: '',
      paid: false,
      totalValue: total,
      toContact: contact,
      organizationContactId: contact.id,
      fromOrganization: ctx.organization,
      invoiceType: 'DETAILED_ITEMS',
      tags: [],
      isEstimate: false,
      status: 'DRAFT',
      isArchived: false,
    },
  })
  await api(ctx, `/invoice-item/bulk/${invoice.id}`, {
    method: 'POST',
    body: items.map((item) => ({ ...item, ...scoped, invoiceId: invoice.id, applyTax: false, applyDiscount: false })),
  })
  navigate(`accounting/invoices/view/${invoice.id}`)
  return {
    id: invoice.id,
    number: invoice.invoiceNumber,
    client: contact.name,
    total,
    currency: invoice.currency,
    summary: `已给 ${contact.name} 开出 ${invoice.invoiceNumber} 号发票（草稿），${items.length} 项，合计 ${total} ${invoice.currency}`,
  }
}

export async function list_invoices(args) {
  const wanted = text(args, 'client', { required: false, max: 100 })
  const status = text(args, 'status', { required: false, max: 20 })?.toUpperCase()
  if (status && !STATUSES.includes(status)) fail('bad_args', `参数 status 只能是 ${STATUSES.join('、')}`)
  const ctx = await session()
  const client = wanted ? await findClient(ctx, wanted) : null
  const query = scope(ctx, { 'where[isEstimate]': 'false', 'relations[]': 'toContact', take: '100' })
  const { items } = await api(ctx, `/invoices/pagination?${query}`)
  const invoices = items
    .filter((invoice) => (!client || invoice.toContact?.id === client.id) && (!status || invoice.status === status))
    .map((invoice) => ({
      id: invoice.id,
      number: invoice.invoiceNumber,
      client: invoice.toContact?.name ?? null,
      status: invoice.status,
      total: invoice.totalValue,
      currency: invoice.currency,
      due_date: invoice.dueDate,
    }))
  navigate('accounting/invoices')
  return { invoices, summary: `找到 ${invoices.length} 张发票` }
}
