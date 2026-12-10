import type { Subprocess } from 'bun'
import { existsSync } from 'node:fs'
import { mkdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'

const SETTINGS = ['-c', 'listen_addresses=', '-c', 'synchronous_commit=off']
const READY_TIMEOUT_MS = 60_000
const STOP_TIMEOUT_MS = 15_000
export const DATABASE = 'postgres'
export const USER = 'gauzy'

const run = async (cmd: string[]) => {
  const proc = Bun.spawn(cmd, { stdout: 'inherit', stderr: 'inherit' })
  if ((await proc.exited) !== 0) throw new Error(`${cmd[0]} exited with ${proc.exitCode}`)
}

const readyAs = async (data: string, pid: number) => {
  const lines = (await readFile(join(data, 'postmaster.pid'), 'utf8').catch(() => '')).trim().split('\n')
  return Number(lines[0]) === pid && lines.at(-1)?.trim() === 'ready'
}

function stopWithBackend(server: Subprocess): void {
  const stop = async () => {
    server.kill('SIGINT')
    await Promise.race([server.exited, Bun.sleep(STOP_TIMEOUT_MS)])
    process.exit(0)
  }
  process.once('SIGTERM', stop)
  process.once('SIGINT', stop)
}

export async function startPostgres(home: string, data: string, sockets: string): Promise<void> {
  const bin = (name: string) => join(home, 'bin', name)
  if (!existsSync(join(data, 'PG_VERSION'))) {
    await mkdir(data, { recursive: true })
    await run([bin('initdb'), '-D', data, '-U', USER, '--auth=trust', '--encoding=UTF8', '--locale=C'])
  }
  await mkdir(sockets, { recursive: true })
  const deadline = Date.now() + READY_TIMEOUT_MS
  while (Date.now() < deadline) {
    const server = Bun.spawn([bin('postgres'), '-D', data, '-k', sockets, ...SETTINGS], {
      stdout: 'inherit',
      stderr: 'inherit',
    })
    while (Date.now() < deadline && server.exitCode === null) {
      if (await readyAs(data, server.pid)) return stopWithBackend(server)
      await Bun.sleep(200)
    }
    await Bun.sleep(1000)
  }
  throw new Error(`PostgreSQL in ${data} was not ready within ${READY_TIMEOUT_MS / 1000} s`)
}
