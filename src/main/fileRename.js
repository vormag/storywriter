import { randomUUID } from 'node:crypto'
import { promises as fs } from 'node:fs'
import path from 'node:path'
import { isStructureDocument, STRUCTURE_EXTENSION } from '../shared/structurePlanner.js'

export function chapterMoves(chapters, source, value) {
  const number = Number(value)
  if (!/^\d+$/.test(value) || !Number.isSafeInteger(number) || number < 1) {
    throw new Error('Enter a positive chapter number.')
  }
  const current = chapters.find(item => item.path === source)
  if (!current) throw new Error('Chapter no longer exists.')
  if (current.index === number) return new Map()
  const filename = (file, index) => {
    if (!Number.isSafeInteger(index)) throw new Error('Chapter number is too large.')
    return `${path.posix.dirname(file)}/chapter_${String(index).padStart(3, '0')}.md`
  }
  const moves = new Map([[source, filename(source, number)]])
  if (chapters.some(item => item.index === number)) {
    for (const item of chapters) {
      if (item.path !== source && item.index >= number) moves.set(item.path, filename(item.path, item.index + 1))
    }
  }
  if (new Set(moves.values()).size !== moves.size) throw new Error('Duplicate chapter numbers need to be resolved first.')
  return moves
}

export function renamedFile(source, name) {
  if (!/^(?:lore\/.+\.md|(?:agents|encounters)\/[^/]+\.json|assets\/.+\.(?:png|jpe?g|webp|gif|avif|svg))$/i.test(source) ||
      source.split('/').some(part => !part || part.startsWith('.'))) throw new Error('Unsupported file.')
  if (/^[.]|[\\/:*?"<>|\p{Cc}]|[. ]$/u.test(name) || !name) throw new Error('Enter a valid filename without a folder or extension.')
  const suffix = isStructureDocument(source) ? source.slice(-STRUCTURE_EXTENSION.length) : path.posix.extname(source)
  const target = path.posix.join(path.posix.dirname(source), name + suffix)
  if (isStructureDocument(target) !== isStructureDocument(source)) throw new Error('The .structure suffix is reserved for structure pages.')
  return target
}

// Stage every source before installing destinations, including swaps and case-only renames.
export async function moveFiles(root, moves, updateReferences) {
  const undo = []
  async function move(from, to) {
    const source = path.join(root, from)
    const target = path.join(root, to)
    const existing = await fs.lstat(target).catch(error => {
      if (error.code !== 'ENOENT') throw error
    })
    if (existing) throw new Error(`An item named ${path.basename(to)} already exists.`)
    await fs.rename(source, target)
    undo.push(() => fs.rename(target, source))
  }
  try {
    const staged = []
    for (const [from, to] of moves) {
      const stat = await fs.lstat(path.join(root, from))
      if (!stat.isFile() && !stat.isDirectory()) throw new Error('Expected a regular file or folder.')
      const temp = `${from}.${randomUUID()}.tmp`
      await move(from, temp)
      staged.push([temp, to])
    }
    for (const [from, to] of staged) await move(from, to)
    await updateReferences(undo)
  } catch (error) {
    for (const revert of undo.reverse()) await revert()
    throw error
  }
}

export function updateLinks(content, file, moves, previousFile = file) {
  const previousDirectory = path.posix.dirname(previousFile)
  const directory = path.posix.dirname(file)
  return content.replace(/\]\((<?)([^)>\n#?]+)(>?)(?=[#?)])/g, (original, open, href, close) => {
    let decoded
    try { decoded = decodeURIComponent(href) } catch { return original }
    if (/^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(decoded)) return original
    const rooted = decoded.startsWith('/') || /^(?:story|lore|assets)\//.test(decoded)
    const key = rooted ? decoded.replace(/^\//, '') : path.posix.join(previousDirectory, decoded)
    const destination = moves.get(key) ?? key
    if (destination === key && (rooted || directory === previousDirectory)) return original
    const next = rooted ? (href.startsWith('/') ? '/' : '') + destination : path.posix.relative(directory, destination)
    if (next === decoded) return original
    const escaped = next.replace(/[% #?()<>]/g, character => '%' + character.charCodeAt(0).toString(16))
    return `](${open}${escaped}${close}`
  })
}
