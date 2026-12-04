import { fail } from '../gauzy.js'

const DOCUMENTS = 'documents'
const fsModule = import('acde:fs')

export async function saveDocument(name, data) {
  const { fs } = await fsModule
  await fs.writeFile(DOCUMENTS, name, data)
  return name
}

export async function openDocument(name) {
  const [{ fs }, { openPath }] = await Promise.all([fsModule, import('acde:openPath')])
  const root = (await fs.roots()).find((r) => r.id === DOCUMENTS)
  if (!root?.path) fail('unavailable', '拿不到“文档”文件夹的位置，文件已保存但没能打开')
  await openPath(`${root.path}/${name}`)
}

export async function readText(root, name) {
  const { fs } = await fsModule
  return (await fs.readText(root, name)).text
}

export async function chooseText(title, filters) {
  const { fs } = await fsModule
  const chosen = await fs.choose({ kind: 'open', title, filters })
  if (!chosen?.paths.length) return null
  const { root, path } = await fs.locate(chosen.paths[0])
  return { name: path.split('/').pop(), text: (await fs.readText(root, path)).text }
}

export const safeName = (text) => text.replace(/[\\/:*?"<>|]+/g, ' ').trim()

export async function tryOpen(name) {
  try {
    await openDocument(name)
    return { opened: true }
  } catch (error) {
    return { opened: false, open_error: error.message }
  }
}

export const openedNote = ({ opened, open_error }) =>
  opened ? '，并已打开' : open_error ? `，没能打开：${open_error}` : ''
