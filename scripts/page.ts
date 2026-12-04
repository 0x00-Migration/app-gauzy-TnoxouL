import { cp, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { bundleFonts, useBundledFonts } from './fonts'

const ROOT = join(import.meta.dir, '..')
const WEB = join(ROOT, 'vendor', 'gauzy-web')
const DIST = join(ROOT, 'dist')
const ORIGIN = 'http://acde.local'

const VALUES: Record<string, string> = {
  API_BASE_URL: ORIGIN,
  CLIENT_BASE_URL: ORIGIN,
  DEMO: 'false',
  FILE_PROVIDER: 'LOCAL',
  POSTHOG_ENABLED: 'false',
  POSTHOG_FLUSH_INTERVAL: '10000',
  GOOGLE_PLACE_AUTOCOMPLETE: 'false',
  DEFAULT_LATITUDE: '42.6459136',
  DEFAULT_LONGITUDE: '23.3332736',
  DEFAULT_CURRENCY: 'USD',
  NO_INTERNET_LOGO: 'assets/images/logos/logo_Gauzy.svg',
  PLATFORM_LOGO: 'assets/images/logos/logo_Gauzy.svg',
  GAUZY_DESKTOP_LOGO_512X512: 'assets/icons/icon_512x512.png',
  PLATFORM_PRIVACY_URL: 'https://gauzy.co/privacy',
  PLATFORM_TOS_URL: 'https://gauzy.co/tos',
  PROJECT_REPO: 'https://github.com/ever-co/ever-gauzy.git',
  COMPANY_NAME: 'Ever Co. LTD',
  COMPANY_LINK: 'https://ever.co',
  COMPANY_SITE_NAME: 'Gauzy',
  COMPANY_SITE_LINK: 'https://gauzy.co',
}

const listed = await readFile(join(WEB, 'replacements.sed'), 'utf8')
const KEYS = [...new Set([...listed.matchAll(/DOCKER_([A-Z0-9_]+)/g)].map((m) => m[1]!))].sort((a, b) => b.length - a.length)
const PLACEHOLDER = new RegExp(`DOCKER_(${KEYS.join('|')})`, 'g')

await rm(DIST, { recursive: true, force: true })
await cp(WEB, DIST, { recursive: true })
await rename(join(DIST, 'index.html'), join(DIST, 'app.html'))
await cp(join(ROOT, 'page', 'webidl-enumerable.js'), join(DIST, 'webidl-enumerable.js'))
const app = join(DIST, 'app.html')
const html = await readFile(app, 'utf8')
if (!/<head>/.test(html)) throw new Error('gauzy-web index.html has no <head>')
const ACDE_DIR = 'acde'
const ACDE_ENTRIES = ['actions.js', 'a11y.js', 'tools.js']
await cp(join(ROOT, 'page', ACDE_DIR), join(DIST, ACDE_DIR), { recursive: true })
const scripts = ACDE_ENTRIES.map((name) => `<script type="module" src="/${ACDE_DIR}/${name}"></script>`).join('')
const entries = `<link rel="stylesheet" href="/${ACDE_DIR}/tools.css">${scripts}`
await writeFile(app, html.replace('<head>', `<head><script src="webidl-enumerable.js"></script>${entries}`))
await cp(join(ROOT, 'page', 'index.html'), join(DIST, 'index.html'))
for (const name of ['replacements.sed', 'entrypoint.prod.sh', 'entrypoint.compose.sh']) await rm(join(DIST, name), { force: true })
const MAPS_LOADER = /load\((\w+)\)\{(?=const \w+=`https:\/\/maps\.googleapis\.com\/maps\/api\/js\?key=\$\{\1\})/
const refuseWithoutKey = (head: string, key: string) =>
  `${head}if(!${key})return Promise.reject(new Error("no Google Maps API key"));`

let mapsLoaders = 0
for (const name of await readdir(DIST)) {
  if (!name.endsWith('.js')) continue
  const file = join(DIST, name)
  const code = await readFile(file, 'utf8')
  let next = code.includes('DOCKER_') ? code.replace(PLACEHOLDER, (_, key: string) => VALUES[key] ?? '') : code
  if (MAPS_LOADER.test(next)) {
    next = next.replace(MAPS_LOADER, refuseWithoutKey)
    mapsLoaders++
  }
  if (next !== code) await writeFile(file, next)
}
if (mapsLoaders !== 1) throw new Error(`expected one Google Maps loader to guard, found ${mapsLoaders}`)

const fonts = await bundleFonts(join(DIST, 'fonts'))
for (const name of await readdir(DIST)) {
  if (!/^styles\..*\.css$/.test(name)) continue
  const file = join(DIST, name)
  await writeFile(file, useBundledFonts(await readFile(file, 'utf8'), fonts))
}
