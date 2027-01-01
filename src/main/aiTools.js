import { chapterPath } from '../shared/story.js'
import { createHash, randomUUID } from 'node:crypto'
import { promises as fs } from 'node:fs'
import path from 'node:path'
import { encounterEdits, editEncounter, readEncounter } from './encounterTools.js'
import { SUMMARIES_DIRECTORY } from './constants.js'
import { getActiveRoot, listStructureDocuments, resolveProjectPath, structureDocumentPath } from './projectService.js'
import { atomicWrite, pathExists, readJson, removeFile } from './storage.js'
import { normalizeRelative } from './utils.js'
import {
  hasExtraPointDescriptions,
  isStructureDocument,
  parseStructurePlan,
  resizeStructurePoints,
  serializeStructurePlan,
  STRUCTURE_POINTS,
  subtreeEnd
} from '../shared/structurePlanner.js'

const MAX_READ_LINES = 500
const MAX_FIND_RESULTS = 100
const MAX_IMAGE_BYTES = 20 * 1024 * 1024
const IMAGE_MIME_TYPES = new Map([
  ['.jpg', 'image/jpeg'],
  ['.jpeg', 'image/jpeg'],
  ['.png', 'image/png'],
  ['.gif', 'image/gif'],
  ['.webp', 'image/webp'],
  ['.avif', 'image/avif'],
  ['.svg', 'image/svg+xml']
])
const TOOL_NAMES = new Set([
  'list',
  'find',
  'read',
  'write_story',
  'write_lore',
  'edit_story',
  'edit_lore',
  'read_timeline',
  'edit_timeline',
  'read_encounter',
  'edit_encounter',
  'read_structure',
  'edit_structure',
  'select_range',
  'get_summary',
  'view_image'
])

let eventSink = () => {}

export function configureAiToolEvents(sink) {
  eventSink = typeof sink === 'function' ? sink : () => {}
}

function notify(type, payload) {
  eventSink(type, payload)
}

function markdownPath(value, scopes = ['story', 'lore']) {
  const relative = normalizeRelative(value)
  if (relative.split('/').some(segment => !segment || segment === '.' || segment === '..')) {
    throw new Error('Path contains an invalid segment.')
  }
  const inScope = scopes.some(scope => relative.startsWith(`${scope}/`))
  if (!inScope || !relative.toLowerCase().endsWith('.md') || relative.includes('\0')) {
    throw new Error(`Path must be a Markdown file inside ${scopes.join(' or ')}.`)
  }
  resolveProjectPath(relative)
  return relative
}

function storyPath(value) {
  const relative = markdownPath(value, ['story'])
  if (!chapterPath.test(relative)) {
    throw new Error('Use chapter_{number}.md inside Story or a Story subfolder.')
  }
  return relative
}

function directoryPath(value) {
  const relative = normalizeRelative(value).replace(/\/+$/, '')
  if (relative.split('/').some(segment => !segment || segment === '.' || segment === '..')) {
    throw new Error('Directory contains an invalid segment.')
  }
  if (!/^(story|lore)(\/.*)?$/i.test(relative) || relative.includes('\0')) {
    throw new Error('Directory must be story, lore, or a folder inside one of them.')
  }
  resolveProjectPath(relative)
  return relative
}

function imageAssetPath(value) {
  const relative = normalizeRelative(value)
  if (relative.split('/').some(segment => !segment || segment === '.' || segment === '..')) {
    throw new Error('Path contains an invalid segment.')
  }
  const extension = path.extname(relative).toLowerCase()
  if (!relative.startsWith('assets/') || !IMAGE_MIME_TYPES.has(extension) || relative.includes('\0')) {
    throw new Error('Path must be an image file inside assets/.')
  }
  resolveProjectPath(relative)
  return relative
}

function contentLines(content) {
  const normalized = String(content).replaceAll('\r\n', '\n')
  if (!normalized) return []
  const lines = normalized.split('\n')
  if (lines.at(-1) === '') lines.pop()
  return lines
}

