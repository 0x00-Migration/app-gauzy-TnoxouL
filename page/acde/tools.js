import { overdueInvoices } from './features/receivables.js'
import { startReminders } from './features/reminders.js'
import { session } from './gauzy.js'
import { notify } from './notify.js'
import { openPanel } from './tools/panel.js'
import { button } from './tools/ui.js'

const TOOLS = 'Dopame 工具'
const NOTIFIED = 'dopame.overdueNotified'

const label = (overdue) => (overdue ? `${TOOLS}（${overdue} 张逾期）` : TOOLS)

async function remindOverdue(tools) {
  const ctx = await session()
  const overdue = await overdueInvoices(ctx)
  tools.textContent = label(overdue.length)
  tools.setAttribute('aria-label', label(overdue.length))
  const key = `${NOTIFIED}.${ctx.organization.id}`
  const today = new Date().toISOString().slice(0, 10)
  if (!overdue.length || localStorage.getItem(key) === today) return
  localStorage.setItem(key, today)
  const total = Math.round(overdue.reduce((sum, i) => sum + i.due, 0) * 100) / 100
  const [oldest] = overdue
  const body = `共 ${total} ${oldest.currency}，最久的是 ${oldest.client} 的 ${oldest.number} 号，已逾期 ${oldest.days_overdue} 天`
  await notify(body, 'overdue', `Gauzy：${overdue.length} 张发票逾期未付`)
}

function mount() {
  const timer = document.querySelector('ngx-header .actions .timer-action')
  if (!timer || timer.parentElement.querySelector('.dopameToolsButton')) return
  const tools = button(TOOLS, openPanel, { class: 'dopameButton dopameToolsButton', 'aria-label': TOOLS })
  timer.before(tools)
  remindOverdue(tools).catch(() => {})
}

startReminders()
new MutationObserver(mount).observe(document.body, { childList: true, subtree: true })
mount()
