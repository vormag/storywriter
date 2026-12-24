import test from 'node:test'
import assert from 'node:assert/strict'
import { PDFDocument, PDFName } from 'pdf-lib'
import { assemblePdf } from './pdfAssembly.js'

const data = { chapters: [{ path: 'a', title: 'First' }, { path: 'b', title: 'Два' }] }

// Use page widths to identify the source of each page after assembly.
async function print({ image, chapters }) {
  const part = await PDFDocument.create()
  const widths = image ? [Number(image)] : chapters[0].path === 'a' ? [201, 202] : [203]
  for (const width of widths) part.addPage([width, 400])
  return part.save()
}

test('PDF metadata and chapter destinations account for cover and inserts', async () => {
  const options = {
    title: 'Місто', cover: '301',
    images: [
      { chapter: 'a', after: null, image: '304' },
      { chapter: 'a', after: 1, image: '302' },
      { chapter: 'a', after: 1, image: '303' }
    ]
  }
  const pdf = await PDFDocument.load(await assemblePdf(data, options, print))
  assert.equal(pdf.getTitle(), options.title)
  const pages = pdf.getPages()
  assert.deepEqual(pages.map(page => page.getWidth()), [301, 201, 302, 303, 202, 304, 203])
  const outlines = pdf.catalog.lookup(PDFName.of('Outlines'))
  let entry = outlines.lookup(PDFName.of('First'))
  for (const [title, page] of [['First', 1], ['Два', 6]]) {
    assert.equal(entry.lookup(PDFName.of('Title')).decodeText(), title)
    assert.equal(entry.lookup(PDFName.of('Dest')).get(0), pages[page].ref)
    entry = entry.lookup(PDFName.of('Next'))
  }
  assert.equal(entry, undefined)
})

test('placement uses chapter page counts and reports the available range', async () => {
  const options = { title: 'Book', images: [{ chapter: 'b', after: 2, image: '300' }] }
  await assert.rejects(assemblePdf(data, options, print), /Два.*1 to 1/)
})
