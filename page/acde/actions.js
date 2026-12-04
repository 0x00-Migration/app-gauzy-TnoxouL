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

const asError = (error) =>
  error instanceof ActionFailure
    ? { error: { code: error.code, message: error.message } }
    : { error: { code: 'failed', message: String(error?.message ?? error) } }

for (const [name, run] of Object.entries(HANDLERS)) {
  actions.handle(name, async (args, call) => {
    try {
      return { ok: true, output: await run(args ?? {}, call) }
    } catch (error) {
      return asError(error)
    }
  })
}