async function collectMarkdown(relativeDirectory, recursive = true) {
  const absoluteDirectory = resolveProjectPath(relativeDirectory)
  const entries = await fs.readdir(absoluteDirectory, { withFileTypes: true })
  const result = []
  for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }))) {
    if (entry.name.startsWith('.')) continue
    const relative = `${relativeDirectory}/${entry.name}`
    if (entry.isDirectory()) {
      result.push({ path: relative, type: 'folder' })
      if (recursive) result.push(...await collectMarkdown(relative, true))
    } else if (entry.isFile() && entry.name.toLowerCase().endsWith('.md')) {
      result.push({ path: relative, type: 'file' })
    }
  }
  return result
}

function tool(name, description, properties, required = []) {
  return {
    type: 'function',
    name,
    description,
    parameters: {
      type: 'object',
      properties,
      required,
      additionalProperties: false
    }
  }
}

const DEFINITIONS = {
  list: tool('list', 'List Markdown files and folders in story or lore.', {
    directory: { type: 'string', description: 'Project-relative directory: story, lore, or a subfolder within either.' },
    recursive: { type: 'boolean', description: 'Whether to include nested contents. Defaults to true.' }
  }, ['directory']),
  find: tool('find', 'Search for literal text in story and lore Markdown files and return matching lines.', {
    query: { type: 'string', description: 'Literal text to search for.' },
    directory: { type: 'string', description: 'Optional story/lore directory to limit the search.' },
    case_sensitive: { type: 'boolean', description: 'Defaults to false.' },
    max_results: { type: 'integer', minimum: 1, maximum: MAX_FIND_RESULTS, description: 'Maximum matches to return.' }
  }, ['query']),
  read: tool('read', 'Read an inclusive 1-based line range from a story or lore Markdown file. The result always includes the total line count.', {
    path: { type: 'string', description: 'Project-relative story or lore Markdown path.' },
    start_line: { type: 'integer', minimum: 1, description: 'First line to read, inclusive.' },
    end_line: { type: 'integer', minimum: 1, description: `Last line to read, inclusive. At most ${MAX_READ_LINES} lines per call.` }
  }, ['path', 'start_line', 'end_line']),
  write_story: tool('write_story', 'Create a chapter, or replace the complete contents of an existing chapter only when overwrite is true. Use edit_story for a targeted change.', {
    path: { type: 'string', description: 'Path to chapter_{number}.md in story/ or a subfolder.' },
    content: { type: 'string', description: 'Markdown content to write.' },
    overwrite: { type: 'boolean', description: 'Set to true only to replace an existing file. Defaults to false.' }
  }, ['path', 'content']),
  write_lore: tool('write_lore', 'Create a lore page, or replace the complete contents of an existing page only when overwrite is true. Use edit_lore for a targeted change.', {
    path: { type: 'string', description: 'Markdown path inside lore.' },
    content: { type: 'string', description: 'Markdown content to write.' },
    overwrite: { type: 'boolean', description: 'Set to true only to replace an existing file. Defaults to false.' }
  }, ['path', 'content']),
  edit_story: tool('edit_story', 'Replace exact existing text in a story chapter. Read the file first and copy old_text exactly, including whitespace and newlines. Fails if old_text is absent or ambiguous unless replace_all is true.', {
    path: { type: 'string', description: 'Path to chapter_{number}.md in story/ or a subfolder.' },
    old_text: { type: 'string', description: 'Exact text to replace, copied from the current file. Cannot be empty.' },
    new_text: { type: 'string', description: 'Replacement text; may be empty to delete old_text.' },
    replace_all: { type: 'boolean', description: 'Replace every non-overlapping occurrence. Defaults to false.' }
  }, ['path', 'old_text', 'new_text']),
  edit_lore: tool('edit_lore', 'Replace exact existing text in a lore page. Read the file first and copy old_text exactly, including whitespace and newlines. Fails if old_text is absent or ambiguous unless replace_all is true.', {
    path: { type: 'string', description: 'Markdown path inside lore.' },
    old_text: { type: 'string', description: 'Exact text to replace, copied from the current file. Cannot be empty.' },
    new_text: { type: 'string', description: 'Replacement text; may be empty to delete old_text.' },
    replace_all: { type: 'boolean', description: 'Replace every non-overlapping occurrence. Defaults to false.' }
  }, ['path', 'old_text', 'new_text']),
  read_timeline: tool('read_timeline', 'Read TIMELINE.md as structured rows. Each row includes a short SHA calculated from the row date, time, event, and lore fields.', {}),
  edit_timeline: tool('edit_timeline', 'Edit TIMELINE.md by adding events and removing rows by event id from read_timeline. Applies removals first, then additions, and automatically orders events by date and optional time.', {
    add: {
      type: 'array',
      description: 'Timeline events to add.',
      items: {
        type: 'object',
        properties: {
          date: { type: 'string', pattern: '^\\d{4}-\\d{2}-\\d{2}$', description: 'Required calendar date in YYYY-MM-DD format.' },
          time: { type: 'string', pattern: '^(?:[01]\\d|2[0-3]):[0-5]\\d$', description: 'Optional 24-hour time in HH:mm format.' },
          event: { type: 'string', description: 'Event name.' },
          lore: { type: 'string', description: 'Optional lore Markdown path.' }
        },
        required: ['date', 'event'],
        additionalProperties: false
      }
    },
    remove: {
      type: 'array',
      description: 'Event ids to remove. Use the id returned by read_timeline.',
      items: { type: 'string' }
    }
  }),
  read_encounter: {
    ...tool('read_encounter', 'Omit path to list encounter paths and PNG/SVG libraries. Supply a listed path to read objects, property and position keys, global notes, pauses and the revision needed for edits. All times including duration are in tenths of a second. Coordinates run from 0 to 100 from the top left.', {
      path: { type: 'string', description: 'Project-relative encounters/*.json path.' }
    }),
    strict: false
  },
  edit_encounter: {
    ...tool('edit_encounter', 'Apply ordered changes atomically. For a new encounter supply create. Otherwise read_encounter first and use its path and latest revision. For add choose a unique object id and reuse it for later changes. Times are integer tenths of a second. Coordinates are percentages from top left. Movement defaults to linear, property values are strings and default to instant. Notes and pause are global. Set notes to an empty string or pause to false to clear. Duration extends automatically unless explicitly set. Remove keys only when requested.', {
      create: { type: 'string', description: 'New encounter title. Omit path and revision when creating.' },
      path: { type: 'string' },
      revision: { type: 'string' },
      changes: encounterEdits
    }, ['changes']),
    strict: false
  },
  read_structure: tool('read_structure', 'Read structures with their document paths, stable IDs, parent IDs, summaries, and numbered points.', {
    path: { type: 'string', description: 'Optional .structure.md page under lore/. Omit to read all structures.' }
  }),
  edit_structure: {
    ...tool('edit_structure', 'Read the plan first for IDs, paths, and point numbers. For update, send operation, the target structure id, and only the fields to change. Omit parent_id and category. For add, send title and size, plus parent_id only when creating a child. For remove, send the target id. Removal also deletes descendants.', {
      operation: { type: 'string', enum: ['add', 'update', 'remove'], description: 'Use update to edit an existing structure in place.' },
      id: { type: 'string', description: 'Structure ID. Required for update and remove.' },
      path: { type: 'string', description: 'Optional existing document path for adding a child, updating, or removing.' },
      parent_id: { type: 'string', description: 'Include only for add when nesting under an existing structure. Omit for update, remove, and new top-level pages.' },
      category: { type: 'string', description: 'Include only for add when creating a top-level page. Defaults to lore.' },
      title: { type: 'string', description: 'A single-line structure name. Required for add.' },
      size: { type: 'integer', enum: [3, 7], description: 'Number of points. Required for add.' },
      summary: { type: 'string', description: 'Optional Markdown summary. Use an empty string to clear it.' },
      points: {
        type: 'array',
        description: 'Point descriptions to set. Supply all points when creating a complete structure. Use target-format numbering when changing size.',
        items: {
          type: 'object',
          properties: {
            number: { type: 'integer', minimum: 1, maximum: 7 },
            description: { type: 'string', description: 'Markdown point description.' }
          },
          required: ['number', 'description'],
          additionalProperties: false
        }
      },
      discard_points: { type: 'boolean', description: 'Allow a 7-to-3 change to discard descriptions outside Hook, Midpoint, and Resolution.' }
    }, ['operation']),
    strict: false
  },
  select_range: tool('select_range', 'Open a story or lore file, select exact visible text in the editor, and scroll it into view. Use text without Markdown formatting markers.', {
    path: { type: 'string', description: 'Project-relative story or lore Markdown path.' },
    text: { type: 'string', description: 'Exact visible text to select.' },
    occurrence: { type: 'integer', minimum: 1, description: 'Which occurrence to select. Defaults to 1.' }
  }, ['path', 'text']),
  get_summary: tool('get_summary', 'Get a cached summary of a story or lore file. A stale or missing summary is regenerated automatically.', {
    path: { type: 'string', description: 'Project-relative story or lore Markdown path.' }
  }, ['path']),
  view_image: tool('view_image', 'Inspect a project image asset and return a concise visual description. Use this before reasoning about image contents.', {
    path: { type: 'string', description: 'Project-relative image path inside assets/, for example assets/portrait.webp.' },
    prompt: { type: 'string', description: 'Optional question or focus for the image inspection.' }
  }, ['path'])
}

