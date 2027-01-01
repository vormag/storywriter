import test from 'node:test'
import assert from 'node:assert/strict'
import { chapterPath, storyItems } from './story.js'

test('story tree places chapters under nested folders and keeps empty groups visible', () => {
  const chapter = { path: 'story/act_1/part_1/chapter_013.md' }
  const intro = { path: 'story/chapter_001.md' }
  const [act, empty, root] = storyItems([intro, chapter], ['story/act_1', 'story/act_1/part_1', 'story/act_2'])
  assert.equal(act.label, 'act 1')
  assert.deepEqual(act.children[0].children, [chapter])
  assert.deepEqual(empty.children, [])
  assert.equal(root, intro)
  assert.equal(chapterPath.exec(chapter.path)[1], '013')
  assert.equal(chapterPath.test('story/../chapter_001.md'), false)
})
