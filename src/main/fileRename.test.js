import test from 'node:test'
import assert from 'node:assert/strict'
import { promises as fs } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { chapterMoves, moveFiles, renamedFile, updateLinks } from './fileRename.js'

const file = n => `story/chapter_${String(n).padStart(3, '0')}.md`
const chapters = [1, 2, 3, 6].map(index => ({ index, path: file(index) }))

test('free and unchanged chapter numbers leave other chapters untouched', () => {
  assert.deepEqual([...chapterMoves(chapters, file(1), '004')], [[file(1), file(4)]])
  assert.equal(chapterMoves(chapters, file(1), '1').size, 0)
  for (const number of ['0', '-1', '1.5', '1e2', 'abc']) {
    assert.throws(() => chapterMoves(chapters, file(1), number))
  }
})

test('occupied numbers shift all later chapters once, including across gaps', () => {
  const moves = chapterMoves(chapters, file(1), '2')
  assert.deepEqual([...moves], [[file(1), file(2)], [file(2), file(3)], [file(3), file(4)], [file(6), file(7)]])
  assert.equal(updateLinks('[a](story/chapter_001.md) [b](../story/chapter_002.md#part)', 'lore/x.md', moves),
    '[a](story/chapter_002.md) [b](../story/chapter_003.md#part)')
})

test('backward moves preserve contents and roll back on failure', async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'story-rename-'))
  t.after(() => fs.rm(root, { recursive: true, force: true }))
  await fs.mkdir(path.join(root, 'story'))
  for (const chapter of chapters) await fs.writeFile(path.join(root, chapter.path), String(chapter.index))
  const read = n => fs.readFile(path.join(root, file(n)), 'utf8')
  const moves = chapterMoves(chapters, file(3), '1')
  await assert.rejects(moveFiles(root, moves, () => { throw new Error('failed') }), /failed/)
  assert.deepEqual(await Promise.all([1, 2, 3, 6].map(read)), ['1', '2', '3', '6'])
  await assert.rejects(moveFiles(root, new Map([[file(1), file(2)]]), () => {}), /already exists/)
  await moveFiles(root, moves, () => {})
  assert.deepEqual(await Promise.all([1, 2, 3, 7].map(read)), ['3', '1', '2', '6'])
})

test('file renames preserve folder and document type', () => {
  assert.equal(renamedFile('lore/x/one.structure.md', 'New plan'), 'lore/x/New plan.structure.md')
  assert.equal(renamedFile('agents/x.json', 'Editor'), 'agents/Editor.json')
  assert.throws(() => renamedFile('lore/x.md', '../outside'))
  assert.throws(() => renamedFile('lore/x.md', 'plan.structure'))
})

test('renumbering keeps each chapter in its own group', () => {
  const first = 'story/act_1/chapter_001.md'
  const second = 'story/act_2/part_a/chapter_002.md'
  const moves = chapterMoves([{ path: first, index: 1 }, { path: second, index: 2 }], second, '1')
  assert.equal(moves.get(first), 'story/act_1/chapter_002.md')
  assert.equal(moves.get(second), 'story/act_2/part_a/chapter_001.md')
})

test('moving a chapter adjusts incoming links and outgoing relative paths', () => {
  const target = 'story/act/part/chapter_001.md'
  const moves = new Map([[file(1), target]])
  assert.equal(updateLinks('[first](chapter_001.md#intro)', file(2), moves), '[first](act/part/chapter_001.md#intro)')
  assert.equal(updateLinks('![art](../assets/x.png) [next](chapter_002.md) [site](https://example.org)', target, moves, file(1)),
    '![art](../../../assets/x.png) [next](../../chapter_002.md) [site](https://example.org)')
})