export function getAiToolDefinitions(names) {
  const selected = [...new Set(Array.isArray(names) ? names.map(String) : [])]
  return selected.filter(name => TOOL_NAMES.has(name)).map(name => DEFINITIONS[name])
}

async function listFiles(args) {
  const directory = directoryPath(args.directory)
  const absolute = resolveProjectPath(directory)
  const stat = await fs.stat(absolute).catch(() => null)
  if (!stat?.isDirectory()) throw new Error(`Directory not found: ${directory}`)
  return { directory, entries: await collectMarkdown(directory, args.recursive !== false) }
}

async function findText(args) {
  const query = String(args.query ?? '')
  if (!query) throw new Error('Search query cannot be empty.')
  const directories = args.directory ? [directoryPath(args.directory)] : ['story', 'lore']
  const maxResults = Math.min(MAX_FIND_RESULTS, Math.max(1, Number(args.max_results) || 50))
  const needle = args.case_sensitive ? query : query.toLocaleLowerCase()
  const matches = []
  let filesSearched = 0
  let truncated = false
  for (const directory of directories) {
    const files = (await collectMarkdown(directory, true)).filter(item => item.type === 'file')
    for (const file of files) {
      filesSearched += 1
      const lines = contentLines(await fs.readFile(resolveProjectPath(file.path), 'utf8'))
      for (let index = 0; index < lines.length; index += 1) {
        const haystack = args.case_sensitive ? lines[index] : lines[index].toLocaleLowerCase()
        if (!haystack.includes(needle)) continue
        if (matches.length >= maxResults) {
          truncated = true
          break
        }
        matches.push({ path: file.path, line: index + 1, text: lines[index] })
      }
      if (truncated) break
    }
    if (truncated) break
  }
  return { query, matches, metadata: { filesSearched, truncated, maxResults } }
}

