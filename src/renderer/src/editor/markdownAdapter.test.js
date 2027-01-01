import assert from 'node:assert/strict'
import test from 'node:test'
import { documentToMarkdown, markdownToDocument } from './markdownAdapter.js'

test('empty paragraphs survive repeated saves and reloads', () => {
  const blank = { type: 'paragraph' }
  const [first, second] = markdownToDocument('First\n\nSecond').content
  const doc = { type: 'doc', content: [blank, first, blank, blank, second, blank] }
  const saved = documentToMarkdown(doc)
  assert.equal(saved, '\nFirst\n\n\n\nSecond\n\n')
  const reopened = markdownToDocument(saved)
  assert.deepEqual(reopened, doc)
  assert.equal(documentToMarkdown(reopened), saved)
})

test('ordinary paragraph separators and empty documents keep their Markdown', () => {
  for (const markdown of ['First\n\nSecond\n', '\n']) {
    assert.equal(documentToMarkdown(markdownToDocument(markdown)), markdown)
  }
})

test('blank lines respect block boundaries and Windows line endings', () => {
  const markdown = '# Title\n\n\n```\na\n\n\nb\n```\n\nEnd\n'
  const doc = markdownToDocument(markdown.replaceAll('\n', '\r\n'))
  assert.deepEqual(doc.content.map(node => node.type), ['heading', 'paragraph', 'codeBlock', 'paragraph'])
  assert.equal(documentToMarkdown(doc), markdown)
  assert.equal(markdownToDocument('\n\n\n').content.length, 3)
})

test('scene breaks and horizontal rules retain distinct Markdown markers', () => {
  const markdown = 'Before\n\n***\n\nAfter\n\n---\n\n> ***\n'
  const doc = markdownToDocument(markdown)
  assert.equal(doc.content[1].type, 'storySceneBreak')
  assert.equal(doc.content[3].type, 'horizontalRule')
  assert.equal(documentToMarkdown(doc), markdown)
})
