import { actions } from 'acde:actions'
import * as contacts from './actions/contacts.js'
import * as extras from './actions/extras.js'
import * as invoices from './actions/invoices.js'
import * as organizations from './actions/organizations.js'
import * as time from './actions/time.js'
import { ActionFailure } from './gauzy.js'

const HANDLERS = {
  list_organizations: organizations.list_organizations,
  create_organization: organizations.create_organization,
  add_employee: contacts.add_employee,
  add_client: contacts.add_client,
  find_contacts: contacts.find_contacts,
  timer_status: time.timer_status,
  start_timer: time.start_timer,
  stop_timer: time.stop_timer,
  log_time: time.log_time,
  list_time_logs: time.list_time_logs,
  create_invoice: invoices.create_invoice,
  list_invoices: invoices.list_invoices,
  export_invoice_pdf: extras.export_invoice_pdf,
  client_statement: extras.client_statement,
  overdue_invoices: extras.overdue_invoices,
  import_clients: extras.import_clients,
}

const NEXT = {
  add_client: () => ['用 start_timer 或 log_time 给这个客户记工时，用 create_invoice 给它开发票'],
  find_contacts: (out) => (out.contacts.length ? [] : ['没找到的话用 add_client 新建这个客户']),
  start_timer: () => ['做完用 stop_timer 停止计时'],
  stop_timer: () => ['用 list_time_logs 看工时，用 create_invoice 给客户开发票'],
  log_time: () => ['用 list_time_logs 看工时，用 create_invoice 给客户开发票'],
  create_invoice: () => ['用 export_invoice_pdf 把这张发票存成 PDF'],
  overdue_invoices: (out) => (out.invoices.length ? ['用 client_statement 给逾期的客户生成对账单'] : []),
  import_clients: (out) => (out.added ? [] : ['确认无误后去掉 preview 再调用一次，正式导入']),
}

const withNext = (name, output) => {
  const next = NEXT[name]?.(output) ?? []
  return next.length ? { ...output, next } : output
}

const asError = (error) =>
  error instanceof ActionFailure
    ? { error: { code: error.code, message: error.message } }
    : { error: { code: 'failed', message: String(error?.message ?? error) } }

for (const [name, run] of Object.entries(HANDLERS)) {
  actions.handle(name, async (args, call) => {
    try {
      return { ok: true, output: withNext(name, await run(args ?? {}, call)) }
    } catch (error) {
      return asError(error)
    }
  })
}