async function readRange(args) {
  const relative = markdownPath(args.path)
  const content = await fs.readFile(resolveProjectPath(relative), 'utf8')
  const lines = content.match(/.*?(?:\r\n|\n|\r|$)/g)?.filter(line => line) ?? []
  const start = Number(args.start_line)
  const requestedEnd = Number(args.end_line)
  if (!Number.isInteger(start) || !Number.isInteger(requestedEnd) || requestedEnd < start) {
    throw new Error('Provide a valid inclusive line range.')
  }
  if (requestedEnd - start + 1 > MAX_READ_LINES) throw new Error(`A read is limited to ${MAX_READ_LINES} lines.`)
  if (start > Math.max(1, lines.length)) throw new Error(`start_line exceeds the file's ${lines.length} lines.`)
  const end = Math.min(requestedEnd, lines.length)
  return {
    path: relative,
    content: lines.slice(start - 1, end).join(''),
    metadata: { startLine: start, endLine: end, totalLines: lines.length }
  }
}

async function writeMarkdown(args, scope) {
  const relative = scope === 'story' ? storyPath(args.path) : markdownPath(args.path, ['lore'])
  if (isStructureDocument(relative)) throw new Error('Use edit_structure to change a structure page.')
  const target = resolveProjectPath(relative)
  const exists = await pathExists(target)
  if (exists && args.overwrite !== true) throw new Error(`File already exists: ${relative}. Set overwrite to true to replace it, or use the edit tool for a targeted change.`)
  const nextContent = String(args.content ?? '')
  await atomicWrite(target, nextContent)
  notify('project-changed', { path: relative })
  return { path: relative, created: !exists, metadata: { totalLines: contentLines(nextContent).length } }
}

