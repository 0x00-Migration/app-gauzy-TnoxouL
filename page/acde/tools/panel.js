import { clientsOf } from '../actions/contacts.js'
import { clientsFromCsv, importClients } from '../features/client-import.js'
import { chooseText, openedNote, saveDocument, tryOpen } from '../features/files.js'
import { exportInvoicePdf } from '../features/invoice-pdf.js'
import { clientStatement, overdueInvoices, statementCsv, statementName } from '../features/receivables.js'
import { api, navigate, scope, session } from '../gauzy.js'
import { attempt, button, h, section, statusLine, toast } from './ui.js'

const PANEL = 'dopamePanel'
const CSV_FILTER = [{ name: 'CSV', globs: ['*.csv'] }]
const DATE = /^\d{4}-\d{2}-\d{2}$/

const select = (label, options) =>
  h(
    'select',
    { class: 'dopameSelect', 'aria-label': label },
    options.map(([value, text]) => h('option', { value }, text)),
  )

const dateInput = (label, value) =>
  h('input', {
    type: 'text',
    class: 'dopameInput',
    'aria-label': `${label}（YYYY-MM-DD）`,
    value,
    size: 10,
    inputmode: 'numeric',
  })

async function invoiceSection(ctx) {
  const status = statusLine()
  const query = scope(ctx, { 'where[isEstimate]': 'false', 'relations[]': 'toContact', take: '100' })
  const { items } = await api(ctx, `/invoices/pagination?${query}`)
  const options = items.map((i) => [
    i.id,
    `${i.invoiceNumber} 号 ${i.toContact?.name ?? ''} ${i.totalValue} ${i.currency}`,
  ])
  const which = select('发票', options)
  const save = button('存为 PDF 并打开', () =>
    attempt(status, async () => {
      const result = await exportInvoicePdf(
        ctx,
        items.find((i) => i.id === which.value),
      )
      return `已存到“文档”：${result.file}${openedNote(result)}`
    }),
  )
  save.disabled = !options.length
  return section('发票导出 PDF', which, save, status)
}

async function statementSection(ctx) {
  const status = statusLine()
  const clients = await clientsOf(ctx)
  const today = new Date().toISOString().slice(0, 10)
  const client = select(
    '客户',
    clients.map((c) => [c.id, c.name]),
  )
  const from = dateInput('开票日期起', `${today.slice(0, 4)}-01-01`)
  const to = dateInput('开票日期止', today)
  const make = button('生成对账单并打开', () =>
    attempt(status, async () => {
      if (!DATE.test(from.value) || !DATE.test(to.value)) return '日期要写成 YYYY-MM-DD'
      const chosen = clients.find((c) => c.id === client.value)
      const statement = await clientStatement(ctx, chosen, { from: from.value, to: to.value })
      const file = await saveDocument(statementName(statement), statementCsv(statement))
      const opening = await tryOpen(file)
      const { total, paid, due } = statement.totals
      return `${statement.invoices.length} 张发票，金额 ${total}，已付 ${paid}，未付 ${due}；已存到“文档”：${file}${openedNote(opening)}`
    }),
  )
  make.disabled = !clients.length
  return section('客户对账单', client, from, to, make, status)
}

function overdueSection(ctx, closePanel) {
  const status = statusLine()
  const list = h('ul', { class: 'dopameList' })
  const row = (i) =>
    h(
      'li',
      {},
      h('span', {}, `${i.number} 号 ${i.client}：逾期 ${i.days_overdue} 天，未付 ${i.due} ${i.currency}`),
      button(
        '查看',
        () => {
          navigate(`accounting/invoices/view/${i.id}`)
          closePanel()
        },
        { 'aria-label': `查看 ${i.number} 号发票` },
      ),
    )
  const refresh = button(
    '刷新',
    () =>
      attempt(status, async () => {
        const invoices = await overdueInvoices(ctx)
        list.replaceChildren(...invoices.map(row))
        return invoices.length ? `${invoices.length} 张发票逾期未付` : '没有逾期的发票'
      }),
    { 'aria-label': '刷新逾期发票' },
  )
  refresh.click()
  return section('逾期提醒', refresh, status, list)
}

function importSection(ctx) {
  const status = statusLine()
  const list = h('ul', { class: 'dopameList' })
  let pending = []
  const run = button(
    '导入',
    () =>
      attempt(status, async () => {
        const { added, duplicates } = await importClients(ctx, pending, (_, name) => {
          status.textContent = name ? `添加 ${name}` : '完成'
        })
        pending = []
        run.disabled = true
        list.replaceChildren()
        return `已导入 ${added.length} 个客户${duplicates.length ? `，${duplicates.length} 个已存在：${duplicates.join('、')}` : ''}`
      }),
    { disabled: '', 'aria-label': '导入客户' },
  )
  const choose = button('选择 CSV 文件…', () =>
    attempt(status, async () => {
      const chosen = await chooseText('选择客户 CSV', CSV_FILTER)
      if (!chosen) return '没有选文件'
      const { clients, skipped } = clientsFromCsv(chosen.text)
      pending = clients
      run.disabled = !clients.length
      list.replaceChildren(
        ...clients.map((c) => h('li', {}, [c.name, c.email, c.phone].filter(Boolean).join('，'))),
        ...skipped.map((s) => h('li', {}, `第 ${s.line} 行跳过：${s.reason}`)),
      )
      return `${chosen.name}：${clients.length} 个可导入，跳过 ${skipped.length} 行`
    }),
  )
  return section('从 CSV 导入客户', choose, run, status, list)
}

export async function openPanel() {
  document.querySelector(`.${PANEL}`)?.remove()
  try {
    const ctx = await session()
    const close = () => panel.remove()
    const panel = h(
      'div',
      { class: PANEL, role: 'dialog', 'aria-label': 'Dopame 工具' },
      h(
        'div',
        { class: 'dopamePanelBody' },
        h('header', {}, h('h2', {}, 'Dopame 工具'), button('关闭', close, { 'aria-label': '关闭 Dopame 工具' })),
        await invoiceSection(ctx),
        await statementSection(ctx),
        overdueSection(ctx, close),
        importSection(ctx),
      ),
    )
    panel.addEventListener('keydown', (event) => event.key === 'Escape' && close())
    document.body.append(panel)
  } catch (error) {
    toast(error.message)
  }
}
