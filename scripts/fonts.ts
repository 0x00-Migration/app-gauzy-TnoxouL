import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'

const MODULES = join(import.meta.dir, '..', 'node_modules', '@fontsource')

const FONTS: Record<string, readonly string[]> = {
  'open-sans': ['400', '600', '700'],
  'crimson-text': ['600-italic'],
  roboto: ['200', '300', '400', '500', '600', '700', '800'],
  inter: ['100', '200', '300', '400', '500', '600', '700', '800', '900'],
}

const WOFF2 = /url\(\.\/files\/([^)]+\.woff2)\) format\('woff2'\)(?:, url\([^)]+\) format\('woff'\))?/g

export async function bundleFonts(into: string): Promise<string> {
  const css: string[] = []
  for (const [family, weights] of Object.entries(FONTS)) {
    for (const weight of weights) {
      const source = await readFile(join(MODULES, family, `${weight}.css`), 'utf8')
      for (const [, file] of source.matchAll(WOFF2)) {
        const target = join(into, family, file!)
        await mkdir(dirname(target), { recursive: true })
        await copyFile(join(MODULES, family, 'files', file!), target)
      }
      css.push(source.replace(WOFF2, (_, file: string) => `url(${family}/${file}) format('woff2')`))
    }
  }
  await writeFile(join(into, 'fonts.css'), css.join('\n'))
  return 'fonts/fonts.css'
}

const GOOGLE_IMPORT = /@import\s*"https:\/\/fonts\.googleapis\.com\/[^"]*";/g

export function useBundledFonts(stylesheet: string, local: string): string {
  const imports = stylesheet.match(GOOGLE_IMPORT) ?? []
  if (imports.length === 0) throw new Error('the stylesheet imports no Google font to replace')
  let first = true
  return stylesheet.replace(GOOGLE_IMPORT, () => (first ? ((first = false), `@import"${local}";`) : ''))
}