async function editMarkdown(args, scope) {
  const relative = scope === 'story' ? storyPath(args.path) : markdownPath(args.path, ['lore'])
  if (isStructureDocument(relative)) throw new Error('Use edit_structure to change a structure page.')
  const target = resolveProjectPath(relative)
  if (!await pathExists(target)) throw new Error(`File not found: ${relative}. Use the write tool to create it.`)

  const oldText = String(args.old_text ?? '')
  const newText = String(args.new_text ?? '')
  if (!oldText) throw new Error('old_text cannot be empty.')
  const content = await fs.readFile(target, 'utf8')
  const firstMatch = content.indexOf(oldText)
  if (firstMatch === -1) throw new Error('old_text was not found. Read the file again and copy the target text exactly.')
  const secondMatch = content.indexOf(oldText, firstMatch + oldText.length)
  const replaceAll = args.replace_all === true
  if (!replaceAll && secondMatch !== -1) {
    throw new Error('old_text occurs multiple times. Provide more surrounding text or set replace_all to true.')
  }

  const nextContent = replaceAll
    ? content.split(oldText).join(newText)
    : `${content.slice(0, firstMatch)}${newText}${content.slice(firstMatch + oldText.length)}`
  await atomicWrite(target, nextContent)
  notify('project-changed', { path: relative })
  return { path: relative, metadata: { replacements: replaceAll ? content.split(oldText).length - 1 : 1, totalLines: contentLines(nextContent).length } }
}

function splitTableRow(line) {
  const inner = line.trim().replace(/^\|/, '').replace(/\|$/, '')
  const cells = []
  let current = ''
  let escaped = false
  for (const character of inner) {
    if (escaped) {
      current += character
      escaped = false
    } else if (character === '\\') {
      escaped = true
    } else if (character === '|') {
      cells.push(current.trim())
      current = ''
    } else {
      current += character
    }
  }
  cells.push(current.trim())
  return cells
}

function tableCell(value) {
  return String(value ?? '').replaceAll('\\', '\\\\').replaceAll('|', '\\|').replaceAll('\n', ' ')
}

async function readTimeline() {
  const content = await fs.readFile(resolveProjectPath('TIMELINE.md'), 'utf8')
  const rows = contentLines(content)
  const legacy = splitTableRow(rows[0] || '')[0]?.toLowerCase() === 'time'
  return rows.slice(2).map(splitTableRow).map(cells => {
    const [date = '', time = '', event = '', loreCell = ''] = legacy
      ? [cells[0], '', cells[1], cells[2]]
      : cells
    return {
      date,
      time,
      event,
      lore: loreCell.match(/^\[.*?]\((.*?)\)$/)?.[1] || ''
    }
  }).filter(item => item.event)
}

function timelineRowSha(row) {
  const hash = createHash('sha256')
  hash.update(JSON.stringify({
    date: row.date,
    time: row.time,
    event: row.event,
    lore: row.lore
  }))
  return hash.digest('hex').slice(0, 8)
}

async function readTimelineRows() {
  const rows = await readTimeline()
  return {
    path: 'TIMELINE.md',
    rows: rows.map((row, index) => ({
      index: index + 1,
      id: timelineRowSha(row),
      sha: timelineRowSha(row),
      ...row
    })),
    metadata: { eventCount: rows.length }
  }
}

function timelineLoreCell(relative) {
  if (!relative) return ''
  const label = relative.split('/').at(-1).replace(/\.md$/i, '').replaceAll('_', ' ')
  return `[${tableCell(label)}](${relative})`
}

