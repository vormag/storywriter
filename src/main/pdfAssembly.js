import { PDFDocument, PDFHexString, PDFName, StandardFonts, rgb } from 'pdf-lib'

function addBookmarks(pdf, entries) {
  const { context } = pdf
  const root = context.nextRef()
  const refs = entries.map(() => context.nextRef())
  context.assign(root, context.obj({
    Type: 'Outlines', Count: refs.length, First: refs[0], Last: refs.at(-1)
  }))
  entries.forEach(({ title, page }, index) => {
    context.assign(refs[index], context.obj({
      Title: PDFHexString.fromText(title),
      Parent: root, Prev: refs[index - 1], Next: refs[index + 1],
      Dest: [page.ref, 'Fit']
    }))
  })
  pdf.catalog.set(PDFName.of('Outlines'), root)
  pdf.catalog.set(PDFName.of('PageMode'), PDFName.of('UseOutlines'))
}

export async function assemblePdf(data, options, print) {
  const pdf = await PDFDocument.create()
  pdf.setTitle(options.title, { showInWindowTitleBar: true })
  const bookmarks = []
  const font = await pdf.embedFont(StandardFonts.Helvetica)
  const right = (data.page?.marginsMm?.right ?? 25) * 72 / 25.4
  const bottom = (data.page?.marginsMm?.bottom ?? 25) * 72 / 25.4
  const addImage = async image => {
    const source = await PDFDocument.load(await print({ image }))
    const [page] = await pdf.copyPages(source, [0])
    pdf.addPage(page)
  }

  if (options.cover) await addImage(options.cover)
  let number = 0
  for (const chapter of data.chapters) {
    const source = await PDFDocument.load(await print({ chapters: [chapter] }))
    const pages = await pdf.copyPages(source, source.getPageIndices())
    const inserts = options.images.filter(item => item.chapter === chapter.path)
    for (const { after } of inserts) {
      if (after !== null && (!Number.isInteger(after) || after < 1 || after > pages.length)) {
        throw new Error(`“${chapter.title}” has ${pages.length} PDF page(s). Choose a page from 1 to ${pages.length}.`)
      }
    }
    bookmarks.push({ title: chapter.title, page: pages[0] })
    for (const [index, page] of pages.entries()) {
      pdf.addPage(page)
      const label = String(++number)
      page.drawText(label, {
        font, size: 8, color: rgb(0.47, 0.47, 0.47),
        x: page.getWidth() - right - font.widthOfTextAtSize(label, 8),
        y: Math.max(2, bottom / 2 - 4)
      })
      for (const item of inserts) {
        if (item.after === index + 1) await addImage(item.image)
      }
    }
    for (const item of inserts) {
      if (item.after === null) await addImage(item.image)
    }
  }
  addBookmarks(pdf, bookmarks)
  return pdf.save()
}
