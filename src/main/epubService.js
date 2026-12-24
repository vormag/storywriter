import { BrowserWindow } from 'electron'
import { promises as fs } from 'node:fs'
import path from 'node:path'
import { prepareExport } from './exportService.js'
import { assembleEpub } from './epubAssembly.js'

function assetPaths(entries) {
  return entries.flatMap(entry => entry.children ? assetPaths(entry.children) : [entry.path])
}

// Chromium decodes SVG, WebP and AVIF into a portable PNG without loading an external page.
async function convertToPng(window, bytes, extension) {
  const mime = extension === 'svg' ? 'svg+xml' : extension
  const url = `data:image/${mime};base64,${bytes.toString('base64')}`
  const encoded = await window.webContents.executeJavaScript(`(async () => {
    const image = new Image()
    image.src = ${JSON.stringify(url)}
    await image.decode()
    const canvas = document.createElement('canvas')
    canvas.width = image.naturalWidth
    canvas.height = image.naturalHeight
    canvas.getContext('2d').drawImage(image, 0, 0)
    return canvas.toDataURL('image/png')
  })()`)
  if (!encoded.startsWith('data:image/png;base64,')) throw new Error('Image conversion failed.')
  return Buffer.from(encoded.split(',')[1], 'base64')
}

export async function exportStoryEpub(parent) {
  const selection = await prepareExport(parent, 'EPUB')
  if (!selection) return null
  const { data, filePath } = selection
  const allowed = new Set(assetPaths(data.assets))
  let converter
  try {
    const book = await assembleEpub(data, async (src, extension) => {
      if (!allowed.has(src)) throw new Error(`Missing project image “${src}”.`)
      const bytes = await fs.readFile(path.join(data.root, src))
      const original = path.extname(src).slice(1).toLowerCase()
      if (extension === original) return bytes
      if (!converter) {
        converter = new BrowserWindow({ show: false, webPreferences: { sandbox: true } })
        await converter.loadURL('about:blank')
      }
      return convertToPng(converter, bytes, original)
    })
    await fs.writeFile(filePath, book)
    return filePath
  } finally {
    converter?.destroy()
  }
}