async function writeTimeline(events) {
  events.sort((a, b) => {
    const date = a.date.localeCompare(b.date, undefined, { numeric: true, sensitivity: 'base' })
    return date || a.time.localeCompare(b.time, undefined, { numeric: true, sensitivity: 'base' })
  })
  const rows = events.map(item => `| ${tableCell(item.date)} | ${tableCell(item.time)} | ${tableCell(item.event)} | ${timelineLoreCell(item.lore)} |`)
  await atomicWrite(resolveProjectPath('TIMELINE.md'), `| Date | Time | Event | Lore |\n| --- | --- | --- | --- |\n${rows.length ? `${rows.join('\n')}\n` : ''}`)
  notify('project-changed', { path: 'TIMELINE.md' })
  return { path: 'TIMELINE.md', eventCount: events.length }
}

function validateTimelineDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new Error('Timeline dates must use YYYY-MM-DD format.')
  const parsed = new Date(`${value}T00:00:00Z`)
  if (Number.isNaN(parsed.valueOf()) || parsed.toISOString().slice(0, 10) !== value) {
    throw new Error(`Invalid timeline date: ${value}`)
  }
}

function validateTimelineTime(value) {
  if (value && !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value)) {
    throw new Error('Timeline times must use 24-hour HH:mm format.')
  }
}

function normalizeTimelineEvent(value, label) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error(`${label} must be an object.`)
  const date = String(value.date ?? '').trim()
  const time = String(value.time ?? '').trim()
  const event = String(value.event ?? '').trim()
  if (!date || !event) throw new Error('Timeline date and event are required.')
  validateTimelineDate(date)
  validateTimelineTime(time)
  const lore = value.lore ? markdownPath(value.lore, ['lore']) : ''
  return { date, time, event, lore }
}

function assertUniqueTimelineIds(events) {
  const seen = new Set()
  for (const row of events) {
    const id = timelineRowSha(row)
    if (seen.has(id)) throw new Error(`Timeline row id is not unique: ${id}`)
    seen.add(id)
  }
}

async function editTimeline(args) {
  if (args.add !== undefined && !Array.isArray(args.add)) throw new Error('add must be an array.')
  if (args.remove !== undefined && !Array.isArray(args.remove)) throw new Error('remove must be an array.')
  const add = args.add ?? []
  const remove = (args.remove ?? []).map(id => String(id ?? '').trim()).filter(Boolean)
  if (!add.length && !remove.length) throw new Error('Provide at least one timeline event to add or remove.')

  const duplicateRemove = remove.find((id, index) => remove.indexOf(id) !== index)
  if (duplicateRemove) throw new Error(`Timeline event id is listed more than once: ${duplicateRemove}`)

  const events = await readTimeline()
  assertUniqueTimelineIds(events)

  const indexesToRemove = new Set()
  for (const id of remove) {
    const matches = events
      .map((item, index) => ({ id: timelineRowSha(item), index }))
      .filter(item => item.id === id)
    if (!matches.length) throw new Error(`Timeline event id not found: ${id}`)
    if (matches.length > 1) throw new Error(`Multiple timeline events match id: ${id}`)
    indexesToRemove.add(matches[0].index)
  }

  const nextEvents = events.filter((_, index) => !indexesToRemove.has(index))
  nextEvents.push(...add.map((item, index) => normalizeTimelineEvent(item, `add[${index}]`)))
  assertUniqueTimelineIds(nextEvents)

  const result = await writeTimeline(nextEvents)
  return {
    ...result,
    added: add.length,
    removed: remove.length
  }
}

function agentProjectRoot(context) {
  const root = getActiveRoot()
  if (context?.projectRoot && context.projectRoot !== root) {
    throw new Error('The project changed during this agent request.')
  }
  return root
}

async function loadStructureDocuments(root, relative) {
  const paths = await listStructureDocuments(root)
  if (relative !== undefined && !paths.includes(relative)) throw new Error('Structure document was not found.')
  return Promise.all((relative === undefined ? paths : [relative]).map(async file => {
    const target = path.join(root, file)
    const content = await fs.readFile(target, 'utf8')
    try {
      return { file, target, content, structures: parseStructurePlan(content) }
    } catch (error) {
      throw new Error(`${file}: ${error.message}`, { cause: error })
    }
  }))
}

function describeStructure({ id, parentId, depth, title, size, summary, points }) {
  return {
    id, parentId, depth, title, size, summary,
    points: STRUCTURE_POINTS[size].map((label, index) => ({ number: index + 1, label, description: points[index] }))
  }
}

