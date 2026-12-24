export function imageDirectory(kind) {
  if (kind === 'participant') return 'assets/participants'
  if (kind === 'obstacle') return 'assets/obstacles'
  throw new Error('Unsupported encounter object type.')
}

export function isEncounterImage(path, kind) {
  return typeof path === 'string' && path.startsWith(imageDirectory(kind) + '/') &&
    /\.(png|svg)$/i.test(path) && !path.includes('\\') &&
    path.split('/').every(part => part && part !== '.' && part !== '..')
}

// Integer tenths of a second keep scrubbing and key comparisons exact.
export function createEncounter(name) {
  return { version: 1, name, duration: 100, frames: [{ tick: 0, notes: '' }], objects: [] }
}

export function parseEncounter(content) {
  const data = JSON.parse(content)
  const ticks = new Set()
  const validTick = tick => Number.isSafeInteger(tick) && tick >= 0
  const frames = data?.frames
  if (data?.version !== 1 || typeof data.name !== 'string' || !Array.isArray(frames) ||
    frames[0]?.tick !== 0 || !Array.isArray(data.objects)) throw new Error('Invalid encounter.')
  for (const [index, frame] of frames.entries()) {
    if (!validTick(frame?.tick) || typeof frame.notes !== 'string' ||
      (frame.pause !== undefined && typeof frame.pause !== 'boolean') ||
      (index && frame.tick <= frames[index - 1].tick)) throw new Error('Invalid encounter timeline.')
    ticks.add(frame.tick)
  }
  if (data.duration !== undefined && (!validTick(data.duration) || !data.duration || data.duration < frames.at(-1).tick)) {
    throw new Error('Duration must include every keyframe.')
  }
  const track = (keys, check) => Array.isArray(keys) && keys.length && keys.every((key, index) =>
    ticks.has(key?.tick) && (!index || key.tick > keys[index - 1].tick) &&
    typeof key.linear === 'boolean' && check(key.value))
  const uniqueIds = items => Array.isArray(items) && items.every(item =>
    typeof item?.id === 'string' && item.id && typeof item.name === 'string') &&
    new Set(items.map(item => item.id)).size === items.length
  const coordinate = n => Number.isFinite(n) && n >= 0 && n <= 100
  const size = n => n === undefined || (Number.isInteger(n) && n >= 12 && n <= 512)
  if (!uniqueIds(data.objects) || !data.objects.every(item =>
    ['participant', 'obstacle'].includes(item.kind) &&
    (item.showName === undefined || typeof item.showName === 'boolean') &&
    (item.image === undefined || isEncounterImage(item.image, item.kind)) &&
    size(item.width) && size(item.height) &&
    track(item.positions, p => coordinate(p?.x) && coordinate(p?.y)) &&
    uniqueIds(item.properties) && item.properties.every(property =>
      track(property.keys, value => typeof value === 'string'))
  )) throw new Error('Invalid encounter objects.')
  return data
}

export function setKey(keys, key) {
  return [...keys.filter(k => k.tick !== key.tick), key].sort((a, b) => a.tick - b.tick)
}

// The destination key controls how the preceding interval plays.
export function sample(keys, tick) {
  const from = keys.findLast(k => k.tick <= tick)
  if (!from) return undefined
  const to = keys.find(k => k.tick > tick)
  if (!to?.linear || from.tick === tick) return from.value
  const fraction = (tick - from.tick) / (to.tick - from.tick)
  const mix = (a, b) => a * (1 - fraction) + b * fraction
  const a = from.value
  const b = to.value
  if (typeof a === 'object') return { x: mix(a.x, b.x), y: mix(a.y, b.y) }
  if (![a, b].every(v => v.trim() && Number.isFinite(Number(v)))) return a
  return String(Number(mix(Number(a), Number(b)).toFixed(2)))
}

// A pasted object begins a fresh timeline using the values at copy time.
export function pasteObject(source, copiedAt, tick, count) {
  const origin = sample(source.positions, copiedAt)
  const offset = (value, step) => {
    const next = value + step * count
    return next <= 100 ? next : next % 100
  }
  const value = { x: offset(origin.x, 6), y: offset(origin.y, 8) }
  const properties = source.properties.flatMap(property => {
    const value = sample(property.keys, copiedAt)
    if (value === undefined) return []
    return [{ ...property, id: crypto.randomUUID(), keys: [{ tick, value, linear: false }] }]
  })
  return {
    ...source,
    id: crypto.randomUUID(),
    positions: [{ tick, value, linear: true }],
    properties
  }
}

export function playbackStop(frames, tick, end) {
  return frames.find(frame => frame.pause && frame.tick > tick)?.tick ?? end
}

function objectTicks(item) {
  return new Set([...item.positions, ...item.properties.flatMap(p => p.keys)].map(key => key.tick))
}

export function visibleFrames(data, item) {
  if (!item) return data.frames
  const ticks = objectTicks(item)
  return data.frames.filter(frame => ticks.has(frame.tick))
}

export function removeFrame(data, tick, target) {
  if (!tick) return data
  const without = keys => keys.filter(key => key.tick !== tick)
  const objects = data.objects.map(item => {
    if (target && item.id !== target.id) return item
    return {
      ...item,
      positions: without(item.positions),
      properties: item.properties.map(p => ({ ...p, keys: without(p.keys) })).filter(p => p.keys.length)
    }
  }).filter(item => item.positions.length)
  const shared = target && (data.frames.some(f => f.tick === tick && (f.notes || f.pause)) ||
    objects.some(item => objectTicks(item).has(tick)))
  return { ...data, objects, frames: shared ? data.frames : without(data.frames) }
}
