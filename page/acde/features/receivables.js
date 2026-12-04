import { api, scope } from '../gauzy.js'
import { toCsv } from './csv.js'
import { safeName } from './files.js'

const DAY = 86_400_000
const SETTLED = ['FULLY_PAID', 'OVERPAID', 'VOID']
const round = (value) => Math.round(value * 100) / 100
const pad = (n) => String(n).padStart(2, '0')

export const localDay = (value) => {
  if (!value) return null
  const date = new Date(value)
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

const invoicesOf = async (ctx) => {
  const query = scope(ctx, { 'where[isEstimate]': 'false', 'relations[]': 'toContact', take: '100' })
  return (await api(ctx, `/invoices/pagination?${query}`)).items
}

const describe = (invoice) => {
  const total = Number(invoice.totalValue ?? 0)
  const paid = Number(invoice.alreadyPaid ?? 0)
  return {
    id: invoice.id,
    number: invoice.invoiceNumber,
    client: invoice.toContact?.name ?? null,
    status: invoice.status,
    invoice_date: localDay(invoice.invoiceDate),
    due_date: localDay(invoice.dueDate),
    total: round(total),
    paid: round(paid),
    due: SETTLED.includes(invoice.status) || invoice.paid ? 0 : round(total - paid),
    currency: invoice.currency,
  }
}

export async function overdueInvoices(ctx, now = new Date()) {
  return (await invoicesOf(ctx))
    .map(describe)
    .filter((i) => i.status !== 'DRAFT' && i.due > 0 && i.due_date && i.due_date < localDay(now))
    .map((i) => ({ ...i, days_overdue: Math.round((new Date(localDay(now)) - new Date(i.due_date)) / DAY) }))
    .sort((a, b) => b.days_overdue - a.days_overdue)
}

export async function clientStatement(ctx, client, { from, to }) {
  const inPeriod = (date) => date && date >= from && date <= to
  const invoices = (await invoicesOf(ctx))
    .filter((i) => i.toContact?.id === client.id && i.status !== 'VOID')
    .map(describe)
    .filter((i) => inPeriod(i.invoice_date))
    .sort((a, b) => a.invoice_date.localeCompare(b.invoice_date))
  const sum = (key) => round(invoices.reduce((total, i) => total + i[key], 0))
  return {
    client: client.name,
    from,
    to,
    currency: ctx.organization.currency,
    invoices,
    totals: { total: sum('total'), paid: sum('paid'), due: sum('due') },
  }
}

export function statementCsv(statement) {
  const { totals } = statement
  return toCsv([
    ['客户', statement.client],
    ['期间', `${statement.from} 至 ${statement.to}`],
    ['币种', statement.currency],
    [],
    ['发票号', '开票日期', '到期日', '状态', '金额', '已付', '未付'],
    ...statement.invoices.map((i) => [i.number, i.invoice_date, i.due_date, i.status, i.total, i.paid, i.due]),
    ['合计', '', '', '', totals.total, totals.paid, totals.due],
  ])
}

export const statementName = (statement) =>
  safeName(`对账单 ${statement.client} ${statement.from} 至 ${statement.to}.csv`)
