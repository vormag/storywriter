import test from 'node:test'
import assert from 'node:assert/strict'
import { promises as fs } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { editEncounter, readEncounter } from './encounterTools.js'

async function project(t) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'encounter-tools-'))
  t.after(() => fs.rm(root, { recursive: true, force: true }))
  await fs.mkdir(path.join(root, 'encounters'))
  const edit = changes => editEncounter(root, changes, () => {})
  const read = file => readEncounter(root, { path: file })
  return { root, edit, read }
}

const add = { op: 'add', id: 'mara', kind: 'participant', name: 'Mara', x: 10, y: 30, tick: 0 }
const move = { op: 'move', id: 'mara', x: 50, y: 70, tick: 120 }
const hp = { op: 'set_property', id: 'mara', property: 'HP', value: '100', tick: 0 }

test('create, list, and edit an encounter without disturbing other tracks', async t => {
  const { root, edit, read } = await project(t)
  const image = 'assets/participants/mara.svg'
  await fs.mkdir(path.dirname(path.join(root, image)), { recursive: true })
  await fs.writeFile(path.join(root, image), '<svg/>')
  const created = await edit({ create: 'Bridge', changes: [
    { ...add, image }, { ...add, kind: 'obstacle', id: 'wall', name: 'Wall' },
    hp, move, { op: 'note', tick: 120, notes: 'Arrival', pause: true }
  ] })
  const file = created.path
  assert.deepEqual(await read(), { paths: ['encounters/bridge.json'], images: [image] })
  const first = await read(file)
  assert.equal(first.revision, created.revision)
  assert.equal(first.encounter.duration, 120)
  const changes = [
    { op: 'update', id: 'mara', width: 48, showName: false },
    { ...hp, tick: 120, value: '75', linear: true },
    { op: 'remove_key', id: 'mara', tick: 120 },
    { op: 'note', tick: 120, notes: 'Landing' }
  ]
  await edit({ path: file, revision: first.revision, changes })
  const second = await read(file)
  assert.deepEqual(second.encounter.frames.at(-1), { tick: 120, notes: 'Landing', pause: true })
  const [mara, wall] = second.encounter.objects
  assert.equal(mara.width, 48)
  assert.equal(mara.image, image)
  assert.equal(mara.positions.length, 1)
  assert.deepEqual(mara.properties[0].keys.at(-1), { tick: 120, value: '75', linear: true })
  assert.deepEqual(wall, first.encounter.objects[1])
  await edit({ path: file, revision: second.revision, changes: [
    { op: 'remove_object', id: 'wall' },
    { op: 'remove_property', id: 'mara', property: 'HP' },
    { op: 'note', tick: 120, notes: '', pause: false },
    { op: 'duration', tick: 80 }
  ] })
  const { encounter } = await read(file)
  assert.equal(encounter.objects.length, 1)
  assert.deepEqual(encounter.objects[0].properties, [])
  assert.equal(encounter.duration, 80)
})

test('bad changes, duplicate creation and stale writes leave the document intact', async t => {
  const { edit, read } = await project(t)
  const create = { create: 'Bridge', changes: [add] }
  const { path, revision } = await edit(create)
  await assert.rejects(edit(create))
  for (const invalid of [
    { ...move, x: -1 }, { ...move, id: 'unknown' }, { ...move, tick: 1.2 },
    { op: 'update', id: 'mara', positions: [] }, { op: 'duration', tick: 1 },
    { op: 'update', id: 'mara', image: 'assets/participants/missing.png' }
  ]) {
    await assert.rejects(edit({ path, revision, changes: [move, invalid] }))
    assert.equal((await read(path)).revision, revision)
  }
  const request = { path, revision, changes: [move] }
  const attempts = await Promise.allSettled([edit(request), edit(request)])
  assert.equal(attempts.filter(result => result.status === 'fulfilled').length, 1)
  await assert.rejects(edit(request), /stale/)
})

test('rejects traversal, symbolic links and project changes', async t => {
  const { root, read, edit } = await project(t)
  await assert.rejects(read('encounters/../private.json'))
  await fs.symlink(root, path.join(root, 'encounters', 'link.json'), 'dir')
  await assert.rejects(read('encounters/link.json'), /not found/)
  await assert.rejects(editEncounter(root, { create: 'New', changes: [add] }, () => {
    throw new Error('Project switched')
  }), /switched/)
  assert.deepEqual((await read()).paths, [])
  await fs.rename(path.join(root, 'encounters'), path.join(root, 'original'))
  await fs.symlink(root, path.join(root, 'encounters'), 'dir')
  await assert.rejects(edit({ create: 'New', changes: [add] }), /directory/)
})
