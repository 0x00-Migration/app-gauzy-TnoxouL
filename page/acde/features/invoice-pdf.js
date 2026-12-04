import { apiBytes } from '../gauzy.js'
import { safeName, saveDocument } from './files.js'

export async function exportInvoicePdf(ctx, invoice) {
  const pdf = await apiBytes(ctx, `/invoices/download/${invoice.id}`)
  const name = safeName(`发票 ${invoice.invoiceNumber} ${invoice.toContact?.name ?? ''}.pdf`)
  await saveDocument(name, pdf)
  return { id: invoice.id, number: invoice.invoiceNumber, file: name }
}