async function readStructure(args, context) {
  const documents = await loadStructureDocuments(agentProjectRoot(context), args.path)
  return {
    structures: documents.flatMap(({ file, structures }) =>
      structures.map(item => ({ path: file, ...describeStructure(item) })))
  }
}

function applyStructureFields(current, args) {
  const { title = current.title, size = current.size, summary = current.summary } = args
  if (typeof title !== 'string' || /[\r\n]/.test(title) || (!title.trim() && args.title !== undefined)) {
    throw new Error('Provide a non-empty, single-line title.')
  }
  if (size !== 3 && size !== 7) throw new Error('Structure size must be 3 or 7.')
  if (typeof summary !== 'string') throw new Error('Summary must be a string.')
  if (size === 3 && hasExtraPointDescriptions(current.points) && args.discard_points !== true) {
    throw new Error('Switching to 3 points would discard point descriptions. Set discard_points to true to proceed.')
  }

  const points = current.points.length ? resizeStructurePoints(current.points, size) : Array(size).fill('')
  const supplied = args.points === undefined ? [] : args.points
  if (!Array.isArray(supplied)) throw new Error('Points must be an array.')
  const seen = new Set()
  for (const point of supplied) {
    const { number, description } = point ?? {}
    if (!Number.isInteger(number) || number < 1 || number > size || typeof description !== 'string' || seen.has(number)) {
      throw new Error(`Provide unique point numbers from 1 to ${size} with string descriptions.`)
    }
    seen.add(number)
    points[number - 1] = description
  }
  return { ...current, title: args.title === undefined ? title : title.trim(), size, summary, points }
}

async function editStructure(args, context) {
  const { operation } = args
  if (!['add', 'update', 'remove'].includes(operation)) throw new Error('Choose add, update, or remove.')
  if (operation === 'add' && args.title === undefined) throw new Error('A title is required to add a structure.')
  const root = agentProjectRoot(context)

  if (operation === 'add' && args.parent_id == null) {
    if (args.path !== undefined) throw new Error('New top-level structures are assigned their own document path.')
    const structure = applyStructureFields({ id: randomUUID(), depth: 0, parentId: null, summary: '', points: [] }, args)
    const file = structureDocumentPath(structure.title, args.category)
    await atomicWrite(path.join(root, file), serializeStructurePlan([structure]), { expectedContent: null })
    notify('project-changed', { path: file, root })
    return { path: file, operation, structure: describeStructure(structure) }
  }

  if (args.category !== undefined) throw new Error('Category is only supported when creating a page.')
  const id = operation === 'add' ? args.parent_id : args.id
  const documents = await loadStructureDocuments(root, args.path)
  const document = documents.find(({ structures }) => structures.some(item => item.id === id))
  if (!document) throw new Error(operation === 'add' ? 'Parent structure ID was not found.' : 'Structure ID was not found.')
  const { file, target, content, structures } = document
  const index = structures.findIndex(item => item.id === id)
  let result

  if (operation === 'add') {
    const added = applyStructureFields({
      id: randomUUID(), parentId: id, depth: structures[index].depth + 1, summary: '', points: []
    }, args)
    structures.splice(subtreeEnd(structures, index), 0, added)
    result = { structure: describeStructure(added) }
  } else if (operation === 'remove') {
    const removed = structures.splice(index, subtreeEnd(structures, index) - index)
    result = { removed: removed.map(item => item.id) }
  } else {
    structures[index] = applyStructureFields(structures[index], args)
    result = { structure: describeStructure(structures[index]) }
  }

  if (getActiveRoot() !== root) throw new Error('The project changed during this agent request.')
  const removedDocument = structures.length === 0
  if (removedDocument) await removeFile(target, { expectedContent: content })
  else await atomicWrite(target, serializeStructurePlan(structures), { expectedContent: content })
  notify('project-changed', { path: file, root, removedDocument })
  return { path: file, operation, ...result }
}

async function selectRange(args) {
  const relative = markdownPath(args.path)
  const text = String(args.text ?? '')
  if (!text) throw new Error('Text to select cannot be empty.')
  await fs.access(resolveProjectPath(relative))
  const occurrence = Math.max(1, Number(args.occurrence) || 1)
  notify('select-range', { path: relative, text, occurrence, requestId: Date.now() })
  return { path: relative, selectionRequested: true, occurrence }
}

