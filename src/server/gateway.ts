import { join } from 'node:path'

const PUBLIC_PORT = 3000
export const API_PORT = 3001
const READY_TIMEOUT_MS = 600_000
const POLL_MS = 500
const HOP_BY_HOP = ['connection', 'keep-alive', 'transfer-encoding', 'upgrade', 'host']
const API_ORIGIN = `http://127.0.0.1:${API_PORT}`

const socketOf = (sockets: string) => join(sockets, `${API_PORT}.sock`)

export async function answering(sockets: string): Promise<void> {
  const unix = socketOf(sockets)
  const deadline = Date.now() + READY_TIMEOUT_MS
  while (Date.now() < deadline) {
    const ok = await fetch(`${API_ORIGIN}/api`, { unix, keepalive: false }).then(
      (r) => r.ok,
      () => false,
    )
    if (ok) return
    await Bun.sleep(POLL_MS)
  }
  throw new Error(`the Gauzy API did not answer within ${READY_TIMEOUT_MS / 1000} s`)
}

export function serveGateway(ready: Promise<void>, sockets: string): void {
  const unix = socketOf(sockets)
  Bun.serve({
    port: PUBLIC_PORT,
    idleTimeout: 0,
    error(error) {
      console.warn(`request failed: ${error.message}`)
      return new Response('Gauzy is not answering', { status: 503 })
    },
    async fetch(req) {
      await ready
      const url = new URL(req.url)
      const headers = new Headers(req.headers)
      for (const name of HOP_BY_HOP) headers.delete(name)
      const body = req.method === 'GET' || req.method === 'HEAD' ? undefined : req.body
      return fetch(`${API_ORIGIN}${url.pathname}${url.search}`, {
        unix,
        method: req.method,
        headers,
        body,
        redirect: 'manual',
        decompress: false,
      })
    },
  })
}
