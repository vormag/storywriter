import { createHash, randomUUID } from 'node:crypto'
import { promises as fs } from 'node:fs'
import path from 'node:path'
import { atomicWrite } from './storage.js'
import { slugify } from './utils.js'
import { createEncounter, imageDirectory, isEncounterImage, parseEncounter, setKey } from '../shared/encounter.js'

const text = { type: 'string' }
const flag = { type: 'boolean' }
const tick = { type: 'integer', minimum: 0, description: 'Tenths of a second. 25 means 2.5 seconds.' }
const coordinate = { type: 'number', minimum: 0, maximum: 100 }
const size = { type: 'integer', minimum: 12, maximum: 512 }
const appearance = { name: text, width: size, height: size, showName: flag, image: { ...text, description: 'Matching library path or empty string to detach.' } }
const position = { tick, x: coordinate, y: coordinate }
const property = { id: text, property: { ...text, description: 'Exact property name, e.g. HP.' } }

// The same operation list drives the model schema and the server-side allowlist.
const operations = {
  add: [{ id: text, kind: { type: 'string', enum: ['participant', 'obstacle'] }, ...appearance, ...position }, ['id', 'kind', 'name', 'tick', 'x', 'y']],
  update: [{ id: text, ...appearance }, ['id']],
  remove_object: [{ id: text }, ['id']],
  move: [{ id: text, ...position, linear: flag }, ['id', 'tick', 'x', 'y']],
  set_property: [{ ...property, tick, value: text, linear: flag }, ['id', 'property', 'tick', 'value']],
  remove_property: [property, ['id', 'property']],
  remove_key: [{ id: text, tick, property: { ...text, description: 'Omit to remove a position key.' } }, ['id', 'tick']],
  note: [{ tick, notes: text, pause: flag }, ['tick']],
  duration: [{ tick }, ['tick']]
}

export const encounterEdits = {
  type: 'array', minItems: 1, maxItems: 500,
  items: {
    anyOf: Object.entries(operations).map(([op, [fields, required]]) => ({
      type: 'object', additionalProperties: false,
      properties: { op: { type: 'string', enum: [op] }, ...fields },
      required: ['op', ...required]
    }))
  }
}

function validateChange(change) {
  if (typeof change?.op !== 'string' || !Object.hasOwn(operations, change.op)) throw new Error('Unknown encounter operation.')
  const [fields, required] = operations[change.op]
  for (const name of required) {
    if (!Object.hasOwn(change, name)) throw new Error(`Missing ${name}.`)
  }
  for (const [name, value] of Object.entries(change)) {
    if (name === 'op') continue
    if (!Object.hasOwn(fields, name)) throw new Error(`Unexpected field ${name}.`)
    const rule = fields[name]
    const valid = rule.type === 'integer' ? Number.isSafeInteger(value) : typeof value === rule.type
    if (!valid || (rule.enum && !rule.enum.includes(value)) ||
      (typeof value === 'number' && (!Number.isFinite(value) || value < rule.minimum || value > (rule.maximum ?? Number.MAX_SAFE_INTEGER))) ||
      (['id', 'name', 'property'].includes(name) && !value.trim())) throw new Error(`Invalid ${name}.`)
  }
}

function putKey(keys, time, value, linear, fallback) {
  const previous = keys.find(k => k.tick === time)
  return setKey(keys, { tick: time, value, linear: linear ?? previous?.linear ?? fallback })
}

function applyChange(data, change, images) {
  validateChange(change)
  const { op, id, tick: time, x, y, linear } = change
  if (op === 'duration') {
    data.duration = time
    return
  }
  const frame = data.frames.find(f => f.tick === time)
  if (op === 'note') {
    if (change.notes === undefined && change.pause === undefined) throw new Error('Supply notes or pause.')
    data.frames = setKey(data.frames, {
      tick: time, notes: change.notes ?? frame?.notes ?? '', pause: change.pause ?? frame?.pause ?? false
    })
    return
  }
  let item = data.objects.find(o => o.id === id)
  if (op === 'add') {
    if (item) throw new Error('Object ID already exists.')
    item = { id, kind: change.kind, positions: [], properties: [] }
    data.objects.push(item)
  }
  if (!item) throw new Error('Unknown object ID.')
  if (op === 'remove_object') {
    data.objects = data.objects.filter(o => o !== item)
    return
  }
  if (op === 'add' || op === 'update') {
    for (const field of Object.keys(appearance)) {
      if (change[field] !== undefined) item[field] = change[field]
    }
    if (change.image === '') delete item.image
    if (change.image && (!isEncounterImage(change.image, item.kind) || !images.has(change.image))) {
      throw new Error('Choose an existing image from the matching library.')
    }
    if (op === 'update') return
  }
  if (op === 'move' || op === 'add') {
    item.positions = putKey(item.positions, time, { x, y }, linear, true)
  } else {
    const matches = item.properties.filter(p => p.name === change.property)
    if (matches.length > 1) throw new Error('Ambiguous property name.')
    let prop = matches[0]
    if (op === 'set_property') {
      if (!prop) {
        prop = { id: randomUUID(), name: change.property, keys: [] }
        item.properties.push(prop)
      }
      prop.keys = putKey(prop.keys, time, change.value, linear, false)
    } else {
      if (change.property !== undefined && !prop) throw new Error('Unknown property.')
      if (op === 'remove_property') {
        item.properties = item.properties.filter(p => p !== prop)
        return
      }
      const keys = prop ? prop.keys : item.positions
      const index = keys.findIndex(k => k.tick === time)
      if (index < 0 || keys.length === 1) throw new Error('Cannot remove a missing or sole key. Remove the property or object explicitly.')
      keys.splice(index, 1)
      return
    }
  }
  if (!frame) data.frames = setKey(data.frames, { tick: time, notes: '' })
}

