import { randomUUID } from 'node:crypto'
import path from 'node:path'
import { strToU8, zip } from 'fflate'
import MarkdownIt from 'markdown-it'

const markdown = new MarkdownIt({ xhtmlOut: true })
const escape = markdown.utils.escapeHtml
const xml = '<?xml version="1.0" encoding="utf-8"?>'
const css = `
body { line-height: 1.5; }
img { max-width: 100%; height: auto; }
.art { margin: 0; text-align: center; break-before: page; break-after: page; page-break-before: always; page-break-after: always; }
.art img { max-height: 98vh; object-fit: contain; }
.new-page { page-break-before: always; break-before: page; }
table { border-collapse: collapse; }
td, th { border: 1px solid; padding: .3em; }
pre { white-space: pre-wrap; }
`

function page(title, body) {
  return `${xml}<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops">
<head><title>${escape(title)}</title><link rel="stylesheet" href="book.css" type="text/css"/></head>
<body>${body}</body></html>`
}

function resolveLink(src, chapter) {
  const relative = decodeURIComponent(src).replaceAll('\\', '/')
  if (/^(\/|assets\/|story\/)/.test(relative)) return path.posix.normalize(relative.replace(/^\/+/, ''))
  return path.posix.join(path.posix.dirname(chapter.path), relative)
}

function renderChapter(chapter, chapters, images, asset) {
  const tokens = markdown.parse(chapter.content, {})
  const inserts = images.filter(item => item.chapter === chapter.path)
    .sort((a, b) => (a.after ?? Infinity) - (b.after ?? Infinity))
  const art = item => `<div class="art"><img src="${asset(item.image)}" alt=""/></div>`
  let breaks = 0
  for (const [index, token] of tokens.entries()) {
    if (token.type !== 'inline') continue
    if (tokens[index - 1]?.type === 'paragraph_open' && /^<!--\s*pagebreak\s*-->$/i.test(token.content.trim())) {
      breaks++
      const here = inserts.filter(item => item.after === breaks)
      tokens[index - 1].hidden = true
      tokens[index + 1].hidden = true
      token.type = 'html_block'
      token.content = here.length ? here.map(art).join('') : '<div class="new-page"></div>'
      continue
    }
    const children = token.children
    for (const [i, child] of children.entries()) {
      if (child.type === 'link_open') {
        const href = child.attrGet('href')
        if (/^(https?:|mailto:)/i.test(href)) continue
        const destination = chapters.findIndex(c => c.path === resolveLink(href.split('#')[0], chapter))
        if (destination >= 0) child.attrSet('href', `chapter-${destination + 1}.xhtml`)
        else child.attrs = null
      }
      if (child.type !== 'image') continue
      const src = child.attrGet('src')
      if (/^[a-z]+:|^\/\//i.test(src)) {
        throw new Error(`Import the image “${src.slice(0, 80)}” in “${chapter.title}” into project assets before exporting.`)
      }
      child.attrSet('src', asset(resolveLink(src, chapter)))
      const next = children[i + 1]
      const size = next?.type === 'text' && next.content.match(/^\s*\{((?:(?:(?:width|height|w|h)=\d+|align=(?:left|right|center))\s*)+)\}/)
      if (size) {
        next.content = next.content.slice(size[0].length)
        const width = size[1].match(/(?:width|w)=(\d+)/)
        if (width) child.attrSet('width', width[1])
      }
      if (i === 0 && children.length <= 2 && !next?.content && tokens[index - 1]?.type === 'paragraph_open') {
        const align = size && size[1].match(/align=(left|right|center)/)
        tokens[index - 1].attrSet('style', `text-align: ${align?.[1] || 'center'}`)
      }
    }
  }
  return markdown.renderer.render(tokens, markdown.options, {}) +
    inserts.filter(item => item.after === null || item.after > breaks).map(art).join('')
}

export async function assembleEpub({ id, options, chapters }, readImage) {
  const files = {
    mimetype: [strToU8('application/epub+zip'), { level: 0 }],
    'META-INF/container.xml': strToU8(`${xml}<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
<rootfiles><rootfile full-path="EPUB/book.opf" media-type="application/oebps-package+xml"/></rootfiles></container>`)
  }
  const manifest = []
  const spine = []
  const assets = new Map()
  function add(name, extension, type, content, properties = '') {
    const href = `${name}.${extension}`
    files['EPUB/' + href] = typeof content === 'string' ? strToU8(content) : [content, { level: 0 }]
    manifest.push(`<item id="${name}" href="${href}" media-type="${type}"${properties ? ` properties="${properties}"` : ''}/>`)
    if (extension === 'xhtml' && properties !== 'nav') spine.push(`<itemref idref="${name}"/>`)
    return href
  }
  function asset(src) {
    if (!assets.has(src)) {
      const ext = path.extname(src).slice(1).toLowerCase()
      const extension = ['jpg', 'jpeg', 'gif'].includes(ext) ? ext : 'png'
      assets.set(src, { name: 'image-' + assets.size, extension })
    }
    const { name, extension } = assets.get(src)
    return `${name}.${extension}`
  }

  add('book', 'css', 'text/css', css)
  if (options.cover) {
    add('cover', 'xhtml', 'application/xhtml+xml', page(options.title,
      `<div epub:type="cover" class="art"><img src="${asset(options.cover)}" alt="${escape(options.title)}"/></div>`))
  }
  const links = chapters.map((chapter, i) => {
    const body = renderChapter(chapter, chapters, options.images, asset)
    const href = add(`chapter-${i + 1}`, 'xhtml', 'application/xhtml+xml', page(chapter.title, body))
    return `<li><a href="${href}">${escape(chapter.title)}</a></li>`
  })
  add('nav', 'xhtml', 'application/xhtml+xml', page('Contents',
    `<nav epub:type="toc" id="toc"><h1>Contents</h1><ol>${links.join('')}</ol></nav>`), 'nav')
  for (const [src, { name, extension }] of assets) {
    const bytes = await readImage(src, extension)
    add(name, extension, extension === 'jpg' ? 'image/jpeg' : 'image/' + extension, bytes,
      src === options.cover ? 'cover-image' : '')
  }
  files['EPUB/book.opf'] = strToU8(`${xml}<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="book-id">
<metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
<dc:identifier id="book-id">urn:uuid:${escape(id || randomUUID())}</dc:identifier>
<dc:title>${escape(options.title)}</dc:title><dc:language>und</dc:language>
<meta property="dcterms:modified">${new Date().toISOString().slice(0, 19)}Z</meta>
</metadata><manifest>${manifest.join('')}</manifest><spine>${spine.join('')}</spine></package>`)
  return new Promise((resolve, reject) => zip(files, (error, bytes) => error ? reject(error) : resolve(bytes)))
}
