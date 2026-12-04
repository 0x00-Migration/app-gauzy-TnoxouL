import { clientsFromCsv, importClients } from '../features/client-import.js'
import { openedNote, readText, saveDocument, tryOpen } from '../features/files.js'
import { exportInvoicePdf } from '../features/invoice-pdf.js'
import { clientStatement, overdueInvoices, statementCsv, statementName } from '../features/receivables.js'
import { api, fail, navigate, pick, scope, session, text } from '../gauzy.js'
import { findClient } from './contacts.js'

const FOLDERS = ['documents', 'downloads']
const DATE = /^\d{4}-\d{2}-\d{2}$/

const day = (args, key, fallback) => {
  const value = text(args, key, { required: false, max: 10, pattern: DATE, hint: '应为 YYYY-MM-DD' })
  return value ?? fallback
}

const findInvoice = async (ctx, wanted) => {
  const query = scope(ctx, { 'where[isEstimate]': 'false', 'relations[]': 'toContact', take: '100' })
  const { items } = await api(ctx, `/invoices/pagination?${query}`)
  return pick(items, String(wanted), '发票', (invoice) => String(invoice.invoiceNumber))
}

export async function export_invoice_pdf(args) {
  const wanted = text(args, 'invoice', { max: 60 })
  const ctx = await session()
  const invoice = await findInvoice(ctx, wanted)
  const result = await exportInvoicePdf(ctx, invoice, { open: args.open !== false })
  return { ...result, summary: `已把 ${result.number} 号发票存为“文档”里的 ${result.file}${openedNote(result)}` }
}

export async function client_statement(args) {
  const wanted = text(args, 'client', { max: 100 })
  const today = new Date().toISOString().slice(0, 10)
  const from = day(args, 'from', `${today.slice(0, 4)}-01-01`)
  const to = day(args, 'to', today)
  if (from > to) fail('bad_args', 'from 不能晚于 to')
  const ctx = await session()
  const statement = await clientStatement(ctx, await findClient(ctx, wanted), { from, to })
  const file = args.save === false ? null : await saveDocument(statementName(statement), statementCsv(statement))
  const opening = file && args.open ? await tryOpen(file) : { opened: false }
  const { total, paid, due } = statement.totals
  const amounts = `金额 ${total}，已付 ${paid}，未付 ${due} ${statement.currency}`
  const saved = file ? `；对账单已存到“文档”：${file}${openedNote(opening)}` : ''
  return {
    ...statement,
    file,
    ...opening,
    summary: `${statement.client} 在 ${from} 至 ${to} 共 ${statement.invoices.length} 张发票，${amounts}${saved}`,
  }
}

export async function overdue_invoices() {
  const ctx = await session()
  const invoices = await overdueInvoices(ctx)
  if (invoices.length) navigate('accounting/invoices')
  const lines = invoices
    .slice(0, 5)
    .map((i) => `${i.number} 号 ${i.client} 逾期 ${i.days_overdue} 天，未付 ${i.due} ${i.currency}`)
  return {
    invoices,
    summary: invoices.length ? `有 ${invoices.length} 张发票逾期：${lines.join('；')}` : '没有逾期的发票',
  }
}

export async function import_clients(args, call) {
  const file = text(args, 'file', { max: 200 })
  const folder = args.folder ?? 'documents'
  if (!FOLDERS.includes(folder)) fail('bad_args', `参数 folder 只能是 ${FOLDERS.join('、')}`)
  const { clients, skipped } = clientsFromCsv(
    await readText(folder, file).catch(() =>
      fail('not_found', `“${folder === 'documents' ? '文档' : '下载'}”里没有 ${file}`),
    ),
  )
  if (args.preview)
    return { clients, skipped, summary: `${file} 里有 ${clients.length} 个可导入的客户，跳过 ${skipped.length} 行` }
  if (!clients.length)
    fail(
      'nothing_to_do',
      `${file} 里没有可导入的客户${skipped.length ? `：${skipped.map((s) => `第 ${s.line} 行${s.reason}`).join('；')}` : ''}`,
    )
  const ctx = await session()
  const { added, duplicates } = await importClients(ctx, clients, (done, name) =>
    call.progress(done, name ? `添加 ${name}` : '完成'),
  )
  navigate('contacts/clients')
  const existed = duplicates.length ? `，${duplicates.length} 个已存在没有重复添加` : ''
  const dropped = skipped.length ? `，跳过 ${skipped.length} 行` : ''
  return {
    added,
    duplicates,
    skipped,
    summary: `从 ${file} 导入 ${added.length} 个客户${existed}${dropped}`,
  }
}