const revision = content => createHash('sha256').update(content).digest('hex')

async function entries(root, directory) {
  const target = path.join(root, directory)
  const stat = await fs.lstat(target).catch(error => {
    if (error.code !== 'ENOENT') throw error
  })
  if (!stat) return []
  if (!stat.isDirectory()) throw new Error('Expected a project directory, not a link.')
  return fs.readdir(target, { withFileTypes: true })
}

async function listImages(root) {
  const images = []
  async function visit(kind, directory) {
    for (const entry of await entries(root, directory)) {
      const file = directory + '/' + entry.name
      if (entry.isDirectory()) await visit(kind, file)
      else if (entry.isFile() && isEncounterImage(file, kind)) images.push(file)
    }
  }
  if ((await entries(root, 'assets')).length) {
    for (const kind of ['participant', 'obstacle']) await visit(kind, imageDirectory(kind))
  }
  return images.sort()
}

async function encounterPaths(root) {
  return (await entries(root, 'encounters')).filter(e => e.isFile() && /\.json$/i.test(e.name))
    .map(e => 'encounters/' + e.name).sort()
}

async function load(root, file) {
  if (!(await encounterPaths(root)).includes(file)) throw new Error('Encounter not found. List encounters first.')
  const content = await fs.readFile(path.join(root, file), 'utf8')
  return { content, data: parseEncounter(content) }
}

export async function readEncounter(root, args) {
  const images = await listImages(root)
  if (args.path === undefined) return { paths: await encounterPaths(root), images }
  const { content, data } = await load(root, args.path)
  return { path: args.path, revision: revision(content), encounter: data, images }
}

function usedTicks(data) {
  const ticks = new Set(data.frames.filter(f => f.notes || f.pause).map(f => f.tick))
  for (const item of data.objects) {
    for (const key of item.positions) ticks.add(key.tick)
    for (const prop of item.properties) for (const key of prop.keys) ticks.add(key.tick)
  }
  return ticks
}

export async function editEncounter(root, args, checkProject) {
  const created = args.create !== undefined
  let file = args.path
  let content = null
  let data
  if (created) {
    if (typeof args.create !== 'string' || !args.create.trim() || file !== undefined || args.revision !== undefined) {
      throw new Error('Provide a new encounter name without path or revision.')
    }
    file = `encounters/${slugify(args.create)}.json`
    if ((await encounterPaths(root)).includes(file)) throw new Error('Encounter already exists.')
    data = createEncounter(args.create.trim())
  } else {
    const loaded = await load(root, file)
    content = loaded.content
    if (revision(content) !== args.revision) throw new Error('Missing or stale revision. Read the encounter again.')
    data = loaded.data
  }
  const changes = args.changes
  if (!Array.isArray(changes) || !changes.length || changes.length > encounterEdits.maxItems) throw new Error('Supply 1–500 changes.')
  const previousTicks = usedTicks(data)
  const images = new Set(changes.some(c => c?.image) ? await listImages(root) : [])
  for (const [index, change] of changes.entries()) {
    try { applyChange(data, change, images) } catch (error) {
      throw new Error(`Change ${index + 1}: ${error.message}`, { cause: error })
    }
  }
  const remaining = usedTicks(data)
  data.frames = data.frames.filter(f => !f.tick || !previousTicks.has(f.tick) || remaining.has(f.tick))
  if (!changes.some(c => c.op === 'duration')) {
    data.duration = Math.max(data.duration ?? 0, data.frames.at(-1).tick) || 100
  }
  const next = JSON.stringify(data, null, 2) + '\n'
  parseEncounter(next)
  checkProject()
  await atomicWrite(path.join(root, file), next, { expectedContent: content })
  return { path: file, created, revision: revision(next), changes: changes.length }
}
