import test from 'node:test'
import assert from 'node:assert/strict'
import { createEncounter, parseEncounter, pasteObject, playbackStop, removeFrame, sample, setKey, visibleFrames } from './encounter.js'

const positions = [
  { tick: 0, value: { x: 10, y: 80 }, linear: true },
  { tick: 20, value: { x: 90, y: 20 }, linear: true }
]
const hp = [
  { tick: 0, value: '100', linear: false },
  { tick: 20, value: '60', linear: false }
]
const data = {
  ...createEncounter('Bridge'),
  frames: [{ tick: 0, notes: '' }, { tick: 10, notes: 'A flash' }, { tick: 20, notes: 'Landing' }],
  objects: [{ id: 'a', name: 'Mara', kind: 'participant', positions, properties: [{ id: 'b', name: 'HP', keys: hp }] }]
}

test('notes round trip without interrupting movement or changing HP', () => {
  const saved = parseEncounter(JSON.stringify(data))
  assert.deepEqual(saved, data)
  assert.deepEqual(sample(saved.objects[0].positions, 10), { x: 50, y: 50 })
  assert.equal(sample(hp, 10), '100')
  assert.equal(sample(hp, 20), '60')
})

test('replacing a key enables gradual changes for numbers only', () => {
  const keys = setKey(hp, { ...hp[1], linear: true })
  assert.equal(keys.length, 2)
  assert.equal(sample(keys, 10), '80')
  assert.equal(sample(setKey(keys, { ...keys[1], value: 'Hidden' }), 10), '100')
  assert.equal(sample(keys.slice(1), 10), undefined)
})

test('deleting a frame removes matching keys and preserves the initial frame', () => {
  const result = removeFrame(data, 20)
  assert.equal(result.frames.length, 2)
  assert.deepEqual(result.objects[0].positions, positions.slice(0, 1))
  assert.deepEqual(result.objects[0].properties[0].keys, hp.slice(0, 1))
  assert.equal(removeFrame(result, 0), result)
  assert.throws(() => parseEncounter(JSON.stringify({ ...data, frames: result.frames })))
})

test('duration can extend past the last key and legacy encounters remain readable', () => {
  const sized = { ...data.objects[0], width: 90, height: 24 }
  const extended = { ...data, duration: 250, objects: [sized] }
  assert.deepEqual(parseEncounter(JSON.stringify(extended)), extended)
  assert.equal(removeFrame(extended, 20).duration, 250)
  assert.throws(() => parseEncounter(JSON.stringify({ ...data, duration: 19 })))
  assert.throws(() => parseEncounter(JSON.stringify({ ...data, objects: [{ ...sized, width: -1 }] })))
  const legacy = { ...data, duration: undefined }
  assert.deepEqual(parseEncounter(JSON.stringify(legacy)).objects, data.objects)
})

test('selection combines position and property keys and isolates deletion at shared times', () => {
  const first = data.objects[0]
  const second = { ...first, id: 'other', positions: positions.slice(0, 1),
    properties: [{ ...first.properties[0], keys: setKey(hp, { tick: 10, value: '90', linear: false }) }] }
  const both = { ...data, objects: [first, second] }
  assert.deepEqual(visibleFrames(both, first).map(f => f.tick), [0, 20])
  assert.deepEqual(visibleFrames(both, second), data.frames)
  const result = removeFrame(both, 20, first)
  assert.deepEqual(visibleFrames(result, result.objects[0]), [data.frames[0]])
  assert.deepEqual(result.objects[1], second)
  assert.deepEqual(visibleFrames(result), data.frames)
  assert.deepEqual(removeFrame(data, 20, first).frames, data.frames)
})

test('global pauses survive actor edits and resume at the next stop', () => {
  const frames = data.frames.map(f => ({ ...f, notes: '', pause: f.tick > 0 }))
  const saved = parseEncounter(JSON.stringify({ ...data, frames }))
  const result = removeFrame(saved, 20, saved.objects[0])
  assert.deepEqual(result.frames, frames)
  assert.equal(playbackStop(result.frames, 0, 100), 10)
  assert.equal(playbackStop(result.frames, 10, 100), 20)
  assert.equal(playbackStop(result.frames, 20, 100), 100)
})

test('participants and obstacles use separate PNG and SVG libraries', () => {
  function load(image, kind = 'obstacle') {
    const object = { ...data.objects[0], kind, image }
    return parseEncounter(JSON.stringify({ ...data, objects: [object] }))
  }
  for (const path of ['assets/obstacles/tree.png', 'assets/obstacles/ruins/Wall.SVG']) {
    assert.equal(load(path).objects[0].image, path)
    assert.throws(() => load(path, 'participant'))
  }
  for (const path of ['assets/participants/mara.png', 'assets/participants/group/Mage.SVG']) {
    assert.equal(load(path, 'participant').objects[0].image, path)
    assert.throws(() => load(path, 'obstacle'))
  }
  for (const path of ['tree.png', 'assets/obstacles/../tree.svg', 'assets/obstacles/wall.jpg']) {
    assert.throws(() => load(path))
  }
})

for (const kind of ['participant', 'obstacle']) {
  test(`pasting creates independent keys and IDs for each ${kind}`, () => {
    const source = { ...data.objects[0], kind, width: 85, showName: false, image: `assets/${kind}s/token.svg` }
    const copy = pasteObject(source, 10, 20, 1)
    assert.equal(copy.kind, kind)
    assert.notEqual(copy.id, source.id)
    assert.notEqual(copy.properties[0].id, source.properties[0].id)
    assert.equal(copy.image, source.image)
    assert.equal(copy.width, 85)
    assert.equal(copy.showName, false)
    assert.deepEqual(copy.properties[0].keys, [{ tick: 20, value: '100', linear: false }])
    assert.equal(sample(copy.positions, 19), undefined)
    assert.deepEqual(sample(copy.positions, 20), { x: 56, y: 58 })
    const another = pasteObject(source, 10, 20, 2)
    assert.notDeepEqual(another.positions, copy.positions)
    parseEncounter(JSON.stringify({ ...data, objects: [source, copy, another] }))
  })
}
