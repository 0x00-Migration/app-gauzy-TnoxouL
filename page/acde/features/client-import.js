import { clientsOf, createClient, EMAIL } from '../actions/contacts.js'
import { parseCsv } from './csv.js'

const COLUMNS = {
  name: ['name', '名称', '客户', '客户名称', '公司'],
  email: ['email', 'e-mail', '邮箱', '电子邮件'],
  phone: ['phone', 'tel', '电话', '手机'],
}
const MAX_ROWS = 500

const columnOf = (header, aliases) => header.findIndex((h) => aliases.includes(h.trim().toLowerCase()))

export function clientsFromCsv(text) {
  const [header = [], ...rows] = parseCsv(text)
  const at = Object.fromEntries(Object.entries(COLUMNS).map(([key, aliases]) => [key, columnOf(header, aliases)]))
  if (at.name < 0)
    return { clients: [], skipped: [{ line: 1, reason: `表头里没有名称列（可用：${COLUMNS.name.join('、')}）` }] }
  const clients = []
  const skipped = []
  for (const [index, row] of rows.slice(0, MAX_ROWS).entries()) {
    const line = index + 2
    const value = (key) => (at[key] < 0 ? '' : (row[at[key]] ?? '').trim())
    const client = { name: value('name'), email: value('email') || undefined, phone: value('phone') || undefined }
    if (!client.name) skipped.push({ line, reason: '名称为空' })
    else if (client.email && !EMAIL.test(client.email)) skipped.push({ line, reason: `邮箱格式不对：${client.email}` })
    else clients.push(client)
  }
  if (rows.length > MAX_ROWS) skipped.push({ line: MAX_ROWS + 2, reason: `一次最多导入 ${MAX_ROWS} 行，之后的没有读` })
  return { clients, skipped }
}

export async function importClients(ctx, clients, onProgress = () => {}) {
  const existing = new Set((await clientsOf(ctx)).map((c) => c.name.toLowerCase()))
  const added = []
  const duplicates = []
  for (const [index, client] of clients.entries()) {
    onProgress(index / clients.length, client.name)
    if (existing.has(client.name.toLowerCase())) {
      duplicates.push(client.name)
      continue
    }
    const made = await createClient(ctx, client)
    existing.add(client.name.toLowerCase())
    added.push({ id: made.id, name: client.name })
  }
  onProgress(1)
  return { added, duplicates }
}
