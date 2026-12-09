import { randomBytes } from 'node:crypto'
import { existsSync } from 'node:fs'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { DATABASE, USER } from './postgres'

const ORIGIN = 'http://acde.local'
const SESSION_SECONDS = 7 * 86_400
const PUBLIC_DIRS = ['uploads', 'export', 'import', 'reports', 'integrations', 'screenshots']

const SECRET_NAMES = [
  'JWT_SECRET',
  'JWT_REFRESH_TOKEN_SECRET',
  'JWT_VERIFICATION_TOKEN_SECRET',
  'EXPRESS_SESSION_SECRET',
  'DEMO_SUPER_ADMIN_PASSWORD',
  'DEMO_ADMIN_PASSWORD',
  'DEMO_EMPLOYEE_PASSWORD',
] as const

type Secrets = Record<(typeof SECRET_NAMES)[number], string>

async function secrets(file: string): Promise<Secrets> {
  if (existsSync(file)) return JSON.parse(await readFile(file, 'utf8')) as Secrets
  const made = Object.fromEntries(SECRET_NAMES.map((name) => [name, randomBytes(32).toString('hex')])) as Secrets
  await writeFile(file, JSON.stringify(made, null, 2), { mode: 0o600 })
  return made
}

export async function startGauzy(
  app: string,
  pdfFont: string,
  data: string,
  sockets: string,
  port: number,
): Promise<void> {
  const publicDir = join(data, 'public')
  for (const dir of PUBLIC_DIRS) await mkdir(join(publicDir, dir), { recursive: true })
  Object.assign(process.env, {
    ...(await secrets(join(data, 'secrets.json'))),
    NODE_ENV: 'production',
    DB_TYPE: 'postgres',
    DB_HOST: sockets,
    DB_PORT: '5432',
    DB_NAME: DATABASE,
    DB_USER: USER,
    DB_PASS: '',
    API_HOST: '127.0.0.1',
    API_PORT: String(port),
    API_BASE_URL: ORIGIN,
    CLIENT_BASE_URL: ORIGIN,
    REDIS_ENABLED: 'false',
    SIGNUP_EMAIL_VERIFICATION_REQUIRED: 'false',
    JWT_TOKEN_EXPIRATION_TIME: String(SESSION_SECONDS),
    DEMO: 'false',
    FILE_PROVIDER: 'LOCAL',
    GAUZY_ASSET_PATH: join(app, 'assets'),
    GAUZY_PUBLIC_PATH: publicDir,
    GAUZY_PDF_FONT: pdfFont,
  })
  await import(join(app, 'main.js'))
}