async function getSummary(args, context) {
  const relative = markdownPath(args.path)
  const content = await fs.readFile(resolveProjectPath(relative), 'utf8')
  const checksum = createHash('sha256').update(content).digest('hex')
  const cacheKey = createHash('sha256').update(relative).digest('hex')
  const cachePath = resolveProjectPath(`${SUMMARIES_DIRECTORY}/${cacheKey}.json`)
  const cached = await readJson(cachePath, null)
  if (cached?.checksum === checksum && typeof cached.summary === 'string') {
    return { path: relative, summary: cached.summary, metadata: { cached: true, checksum } }
  }
  const response = await context.client.responses.create({
    model: 'gpt-5.6-luna',
    reasoning: { effort: 'low' },
    instructions: 'Summarize this fiction project file concisely. Preserve important characters, places, events, relationships, chronology, unresolved threads, and concrete facts. Do not invent details.',
    input: `Project path: ${relative}\n\n${content}`,
    store: false
  })
  const summary = response.output_text?.trim()
  if (!summary) throw new Error('OpenAI returned an empty file summary.')
  await atomicWrite(cachePath, `${JSON.stringify({
    schemaVersion: 1,
    path: relative,
    checksum,
    model: 'gpt-5.6-luna',
    summary,
    updatedAt: new Date().toISOString()
  }, null, 2)}\n`)
  return { path: relative, summary, metadata: { cached: false, checksum } }
}

async function viewImage(args, context) {
  const relative = imageAssetPath(args.path)
  const absolute = resolveProjectPath(relative)
  const stat = await fs.stat(absolute).catch(() => null)
  if (!stat?.isFile()) throw new Error(`Image not found: ${relative}`)
  if (stat.size > MAX_IMAGE_BYTES) throw new Error('Image is too large to inspect.')

  const extension = path.extname(relative).toLowerCase()
  const mimeType = IMAGE_MIME_TYPES.get(extension)
  const image = await fs.readFile(absolute)
  const focus = String(args.prompt ?? '').trim().slice(0, 1000)
  const response = await context.client.responses.create({
    model: 'gpt-5.6-luna',
    reasoning: { effort: 'low' },
    instructions: 'Inspect the project image for a fiction-writing assistant. Describe only visible content, composition, style, notable text, and relevant details. Do not invent unseen context.',
    input: [{
      role: 'user',
      content: [
        {
          type: 'input_text',
          text: [
            `Project image path: ${relative}`,
            focus ? `Inspection focus: ${focus}` : 'Describe this image concisely.'
          ].join('\n')
        },
        {
          type: 'input_image',
          image_url: `data:${mimeType};base64,${image.toString('base64')}`,
          detail: 'auto'
        }
      ]
    }],
    store: false
  })
  const description = response.output_text?.trim()
  if (!description) throw new Error('OpenAI returned an empty image description.')
  return { path: relative, description, metadata: { mimeType, sizeBytes: stat.size } }
}

const HANDLERS = {
  list: listFiles,
  find: findText,
  read: readRange,
  write_story: args => writeMarkdown(args, 'story'),
  write_lore: args => writeMarkdown(args, 'lore'),
  edit_story: args => editMarkdown(args, 'story'),
  edit_lore: args => editMarkdown(args, 'lore'),
  read_timeline: readTimelineRows,
  edit_timeline: editTimeline,
  read_encounter: (args, context) => readEncounter(agentProjectRoot(context), args),
  edit_encounter: async (args, context) => {
    const root = agentProjectRoot(context)
    const result = await editEncounter(root, args, () => agentProjectRoot({ projectRoot: root }))
    notify('project-changed', { path: result.path, root })
    return result
  },
  read_structure: readStructure,
  edit_structure: editStructure,
  select_range: selectRange,
  get_summary: getSummary,
  view_image: viewImage
}

export async function executeAiTool(name, args, context) {
  if (!TOOL_NAMES.has(name) || !HANDLERS[name]) throw new Error(`Unknown tool: ${name}`)
  return HANDLERS[name](args ?? {}, context)
}
