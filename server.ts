import { join } from 'node:path'
import { API_PORT, answering, serveGateway } from './src/server/gateway'
import { startGauzy } from './src/server/gauzy'
import { startPostgres } from './src/server/postgres'

const vendor = join(import.meta.dir, 'vendor')
const data = process.cwd()
const sockets = process.env.ACDE_APP_SOCKETS ?? join(data, 'sockets')

async function start(): Promise<void> {
  await startPostgres(join(vendor, 'postgres'), join(data, 'postgres'), sockets)
  const pdfFont = join(vendor, 'pdf-font', 'NotoSansSC-Regular.otf')
  await startGauzy(join(vendor, 'gauzy-api'), pdfFont, join(data, 'gauzy'), sockets, API_PORT)
  await answering(sockets)
}

const ready = start()
ready.catch((error) => {
  console.error(error)
  process.exit(1)
})
serveGateway(ready, sockets)
