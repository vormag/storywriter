import assert from 'node:assert/strict'
import test from 'node:test'
import { getSchema } from '@tiptap/core'
import StarterKit from '@tiptap/starter-kit'
import { checkProse } from './proofreader.js'
import { correctionEdit, missingEnding, proseRanges, punctuationIssues } from './proofreading.js'
import { markdownToDocument } from './markdownAdapter.js'

test('US English checker handles UTF-16 offsets, spelling and comma insertions', async () => {
  const text = 'However I saw 😀 a colour photograph,then I left.'
  const results = await checkProse(text)
  const suggestions = new Map(results.map(item => [text.slice(item.start, item.end), item.suggestions]))
  assert.ok(suggestions.get('colour').includes('color'))
  assert.deepEqual(suggestions.get('However'), ['However,'])
  assert.deepEqual(suggestions.get(','), [', '])
  assert.deepEqual(await checkProse('The color is blue.'), [])
})

test('punctuation checks protect URLs, decimals, abbreviations and ellipses', () => {
  assert.deepEqual(punctuationIssues('Visit https://example.com/a,b?q=1! At 3.14 p.m. … Wait...'), [])
  const text = 'Hello!Wait , she said.He left.'
  const issues = punctuationIssues(text)
  assert.deepEqual(issues.map(issue => issue.suggestions[0]).sort(), ['! ', ',', '. '])
  assert.equal(missingEnding('Where are you”').suggestions[1], 'you?')
  assert.equal(missingEnding('Where are you?”'), undefined)
})

test('only prose is checked, combining styled spans and excluding code and links', () => {
  const doc = getSchema([StarterKit]).nodeFromJSON(markdownToDocument(
    '# A short heading\n\nHello **there** friend\n\nUse `teh` [link](https://example.com)\n\n```\nteh\n```'
  ))
  const ranges = proseRanges(doc)
  assert.deepEqual(ranges.map(range => range.text), ['A short heading', 'Hello there friend', 'Use ', ' '])
  assert.deepEqual(ranges.filter(range => range.paragraph).map(range => range.text), ['Hello there friend'])
  for (const { from, text } of ranges) assert.equal(doc.textBetween(from, from + text.length), text)
})

test('corrections only replace the changed span', () => {
  assert.deepEqual(correctionEdit(4, 'However', 'However,'), { from: 11, to: 11, text: ',' })
  assert.deepEqual(correctionEdit(4, 'colour', 'color'), { from: 8, to: 9, text: '' })
  assert.deepEqual(correctionEdit(4, ' ,', ','), { from: 4, to: 5, text: '' })
})

test('profanity in dialogue is allowed while punctuation is still checked', async () => {
  const text = 'What the fuck is this shit?Wait.'
  const issues = await checkProse(text)
  assert.ok(!issues.some(issue => /offensive language/i.test(issue.message)))
  assert.ok(issues.some(issue => issue.kind === 'Punctuation' && issue.suggestions.includes('? ')))
})

test('game notifications allow symmetric bracket padding and still check the message', async () => {
  assert.deepEqual(await checkProse('[ You have dealt 24 damage ]'), [])
  const text = '[ You have dealt 65 damge ]'
  const issues = await checkProse(text)
  assert.ok(issues.some(issue => issue.suggestions.includes('damage')))
  assert.ok(!issues.some(issue => text.slice(issue.start, issue.end) === ' '))
  for (const example of ['[You have dealt 70 damage ]', '( test )']) {
    assert.ok((await checkProse(example)).some(issue => example.slice(issue.start, issue.end) === ' '))
  }
})
