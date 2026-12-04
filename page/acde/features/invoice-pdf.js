import { apiBytes } from '../gauzy.js'
import { safeName, saveDocument, tryOpen } from './files.js'

export async function exportInvoicePdf(ctx, invoice, { open = true } = {}) {
  const pdf = await apiBytes(ctx, `/invoices/download/${invoice.id}`)
  const name = safeName(`发票 ${invoice.invoiceNumber} ${invoice.toContact?.name ?? ''}.pdf`)
  await saveDocument(name, pdf)
  const result = { id: invoice.id, number: invoice.invoiceNumber, file: name }
  return open ? { ...result, ...(await tryOpen(name)) } : { ...result, opened: false }
}
