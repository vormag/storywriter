import test from 'node:test'
import assert from 'node:assert/strict'
import { strFromU8, unzipSync } from 'fflate'
import { assembleEpub } from './epubAssembly.js'

const chapters = [
  { title: 'One & Two', path: 'story/1.md', content: '# Start\n\n[Next](2.md)\n\n<!-- pagebreak -->\n\n**Later**' },
  { title: 'Два', path: 'story/2.md', content: '![Art](../assets/a%20b.png){width=250 align=right}' }
]
const options = { title: 'A < B', cover: 'assets/a b.png', images: [] }

test('packages the cover once, links chapters and preserves Markdown formatting', async () => {
  const sources = []
  const bytes = await assembleEpub({ chapters, options }, src => {
    sources.push(src)
    return new Uint8Array([1])
  })
  assert.equal(bytes[8], 0)
  assert.equal(strFromU8(bytes.slice(30, 58)), 'mimetypeapplication/epub+zip')
  const files = unzipSync(bytes)
  const read = name => strFromU8(files['EPUB/' + name])
  assert.deepEqual(sources, [options.cover])
  assert.match(read('book.opf'), /<dc:title>A &lt; B<\/dc:title>/)
  assert.match(read('book.opf'), /properties="cover-image"/)
  assert.match(read('book.opf'), /<spine>.*idref="cover".*idref="chapter-1".*idref="chapter-2"/)
  assert.match(read('nav.xhtml'), /One &amp; Two.*Два/)
  assert.match(read('chapter-1.xhtml'), /href="chapter-2.xhtml"/)
  assert.match(read('chapter-1.xhtml'), /<strong>Later<\/strong>/)
  assert.match(read('chapter-2.xhtml'), /text-align: right.*image-0.png.*width="250"/)
})

test('places illustrations at manual breaks, then outstanding pages and end inserts', async () => {
  const images = [null, 4, 1].map(after => ({ chapter: 'story/1.md', image: `assets/${after}.png`, after }))
  const sources = []
  const bytes = await assembleEpub({ chapters: chapters.slice(0, 1), options: { ...options, cover: '', images } }, src => {
    sources.push(src)
    return new Uint8Array([1])
  })
  assert.deepEqual(sources, ['assets/1.png', 'assets/4.png', 'assets/null.png'])
  const body = strFromU8(unzipSync(bytes)['EPUB/chapter-1.xhtml'])
  assert.match(body, /Start.*image-0.png.*Later.*image-1.png.*image-2.png/s)
  assert.doesNotMatch(body, /pagebreak/)
})

test('reports remote images without fetching them', async () => {
  const chapter = { ...chapters[0], content: '![Art](https://example.com/image.jpg)' }
  await assert.rejects(assembleEpub({ chapters: [chapter], options }), /project assets/)
})
