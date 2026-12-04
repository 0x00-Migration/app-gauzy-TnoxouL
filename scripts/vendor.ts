import { createHash } from 'node:crypto'
import { existsSync } from 'node:fs'
import { copyFile, mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

const ROOT = join(import.meta.dir, '..')
const VENDOR = join(ROOT, 'vendor')
const CACHE = join(VENDOR, '.downloads')

interface Blob {
  readonly url: string
  readonly sha256: string
  readonly headers?: () => Promise<Record<string, string>>
}

interface Part {
  readonly name: string
  readonly blobs: readonly Blob[]
  readonly inputs?: readonly string[]
  readonly unpack: (archives: readonly string[], into: string) => Promise<void>
}

const run = async (cmd: string[]) => {
  const proc = Bun.spawn(cmd, { stderr: 'inherit' })
  if ((await proc.exited) !== 0) throw new Error(`${cmd.join(' ')} failed`)
}

const ghcrToken = (image: string) => async () => {
  const res = await fetch(`https://ghcr.io/token?scope=repository:${image}:pull`)
  const { token } = (await res.json()) as { token: string }
  return { authorization: `Bearer ${token}` }
}

const layers = (image: string, digests: readonly string[]): Blob[] =>
  digests.map((digest) => ({
    url: `https://ghcr.io/v2/${image}/blobs/sha256:${digest}`,
    sha256: digest,
    headers: ghcrToken(image),
  }))

const untar = async (archive: string, into: string, ...args: string[]) => {
  await mkdir(into, { recursive: true })
  await run(['tar', '-xzf', archive, '-C', into, ...args])
}

const PDF_FONT = 'NotoSansSC-Regular.otf'
const PDF_FONT_STYLES = ['normal', 'bold', 'italics', 'bolditalics']

const NOT_AT_RUNTIME = ['*.map', '*.d.ts', '*.d.mts', '*.d.cts', '*.md']

async function pruneModules(app: string): Promise<void> {
  const modules = join(app, 'node_modules')
  const keep = new Set((await readFile(join(import.meta.dir, 'api-packages.txt'), 'utf8')).split('\n').filter(Boolean))
  const kept = join(app, 'node_modules.kept')
  for (const name of keep) {
    if (!existsSync(join(modules, name))) throw new Error(`api-packages.txt names ${name}, which the image lacks`)
    await mkdir(join(kept, name, '..'), { recursive: true })
    await rename(join(modules, name), join(kept, name))
  }
  await rm(modules, { recursive: true })
  await rename(kept, modules)
  for (const pattern of NOT_AT_RUNTIME) await run(['find', modules, '-type', 'f', '-name', pattern, '-delete'])
}

const PATCHES = [
  {
    file: 'main.js',
    from: '__dirname.startsWith("/srv/gauzy"))assetPath="/srv/gauzy/apps/api/src/assets",assetPublicPath="/srv/gauzy/apps/api/public"',
    to: 'process.env.GAUZY_ASSET_PATH)assetPath=process.env.GAUZY_ASSET_PATH,assetPublicPath=process.env.GAUZY_PUBLIC_PATH',
  },
  {
    file: 'node_modules/@gauzy/config/src/lib/default-config.js',
    from: "if (__dirname.startsWith('/srv/gauzy')) {\n    // Set paths specific to Docker deployment\n    assetPath = '/srv/gauzy/apps/api/src/assets';\n    assetPublicPath = '/srv/gauzy/apps/api/public';",
    to: 'if (process.env.GAUZY_ASSET_PATH) {\n    assetPath = process.env.GAUZY_ASSET_PATH;\n    assetPublicPath = process.env.GAUZY_PUBLIC_PATH;',
  },
  {
    file: 'node_modules/@gauzy/core/src/lib/invoice/pdfmaker.service.js',
    from: [
      "normal: 'Helvetica',",
      "bold: 'Helvetica-Bold',",
      "italics: 'Helvetica-Oblique',",
      "bolditalics: 'Helvetica-BoldOblique'",
    ].join('\n        '),
    to: PDF_FONT_STYLES.map((style) => `${style}: process.env.GAUZY_PDF_FONT`).join(',\n        '),
  },
]

async function applyPatches(app: string): Promise<void> {
  for (const patch of PATCHES) {
    const file = join(app, patch.file)
    const code = await readFile(file, 'utf8')
    if (!code.includes(patch.from)) throw new Error(`${patch.file}: the code to patch is not there`)
    await writeFile(file, code.replace(patch.from, patch.to))
  }
}

const PARTS: readonly Part[] = [
  {
    name: 'postgres',
    blobs: [
      {
        url: 'https://github.com/theseus-rs/postgresql-binaries/releases/download/17.12.0/postgresql-17.12.0-x86_64-unknown-linux-gnu.tar.gz',
        sha256: 'af316b6e42266ec0a153bdc9194e0b1b5f12c9ce4f0b13d9a96dfca77d9aaecc',
      },
    ],
    unpack: async ([archive], into) => {
      await untar(archive!, into, '--strip-components=1')
      await rm(join(into, 'include'), { recursive: true, force: true })
    },
  },
  {
    name: 'gauzy-api',
    blobs: layers('ever-co/gauzy-api', [
      'e6ad85939a4a3fb1de3644b4ee87e9922301435fe5c9d54a26e09278de5de77d',
      '9398714062910e78b4a053ab8fc86de3028037eb125370a6216252d4ad255400',
    ]),
    inputs: [join(import.meta.dir, 'api-packages.txt'), import.meta.path],
    unpack: async (archives, into) => {
      for (const archive of archives) await untar(archive, into, '--strip-components=2', 'srv/gauzy')
      await pruneModules(into)
      await applyPatches(into)
    },
  },
  {
    name: 'pdf-font',
    blobs: [
      {
        url: 'https://raw.githubusercontent.com/notofonts/noto-cjk/Sans2.004/Sans/SubsetOTF/SC/NotoSansSC-Regular.otf',
        sha256: 'faa6c9df652116dde789d351359f3d7e5d2285a2b2a1f04a2d7244df706d5ea9',
      },
    ],
    unpack: async ([font], into) => {
      await mkdir(into, { recursive: true })
      await copyFile(font!, join(into, PDF_FONT))
    },
  },
  {
    name: 'gauzy-web',
    blobs: layers('ever-co/gauzy-webapp', [
      '6c04be4dcb2ed64165444c1d5f389c20ffdc26013e3fa61ba1da00d26eb0a15f',
      'd4fe6fde1a777496fb4fc393e4d78daef0f669df2ebe66db3995ed25c1eab596',
    ]),
    unpack: async (archives, into) => {
      for (const archive of archives) await untar(archive, into, '--strip-components=2', 'srv/gauzy')
    },
  },
]

async function download(blob: Blob): Promise<string> {
  const file = join(CACHE, blob.sha256.slice(0, 16))
  if (existsSync(file)) return file
  console.log(`vendor: downloading ${blob.url}`)
  const res = await fetch(blob.url, { headers: (await blob.headers?.()) ?? {} })
  if (!res.ok) throw new Error(`${blob.url}: HTTP ${res.status}`)
  const bytes = new Uint8Array(await res.arrayBuffer())
  const sha256 = createHash('sha256').update(bytes).digest('hex')
  if (sha256 !== blob.sha256) throw new Error(`${blob.url}: sha256 ${sha256}, expected ${blob.sha256}`)
  await mkdir(CACHE, { recursive: true })
  await writeFile(`${file}.part`, bytes)
  await rename(`${file}.part`, file)
  return file
}

async function install(part: Part): Promise<void> {
  const inputs = await Promise.all((part.inputs ?? []).map((file) => readFile(file)))
  const version = [...part.blobs.map((b) => b.sha256), ...inputs.map((bytes) => createHash('sha256').update(bytes).digest('hex'))].join(',')
  const stamp = join(VENDOR, `.${part.name}.sha256`)
  if (existsSync(stamp) && (await Bun.file(stamp).text()) === version) return
  const archives = []
  for (const blob of part.blobs) archives.push(await download(blob))
  const into = join(VENDOR, part.name)
  await rm(into, { recursive: true, force: true })
  await part.unpack(archives, into)
  await writeFile(stamp, version)
  console.log(`vendor: ${part.name} ready`)
}

for (const part of PARTS) await install(part)
